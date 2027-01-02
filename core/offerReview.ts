import type { QueueRecord } from './queueRecovery';
import type { FreeGame } from './types';

export type OfferStop = 'priced' | 'unavailable-region' | 'not-found' | 'store-changed';
export type ReviewCause = OfferStop | 'failed' | 'unconfirmed' | 'cancelled';

export interface OfferReview {
  cause: ReviewCause;
  token: string;
  at: number;
  endDate?: string | null;
}

export const reviewReasons: Record<ReviewCause, string> = {
  priced: 'Couldn’t confirm this offer is free.',
  'unavailable-region': 'This offer is unavailable in your region.',
  'not-found': 'Offer not found. Scan again to refresh the listing.',
  'store-changed': 'The store page changed. Check the offer manually.',
  failed: 'Claim failed. Check your store library before retrying.',
  unconfirmed: 'Claim unconfirmed. Check your store library before retrying.',
  cancelled: 'Claim cancelled. Check your store library before retrying.',
};

export function isOfferStop(kind: string): kind is OfferStop {
  return kind === 'priced' || kind === 'unavailable-region' || kind === 'not-found' || kind === 'store-changed';
}

// Older releases stored only a generic failure and one of these fixed extension messages.
const oldFailures = new Map<string, OfferStop>([
  ['The item is not confirmed free. No paid checkout is allowed.', 'priced'],
  ['This offer is unavailable in your region.', 'unavailable-region'],
  ['This offer could not be found. Scan for current offers.', 'not-found'],
  ['The store page changed. Check the offer manually.', 'store-changed'],
]);

export function reviewFromHistory(entry: QueueRecord['history'][number]): OfferReview | undefined {
  const { job, result, at, detail } = entry;
  if (job.kind !== 'claim' || job.game.extra?.wheel === true) return;
  if (!isOfferStop(result) && result !== 'failed' && result !== 'unconfirmed' && result !== 'cancelled') return;
  const cause = result === 'failed' ? oldFailures.get(detail ?? '') ?? result : result;
  return { cause, at, token: job.queueId ?? String(at), endDate: job.game.endDate };
}

/** Only pre-submission eligibility stops can lapse, and only for a distinct live promotion. */
export function isNewGiveaway(review: OfferReview, game: FreeGame, now: number): boolean {
  if (!['priced', 'unavailable-region', 'not-found'].includes(review.cause)) return false;
  const oldEnd = Date.parse(review.endDate ?? '');
  const start = Date.parse(game.startDate ?? '');
  const end = Date.parse(game.endDate ?? '');
  return review.at < oldEnd && oldEnd <= start && start <= now && now < end;
}

export function offerReview(
  game: FreeGame,
  reviews: Record<string, OfferReview> | undefined,
  now: number,
): OfferReview | undefined {
  const review = reviews?.[game.platform + ':' + game.key];
  return review && !isNewGiveaway(review, game, now) ? review : undefined;
}
