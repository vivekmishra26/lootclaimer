import { beforeEach, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing';
import { recordOwnership, storeReportsOwnership, ownershipLabel } from '@/core/ownership';
import { createDefaults, getState, migrateState } from '@/core/storage';
import { classifyGame, unclaimedCount } from '@/core/gameView';
import { claimGogPage } from '@/adapters/gog/claim.content';
import type { FreeGame, ContentCtx } from '@/core/types';

beforeEach(() => fakeBrowser.reset());
const game: FreeGame = {
  platform: 'steam',
  key: '1',
  title: 'Game',
  url: 'https://store.steampowered.com/app/1/',
};
it('keeps concurrent claims and discoveries exactly once, and never counts rediscovery as new', async () => {
  const other: FreeGame = { ...game, platform: 'epic' };
  await Promise.all([recordOwnership([game, game], 'already-owned'), recordOwnership([other], 'claimed')]);
  await recordOwnership([game, other], 'claimed');
  const state = await getState();
  expect(state.totalClaimed).toBe(1);
  expect(state.library).toHaveLength(2);
  expect(state.activityLog.map((e) => e.message)).toEqual([
    'Game · Already claimed · In library',
    'Game · Claimed · In library',
  ]);
  state.games.steam = { current: [game], upcoming: [], fetchedAt: 10 };
  expect(unclaimedCount(state)).toBe(0);
  expect(classifyGame(game, state, 12, 'upcoming').state).toBe('in-library');
});
it('only uses explicit ownership evidence on the right store, before skip rules', () => {
  const state = createDefaults();
  const owned = { ...game, traits: { mature: true }, extra: { owned: true } };
  state.settings.skipMature = true;
  expect(classifyGame(owned, state, 1).state).toBe('in-library');
  expect(storeReportsOwnership({ ...owned, platform: 'epic' })).toBe(false);
  expect(storeReportsOwnership({ ...game, platform: 'primegaming', extra: { canClaim: false } })).toBe(false);
  expect(storeReportsOwnership({ ...game, platform: 'primegaming', extra: { claimedInLuna: true } })).toBe(
    true,
  );
  expect(ownershipLabel({ external: true, ownership: 'already-owned' })).not.toMatch(/in library/i);
  expect(ownershipLabel({ external: true, ownership: 'already-owned', platform: 'primegaming' })).toBe(
    'Already claimed on Prime · Check redemption',
  );
  expect(ownershipLabel({ external: true, ownership: 'claimed', platform: 'indiegala' })).toBe(
    'Claimed · Check external redemption',
  );
  expect(ownershipLabel({ ownership: undefined })).toBe('Recorded · In library');
  expect(classifyGame({ ...game, key: 'constructor' }, state, 1).state).toBe('claimable');
});
it('repairs partial library indexes during upgrade and preserves opt-in only', () => {
  const item = { ...game, claimedAt: 1 };
  const state = migrateState({
    schemaVersion: 2,
    claimed: { steam: { '2': 2 } },
    library: [item, item],
    settings: { theme: 'dark' },
  });
  expect(state.library.map((g) => g.key)).toEqual(['1', '2']);
  expect(state.claimed.steam).toEqual({ '1': 1, '2': 2 });
  expect(state.settings.autoClaim).toBe(false);
  expect(migrateState({ settings: { autoClaim: true } }).settings.autoClaim).toBe(true);
  expect(migrateState({ settings: { autoClaim: 'false' } }).settings.autoClaim).toBe(false);
});
it('checks GOG ownership without accepting marketing consent', async () => {
  const doc = { location: { href: 'https://www.gog.com/en/' } } as Document;
  const fetcher = vi.fn().mockResolvedValueOnce(new Response('{}'));
  const claim = () => claimGogPage({} as ContentCtx, doc, fetcher);
  expect((await claim()).kind).toBe('store-changed');
  expect(fetcher).toHaveBeenCalledTimes(1);
  fetcher.mockResolvedValueOnce(new Response('{"isClaimed":false}'))
    .mockResolvedValueOnce(new Response('{"isClaimed":true}'));
  expect((await claim()).kind).toBe('needs-user');
  expect((await claim()).kind).toBe('already-owned');
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual(Array(3).fill('https://www.gog.com/giveaway/status'));
});

it('reconciles only positive top-frame evidence from the exact open Fab listing', async () => {
  const { browser } = await import('wxt/browser');
  const { syncFabOwnership } = await import('@/adapters/fab');
  const fab = { ...game, platform:'fab' as const, url:'https://www.fab.com/listings/1', extra:{fabVerified:true} };
  const other = { ...fab, key:'2', url:'https://www.fab.com/listings/2', extra:{fabVerified:true} };
  const query = vi.spyOn(browser.tabs,'query').mockResolvedValue([{id:42,status:'complete',url:fab.url}] as any);
  const probe = vi.spyOn(browser.scripting,'executeScript').mockResolvedValue([{frameId:1,result:true}] as any);
  try {
    const list = {current:[fab,other],upcoming:[],loginState:null};
    await syncFabOwnership(list);
    expect(storeReportsOwnership(fab)).toBe(false);
    probe.mockResolvedValue([{frameId:0,result:true}] as any);
    await syncFabOwnership(list);
    expect(probe).toHaveBeenCalledTimes(2);
    expect(storeReportsOwnership(fab)).toBe(true);
    expect(storeReportsOwnership(other)).toBe(false);
    await recordOwnership(list.current.filter(storeReportsOwnership),'already-owned');
    const state = await getState();
    expect(state.library.map(g=>g.key)).toEqual(['1']);
    expect(state.totalClaimed).toBe(0);
  } finally { query.mockRestore(); probe.mockRestore(); }
});
