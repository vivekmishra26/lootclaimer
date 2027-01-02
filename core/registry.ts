import { fanaticalAdapter } from '@/adapters/fanatical';
import { ubisoftAdapter } from '@/adapters/ubisoft';
import { fabAdapter } from '@/adapters/fab';
import type { StoreAdapter } from './adapter.ts';
import type { PlatformId } from './types.ts';
import { epicAdapter } from '@/adapters/epic/index.ts';
import { steamAdapter } from '@/adapters/steam/index.ts';
import { gogAdapter } from '@/adapters/gog/index.ts';
import { indieGalaAdapter } from '@/adapters/indiegala/index.ts';
import { primeGamingAdapter } from '@/adapters/primegaming/index.ts';
import { itchAdapter } from '@/adapters/itch/index.ts';

/**
 * The ONLY place adapters are listed. Order = display order and run order.
 * Adding a store = one adapter folder + one line here.
 */
export const ADAPTERS: StoreAdapter[] = [epicAdapter, steamAdapter, gogAdapter, indieGalaAdapter, primeGamingAdapter, itchAdapter, fabAdapter, fanaticalAdapter, ubisoftAdapter];

export function getAdapter(id: PlatformId): StoreAdapter | undefined {
  return ADAPTERS.find((a) => a.id === id);
}

export function adapterIds(): PlatformId[] {
  return ADAPTERS.map((a) => a.id);
}
