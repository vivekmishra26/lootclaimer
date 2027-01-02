import { expect, it } from 'vitest';
import { claimPrerequisites } from '@/core/prerequisites';
import type { FreeGame } from '@/core/types';
const games: FreeGame[] = ['epic', 'steam'].map(platform => ({ platform: platform as FreeGame['platform'], key: 'x', title: 'Test', url: 'https://example.test' }));
it('explains absent permission before sign-in and treats unknown sign-in honestly', () => {
 expect(claimPrerequisites(games, new Set(), {})).toEqual([{ platform: 'epic', reason: 'access' }, { platform: 'steam', reason: 'unknown' }]);
});
it('never allows acknowledgement to bypass a known signed-out state or permission', () => {
 expect(claimPrerequisites(games, new Set(), { steam: false }, true)).toEqual([{ platform: 'epic', reason: 'access' }, { platform: 'steam', reason: 'signed-out' }]);
});
it('allows unknown sign-in only after explicit acknowledgement and deduplicates stores', () => {
 expect(claimPrerequisites([...games, games[0]!], new Set(['epicStore']), {}, true)).toEqual([]);
 expect(claimPrerequisites(games, new Set(['epicStore']), { epic: true, steam: true })).toEqual([]);
});
