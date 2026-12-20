import type { FreeGame } from './types.ts';

export interface SkipRules {
  mature: boolean;
  steamReviewThreshold: number | null;
}

export type SkipDecision = { skip: false } | { skip: true; reason: 'mature' | 'review' };

/** Decide whether a game is skipped by the user's rules. */
export function checkSkipRules(game: FreeGame, rules: SkipRules): SkipDecision {
  if (rules.mature && game.traits?.mature) return { skip: true, reason: 'mature' };
  if (
    game.platform === 'steam' &&
    rules.steamReviewThreshold != null &&
    typeof game.traits?.reviewScore === 'number' &&
    game.traits.reviewScore < rules.steamReviewThreshold
  ) {
    return { skip: true, reason: 'review' };
  }
  return { skip: false };
}

export function skipReasonLabel(game: FreeGame, reason: 'mature' | 'review', threshold: number | null): string {
  if (reason === 'mature') return 'Skipped: mature content';
  return `Skipped: review score below ${threshold ?? 0}%`;
}
