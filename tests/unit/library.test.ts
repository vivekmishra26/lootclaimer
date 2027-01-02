import { describe, it, expect } from 'vitest';
import { libraryPlatforms, sortLibrary, upsertLibrary } from '@/core/library';
import { migrateState, type LibraryGame } from '@/core/storage';

const NOW = Date.parse('2026-12-20T12:00:00Z');

describe('library helpers', () => {
  it('adds a claimed game and puts the newest claim first', () => {
    let list: LibraryGame[] = [];
    list = upsertLibrary(list, { platform: 'epic', key: 'p/one', title: 'One', url: 'https://store.epicgames.com/p/one' }, NOW);
    list = upsertLibrary(list, { platform: 'gog', key: 'g', title: 'G', url: 'https://www.gog.com/game/g' }, NOW + 1000);
    expect(list.map((g) => g.key)).toEqual(['g', 'p/one']);
    expect(libraryPlatforms(list)).toEqual(['gog', 'epic']);
  });

  it('does not duplicate the same game on a second report', () => {
    let list: LibraryGame[] = [];
    list = upsertLibrary(list, { platform: 'steam', key: '123', title: 'Old title', url: 'https://store.steampowered.com/app/123/' }, NOW);
    list = upsertLibrary(list, { platform: 'steam', key: '123', title: 'New title', url: 'https://store.steampowered.com/app/123/' }, NOW + 500);
    expect(list).toHaveLength(1);
    expect(list[0]!.title).toBe('New title');
    expect(list[0]!.claimedAt).toBe(NOW + 500);
  });

  it('sorts a copy by claimedAt without changing the input', () => {
    const input: LibraryGame[] = [
      { platform: 'epic', key: 'a', title: 'A', url: '', claimedAt: 1 },
      { platform: 'gog', key: 'b', title: 'B', url: '', claimedAt: 5 },
    ];
    expect(sortLibrary(input).map((g) => g.key)).toEqual(['b', 'a']);
    expect(input.map((g) => g.key)).toEqual(['a', 'b']);
  });

  it('migrates old claimed maps into library entries using stored game lists', () => {
    const state = migrateState(
      {
        claimed: { epic: { 'p/hades': NOW } },
        games: {
          epic: {
            current: [{ platform: 'epic', key: 'p/hades', title: 'Hades', url: 'https://store.epicgames.com/p/hades' }],
            upcoming: [],
            fetchedAt: NOW,
          },
        },
      },
      NOW + 1,
    );
    expect(state.library).toEqual([
      {
        platform: 'epic',
        key: 'p/hades',
        title: 'Hades',
        url: 'https://store.epicgames.com/p/hades',
        claimedAt: NOW,
      },
    ]);
  });

  it('keeps a saved library array and fills missing claim queue fields', () => {
    const saved: LibraryGame[] = [
      { platform: 'gog', key: 'g1', title: 'G1', url: 'https://www.gog.com/game/g1', claimedAt: 42 },
    ];
    const state = migrateState({ library: saved, claimState: { active: false } }, NOW);
    expect(state.library).toEqual(saved);
    expect(state.claimState).toMatchObject({ active: false, lastTotal: 0, finishedAt: null });
  });
});
