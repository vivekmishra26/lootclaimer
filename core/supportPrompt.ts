export const SUPPORT_PROMPT_MIN_CLAIMED = 5;
export const SUPPORT_PROMPT_COOLDOWN_MS = 30 * 24 * 60 * 60 * 1000;

export interface SupportPromptState {
  /** A "Maybe later" click hides the prompt until this timestamp. */
  snoozedUntil: number | null;
  /** "Don't show again" hides the prompt forever. */
  dismissed: boolean;
  /** Last time the prompt was displayed. */
  lastShownAt: number | null;
}

export const DEFAULT_SUPPORT_PROMPT: SupportPromptState = {
  snoozedUntil: null,
  dismissed: false,
  lastShownAt: null,
};

export interface SupportPromptInput {
  supportEnabled: boolean;
  totalClaimed: number;
  prompt?: Partial<SupportPromptState> | null;
  now: number;
}

/** Pure visibility rule for the optional support prompt card. */
export function shouldShowSupportPrompt({ supportEnabled, totalClaimed, prompt, now }: SupportPromptInput): boolean {
  if (!supportEnabled) return false;
  if (!Number.isFinite(totalClaimed) || totalClaimed < SUPPORT_PROMPT_MIN_CLAIMED) return false;
  if (prompt?.dismissed) return false;
  if (typeof prompt?.snoozedUntil === 'number' && now < prompt.snoozedUntil) return false;
  if (typeof prompt?.lastShownAt === 'number' && now - prompt.lastShownAt < SUPPORT_PROMPT_COOLDOWN_MS) return false;
  return true;
}
