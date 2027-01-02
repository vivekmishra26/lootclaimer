import { browser } from 'wxt/browser';
import { isDefaultContextTab } from '@/core/storeLinks';
import { getValue, setValue } from '@/core/storage';

export const verificationTitle =
  /^(just a moment|performing security verification|attention required!.*cloudflare|verifying you are human|checking your browser)/i;

export async function pauseItchRequests(now: number) {
  await setValue('itchVerificationUntil', now + 15 * 60_000);
}

export async function itchVerificationActive(now: number) {
  if ((await getValue('itchVerificationUntil')) > now) return true;
  const tabs = (await browser.tabs.query({ url: ['https://itch.io/*', 'https://*.itch.io/*'] })).filter(
    isDefaultContextTab,
  );
  return tabs.some((tab) => !tab.discarded && verificationTitle.test(tab.title?.trim() ?? ''));
}
