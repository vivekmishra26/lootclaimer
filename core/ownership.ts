import { browser } from 'wxt/browser';
import { isClaimed } from './attempts';
import { upsertLibrary } from './library';
import { log } from './log';
import { getState, type LibraryGame } from './storage';
import type { FreeGame } from './types';

/** Only accept affirmative, store-specific evidence, never a missing claim button. */
export function storeReportsOwnership(game: FreeGame): boolean {
  return (
    (game.platform === 'fab' && game.extra?.fabVerified === true && game.extra?.owned === true) ||
    ((game.platform === 'steam' || game.platform === 'gog') && game.extra?.owned === true) ||
    (game.platform === 'primegaming' && game.extra?.claimedInLuna === true)
  );
}

export function ownershipLabel(item: Pick<LibraryGame, 'ownership' | 'external'> & { platform?: LibraryGame['platform'] }): string {
  const status =
    item.ownership === 'claimed'
      ? 'Claimed'
      : item.ownership === 'already-owned'
        ? 'Already claimed'
        : 'Recorded';
  if (!item.external) return `${status} · In library`;
  return item.platform === 'primegaming'
    ? `${status} on Prime · Check redemption`
    : `${status} · Check external redemption`;
}

// Listing responses can arrive during queue completion. Commit the three
// related fields together and never increment totals on a retry or rediscovery.
let writes = Promise.resolve();
export function recordOwnership(games: FreeGame[], result: 'claimed' | 'already-owned'): Promise<void> {
  if (!games.length) return Promise.resolve();
  const write = writes.then(async () => {
    const state = await getState();
    const { claimed } = state;
    let { library, totalClaimed } = state;
    const added: LibraryGame[] = [];
    for (const game of games) {
      if (isClaimed(claimed, game.platform, game.key)) continue;
      const now = Date.now();
      claimed[game.platform] = { ...claimed[game.platform], [game.key]: now };
      const item: LibraryGame = {
        platform: game.platform,
        key: game.key,
        title: game.title,
        url: game.url,
        claimedAt: now,
        ...(game.imageUrl ? { imageUrl: game.imageUrl } : {}),
        ...(game.platform === 'primegaming' && game.extra?.externalStore ? { external: true } : {}),
        ownership: result,
      };
      library = upsertLibrary(library, item, now);
      if (result === 'claimed') totalClaimed++;
      added.push(item);
    }
    if (!added.length) return;
    await browser.storage.local.set({ claimed, library, totalClaimed });
    for (const item of added) await log('info', `${item.title} · ${ownershipLabel(item)}`, item.platform);
  });
  writes = write.catch(() => {});
  return write;
}
