import type { StoreAdapter } from './adapter.ts';
import type { PlatformId } from './types.ts';
import { epicAdapter } from '@/adapters/epic/index.ts';

/**
 * The ONLY place adapters are listed. Order = display order and run order.
 * Adding a store = one adapter folder + one line here.
 */
export const ADAPTERS: StoreAdapter[] = [epicAdapter];

export function getAdapter(id: PlatformId): StoreAdapter | undefined {
  return ADAPTERS.find((a) => a.id === id);
}

export function adapterIds(): PlatformId[] {
  return ADAPTERS.map((a) => a.id);
}
