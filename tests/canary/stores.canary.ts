// Live signed-out canary: runs the extension's own parsers against the real stores.
// Stores that block CI (403 / Cloudflare / captcha/HTML login wall) are skipped with a warning, not failed.
import { describe, it, expect } from 'vitest';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { fanaticalCards } from '@/adapters/fanatical';
import { ubisoftOffers } from '@/adapters/ubisoft';
import { giveaways } from '@/adapters/giveaways';
import { parseFab } from '@/adapters/fab';
import { browseUrl, parseDiscounts } from '@/adapters/epic/discounts';
import { parsePromotions } from '@/adapters/epic/list';
import { parseSteamSearch } from '@/adapters/steam/list';
import { parseGogGiveaway } from '@/adapters/gog/giveaway';
import { parseIndieGalaFreebies } from '@/adapters/indiegala/list';
import { extractLunaCsrf } from '@/adapters/primegaming/api';
import { parseItchFree } from '@/adapters/itch/list';
import { StoreChangedError } from '@/core/errors';

const UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

async function fetchText(url: string, init: RequestInit = {}): Promise<{ status: number; text: string; url: string }> {
  const res = await fetch(url, {
    ...init,
    redirect: 'follow',
    signal: AbortSignal.timeout(25_000),
    headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9', ...(init.headers ?? {}) },
  });
  return { status: res.status, text: await res.text(), url: res.url };
}

function isBlocked(status: number, text: string): boolean {
  if (status === 401 || status === 403 || status === 429) return true;
  return /just a moment|cf_challenge|challenge-form|captcha|access denied/i.test(text.slice(0, 4000));
}

describe('live store canary (signed out)', () => {
  it('Ubisoft public free offers exclude automatic claims', async ctx => {
    const res = await fetchText('https://store.ubisoft.com/us/free-games');
    if (isBlocked(res.status, res.text)) return ctx.skip('Ubisoft blocked the public request');
    expect(ubisoftOffers(res.text).every(game => game.extra?.canClaim === false)).toBe(true);
  });

  it('Fanatical reads rendered English cards without opening a claim', async ctx => {
    const executablePath = [process.env.LC_CHROMIUM, '/usr/bin/chromium', chromium.executablePath()]
      .find(path => path && existsSync(path));
    if (!executablePath) return ctx.skip('Fanatical needs a browser to render cards');
    const browser = await chromium.launch({ executablePath, chromiumSandbox: true });
    try {
      const page = await browser.newPage({ locale: 'en-US' });
      const response = await page.goto('https://www.fanatical.com/en/', { waitUntil: 'domcontentloaded', timeout: 25000 });
      if (!response || isBlocked(response.status(), await page.title())) return ctx.skip('Fanatical blocked the public request');
      await page.waitForSelector('.HitCard a[href*="/en/game/"], #challenge-form, #challenge-running', { state: 'attached', timeout: 15000 });
      if (await page.locator('#challenge-form, #challenge-running').count()) return ctx.skip('Fanatical needs human verification');
      const readCards: () => ReturnType<typeof fanaticalCards> = fanaticalCards;
      const cards = await page.evaluate(readCards);
      expect(cards?.some(card => card.title && card.price)).toBe(true);
      expect(giveaways('fanatical', cards!, Date.now()).every(game => game.extra?.canClaim === false)).toBe(true);
    } finally {
      await browser.close();
    }
  });

  it('Fab limited-time assets have a valid license window', async ctx => {
    const res=await fetchText('https://www.fab.com/limited-time-free');
    if (isBlocked(res.status,res.text)) return ctx.skip('Fab blocked the public request');
    expect(parseFab(res.text).current.every(g => g.extra?.fabVerified === true)).toBe(true);
  });
  for (const channel of ['PC','Android','iOS'] as const) it(`Epic ${channel} discount listing parses`, async ctx => {
    const res=await fetchText(browseUrl(channel));
    if (isBlocked(res.status,res.text)) return ctx.skip('Epic blocked the public request');
    expect(parseDiscounts(res.text,channel).every(g=>g.extra?.discounted===true)).toBe(true);
  });
  it('Epic promotions API parses', async (ctx) => {
    const res = await fetchText(
      'https://store-site-backend-static-ipv4.ak.epicgames.com/freeGamesPromotions?locale=en-US&country=US&allowCountries=US',
      { headers: { Accept: 'application/json' } },
    );
    if (isBlocked(res.status, res.text)) return ctx.skip('Store blocked the public request');
    expect(res.status).toBe(200);
    const result = parsePromotions(res.text);
    expect(Array.isArray(result.current)).toBe(true);
    expect(Array.isArray(result.upcoming)).toBe(true);
    for (const game of [...result.current, ...result.upcoming]) {
      expect(game.url.startsWith('https://store.epicgames.com/en-US/')).toBe(true);
    }
  });

  it('Steam free-to-keep search parses', async (ctx) => {
    const res = await fetchText('https://store.steampowered.com/search/?sort_by=Price_ASC&maxprice=free&category1=998&specials=1&ndl=1&cc=us&l=english');
    if (isBlocked(res.status, res.text)) return ctx.skip('Store blocked the public request');
    const games = parseSteamSearch(res.text);
    expect(Array.isArray(games)).toBe(true);
    for (const game of games) {
      expect(game.url.startsWith('https://store.steampowered.com/app/')).toBe(true);
    }
  });

  it('GOG store state parses', async (ctx) => {
    const res = await fetchText('https://www.gog.com/en/');
    if (isBlocked(res.status, res.text)) return ctx.skip('Store blocked the public request');
    // Throws StoreChangedError only when the parser cannot read the page at all.
    const game = parseGogGiveaway(res.text);
    if (game) expect(game.url.startsWith('https://www.gog.com/en/game/')).toBe(true);
  });

  it('IndieGala freebies listing parses', async (ctx) => {
    const res = await fetchText('https://freebies.indiegala.com/');
    if (isBlocked(res.status, res.text)) return ctx.skip('Store blocked the public request');
    const games = parseIndieGalaFreebies(res.text);
    expect(games.length).toBeGreaterThan(0);
  });

  it('Prime Gaming (Luna) claims page exposes the csrf-key', async (ctx) => {
    const res = await fetchText('https://luna.amazon.com/claims/home');
    if (isBlocked(res.status, res.text)) return ctx.skip('Store blocked the public request');
    expect(extractLunaCsrf(res.text)).toBeTruthy();
  });

  it('itch.io free games listing parses', async (ctx) => {
    const res = await fetchText('https://itch.io/games/free');
    if (isBlocked(res.status, res.text)) return ctx.skip('Store blocked the public request');
    const games = parseItchFree(res.text);
    expect(Array.isArray(games)).toBe(true);
  });
});

describe('canary failure mode', () => {
  it('StoreChangedError is a normal Error subclass', () => {
    expect(new StoreChangedError('x')).toBeInstanceOf(Error);
  });
});
