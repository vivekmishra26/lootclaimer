import type { PendingRedemption, RedemptionStore } from './storage.ts';

export function pendingId(store: RedemptionStore, code: string): string {
  return `${store}:${code.trim().toUpperCase()}`;
}

/** Add a code to the pending list (deduped by store + code). */
export function addPending(list: PendingRedemption[], item: PendingRedemption): PendingRedemption[] {
  if (list.some((p) => p.id === item.id)) {
    return list.map((p) => (p.id === item.id ? { ...p, ...item, addedAt: p.addedAt } : p));
  }
  return [...list, item];
}

export function removePending(list: PendingRedemption[], id: string): PendingRedemption[] {
  return list.filter((p) => p.id !== id);
}

export function buildPending(item: { store: RedemptionStore; code: string; title: string; url: string; note?: string }, now = Date.now()): PendingRedemption {
  return {
    id: pendingId(item.store, item.code),
    store: item.store,
    code: item.code.trim(),
    title: item.title,
    url: item.url,
    addedAt: now,
    ...(item.note ? { note: item.note } : {}),
  };
}

/**
 * Code-never-lost invariant: a code stays pending unless the target store confirmed it.
 * Every non-confirmed outcome writes (or keeps) a pending record.
 */
export function applyRedemptionResult(
  list: PendingRedemption[],
  item: PendingRedemption,
  result: { ok: boolean; note?: string },
): PendingRedemption[] {
  if (result.ok) return removePending(list, item.id);
  return addPending(list, { ...item, ...(result.note ? { note: result.note } : {}) });
}

/**
 * A redeem tab could not run (no host access, unsupported store, list-only):
 * the code is still written to the pending list.
 */
export function keepPendingForManual(
  list: PendingRedemption[],
  item: PendingRedemption,
  note: string,
): PendingRedemption[] {
  return addPending(list, { ...item, note });
}
