import { browser } from 'wxt/browser';
import { SEEN_GAMES_MAX } from './constants.ts';
import { getValue, setValue } from './storage.ts';
import type { FreeGame } from './types.ts';
import { PRODUCT_NAME } from '@/config/brand.ts';

export function gameId(game: Pick<FreeGame, 'platform' | 'key'>): string {
  return `${game.platform}:${game.key}`;
}

/** Keep the seen record capped. Returns the new list. */
export function addSeenGames(seen: string[], games: FreeGame[], max = SEEN_GAMES_MAX): string[] {
  const next = [...seen];
  for (const g of games) {
    const id = gameId(g);
    if (!next.includes(id)) next.push(id);
  }
  return next.length > max ? next.slice(next.length - max) : next;
}

export async function hasNotificationPermission(): Promise<boolean> {
  try {
    return await browser.permissions.contains({ permissions: ['notifications'] });
  } catch {
    return false;
  }
}

export async function requestNotificationPermission(): Promise<boolean> {
  try {
    return await browser.permissions.request({ permissions: ['notifications'] });
  } catch {
    return false;
  }
}

/** Enabling notifications starts silently: current games are marked as seen, nothing is sent. */
export async function seedSeenGames(): Promise<void> {
  const state = await getValue('games');
  const games = Object.values(state).flatMap((entry) => [...(entry?.current ?? []), ...(entry?.upcoming ?? [])]);
  const seen = await getValue('seenGames');
  await setValue('seenGames', addSeenGames(seen, games));
}

export function newGamesMessage(games: FreeGame[]): { title: string; message: string } {
  return {
    title: `${PRODUCT_NAME}: ${games.length} new free game${games.length === 1 ? '' : 's'}`,
    message: games
      .slice(0, 5)
      .map((g) => g.title)
      .join(', '),
  };
}

/** Notify about new games when the user turned notifications on. Always updates the seen record. */
export async function notifyNewGames(
  games: FreeGame[],
  deps: {
    notifyEnabled: boolean;
    hasPermission: () => Promise<boolean>;
    createNotification: (id: string, options: { type: 'basic'; iconUrl: string; title: string; message: string }) => Promise<void> | void;
    now?: () => number;
  },
): Promise<void> {
  const seen = await getValue('seenGames');
  await setValue('seenGames', addSeenGames(seen, games));
  if (games.length === 0 || !deps.notifyEnabled) return;
  if (!(await deps.hasPermission())) return;
  const { title, message } = newGamesMessage(games);
  try {
    await deps.createNotification(`lootclaimer-new-${(deps.now ?? Date.now)()}`, {
      type: 'basic',
      iconUrl: (browser.runtime as { getURL(path: string): string }).getURL('/icon/128.png'),
      title,
      message,
    });
  } catch {
    // Notifications can fail if the OS blocks them; never break a run.
  }
}
