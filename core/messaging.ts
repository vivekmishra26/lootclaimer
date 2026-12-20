import { browser } from 'wxt/browser';
import type { ClaimOutcome, FreeGame, PlatformId } from './types.ts';

export type MessageTarget = 'background' | 'content' | 'popup';

export type MessageAction =
  | 'claimNow'
  | 'retryStore'
  | 'listOnlyNow'
  | 'claimOne'
  | 'getFreeGames'
  | 'claimGames'
  | 'claimListedGame'
  | 'retryClaim'
  | 'claimTabReady'
  | 'claimReport'
  | 'reportHealth'
  | 'reportLoginState'
  | 'reportList'
  | 'redeemCode'
  | 'redeemReport'
  | 'closeTab'
  | 'bringTabToFront'
  | 'syncPermissions'
  | 'saveSettings'
  | 'getState'
  | 'dismissPending'
  | 'retryPending'
  | 'completePendingPermission';

export interface AppMessage<T = unknown> {
  target: MessageTarget;
  action: MessageAction;
  data?: T;
}

export interface ClaimReport {
  platform: PlatformId;
  gameKey: string;
  title?: string;
  outcome: ClaimOutcome;
}

export interface ClaimTabReady {
  url: string;
}

export interface ClaimTabAssignment {
  game: FreeGame | null;
  /** Set for redeem tabs. */
  redeem?: { code: string; title: string; id: string; store: string };
}

export interface RedeemReport {
  id: string;
  ok: boolean;
  note?: string;
}

export function sendMessage<T = unknown>(message: AppMessage<T>): Promise<unknown> {
  return browser.runtime.sendMessage(message).catch(() => undefined);
}

/** Send to one tab; resolves to undefined when no content script answered. */
export async function sendToTab<T = unknown, R = unknown>(
  tabId: number,
  message: AppMessage<T>,
): Promise<R | undefined> {
  try {
    return (await browser.tabs.sendMessage(tabId, message)) as R;
  } catch {
    return undefined;
  }
}

export function isAppMessage(value: unknown): value is AppMessage {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as AppMessage).target === 'string' &&
    typeof (value as AppMessage).action === 'string'
  );
}
