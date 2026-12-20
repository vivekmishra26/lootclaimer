import { describe, it, expect } from 'vitest';
import {
  DEFAULT_SUPPORT_PROMPT,
  SUPPORT_PROMPT_COOLDOWN_MS,
  SUPPORT_PROMPT_MIN_CLAIMED,
  shouldShowSupportPrompt,
  type SupportPromptState,
} from '@/core/supportPrompt';

const NOW = Date.parse('2026-12-20T12:00:00Z');
const DAY = 24 * 60 * 60 * 1000;

function check(over: Partial<{ supportEnabled: boolean; totalClaimed: number; prompt: Partial<SupportPromptState>; now: number }>): boolean {
  return shouldShowSupportPrompt({
    supportEnabled: over.supportEnabled ?? true,
    totalClaimed: over.totalClaimed ?? 5,
    prompt: { ...DEFAULT_SUPPORT_PROMPT, ...(over.prompt ?? {}) },
    now: over.now ?? NOW,
  });
}

describe('support prompt rules', () => {
  it('needs 5 claimed games', () => {
    expect(SUPPORT_PROMPT_MIN_CLAIMED).toBe(5);
    expect(check({ totalClaimed: 4 })).toBe(false);
    expect(check({ totalClaimed: 5 })).toBe(true);
    expect(check({ totalClaimed: 50 })).toBe(true);
  });

  it('is hidden when support is disabled', () => {
    expect(check({ supportEnabled: false, totalClaimed: 99 })).toBe(false);
  });

  it('is hidden after permanent dismiss, regardless of claims', () => {
    expect(check({ prompt: { dismissed: true }, totalClaimed: 100 })).toBe(false);
  });

  it('is hidden during the 30-day snooze and returns after it', () => {
    expect(check({ prompt: { snoozedUntil: NOW + 1 } })).toBe(false);
    expect(check({ prompt: { snoozedUntil: NOW + 30 * DAY } })).toBe(false);
    expect(check({ prompt: { snoozedUntil: NOW - 1 } })).toBe(true);
    expect(check({ prompt: { snoozedUntil: NOW } })).toBe(true);
  });

  it('is hidden for 30 days after it was last shown', () => {
    expect(SUPPORT_PROMPT_COOLDOWN_MS).toBe(30 * DAY);
    expect(check({ prompt: { lastShownAt: NOW } })).toBe(false);
    expect(check({ prompt: { lastShownAt: NOW - (30 * DAY - 1) } })).toBe(false);
    expect(check({ prompt: { lastShownAt: NOW - 30 * DAY } })).toBe(true);
    expect(check({ prompt: { lastShownAt: null } })).toBe(true);
  });

  it('works when the prompt record is missing (old storage)', () => {
    expect(
      shouldShowSupportPrompt({ supportEnabled: true, totalClaimed: 5, prompt: null, now: NOW }),
    ).toBe(true);
    expect(
      shouldShowSupportPrompt({ supportEnabled: true, totalClaimed: 4, prompt: undefined, now: NOW }),
    ).toBe(false);
  });
});
