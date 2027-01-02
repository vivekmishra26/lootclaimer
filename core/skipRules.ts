import type { FreeGame } from './types.ts';

export interface SkipRules {
  mature: boolean;
  skipSteamAI?:boolean;
  skipSteamTags?:string[];
  steamReviewThreshold: number | null;
}

export type SkipDecision = { skip: false } | { skip: true; reason: 'mature' | 'review' | 'tag' | 'disclosed' | 'unchecked' };

/** Decide whether a game is skipped by the user's rules. */
export function checkSkipRules(game: FreeGame, rules: SkipRules): SkipDecision {
  if(game.platform==='steam'){
    if(rules.skipSteamTags?.some(id=>game.traits?.tags?.includes(id))) return {skip:true,reason:'tag'};
    if(rules.skipSteamAI && game.traits?.aiDisclosure!==false) return {skip:true,reason:game.traits?.aiDisclosure?'disclosed':'unchecked'};
  }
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

export function skipReasonLabel(game: FreeGame, reason: 'mature' | 'review' | 'tag' | 'disclosed' | 'unchecked', threshold: number | null): string {
  if(reason==='tag')return 'Skipped by your Steam tag filters';
  if(reason==='disclosed')return 'Skipped because Steam lists an AI disclosure';
  if(reason==='unchecked')return 'AI disclosure unavailable. Check now to retry.';
  if (reason === 'mature') return 'Skipped: mature content';
  return `Skipped: review score below ${threshold ?? 0}%`;
}
