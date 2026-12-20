import { browser } from 'wxt/browser';
import type { AccessGroupId, FreeGame, PlatformId } from './types.ts';
import type { Frequency } from './constants.ts';
import { DEFAULT_SUPPORT_PROMPT, type SupportPromptState } from './supportPrompt.ts';

export const SCHEMA_VERSION = 2;

export type HealthStatus = 'ok' | 'changed' | 'network' | 'refused' | 'auth' | 'unknown';
export type RedemptionStore = 'gog' | 'microsoft' | 'legacyGames' | 'epic' | 'amazon' | 'other';

export interface HealthRecord {
  status: HealthStatus;
  message: string;
  at: number;
}

export interface GameListState {
  current: FreeGame[];
  upcoming: FreeGame[];
  fetchedAt: number | null;
}

export interface PendingRedemption {
  id: string;
  title: string;
  store: RedemptionStore;
  code: string;
  url: string;
  addedAt: number;
  note?: string;
}

export interface LogEntry {
  at: number;
  level: 'info' | 'warn' | 'error';
  platform?: PlatformId;
  message: string;
}

export interface RunState {
  running: boolean;
  startedAt: number | null;
  current: string | null;
  message: string | null;
}

export interface RunSummary {
  at: number;
  ok: number;
  failed: number;
  claimed: number;
  message: string;
}

export interface Settings {
  /** Master switch for automatic runs. Manual "Claim now" still works when off. */
  autoClaim: boolean;
  frequency: Frequency;
  claimHour: number;
  listOnly: boolean;
  notifyNewGames: boolean;
  skipMature: boolean;
  steamReviewThreshold: number | null;
  extras: {
    epicMobile: boolean;
    epicSales: boolean;
    indiegalaWheel: boolean;
    primeTargets: Record<'gog' | 'microsoft' | 'legacyGames' | 'epic' | 'amazon', boolean>;
  };
}

export const DEFAULT_SETTINGS: Settings = {
  autoClaim: true,
  frequency: '6h',
  claimHour: 10,
  listOnly: false,
  notifyNewGames: false,
  skipMature: false,
  steamReviewThreshold: null,
  extras: {
    epicMobile: false,
    epicSales: false,
    indiegalaWheel: false,
    primeTargets: { gog: true, microsoft: true, legacyGames: true, epic: true, amazon: true },
  },
};

export interface StorageSchema {
  schemaVersion: number;
  settings: Settings;
  enabled: Partial<Record<PlatformId, boolean>>;
  games: Partial<Record<PlatformId, GameListState>>;
  claimed: Partial<Record<PlatformId, Record<string, number>>>;
  attempts: Partial<Record<PlatformId, Record<string, number>>>;
  unavailable: Record<string, number>;
  loginState: Partial<Record<PlatformId, boolean | null>>;
  health: Partial<Record<PlatformId, HealthRecord>>;
  pendingRedemptions: PendingRedemption[];
  activityLog: LogEntry[];
  lastRun: RunSummary | null;
  installedAt: number;
  installedVersion: string;
  totalClaimed: number;
  seenGames: string[];
  pendingPermission: { group: AccessGroupId; platform: PlatformId } | null;
  primeHost: string | null;
  runState: RunState;
  lastPrimeFallback: number | null;
  gracePending: boolean;
  welcomeDismissed: boolean;
  supportPrompt: SupportPromptState;
}

export function createDefaults(now = Date.now()): StorageSchema {
  return {
    schemaVersion: SCHEMA_VERSION,
    settings: structuredCloneSafe(DEFAULT_SETTINGS),
    enabled: {},
    games: {},
    claimed: {},
    attempts: {},
    unavailable: {},
    loginState: {},
    health: {},
    pendingRedemptions: [],
    activityLog: [],
    lastRun: null,
    installedAt: now,
    installedVersion: '',
    totalClaimed: 0,
    seenGames: [],
    pendingPermission: null,
    primeHost: null,
    runState: { running: false, startedAt: null, current: null, message: null },
    lastPrimeFallback: null,
    gracePending: false,
    welcomeDismissed: false,
    supportPrompt: structuredCloneSafe(DEFAULT_SUPPORT_PROMPT),
  };
}

function structuredCloneSafe<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export type StorageKey = keyof StorageSchema;

/** Pure migration: fills missing keys and upgrades old shapes. */
export function migrateState(raw: Record<string, unknown>, now = Date.now()): StorageSchema {
  const defaults = createDefaults(now);
  const version = typeof raw.schemaVersion === 'number' ? raw.schemaVersion : 0;
  const merged: Record<string, unknown> = { ...defaults, ...raw };

  // Settings gained nested extras over time; merge them so old partial objects still work.
  const rawSettings = (raw.settings ?? {}) as Partial<Settings>;
  merged.settings = {
    ...defaults.settings,
    ...rawSettings,
    extras: {
      ...defaults.settings.extras,
      ...(rawSettings.extras ?? {}),
      primeTargets: {
        ...defaults.settings.extras.primeTargets,
        ...(rawSettings.extras?.primeTargets ?? {}),
      },
    },
  };

  // v0 -> v1: claimed lists were plain arrays in early builds.
  if (version < 1) {
    const claimed = merged.claimed as Record<string, unknown>;
    if (claimed && typeof claimed === 'object') {
      const fixed: Record<string, Record<string, number>> = {};
      for (const [platform, value] of Object.entries(claimed)) {
        fixed[platform] = Array.isArray(value)
          ? Object.fromEntries(value.filter((k): k is string => typeof k === 'string').map((k) => [k, now]))
          : (value as Record<string, number>);
      }
      merged.claimed = fixed;
    }
  }

  // v1 -> v2: the optional support prompt gained local state. Defaults are merged in.
  merged.supportPrompt = {
    ...DEFAULT_SUPPORT_PROMPT,
    ...((raw.supportPrompt ?? {}) as Partial<SupportPromptState>),
  };

  merged.schemaVersion = SCHEMA_VERSION;
  return merged as unknown as StorageSchema;
}

export async function readAll(): Promise<Record<string, unknown>> {
  return (await browser.storage.local.get(null)) as Record<string, unknown>;
}

export async function getValue<K extends StorageKey>(key: K): Promise<StorageSchema[K]> {
  const result = await browser.storage.local.get(key);
  const value = (result as Record<string, unknown>)[key];
  if (value === undefined) return createDefaults()[key];
  return value as StorageSchema[K];
}

export async function setValue<K extends StorageKey>(key: K, value: StorageSchema[K]): Promise<void> {
  await browser.storage.local.set({ [key]: value });
}

export async function getState(): Promise<StorageSchema> {
  const raw = await readAll();
  return migrateState(raw);
}

/** Runs on startup and on update. Safe to call often. */
export async function runMigrations(now = Date.now()): Promise<StorageSchema> {
  const raw = await readAll();
  const state = migrateState(raw, now);
  const changed = raw.schemaVersion !== SCHEMA_VERSION || Object.keys(state).some((k) => !(k in raw));
  if (changed) {
    await browser.storage.local.set(state as unknown as Record<string, unknown>);
  }
  return state;
}

export async function resetAll(now = Date.now()): Promise<void> {
  await browser.storage.local.clear();
  await browser.storage.local.set(createDefaults(now) as unknown as Record<string, unknown>);
}

/** Subscribe to changes of one key. Returns an unsubscribe function. */
export function onStorageChange<K extends StorageKey>(
  key: K,
  listener: (value: StorageSchema[K]) => void,
): () => void {
  const handler = (changes: Record<string, { newValue?: unknown }>, area: string) => {
    if (area !== 'local') return;
    if (key in changes) listener(changes[key]!.newValue as StorageSchema[K]);
  };
  browser.storage.onChanged.addListener(handler);
  return () => browser.storage.onChanged.removeListener(handler);
}

/** Small helper for serial read-modify-write updates on one key. */
export async function updateValue<K extends StorageKey>(
  key: K,
  updater: (current: StorageSchema[K]) => StorageSchema[K],
): Promise<StorageSchema[K]> {
  const current = await getValue(key);
  const next = updater(current);
  await setValue(key, next);
  return next;
}
