import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Window } from 'happy-dom';
import { fakeBrowser } from 'wxt/testing';
import { browser } from 'wxt/browser';
import { StoreChangedError } from '@/core/errors';
import { listItch, parseItchFree, readItchLoginStateHtml } from '@/adapters/itch/list';
import {
  claimItchPage,
  findItchClaimButton,
  findItchContinueLink,
  hasConfirmedItchGiveawayPrice,
  isItchOwned,
} from '@/adapters/itch/claim.content';
import { itchPage, readItchLoginState } from '@/adapters/itch/session';
import { itchVerificationActive, verificationTitle } from '@/adapters/itch/verification';
import { getValue } from '@/core/storage';
import { ADAPTERS, getAdapter } from '@/core/registry';

beforeEach(() => fakeBrowser.reset());

const FIX = join(process.cwd(), 'tests/fixtures/itch');

function doc(html: string) {
  const win = new Window({ url: 'https://rosesrot.itch.io/killer-chat' });
  win.document.write(html);
  win.document.close();
  return win.document as unknown as Document;
}

describe('itch.io free listing (live fixture)', () => {
  const html = readFileSync(join(FIX, 'free-2026-12-20.html'), 'utf8');
  const games = parseItchFree(html);

  it('parses the game grid', () => {
    expect(games.length).toBeGreaterThan(3);
    const first = games.find((g) => g.title === 'Killer Chat! Original Edition');
    expect(first).toBeTruthy();
    expect(first!.platform).toBe('itch');
    expect(first!.url).toBe('https://rosesrot.itch.io/killer-chat');
    expect(first!.key).toBe('2979281');
    expect(first!.imageUrl).toContain('img.itch.zone');
  });

  it('every game has a unique key, title and https URL', () => {
    const keys = new Set(games.map((g) => g.key));
    expect(keys.size).toBe(games.length);
    for (const g of games) {
      expect(g.title.length).toBeGreaterThan(0);
      expect(g.url.startsWith('https://')).toBe(true);
    }
  });

  it('throws StoreChangedError when the grid is missing', () => {
    expect(() => parseItchFree('<html><body>Changed layout</body></html>')).toThrow(StoreChangedError);
  });

  it('an empty grid means no games', () => {
    expect(parseItchFree('<div class="game_grid_widget"></div>')).toEqual([]);
  });
});

describe('itch.io claim helpers', () => {
  it('finds the download/claim button', () => {
    const page = doc('<html><body><a class="button download_btn" href="#">Download or claim</a></body></html>');
    expect(findItchClaimButton(page)?.textContent?.trim()).toBe('Download or claim');
  });

  it('finds the "No thanks" continue link', () => {
    const page = doc('<html><body><div class="lightbox"><a class="button">No thanks, just take me to the downloads</a></div></body></html>');
    expect(findItchContinueLink(page)).toBeTruthy();
  });

  it('detects an owned game in purchase containers only', () => {
    expect(isItchOwned(doc('<html><body><div class="purchase_banner"><p>You own this game</p></div></body></html>'))).toBe(true);
    expect(isItchOwned(doc('<html><body><p>You own this game</p></body></html>'))).toBe(false);
    expect(isItchOwned(doc('<html><body><div class="devlog_body"><p>You own this game</p></div></body></html>'))).toBe(false);
    expect(isItchOwned(doc('<html><body><div class="buy_row"><p>Name your own price</p></div></body></html>'))).toBe(false);
  });
});

describe('itch.io registration (extensibility proof)', () => {
  it('is listed through the registry only', () => {
    expect(ADAPTERS.map((a) => a.id)).toContain('itch');
    const adapter = getAdapter('itch');
    expect(adapter?.accessGroup).toBe('itch');
    expect(adapter?.claimMode).toBe('tab');
    expect(adapter?.contentMatches[0]).toBe('https://itch.io/*');
  });
});

it('does not activate purchase controls or equate downloads with ownership', async () => {
  expect(findItchClaimButton(doc('<button>Buy now</button><button>Download for $10</button>'))).toBeNull();
  let time = 0;
  const page = doc('<div class="buy_row"><span class="sale_tag">-100%</span><button>Download or claim</button></div><button>No thanks, just take me to the downloads</button>');
  const ctx = {
    game: {
      platform: 'itch' as const,
      key: '2979281',
      title: 'Killer Chat',
      url: page.URL,
      extra: { itchGiveaway: true },
    },
    now: () => time,
    sleep: async (ms: number) => { time += ms; },
    bringToFront: async () => {},
    language: 'en',
  };
  const result = await claimItchPage(ctx, page);
  expect(result.kind).toBe('unconfirmed');
});

it('blocks creator subdomains as account authorities and scopes login parsing', () => {
  const creator = doc('<div class="user_panel_widget"><a href="/dashboard">Dashboard</a><a href="/logout">Logout</a></div>');
  expect(readItchLoginState(creator)).toBeNull();
  expect(itchPage(creator)).toBeNull();
  const mainWin = new Window({ url: 'https://itch.io/games/free' });
  mainWin.document.body.innerHTML = '<div class="user_panel_widget"><a href="/dashboard">Dashboard</a></div><div class="formatted_description"><a data-label="log_in">Log in</a></div>';
  expect(readItchLoginState(mainWin.document as unknown as Document)).toBe(true);
  expect(readItchLoginStateHtml('<head><script>I.current_user = null;</script></head><div class="game_text">I.current_user = {</div>')).toBe(false);
});

it('re-verifies giveaway price, URL, form action, and hidden continue links before claiming', async () => {
  let time = 0;
  const makeCtx = (extra: Record<string, boolean> = { itchGiveaway: true }) => ({
    game: { platform: 'itch' as const, key: '1', title: 'Test', url: 'https://rosesrot.itch.io/killer-chat', extra },
    now: () => time,
    sleep: async (ms: number) => { time += ms; },
    bringToFront: async () => {},
  });

  // Missing game or unconfirmed paid page must never click.
  const paid = doc('<div class="buy_row"><span class="price_value">$5.00</span><span class="sale_tag">-100%</span><button>Claim</button></div>');
  const paidClick = vi.fn();
  paid.querySelector('button')!.onclick = paidClick;
  expect(hasConfirmedItchGiveawayPrice(paid)).toBe(false);
  expect((await claimItchPage(makeCtx(), paid)).kind).toBe('priced');
  expect((await claimItchPage({ now: () => time, sleep: async (ms) => { time += ms; }, bringToFront: async () => {} }, paid)).kind).toBe('priced');
  expect(paidClick).not.toHaveBeenCalled();

  // Cross-origin form action is rejected.
  expect(findItchClaimButton(doc('<form action="https://evil.example/buy"><button>Claim</button></form>'))).toBeNull();
  // Hidden continue link is ignored.
  expect(findItchContinueLink(doc('<a hidden>No thanks, just take me to the downloads</a>'))).toBeNull();
  // Mismatched URL returns not-found without clicking.
  const wrongUrl = doc('<div class="buy_row"><span class="sale_tag">-100%</span><button>Claim</button></div>');
  expect((await claimItchPage({ ...makeCtx(), game: { ...makeCtx().game, url: 'https://rosesrot.itch.io/other' } }, wrongUrl)).kind).toBe('not-found');
});

it('validates listing URLs, image URLs, fallback key normalization, dedupe, and hidden sale tags', () => {
  const html = `<div class="game_grid_widget">
    <div class="game_cell"><div class="game_title"><a class="title" href="https://evil.example/x">Bad</a></div><div class="sale_tag">-100%</div></div>
    <div class="game_cell"><div class="game_title"><a class="title" href="//evil.example/y">Bad2</a></div><div class="sale_tag">-100%</div></div>
    <div class="game_cell"><div class="game_title"><a class="title" href="https://s.itch.io/g?a=1">One</a></div><img src="http://insecure.example/a.png"><div class="sale_tag" hidden>-100%</div></div>
    <div class="game_cell"><div class="game_title"><a class="title" href="https://s.itch.io/g/">Dup</a></div><div class="sale_tag">-100%</div></div>
    <div class="game_cell" data-game_id="99"><div class="game_title"><a class="title" href="https://s.itch.io/p">Priced</a></div><div class="sale_tag">-100%</div><div class="price_value">$2.00</div></div>
  </div>`;
  const games = parseItchFree(html);
  expect(games.map((g) => g.key)).toEqual(['s.itch.io/g', '99']);
  expect(games[0]!.imageUrl).toBeUndefined();
  expect(games[0]!.extra?.itchGiveaway).toBe(false);
  expect(games[1]!.extra?.itchGiveaway).toBe(false);
});

it('pauses on HTTP 503 Cloudflare challenge, recognizes broadened titles, and ignores incognito tabs', async () => {
  expect(verificationTitle.test('Checking your browser before accessing itch.io')).toBe(true);
  await expect(
    listItch({
      now: 1000,
      fetch: async () => new Response('<title>Just a moment...</title>', { status: 503, headers: { 'cf-mitigated': 'challenge' } }),
    }),
  ).rejects.toThrow(/verification/);
  expect(await getValue('itchVerificationUntil')).toBeGreaterThan(1000);

  await fakeBrowser.storage.local.set({ itchVerificationUntil: 0 });
  const query = vi.spyOn(browser.tabs, 'query').mockResolvedValue([
    { id: 7, url: 'https://itch.io/games/free', title: 'Checking your browser...', incognito: true },
  ] as any);
  try {
    expect(await itchVerificationActive(1000)).toBe(false);
  } finally {
    query.mockRestore();
  }
});

it('separates standard itch downloads from fully discounted offers', async () => {
  const {offerUnavailable} = await import('@/core/gameView');
  const games=parseItchFree(['','-50%','-100%'].map((tag,i)=>
    '<div class="game_cell"><div class="game_title"><a class="title" href="https://studio.itch.io/game'+i+'">Game</a></div><div class="sale_tag">'+tag+'</div></div>').join(''));
  expect(games.map(g=>!!offerUnavailable(g,Date.now()))).toEqual([true,true,false]);
  expect(findItchClaimButton(doc('<a class="button">Download Now</a><button>Name your own price</button>'))).toBeNull();
});
