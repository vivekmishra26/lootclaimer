import { offerReview, reviewReasons, type OfferReview } from './offerReview';
import { storeReportsOwnership } from './ownership';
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
  fab: 'Fab',
  fanatical: 'Fanatical',
  ubisoft: 'Ubisoft Connect',
};

export type GameViewState = 'review' | 'inactive' | 'claimable' | 'upcoming' | 'in-library' | 'skipped-mature' | 'skipped-review' | 'unavailable';

export interface GameView {
  game: FreeGame;
  state: GameViewState;
  /** Amber explanation for skipped games. */
  reason?: string;
  review?: OfferReview;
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
  inactive: 2,
  review: 2,
  upcoming: 0,
  'skipped-mature': 1,
  'skipped-review': 1,
  unavailable: 2,
  'in-library': 3,
};

export function offerUnavailable(game: FreeGame, now: number): string | undefined {
  if (game.endDate) {
    const end = endTime(game);
    if (end == null) return 'Invalid offer dates';
    if (end <= now) return 'Offer ended';
  }
  if (game.startDate) {
    const start = Date.parse(game.startDate);
    if (!Number.isFinite(start)) return 'Invalid offer dates';
    if (start > now) return 'Offer has not started';
  }
  if (storeReportsOwnership(game)) return 'Already claimed';
  if (game.platform === 'fanatical') return 'Review the giveaway terms and claim your key on Fanatical.';
  if (game.platform === 'ubisoft') return 'Check the offer in your region and claim on Ubisoft Connect.';
  if (game.platform === 'itch' && game.extra?.itchGiveaway !== true)
    return 'Open on itch.io. A free download may not include a library claim.';
  if (game.platform === 'fab' && game.extra?.fabVerified !== true) return 'Choose a license on Fab and verify the total is zero.';
  if (game.platform === 'gog') return 'Review marketing consent on GOG before adding this giveaway.';
  if (game.platform === 'primegaming' && (game.extra?.canClaim !== true ||
      game.extra.unknownEligibility !== false || game.extra.claimedInLuna !== false)) return 'Check eligibility on the store page';
  if (game.extra?.unknownEligibility === true || game.extra?.canClaim === false) return 'Check eligibility on the store page';
}

export function classifyGame(
  game: FreeGame,
  state: Pick<StorageSchema, 'claimed' | 'unavailable' | 'settings'> & Partial<Pick<StorageSchema, 'claimState'>>,
  now: number,
  section: 'current' | 'upcoming' = 'current',
): GameView {
  const endAt = endTime(game);
  if (isClaimed(state.claimed, game.platform, game.key) || storeReportsOwnership(game)) {
    return { game, state: 'in-library', endAt };
  }
  if (section === 'upcoming') return { game, state: 'upcoming', endAt };
  if (isRegionUnavailable(state.unavailable, game.platform, game.key)) {
    return { game, state: 'unavailable', endAt };
  }
  const decision = checkSkipRules(game, {
    mature: state.settings.skipMature, skipSteamAI:state.settings.skipSteamAI, skipSteamTags:state.settings.skipSteamTags,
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
  const unavailable = offerUnavailable(game, now);
  if (unavailable) return { game, state: 'inactive', reason: unavailable, endAt };
  const review = offerReview(game, state.claimState?.reviews, now);
  if (review) return { game, state: 'review', review, reason: reviewReasons[review.cause], endAt };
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

export function gameKey(game: Pick<FreeGame, 'platform'|'key'>) {
  return game.platform + ':' + game.key;
}
/** Only count visible claimable games on the badge. */
export function unclaimedCount(state: StorageSchema, now = Date.now()): number {
  return buildGamesFeed(state, now).reduce(
    (sum, feed) => sum + feed.current.filter((v) => v.state === 'claimable' && !state.settings.hiddenGames?.includes(gameKey(v.game))).length,
    0,
  );
}
