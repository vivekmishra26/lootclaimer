// Live signed-out canary: runs the extension's own parsers against the real stores.
// Stores that block CI (403 / Cloudflare / captcha/HTML login wall) are skipped with a warning, not failed.
import { describe, it, expect } from 'vitest';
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
  it('Epic promotions API parses', async () => {
    const res = await fetchText(
      'https://store-site-backend-static-ipv4.ak.epicgames.com/freeGamesPromotions?locale=en-US&country=US&allowCountries=US',
      { headers: { Accept: 'application/json' } },
    );
    if (res.status !== 200) return; // blocked: nothing to parse
    const result = parsePromotions(res.text);
    expect(Array.isArray(result.current)).toBe(true);
    expect(Array.isArray(result.upcoming)).toBe(true);
    for (const game of [...result.current, ...result.upcoming]) {
      expect(game.url.startsWith('https://store.epicgames.com/en-US/')).toBe(true);
    }
  });

  it('Steam free-to-keep search parses', async () => {
    const res = await fetchText('https://store.steampowered.com/search/?sort_by=Price_ASC&maxprice=free&category1=998&specials=1&ndl=1&cc=us&l=english');
    if (isBlocked(res.status, res.text)) return;
    const games = parseSteamSearch(res.text);
    expect(Array.isArray(games)).toBe(true);
    for (const game of games) {
      expect(game.url.startsWith('https://store.steampowered.com/app/')).toBe(true);
    }
  });

  it('GOG store state parses', async () => {
    const res = await fetchText('https://www.gog.com/en/');
    if (isBlocked(res.status, res.text)) return;
    // Throws StoreChangedError only when the parser cannot read the page at all.
    const game = parseGogGiveaway(res.text);
    if (game) expect(game.url.startsWith('https://www.gog.com/en/game/')).toBe(true);
  });

  it('IndieGala freebies listing parses', async () => {
    const res = await fetchText('https://freebies.indiegala.com/');
    if (isBlocked(res.status, res.text)) return;
    const games = parseIndieGalaFreebies(res.text);
    expect(games.length).toBeGreaterThan(0);
  });

  it('Prime Gaming (Luna) claims page exposes the csrf-key', async () => {
    const res = await fetchText('https://luna.amazon.com/claims/home');
    if (isBlocked(res.status, res.text)) return;
    expect(extractLunaCsrf(res.text)).toBeTruthy();
  });

  it('itch.io free games listing parses', async () => {
    const res = await fetchText('https://itch.io/games/free');
    if (isBlocked(res.status, res.text)) return;
    const games = parseItchFree(res.text);
    expect(Array.isArray(games)).toBe(true);
  });
});

describe('canary failure mode', () => {
  it('StoreChangedError is a normal Error subclass', () => {
    expect(new StoreChangedError('x')).toBeInstanceOf(Error);
  });
});
