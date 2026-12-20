import { NetworkError } from '@/core/errors.ts';
import type { ClaimOutcome, ContentCtx } from '@/core/types.ts';

export const INDIEGALA_API_ORIGIN = 'https://freebies.indiegala.com';

export type AddToLibraryResult = 'ok' | 'added' | 'login' | 'failed';

/** Map the add-to-library AJAX response. 404 is an outage, not a store change. */
export function mapAddToLibrary(status: number, bodyText: string): AddToLibraryResult {
  if (status === 404) throw new NetworkError('IndieGala returned 404 (outage)');
  if (status === 401 || status === 403) return 'login';
  if (status < 200 || status >= 300) return 'failed';
  try {
    const data = JSON.parse(bodyText) as { status?: unknown };
    if (data?.status === 'ok') return 'ok';
    if (data?.status === 'added') return 'added';
    if (data?.status === 'login') return 'login';
    return 'failed';
  } catch {
    return 'failed';
  }
}

export function addToLibraryUrl(productId: string, slug: string): string {
  return `${INDIEGALA_API_ORIGIN}/developers/ajax/add-to-library/${encodeURIComponent(productId)}/${encodeURIComponent(slug)}/freebies`;
}

export function readIndieGalaLoginState(doc: Document, hostname = doc.location?.hostname ?? ''): boolean | null {
  if (/^freebies\./i.test(hostname)) {
    const box = doc.querySelector('.header-top-user');
    if (box?.querySelector('.header-top-notlogged')) return false;
    if (box && (box.querySelector('.header-top-logged, .logged, .header-top-username') || /\blogged\b/.test(box.className))) return true;
    if (doc.querySelector('.header-top-notlogged')) return false;
    return null;
  }
  // www.indiegala.com: only ".logged" counts.
  return doc.querySelector('.logged') ? true : null;
}

export function readCsrfToken(doc: Document): string {
  const input = doc.querySelector('input[name="csrfmiddlewaretoken"]') as HTMLInputElement | null;
  if (input?.value) return input.value;
  const meta = doc.querySelector('meta[name="csrf-token"]')?.getAttribute('content');
  if (meta) return meta;
  try {
    const match = doc.cookie.match(/csrftoken=([^;]+)/);
    if (match) return decodeURIComponent(match[1]!);
  } catch {
    // ignore
  }
  return '';
}

export async function claimIndieGalaPage(
  ctx: ContentCtx,
  doc: Document = document,
  fetchImpl: typeof fetch = fetch,
  href: string = doc.location?.href ?? '',
): Promise<ClaimOutcome> {
  // Dismiss the adult-check dialog like a normal visitor.
  (doc.querySelector('a.adult-check-confirm') as HTMLElement | null)?.click();

  const slugFromUrl = href.replace(/[?#].*$/, '').replace(/\/+$/, '').split('/').pop() ?? '';
  const productId = typeof ctx.game?.extra?.productId === 'string' ? ctx.game.extra.productId : '';
  const slug = typeof ctx.game?.extra?.slug === 'string' && ctx.game.extra.slug ? ctx.game.extra.slug : slugFromUrl;
  if (!productId || !slug) return { kind: 'failed', note: 'No IndieGala product id was listed for this game' };

  const csrf = readCsrfToken(doc);
  let res: Response;
  try {
    res = await fetchImpl(addToLibraryUrl(productId, slug), {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRFToken': csrf,
        'X-CSRF-Token': csrf,
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({}),
    });
  } catch {
    return { kind: 'failed', note: 'Could not reach IndieGala' };
  }

  let body = '';
  try {
    body = await res.text();
  } catch {
    body = '';
  }

  try {
    const result = mapAddToLibrary(res.status, body);
    if (result === 'ok') return { kind: 'claimed' };
    if (result === 'added') return { kind: 'already-owned' };
    if (result === 'login') return { kind: 'signed-out' };
    return { kind: 'failed', note: `IndieGala refused the claim (HTTP ${res.status})` };
  } catch (err) {
    if (err instanceof NetworkError) return { kind: 'failed', note: err.message };
    return { kind: 'failed', note: 'Unexpected IndieGala response' };
  }
}
