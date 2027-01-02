import { parse, type HTMLElement } from 'node-html-parser';
import { matchesStoreUrl, safeHttpsImageUrl } from '@/core/storeLinks';
import { itchVerificationActive, pauseItchRequests } from './verification';
import { ITCH_VERIFY_MESSAGE } from './session';
import { errorMessage, NetworkError, StoreChangedError, StoreRefusedError } from '@/core/errors.ts';
import type { AdapterCtx, FreeGame, ListResult } from '@/core/types.ts';

export const ITCH_FREE_URL = 'https://itch.io/games/free';
const ITCH_MATCHES = ['https://itch.io/*', 'https://*.itch.io/*'] as const;
const CHALLENGE_HTML_RE =
  /<title[^>]*>\s*(?:just a moment|performing security verification|attention required!.*cloudflare|verifying you are human|checking your browser)|id=["'](?:challenge-form|challenge-running|cf-challenge-running)["']/i;
const POSITIVE_PRICE_RE =
  /[$€£¥₹]\s*(?:0*[1-9]|\d+[.,]\d*[1-9])|(?:0*[1-9]|\d+[.,]\d*[1-9])\s*(?:USD|EUR|GBP|JPY|INR)\b/i;

export { readItchLoginState } from './session';

function hiddenInHtml(el: HTMLElement | null): boolean {
  for (let node: HTMLElement | null = el; node; node = node.parentNode as HTMLElement | null) {
    if (node.nodeType !== 1) continue;
    if (
      node.hasAttribute('hidden') ||
      node.getAttribute('aria-hidden') === 'true' ||
      node.tagName === 'TEMPLATE'
    )
      return true;
    const style = node.getAttribute('style') ?? '';
    if (/display\s*:\s*none|visibility\s*:\s*(?:hidden|collapse)|opacity\s*:\s*0(?:\s*;|$)/i.test(style))
      return true;
  }
  return false;
}

/** Same check on raw HTML from the background fetch, parsed so text in descriptions cannot spoof auth. */
export function readItchLoginStateHtml(html: string): boolean | null {
  const root = parse(html);
  const panels = root
    .querySelectorAll('#user_panel, .user_panel_widget, .user_menu, .user_wrap')
    .filter((p) => !hiddenInHtml(p));
  if (
    panels.some((panel) =>
      panel
        .querySelectorAll(
          'a[href="/dashboard"], a[href="/logout"], a[href*="/logout"], form[action="/logout"], .user_name, .avatar, img.user_avatar',
        )
        .some((el) => !hiddenInHtml(el)),
    )
  )
    return true;
  if (
    panels.some((panel) =>
      panel
        .querySelectorAll(
          'a[href="/login"], a[href*="itch.io/login"], a[data-label="log_in"], form[action="/login"], .panel_button[href="/login"]',
        )
        .some((el) => !hiddenInHtml(el)),
    )
  )
    return false;
  for (const script of root.querySelectorAll('script')) {
    const code = script.rawText;
    if (/\bI\.current_user\s*=\s*\{/.test(code)) return true;
    if (/\bI\.current_user\s*=\s*null\b/.test(code)) return false;
  }
  return null;
}

/** Parse https://itch.io/games/free. Missing grid => StoreChangedError; empty grid => no games. */
export function parseItchFree(html: string): FreeGame[] {
  const root = parse(html);
  const grid = root.querySelector('.game_grid_widget, .game_cell');
  if (!grid) throw new StoreChangedError('itch.io game grid is missing');

  const games: FreeGame[] = [];
  const seen = new Set<string>();
  for (const cell of root.querySelectorAll('.game_cell')) {
    const id = cell.getAttribute('data-game_id')?.trim() ?? '';
    const titleEl = cell.querySelector('.game_title .title') ?? cell.querySelector('.title');
    const link = cell.querySelector('.game_title a') ?? cell.querySelector('a.game_link') ?? titleEl;
    const href = link?.getAttribute('href');
    const title = titleEl?.textContent.trim();
    if (!href || !title) continue;
    let parsed: URL;
    try {
      parsed = new URL(href, ITCH_FREE_URL);
    } catch {
      continue;
    }
    const url = parsed.href;
    if (!matchesStoreUrl(url, ITCH_MATCHES)) continue;
    const normalizedPath = parsed.pathname.replace(/\/+$/, '');
    const slug = `${parsed.hostname}${normalizedPath}`;
    const key = id || slug;
    if (!key || seen.has(key)) continue;
    const img = cell.querySelector('img');
    const rawImageUrl = img?.getAttribute('data-lazy_src') || img?.getAttribute('src') || undefined;
    const imageUrl = safeHttpsImageUrl(rawImageUrl);
    const description = cell.querySelector('.game_text')?.textContent.trim() || undefined;
    // The free grid also contains demos, ordinary downloads and partial discounts.
    const saleEl = cell.querySelector('.sale_tag');
    const priceEl = cell.querySelector('.price_value');
    const pricePositive =
      priceEl != null && !hiddenInHtml(priceEl) && POSITIVE_PRICE_RE.test(priceEl.textContent);
    const itchGiveaway =
      saleEl != null && !hiddenInHtml(saleEl) && saleEl.textContent.trim() === '-100%' && !pricePositive;
    seen.add(key);
    games.push({
      key,
      platform: 'itch',
      title,
      url,
      ...(imageUrl ? { imageUrl } : {}),
      ...(description ? { description } : {}),
      extra: { slug, itchGiveaway },
    });
  }
  return games;
}

export async function listItch(ctx: AdapterCtx): Promise<ListResult> {
  if (await itchVerificationActive(ctx.now)) throw new StoreRefusedError(ITCH_VERIFY_MESSAGE);
  let res: Response;
  try {
    res = await ctx.fetch(ITCH_FREE_URL, { credentials: 'include' });
  } catch (err) {
    throw new NetworkError(errorMessage(err));
  }
  const challengedHeader = res.headers.get('cf-mitigated') === 'challenge';
  if (res.status === 403 || res.status === 503) {
    const html = await res.text().catch(() => '');
    if (res.status === 403 || challengedHeader || CHALLENGE_HTML_RE.test(html)) {
      await pauseItchRequests(ctx.now);
      throw new StoreRefusedError(ITCH_VERIFY_MESSAGE);
    }
    throw new NetworkError(`HTTP ${res.status} from ${new URL(ITCH_FREE_URL).host}`);
  }
  if (res.status === 401) {
    throw new StoreRefusedError(`HTTP 401 from ${new URL(ITCH_FREE_URL).host}`, 401);
  }
  if (res.status === 404 || res.status === 407 || res.status >= 500) {
    throw new NetworkError(`HTTP ${res.status} from ${new URL(ITCH_FREE_URL).host}`);
  }
  if (!res.ok) {
    throw new StoreChangedError(`Unexpected HTTP ${res.status} from ${new URL(ITCH_FREE_URL).host}`);
  }
  const html = await res.text();
  if (challengedHeader || CHALLENGE_HTML_RE.test(html)) {
    await pauseItchRequests(ctx.now);
    throw new StoreRefusedError(ITCH_VERIFY_MESSAGE);
  }
  return { current: parseItchFree(html), upcoming: [], loginState: readItchLoginStateHtml(html) };
}
