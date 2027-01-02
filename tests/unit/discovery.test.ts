// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { parseFab, fabLogin } from '@/adapters/fab';
import { matchesBrowseUrl, browseUrl } from '@/adapters/epic/browse';
import { parseDiscounts, withDiscounts } from '@/adapters/epic/discounts';
import { dailyWheel, freeSpin, spinWheel, wheelReward } from '@/adapters/indiegala/wheel';
import { sameTaskPage } from '@/core/queueRecovery';
import { nextEpicRelease } from '@/core/scheduler';
import { migrateState, createDefaults } from '@/core/storage';
import { redeemGroupFor, redemptionTarget } from '@/core/storeLinks';
import { redeemGenericCode } from '@/core/redeemGeneric';
import { filterClaimable } from '@/core/runner';
import { unclaimedCount, classifyGame } from '@/core/gameView';
import type { FreeGame } from '@/core/types';

const now = Date.parse('2026-12-27T01:00:00Z');
const uid = '01234567-0123-4567-8901-012345678901';
const base = {
  price: 6,
  discountedPrice: 0,
  effectiveDiscountPercentage: 100,
  discountStartDate: '2026-12-26',
  discountEndDate: '2026-12-28',
};
function fab(tier = base) {
  const data = {
    '/i/users/me': { isAnonymous: true },
    '/i/blades/free_content_blade': {
      isLimitedFreeContent: true,
      tiles: [
        { listing: { uid, title: 'Example asset', licenses: [{ priceTier: base }, { priceTier: tier }] } },
      ],
    },
  };
  return `<a href="/listings/${uid}"></a><script id="js-json-data-prefetched-data" type="application/json">${JSON.stringify(data)}</script>`;
}
const card = `<section><ul><li><div data-testid="card"><a href="/p/example"></a><span>Base Game</span><span data-testid="card-title">Example</span><span>-100%</span><span>Free</span></div></li></ul></section>`;
const fixture: FreeGame = {
  key: 'p/example',
  platform: 'epic',
  url: 'https://store.epicgames.com/p/example',
  title: 'Example',
};
describe('verified listings', () => {
  it('keeps license selection manual even when every tier is free', async () => {
    const game = parseFab(fab(), now).current[0]!;
    expect(game.key).toBe(uid);
    expect(classifyGame(game, createDefaults(), now).state).toBe('claimable');
    expect(createDefaults().settings.storeAutoClaim.fab).toBe(false);
    const { Window } = await import('happy-dom');
    const fabDoc = new Window({ url: 'https://www.fab.com/limited-time-free' }).document as unknown as Document;
    fabDoc.body.innerHTML = fab();
    expect(fabLogin(fabDoc)).toBe(false);
    document.body.innerHTML = fab();
    expect(fabLogin(document)).toBeNull();
  });
  it.each([
    { discountedPrice: 5 },
    { price: 0 },
    { discountEndDate: '2026-12-25' },
    { discountStartDate: '2026-12-30' },
    { effectiveDiscountPercentage: 90 },
  ])('rejects mixed or invalid tiers %j', (patch) => {
    expect(() => parseFab(fab({ ...base, ...patch }), now)).toThrow();
  });
  it('rejects mismatched landing links and unexpected document shapes', () => {
    expect(() => parseFab(fab().replace('/listings/', '/other/'), now)).toThrow();
    expect(() => parseFab('<script>unsafe()</script>', now)).toThrow();
  });
  it('only accepts a free base game in a result row with a 100% discount', () => {
    expect(parseDiscounts(card, 'Android')).toMatchObject([
      { key: 'p/example', extra: { channel: 'Android' } },
    ]);
    for (const changed of [
      card.replace('Base Game', 'DLC'),
      card.replace('-100%', '-50%'),
      card.replace('Free', 'Buy'),
      card.replace('/p/', '//fake.invalid/p/'),
    ])
      expect(parseDiscounts(changed, 'PC')).toEqual([]);
    expect(
      parseDiscounts('<section>No results found</section><div data-testid="card">Trending</div>', 'iOS'),
    ).toEqual([]);
  });
  it('does not lose weekly offers on partial failure or duplicate device listings', async () => {
    const fetch = vi.fn(async (url: string) =>
      url.includes('Android') ? new Response('', { status: 403 }) : new Response(card),
    );
    const result = await withDiscounts(
      { current: [{ ...fixture }], upcoming: [], loginState: null },
      {
        fetch: fetch as typeof globalThis.fetch,
        now,
        extras: { epicMobile: true, epicSales: true, indiegalaWheel: false },
      },
    );
    expect(result.current).toHaveLength(1);
    expect(result.current[0]?.extra?.channel).toBe('PC · iOS');
    expect(result.warnings).toHaveLength(1);
  });
  it('only reads a matching public Epic tab when the optional request fails', async () => {
    expect(matchesBrowseUrl(browseUrl('Android'), 'Android')).toBe(true);
    expect(matchesBrowseUrl(browseUrl('PC'), 'Android')).toBe(false);
    expect(matchesBrowseUrl(browseUrl('PC').replace('store.epicgames.com', 'other.example'), 'PC')).toBe(
      false,
    );
    const openBrowseCards = vi.fn(async () => card);
    const result = await withDiscounts(
      { current: [], upcoming: [], loginState: null },
      {
        now,
        fetch: async () => new Response('', { status: 403 }),
        openBrowseCards,
        extras: { epicMobile: false, epicSales: true, indiegalaWheel: false },
      },
    );
    expect(openBrowseCards).toHaveBeenCalledWith('PC');
    expect(result.current[0]?.title).toBe('Example');
    expect(result.warnings).toBeUndefined();
  });
  it('makes no secondary request without opt-in', async () => {
    const fetch = vi.fn();
    await withDiscounts({ current: [], upcoming: [], loginState: null }, { now, fetch });
    expect(fetch).not.toHaveBeenCalled();
  });
  it('hides a card from the badge but still schedules it', () => {
    const state = createDefaults();
    state.settings.hiddenGames = ['epic:p/example'];
    state.games.epic = { current: [fixture], upcoming: [], fetchedAt: now };
    expect(unclaimedCount(state, now)).toBe(0);
    expect(filterClaimable('epic', state, [fixture], now).claimable).toEqual([fixture]);
  });
});
describe('schedule, permissions and continuity', () => {
  it('uses the earliest valid upcoming slot with a one-minute publication buffer', () => {
    expect(
      nextEpicRelease(
        [
          { startDate: 'bad' },
          { startDate: '2026-12-20' },
          { startDate: '2026-12-30' },
          { startDate: '2026-12-28' },
        ],
        now,
      ),
    ).toBe(Date.parse('2026-12-28') + 60000);
    expect(nextEpicRelease([], now)).toBeNull();
  });
  it('tolerates only an Epic locale redirect for the same task', () => {
    const start = 'https://store.epicgames.com/en-US/p/example';
    expect(sameTaskPage(start, fixture.url + '?lang=en-US')).toBe(true);
    expect(sameTaskPage(start, fixture.url + '-another')).toBe(false);
    expect(sameTaskPage(start, 'https://other.example/p/example')).toBe(false);
    expect(sameTaskPage('https://www.gog.com/en/redeem', 'https://www.gog.com/redeem')).toBe(false);
  });
  it('does not turn dormant targets on during an upgrade', () => {
    const raw = { settings: { extras: { primeTargets: { epic: true, amazon: true, gog: false } } } };
    expect(migrateState({ ...raw, schemaVersion: 3 }).settings.extras.primeTargets).toMatchObject({
      epic: false,
      amazon: false,
      gog: false,
    });
    expect(migrateState({ ...raw, schemaVersion: 4 }).settings.extras.primeTargets.epic).toBe(true);
    expect(redeemGroupFor('epic')).toBe('epicStore');
    expect(redeemGroupFor('amazon')).toBe('primeGaming');
    expect(redemptionTarget('__proto__')).toBeNull();
  });
});
function clock() {
  let elapsed = 0;
  return {
    now: () => elapsed,
    sleep: async (ms: number) => {
      elapsed += ms;
    },
    bringToFront: async () => {},
  };
}
describe('redemption evidence', () => {
  it.each([
    'type="password" name="code"',
    'name="code" autocomplete="one-time-code"',
    'name="verificationCode"',
    'name="postalCode"',
    'type="text"',
    'name="code" hidden',
  ])('avoids unrelated inputs %s', async (attrs) => {
    document.body.innerHTML = `<form><input ${attrs}><button type="button">Redeem</button></form>`;
    expect((await redeemGenericCode({ doc: document, code: 'TEST', timeoutMs: 1000, ...clock() })).ok).toBe(
      false,
    );
    expect(document.querySelector('input')?.value).toBe('');
  });
  it.each([
    ['Code redeemed successfully', true],
    ['Thank you', false],
    ['Invalid code', false],
    ['Code already redeemed', false],
    ['Success', false],
    ['Code was not redeemed', false],
    ["Code couldn't be redeemed successfully", false],
    ['Failed: code redeemed successfully', false],
  ])('checks new confirmation text %s', async (message, ok) => {
    document.body.innerHTML =
      '<form><input name="redeemCode"><button type="button">Redeem</button></form><div role="status">Added to your library</div>';
    document.querySelector('button')!.onclick = () => {
      document.querySelector('[role=status]')!.textContent = message;
    };
    expect((await redeemGenericCode({ doc: document, code: 'TEST', timeoutMs: 1600, ...clock() })).ok).toBe(
      ok,
    );
  });

  it('PG-09: skips forms with email inputs and rejects post-click URL changes', async () => {
    document.body.innerHTML =
      '<form><input type="email" name="email"><input name="redeemCode"><button type="button">Redeem</button></form>';
    expect((await redeemGenericCode({ doc: document, code: 'TEST', timeoutMs: 1000, ...clock() })).ok).toBe(false);
    expect(document.querySelector<HTMLInputElement>('input[name="redeemCode"]')?.value).toBe('');

    const startUrl = document.URL;
    document.body.innerHTML =
      '<form><input name="redeemCode"><button type="button">Redeem</button></form><div role="status">Pending</div>';
    document.querySelector('button')!.onclick = () => {
      history.pushState({}, '', '/other-route');
      document.querySelector('[role=status]')!.textContent = 'Code redeemed successfully';
    };
    expect((await redeemGenericCode({ doc: document, code: 'TEST', timeoutMs: 1600, ...clock() })).ok).toBe(false);
    history.replaceState({}, '', startUrl);
  });
});
describe('daily wheel', () => {
  const markup =
    '<li class="menu-fortune-wheel"><a>Wheel of Fortune ready!</a></li><section class="popup-time-prize"><div class="fortune-wheel-cont"><div class="fortune-wheel-outer"><button>Spin</button></div><div class="fortune-wheel-bottom">Free spin</div></div></section>';
  it('never spins on a readiness flag alone or paid terms', () => {
    for (const text of ['Spin', 'Free spin after purchase', 'Free spin costs 5 credits', 'Free spin €2']) {
      document.body.innerHTML = markup.replace('Free spin', text);
      expect(freeSpin(document)).toBeNull();
    }
    expect(dailyWheel(now).key).toBe(dailyWheel(now + 60000).key);
  });
  it('saves a confirmed Steam key once and never replays a spin on continue', async () => {
    document.body.innerHTML = markup;
    const clicked = vi.fn(() =>
      document
        .querySelector('section')!
        .insertAdjacentHTML(
          'beforeend',
          '<div class="fortune-wheel-results"><h4><span>You win:</span><span>Steam key ABCDE-12345-QWERT</span></h4></div>',
        ),
    );
    document.querySelector('button')!.onclick = clicked;
    const save = vi.fn(async () => true);
    expect((await spinWheel(clock(), document, save)).kind).toBe('wheel-reward');
    expect(wheelReward(document)?.key).toBe('ABCDE-12345-QWERT');
    expect(save).toHaveBeenCalledTimes(1);
    await spinWheel(clock(), document, save);
    expect(clicked).toHaveBeenCalledTimes(1);
  });
});

it('plans one reminder per deadline and ignores owned, hidden and expired offers', async () => {
  const { expiryPlan } = await import('@/core/expiry');
  const state = createDefaults();
  const hour = 3600000;
  state.enabled.epic = true;
  state.settings.hiddenGames = ['epic:hidden'];
  state.claimed.epic = { owned: now };
  state.games.epic = {
    current: ['owned', 'hidden', 'ended', 'soon', 'later'].map((key) => ({
      ...fixture,
      key,
      title: key,
      endDate: new Date(now + (key === 'ended' ? -hour : key === 'later' ? 9 * hour : hour)).toISOString(),
    })),
    upcoming: [],
    fetchedAt: now,
  };
  const plan = expiryPlan(state, now, []);
  expect(plan.due.map((v) => v.title)).toEqual(['soon']);
  expect(plan.next).toBe(now + 3 * hour);
  expect(expiryPlan(state, now, [plan.due[0]!.id]).due).toEqual([]);

  // FU-11: unstarted Fanatical/Ubisoft offers must not trigger expiry reminders; FU-14: invalid dates rejected.
  state.enabled.fanatical = true;
  state.games.fanatical = {
    current: [
      { platform: 'fanatical', key: 'unstarted', title: 'Unstarted', url: 'https://www.fanatical.com/en/game/unstarted', startDate: new Date(now + hour).toISOString(), endDate: new Date(now + 2 * hour).toISOString() },
      { platform: 'fanatical', key: 'invalid', title: 'Bad date', url: 'https://www.fanatical.com/en/game/invalid', endDate: 'TBD' },
    ],
    upcoming: [],
    fetchedAt: now,
  };
  expect(classifyGame(state.games.fanatical.current[1]!, state, now).reason).toBe('Invalid offer dates');
  expect(expiryPlan(state, now, [plan.due[0]!.id]).due).toEqual([]);

  state.enabled.epic = false;
  state.enabled.fanatical = false;
  expect(expiryPlan(state, now, []).next).toBeUndefined();
});

it('FU-11: syncExpiry appends (+N more) when >4 offers are due and deduplicates expirySeen', async () => {
  const { browser } = await import('wxt/browser');
  const { fakeBrowser } = await import('wxt/testing');
  const { syncExpiry } = await import('@/core/expiry');
  fakeBrowser.reset();
  const realNow = Date.now();
  const hour = 3600000;
  const state = createDefaults(realNow);
  state.settings.notifyNewGames = true;
  state.settings.expiryReminder = true;
  state.enabled.epic = true;
  state.games.epic = {
    current: ['g1', 'g2', 'g3', 'g4', 'g5', 'g6'].map((key) => ({
      ...fixture,
      key,
      title: key.toUpperCase(),
      endDate: new Date(realNow + hour).toISOString(),
    })),
    upcoming: [],
    fetchedAt: realNow,
  };
  await browser.storage.local.set(state as unknown as Record<string, unknown>);
  vi.spyOn(browser.permissions, 'contains').mockImplementation(async () => true as never);
  const create = vi.spyOn(browser.notifications, 'create').mockImplementation(async () => 'id' as never);
  try {
    await syncExpiry();
    expect(create).toHaveBeenCalledTimes(1);
    const msg = (create.mock.calls[0]?.[1] as { message?: string })?.message ?? '';
    expect(msg).toContain('(+2 more)');
    const { expirySeen } = await browser.storage.local.get('expirySeen');
    const seen = expirySeen as string[];
    expect(seen).toHaveLength(6);
    expect(new Set(seen).size).toBe(6);
  } finally {
    create.mockRestore();
  }
});

it('recognizes only the same Steam app or localized GOG game after a redirect', () => {
  const steam = 'https://store.steampowered.com/app/10/';
  expect(sameTaskPage(steam, steam + 'Example/?ref=abc')).toBe(true);
  for (const path of ['app/100/Example/', 'sub/10/', 'agecheck/app/10/', 'app/10/Example/other/']) {
    expect(sameTaskPage(steam, 'https://store.steampowered.com/' + path)).toBe(false);
  }
  const gog = 'https://www.gog.com/en/game/memoria';
  expect(sameTaskPage(gog, 'https://www.gog.com/de/game/memoria/')).toBe(true);
  expect(sameTaskPage(gog, 'https://www.gog.com/de/game/memoria_2')).toBe(false);
  expect(sameTaskPage(gog, 'https://www.gog.com/de/redeem/memoria')).toBe(false);
});
