import type { StoreAdapter } from '@/core/adapter.ts';
import { listEpic, parsePromotions, EPIC_STORE_BASE } from './list.ts';
import { BUILTIN_LABELS, isGetLabel, isPaidOrderLabel } from './labels.ts';
import { parseOrderTotal } from './order.ts';
import { detectEpicPageState, readEpicLoginState } from './pageState.ts';

export const epicMetadata: Omit<StoreAdapter, 'parsers'> = {
  id: 'epic',
  displayName: 'Epic Games',
  accessGroup: 'epicStore',
  contentMatches: ['https://store.epicgames.com/*'],
  loginUrl: `${EPIC_STORE_BASE}/`,
  list: listEpic,
  claimMode: 'tab',
  listFallbackUrl: `${EPIC_STORE_BASE}/free-games`,
  claimUrl: (game) => `${game.url}?lang=en-US`,
  loginStateFromDocument: readEpicLoginState,
  extraFlags: [
    { path: 'epicMobile', label: 'Include mobile giveaways' },
    { path: 'epicSales', label: 'Include 100% off sales' },
  ],
};

export const epicParsers = {
  promotions: parsePromotions,
  orderTotal: (text: string) => parseOrderTotal(text),
  isGetLabel: (text: string) => isGetLabel(text, BUILTIN_LABELS),
  isPaidOrderLabel: (text: string) => isPaidOrderLabel(text, BUILTIN_LABELS),
  pageState: (html: string) => {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    return detectEpicPageState(doc, BUILTIN_LABELS).kind;
  },
};
