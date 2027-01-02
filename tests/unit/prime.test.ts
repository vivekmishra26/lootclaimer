import { visibleLunaOffers } from '@/adapters/primegaming/visibleOffers';
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Window } from 'happy-dom';
import { StoreChangedError, StoreRefusedError } from '@/core/errors';
import {
  detectExternalStore,
  extractLunaCsrf,
  listPrime,
  parseLunaResponse,
  redeemUrlFor,
} from '@/adapters/primegaming/api';
import { claimPrimePage, extractCode, findClaimButton, findOfferCard, findDialogCode } from '@/adapters/primegaming/claim.content';
import { readPrimeLoginState } from '@/adapters/primegaming/session';
import {
  addPending,
  applyRedemptionResult,
  buildPending,
  keepPendingForManual,
  removePending,
} from '@/core/pendingRedemptions';

const FIX = join(process.cwd(), 'tests/fixtures/primegaming');

function lunaResponse(user: Record<string, unknown>, items: unknown[]) {
  return JSON.stringify({ data: { currentUser: user, items: { items } } });
}

function docFromHtml(html: string) {
  const win = new Window({ url: 'https://luna.amazon.com/claims/home' });
  win.document.write(html);
  win.document.close();
  return win.document as unknown as Document;
}

describe('Luna csrf extraction', () => {
  it('reads the csrf-key from the live signed-out claims page fixture', () => {
    const html = readFileSync(join(FIX, 'claims-home-2026-12-20.html'), 'utf8');
    const csrf = extractLunaCsrf(html);
    expect(typeof csrf).toBe('string');
    expect(csrf!.length).toBeGreaterThan(20);
  });

  it('handles double quotes and either attribute order', () => {
    expect(extractLunaCsrf('<input type="hidden" name="csrf-key" value="abc123">')).toBe('abc123');
    expect(extractLunaCsrf("<input value='xyz' name='csrf-key'>")).toBe('xyz');
  });

  it('returns null when there is no csrf-key', () => {
    expect(extractLunaCsrf('<html><body>no input</body></html>')).toBe(null);
  });
});

describe('Luna GraphQL response parsing', () => {
  it('signed-out is definitive', () => {
    expect(parseLunaResponse(lunaResponse({ isSignedIn: false, isAmazonPrime: false }, []))).toEqual({ state: 'signed-out', games: [] });
  });

  it('signed in without Prime is definitive', () => {
    expect(parseLunaResponse(lunaResponse({ isSignedIn: true, isAmazonPrime: false }, []))).toEqual({ state: 'no-prime', games: [] });
  });

  it('missing membership fields mean unknown', () => {
    expect(parseLunaResponse(lunaResponse({}, [])).state).toBe('unknown');
    expect(parseLunaResponse(lunaResponse({ isSignedIn: true }, [])).state).toBe('unknown');
  });

  it('throws StoreChangedError on bad JSON or missing sections', () => {
    expect(() => parseLunaResponse('nope')).toThrow(StoreChangedError);
    expect(() => parseLunaResponse('{}')).toThrow(StoreChangedError);
    expect(() => parseLunaResponse(JSON.stringify({ data: { currentUser: { isSignedIn: true, isAmazonPrime: true } } }))).toThrow(StoreChangedError);
  });

  it('maps offers, external links and unknown eligibility', () => {
    const json = lunaResponse({ isSignedIn: true, isAmazonPrime: true }, [
      {
        id: 'item-1',
        title: 'Internal Game',
        slug: 'internal-game',
        assets: {},
        offers: { offerSelfConnection: { eligibility: { offerState: 'CLAIMABLE', isClaimed: false, canClaim: true } } },
      },
      {
        id: 'item-2',
        title: 'GOG Game',
        slug: 'gog-game',
        assets: { externalClaimLink: 'https://www.gog.com/redeem?code=XYZ' },
        offers: { offerSelfConnection: { eligibility: { isClaimed: false, canClaim: true } } },
      },
      {
        id: 'item-3',
        title: 'Unknown Game',
        slug: 'unknown-game',
        assets: {},
        offers: { offerSelfConnection: { eligibility: { offerState: 'UNKNOWN' } } },
      },
    ]);
    const result = parseLunaResponse(json);
    expect(result.state).toBe('ok');
    expect(result.games).toHaveLength(3);
    expect(result.games[0]!.extra?.unknownEligibility).toBe(false);
    expect(result.games[1]!.extra?.externalStore).toBe('gog');
    expect(JSON.stringify(result.games)).not.toContain('code=XYZ');
    // Unknown eligibility never counts as unclaimed.
    expect(result.games[2]!.extra?.unknownEligibility).toBe(true);
  });

  it('accepts items as a plain array too', () => {
    const json = JSON.stringify({ data: { currentUser: { isSignedIn: true, isAmazonPrime: true }, items: [] } });
    expect(parseLunaResponse(json)).toEqual({ state: 'ok', games: [] });
  });
});

describe('external platform detection and redeem URLs', () => {
  it('detects each store from its link', () => {
    expect(detectExternalStore('https://www.gog.com/redeem?code=X')).toBe('gog');
    expect(detectExternalStore('https://account.microsoft.com/billing/redeem')).toBe('microsoft');
    expect(detectExternalStore('https://promo.legacygames.com/x')).toBe('legacyGames');
    expect(detectExternalStore('https://store.epicgames.com/redeem')).toBe('epic');
    expect(detectExternalStore('https://gaming.amazon.com/claim')).toBe('amazon');
    expect(detectExternalStore('https://example.com/x')).toBe('other');
    expect(detectExternalStore(null)).toBe('other');
  });

  it('builds code-free redeem URLs and leaves unsupported stores empty', () => {
    expect(redeemUrlFor('gog', 'AB-CD')).toBe('https://www.gog.com/en/redeem');
    expect(redeemUrlFor('microsoft', 'A B')).toBe('https://account.microsoft.com/billing/redeem');
    expect(redeemUrlFor('epic', 'X')).toBe('https://store.epicgames.com/redeem?lang=en-US');
    expect(redeemUrlFor('other', 'X')).toBe('');
  });
});

describe('Prime claims page helpers', () => {
  it('extracts a code with digits and ignores plain words', () => {
    expect(extractCode('Your code: ABCD-1234-EFGH')).toBe('ABCD-1234-EFGH');
    expect(extractCode('No code here HELLO-WORLD')).toBe(null);
    expect(extractCode('Claim your game')).toBe(null);
  });

  it('finds the offer card and its Get game button', () => {
    const doc = docFromHtml(`
      <div class="offer-card"><h3>Epic Freebie</h3><button>Get game</button></div>
      <div class="offer-card"><h3>Other Game</h3><button>Claimed</button></div>
    `);
    const card = findOfferCard(doc, 'Epic Freebie');
    expect(card).toBeTruthy();
    expect(findClaimButton(card!)?.textContent).toBe('Get game');
    const other = findOfferCard(doc, 'Other Game');
    expect(findClaimButton(other!)).toBe(null);
  });

  it('reads a code from a visible dialog', () => {
    const doc = docFromHtml('<div role="dialog"><p>Redeem on GOG</p><code>WXYZ-9876-ABCD</code></div>');
    expect(findDialogCode(doc)).toBe('WXYZ-9876-ABCD');
  });
});

describe('pending redemptions code-never-lost invariant', () => {
  const base = buildPending({ store: 'gog', code: 'ABCD-1234-EFGH', title: 'Some Game', url: 'https://www.gog.com/en/redeem?code=ABCD-1234-EFGH' }, 1000);

  it('adds a pending record with a stable id and dedupes', () => {
    const once = addPending([], base);
    expect(once).toHaveLength(1);
    expect(once[0]!.id).toBe(base.id);
    expect(once[0]!.id).not.toContain(base.code);
    expect(addPending(once, { ...base, title: 'Renamed' })).toHaveLength(1);
  });

  it('keeps the code on every non-confirmed outcome', () => {
    for (const result of [
      { ok: false },
      { ok: false, note: 'timeout' },
      { ok: false, note: 'GOG rejected the code' },
      { ok: false, note: 'page changed' },
    ]) {
      const next = applyRedemptionResult([], base, result);
      expect(next).toHaveLength(1);
      expect(next[0]!.code).toBe('ABCD-1234-EFGH');
    }
  });

  it('removes the record only when the target store confirmed the code', () => {
    const next = applyRedemptionResult([base], base, { ok: true });
    expect(next).toEqual([]);
  });

  it('keeps the code when the redeem tab cannot run', () => {
    const next = keepPendingForManual([], base, 'No access to gog.com');
    expect(next).toHaveLength(1);
    expect(next[0]!.note).toBe('No access to gog.com');
  });

  it('dismiss removes only the chosen record', () => {
    const other = buildPending({ store: 'microsoft', code: '1111-2222', title: 'Other', url: 'https://x' }, 2000);
    const list = addPending(addPending([], base), other);
    expect(removePending(list, base.id)).toEqual([other]);
  });
});

it('requires a real HTTPS store domain and an unambiguous claim action', () => {
  for (const link of ['https://notgog.com/', 'http://www.gog.com/', 'https://fakeamazon.com/', 'https://gog.com.other.test/']) {
    expect(detectExternalStore(link)).toBe('other');
  }
  expect(findClaimButton(docFromHtml('<div><button>Get game for $10</button></div>').body)).toBeNull();
});

it.each([false, true])('explains a Luna refusal at the correct step (page loaded: %s)', async loaded => {
  const {listPrime} = await import('@/adapters/primegaming/api');
  let requests = 0;
  await expect(listPrime({now:Date.now(), fetch: async () => {
    requests++;
    return loaded && requests === 1 ? new Response('<input name="csrf-key" value="fixture">') : new Response('',{status:403});
  }})).rejects.toThrow(loaded ? 'offer request (403)' : 'claims page (403)');
  expect(requests).toBe(loaded ? 2 : 1);
});

it('keeps only unique Luna game links and strips tracking parameters', () => {
  const key = 'amzn1.pg.item.08bfb8e1-91bb-468e-a10b-9604a8956d7b';
  const url = 'https://luna.amazon.com/claims/example-gog/dp/' + key;
  const card = (link: string) => `<div class="item-card-details"><h3>Example</h3>
    <div class="item-card__claim-button"><a href="${link}">Claim game</a></div></div>`;
  const doc = docFromHtml(card(url.replace('luna.amazon.com', 'example.com')) + card(url + '?tag=x#hash') + card(url));
  expect(visibleLunaOffers(doc)).toEqual([{ title: 'Example', key, url }]);
  doc.body.innerHTML = card(url.replace('luna.amazon.com', 'example.com'));
  expect(visibleLunaOffers(doc)).toEqual([]);
});

it('asks for Claim Games when Luna refuses the API and only My Collection is open', async () => {
  const { primeGamingAdapter } = await import('@/adapters/primegaming');
  const { StoreTabNeededError } = await import('@/core/errors');
  await expect(primeGamingAdapter.list({now: Date.now(), fetch: async () => new Response('', {status:403})}))
    .rejects.toThrow(StoreTabNeededError);
});

it('preserves regional redirect messages instead of swallowing them as StoreTabNeededError', async () => {
  const { primeGamingAdapter } = await import('@/adapters/primegaming');
  const redirected = new Response('', { status: 200 });
  Object.defineProperty(redirected, 'url', { value: 'https://luna.amazon.de/claims/home' });
  await expect(primeGamingAdapter.list({ now: Date.now(), fetch: async () => redirected }))
    .rejects.toThrow(/Prime redirected to luna\.amazon\.de/);
  await expect(primeGamingAdapter.list({ now: Date.now(), fetch: async () => redirected }))
    .rejects.toThrow(StoreRefusedError);
});

it('treats redirect to Amazon /ap/signin as signed out and ignores CSRF decoys in comments/scripts', async () => {
  expect(extractLunaCsrf('<!-- <input name="csrf-key" value="comment-fake"> --><script>const x = "<input name=\\"csrf-key\\" value=\\"script-fake\\">";</script><input type="hidden" name="csrf-key" value="real-token">')).toBe('real-token');
  const signin = new Response('', { status: 200 });
  Object.defineProperty(signin, 'url', { value: 'https://www.amazon.com/ap/signin?openid.ns=http' });
  expect(await listPrime({ now: Date.now(), fetch: async () => signin })).toEqual({ current: [], upcoming: [], loginState: false });
});

it('marks terminal offerState values non-claimable', () => {
  const json = lunaResponse({ isSignedIn: true, isAmazonPrime: true }, [
    {
      id: 'item-exp',
      title: 'Expired Offer',
      slug: 'expired-offer',
      assets: {},
      offers: { offerSelfConnection: { eligibility: { offerState: 'EXPIRED', isClaimed: false, canClaim: true } } },
    },
  ]);
  expect(parseLunaResponse(json).games[0]?.extra?.canClaim).toBe(false);
});

it('filters hidden cards using computed styles and collapses whitespace in visibleLunaOffers', () => {
  const key = 'amzn1.pg.item.08bfb8e1-91bb-468e-a10b-9604a8956d7b';
  const url = 'https://luna.amazon.com/claims/example-gog/dp/' + key;
  const doc = docFromHtml(`
    <div class="item-card-details" style="display:none"><h3>Hidden Display</h3><div class="item-card__claim-button"><a href="${url}">Claim game</a></div></div>
    <div class="item-card-details" style="visibility:hidden"><h3>Hidden Visibility</h3><div class="item-card__claim-button"><a href="${url}">Claim game</a></div></div>
    <div class="item-card-details" style="opacity:0"><h3>Hidden Opacity</h3><div class="item-card__claim-button"><a href="${url}">Claim game</a></div></div>
    <div class="item-card-details"><h3>  Example   Title  </h3><div class="item-card__claim-button"><a href="${url}">Claim game</a></div></div>
  `);
  expect(visibleLunaOffers(doc)).toEqual([{ title: 'Example Title', key, url }]);
});

it('tightens findDialogCode and saves dedicated codes even when externalStore is null', async () => {
  expect(extractCode('ORDER-12345')).toBe(null);
  expect(extractCode('WIN10-2026')).toBe(null);
  expect(extractCode('ITEM-1234')).toBe(null);
  const doc = docFromHtml(`
    <div role="dialog"><h3>Other Game</h3><code>1111-2222-3333</code></div>
    <div role="dialog"><h3>Target Game</h3><p>Support ref ORDER-12345</p><input readonly value="ABCDEFGH12345678" /></div>
  `);
  expect(findDialogCode(doc, 'Target Game')).toBe('ABCDEFGH12345678');

  const lettersDoc = docFromHtml('<div role="dialog"><h3>Target Game</h3><code>ABCD-EFGH-IJKL</code></div>');
  expect(findDialogCode(lettersDoc, 'Target Game')).toBe('ABCD-EFGH-IJKL');

  const { browser } = await import('wxt/browser');
  const send = vi.spyOn(browser.runtime, 'sendMessage').mockResolvedValue({ ok: true } as any);
  try {
    const claimDoc = docFromHtml('<div class="card"><div><h3>Target Game</h3><button aria-label="Share">Share</button></div><button>Get game</button></div>');
    const card = findOfferCard(claimDoc, 'Target Game');
    expect(card).toBeTruthy();
    expect(findClaimButton(card!)?.textContent).toBe('Get game');
    claimDoc.querySelectorAll('button')[1]!.addEventListener('click', () => {
      claimDoc.body.insertAdjacentHTML('beforeend', '<div role="dialog"><h3>Target Game</h3><code>ABCD-EFGH-IJKL</code></div>');
    });
    const outcome = await claimPrimePage({
      now: () => 0,
      sleep: async () => {},
      bringToFront: async () => {},
      attempt: 'a1',
      game: { key: 'k1', platform: 'primegaming', title: 'Target Game', url: 'https://luna.amazon.com/claims/target/dp/k1', extra: { canClaim: true, unknownEligibility: false, claimedInLuna: false, externalStore: null } },
    }, claimDoc);
    expect(outcome).toEqual({ kind: 'claimed' });
    expect(send).toHaveBeenCalledWith(expect.objectContaining({
      action: 'redeemCode',
      data: expect.objectContaining({ store: 'other', code: 'ABCD-EFGH-IJKL' }),
    }));
  } finally {
    send.mockRestore();
  }
});

it('always enforces Luna origin and visibility in readPrimeLoginState even with explicit doc', () => {
  const foreign = new Window({ url: 'https://www.amazon.com/' });
  foreign.document.write('<button data-testid="account-menu">Account</button>');
  expect(readPrimeLoginState(foreign.document as unknown as Document)).toBeNull();

  const luna = new Window({ url: 'https://luna.amazon.com/claims/home' });
  luna.document.write('<div inert><button data-testid="account-menu">Account</button></div><div style="opacity:0"><a href="/signout">Sign out</a></div>');
  expect(readPrimeLoginState(luna.document as unknown as Document)).toBeNull();
});

it('filters incognito and non-default container tabs in openLunaOffers', async () => {
  const { browser } = await import('wxt/browser');
  const { openLunaOffers } = await import('@/adapters/primegaming/visibleOffers');
  const query = vi.spyOn(browser.tabs, 'query').mockResolvedValue([
    { id: 1, status: 'complete', incognito: true },
    { id: 2, status: 'complete', cookieStoreId: 'firefox-container-1' },
    { id: 3, status: 'complete', cookieStoreId: 'firefox-default' },
  ] as any);
  const exec = vi.spyOn(browser.scripting, 'executeScript').mockResolvedValue([
    { frameId: 0, result: [{ title: 'Game', key: 'amzn1.pg.item.08bfb8e1-91bb-468e-a10b-9604a8956d7b', url: 'https://luna.amazon.com/claims/game/dp/amzn1.pg.item.08bfb8e1-91bb-468e-a10b-9604a8956d7b' }] },
  ] as any);
  try {
    const res = await openLunaOffers();
    expect(res?.manualOffers).toBe(true);
    expect(exec).toHaveBeenCalledTimes(1);
    expect(exec).toHaveBeenCalledWith(expect.objectContaining({ target: { tabId: 3, frameIds: [0] } }));
  } finally {
    query.mockRestore();
    exec.mockRestore();
  }
});
