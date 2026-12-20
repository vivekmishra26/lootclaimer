import type { StoreAdapter } from '@/core/adapter.ts';
import { epicMetadata, epicParsers } from './metadata.ts';

export const epicAdapter: StoreAdapter = {
  ...epicMetadata,
  parsers: epicParsers,
};

export { listEpic, parsePromotions, resolveEpicSlug } from './list.ts';
export { detectEpicPageState, readEpicLoginState } from './pageState.ts';
export { parseOrderTotal, readOrderTotal, toAsciiDigits } from './order.ts';
export { claimEpicPage } from './claim.content.ts';
