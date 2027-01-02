import { browser } from 'wxt/browser';
import type { ClaimOutcome, FreeGame, PlatformId } from './types.ts';

export type MessageTarget = 'background' | 'content' | 'popup';

export type MessageAction =
  | 'refreshLoginState'
  | 'queueStatus'
  | 'queueControl'
  | 'queueProbe'
  | 'queueContinue'
  | 'queueResume'
  | 'claimNow'
  | 'retryStore'
  | 'listOnlyNow'
  | 'claimOne'
  | 'getFreeGames'
  | 'claimGames'
  | 'claimListedGame'
  | 'retryClaim'
  | 'claimTabReady'
  | 'skipTabReady'
  | 'ageCheckReady'
  | 'epicBrowseCards'
  | 'claimReport'
  | 'reportHealth'
  | 'reportLoginState'
  | 'reportList'
  | 'redeemCode'
  | 'redeemReport'
  | 'closeTab'
  | 'bringTabToFront'
  | 'syncPermissions'
  | 'checkAllStores'
  | 'cancelCheck'
  | 'claimAll'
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
  attempt?: string;
  platform: PlatformId;
  gameKey: string;
  title?: string;
  outcome: ClaimOutcome;
}

export interface ClaimTabReady {
  url: string;
}

export interface ClaimTabAssignment {
  verificationOnly?: boolean;
  skipOnly?: boolean;
  ageCheckOnly?: boolean;
  attempt?: string;
  game: FreeGame | null;
  /** Set for redeem tabs. */
  redeem?: { code: string; title: string; id: string; store: string };
}

export interface RedeemReport {
  attempt?: string;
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

/** Queue controls must expose transport errors; never fan out an unknown bulk result. */
export async function sendQueueMessage(message: AppMessage): Promise<Record<string, unknown>> {
  const response = await browser.runtime.sendMessage(message);
  if (!response || typeof response !== 'object') throw new Error('No response from LootClaimer. Reload the extension and use Recover.');
  if (response.error) throw new Error(String(response.error));
  return response;
}
