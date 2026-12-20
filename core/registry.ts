import type { StoreAdapter } from './adapter.ts';
import type { PlatformId } from './types.ts';

/**
 * The ONLY place adapters are listed. Order = display order and run order.
 * Phase 1 has no adapters yet; later phases add one line each.
 */
export const ADAPTERS: StoreAdapter[] = [];

export function getAdapter(id: PlatformId): StoreAdapter | undefined {
  return ADAPTERS.find((a) => a.id === id);
}

export function adapterIds(): PlatformId[] {
  return ADAPTERS.map((a) => a.id);
}
