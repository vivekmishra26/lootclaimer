import { isClaimed, isRegionUnavailable } from './attempts.ts';
import { checkSkipRules, skipReasonLabel } from './skipRules.ts';
import type { StorageSchema } from './storage.ts';
import { PLATFORM_IDS, type FreeGame, type PlatformId } from './types.ts';

export const PLATFORM_LABELS: Record<PlatformId, string> = {
  epic: 'Epic Games',
  steam: 'Steam',
  gog: 'GOG',
  indiegala: 'IndieGala',
  primegaming: 'Prime Gaming',
  itch: 'itch.io',
};

export type GameViewState = 'claimable' | 'upcoming' | 'in-library' | 'skipped-mature' | 'skipped-review' | 'unavailable';

export interface GameView {
  game: FreeGame;
  state: GameViewState;
  /** Amber explanation for skipped games. */
  reason?: string;
  endAt: number | null;
}

export interface PlatformFeed {
  platform: PlatformId;
  current: GameView[];
  upcoming: GameView[];
}

function endTime(game: FreeGame): number | null {
  if (!game.endDate) return null;
  const t = Date.parse(game.endDate);
  return Number.isFinite(t) ? t : null;
}

const SECTION_ORDER: Record<GameViewState, number> = {
  claimable: 0,
  upcoming: 0,
  'skipped-mature': 1,
  'skipped-review': 1,
  unavailable: 2,
  'in-library': 3,
};

export function classifyGame(
  game: FreeGame,
  state: Pick<StorageSchema, 'claimed' | 'unavailable' | 'settings'>,
  now: number,
  section: 'current' | 'upcoming' = 'current',
): GameView {
  const endAt = endTime(game);
  if (section === 'upcoming') return { game, state: 'upcoming', endAt };
  if (isClaimed(state.claimed, game.platform, game.key)) return { game, state: 'in-library', endAt };
  if (isRegionUnavailable(state.unavailable, game.platform, game.key)) {
    return { game, state: 'unavailable', endAt };
  }
  const decision = checkSkipRules(game, {
    mature: state.settings.skipMature,
    steamReviewThreshold: state.settings.steamReviewThreshold,
  });
  if (decision.skip) {
    return {
      game,
      state: decision.reason === 'mature' ? 'skipped-mature' : 'skipped-review',
      reason: skipReasonLabel(game, decision.reason, state.settings.steamReviewThreshold),
      endAt,
    };
  }
  void now;
  return { game, state: 'claimable', endAt };
}

/** Sort by state group (claimed last), stable inside each group. */
export function sortGameViews(views: GameView[]): GameView[] {
  return views
    .map((view, index) => ({ view, index }))
    .sort((a, b) => SECTION_ORDER[a.view.state] - SECTION_ORDER[b.view.state] || a.index - b.index)
    .map((x) => x.view);
}

/** All feeds for the popup. Only stores with at least one game are included. */
export function buildGamesFeed(state: StorageSchema, now = Date.now()): PlatformFeed[] {
  const feeds: PlatformFeed[] = [];
  for (const platform of PLATFORM_IDS) {
    const entry = state.games[platform];
    if (!entry) continue;
    const current = sortGameViews((entry.current ?? []).map((g) => classifyGame(g, state, now, 'current')));
    const upcoming = (entry.upcoming ?? []).map((g) => classifyGame(g, state, now, 'upcoming'));
    if (current.length === 0 && upcoming.length === 0) continue;
    feeds.push({ platform, current, upcoming });
  }
  return feeds;
}

/** Store filter chips: only stores that have listed games. */
export function storesWithGames(state: Pick<StorageSchema, 'games'>): PlatformId[] {
  return PLATFORM_IDS.filter((p) => {
    const entry = state.games[p];
    return Boolean(entry && ((entry.current?.length ?? 0) > 0 || (entry.upcoming?.length ?? 0) > 0));
  });
}

/** Badge count: unclaimed free games that are not skipped. */
export function unclaimedCount(state: StorageSchema, now = Date.now()): number {
  return buildGamesFeed(state, now).reduce(
    (sum, feed) => sum + feed.current.filter((v) => v.state === 'claimable').length,
    0,
  );
}

export function formatEndDate(endAt: number | null, now = Date.now()): string {
  if (endAt == null) return '';
  const diff = endAt - now;
  if (diff <= 0) return 'Ended';
  const hours = Math.round(diff / 3_600_000);
  if (hours < 24) return `Ends in ${hours} h`;
  const days = Math.round(hours / 24);
  return `Ends in ${days} day${days === 1 ? '' : 's'}`;
}
