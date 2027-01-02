import { browser } from 'wxt/browser';
import type { AccessGroupId, FreeGame, PlatformId } from './types.ts';
import type { Frequency } from './constants.ts';
import { DEFAULT_SUPPORT_PROMPT, type SupportPromptState } from './supportPrompt.ts';

export const SCHEMA_VERSION = 5;

export type HealthStatus = 'tab-needed' | 'ok' | 'changed' | 'network' | 'refused' | 'auth' | 'unknown';
export type RedemptionStore = 'steam' | 'gog' | 'microsoft' | 'legacyGames' | 'epic' | 'amazon' | 'other';

export interface HealthRecord {
  manualOffers?: boolean;
  status: HealthStatus;
  message: string;
  at: number;
}

export interface GameListState {
  current: FreeGame[];
  upcoming: FreeGame[];
  fetchedAt: number | null;
}

export interface LibraryGame {
  platform: PlatformId;
  key: string;
  title: string;
  url: string;
  imageUrl?: string;
  claimedAt: number;
  ownership?: 'claimed' | 'already-owned';
  external?: boolean;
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

export type StoreCheckStatus =
  | 'tab-needed'
  | 'ok'
  | 'none'
  | 'signed-out'
  | 'access-needed'
  | 'refused'
  | 'network-error'
  | 'store-changed'
  | 'prime-no-membership';

export interface StoreCheckResult {
  status: StoreCheckStatus;
  /** Number of free games found by this scan. */
  free: number;
  at: number;
  message?: string;
  manualOffers?: boolean;
}

export interface RunState {
  running: boolean;
  startedAt: number | null;
  current: string | null;
  message: string | null;
  /** Progress for a full "Check now" scan. */
  total?: number;
  done?: number;
  results?: Partial<Record<PlatformId, StoreCheckResult>>;
}

export interface RunSummary {
  at: number;
  ok: number;
  failed: number;
  claimed: number;
  message: string;
}

export interface ClaimState {
  showTaskToken?: string;
  reviews?: Record<string, import('./offerReview').OfferReview>;
  paused?: boolean;
  reason?: string | null;
  retryAt?: number;
  phase?: string;
  certificationPending?: boolean;
  skipToken?: string;
  skipInFlight?: boolean;
  skippedCount?: number;
  results?: Array<{ id: string; title: string; result: string; skipped?: boolean; detail?: string }>;

  /** One sequential claim queue is running (one tab at a time). */
  active: boolean;
  /** Title of the game in the current (or next) claim tab. */
  current: string | null;
  /** Store of the game in the current claim tab, or null between tasks. */
  currentPlatform: PlatformId | null;
  /** Games still waiting for their turn in the queue, in order. */
  queued: Array<{ platform: PlatformId; title: string; skipToken?: string }>;
  /** Tasks that are waiting or in progress. */
  pending: number;
  /** Total tasks in this queue. */
  total: number;
  /** Tasks finished. */
  done: number;
  /** Total tasks in the last finished queue run. */
  lastTotal: number;
  /** When the last queue run finished, or null. */
  finishedAt: number | null;
}

export interface Settings {
  hiddenGames?: string[];
  /** Master switch for scheduled claims. Listing remains available. */
  autoClaim: boolean;
  frequency: Frequency;
  claimHour: number;
  listOnly: boolean;
  notifyNewGames: boolean;
  expiryReminder?: boolean;
  skipMature: boolean;
  skipSteamAI?: boolean;
  skipSteamTags?: string[];
  steamReviewThreshold: number | null;
  theme: 'system' | 'light' | 'dark';
  /** Load cover thumbnails from store image hosts. Off = no image requests. */
  showCovers: boolean;
  /** Per-store consent for automatic claiming after a check. */
  storeAutoClaim: Partial<Record<PlatformId, boolean>>;
  extras: {
    epicMobile: boolean;
    epicSales: boolean;
    indiegalaWheel: boolean;
    steamKeys?: boolean;
    primeTargets: Record<'gog' | 'microsoft' | 'legacyGames' | 'epic' | 'amazon', boolean>;
  };
}

export const DEFAULT_SETTINGS: Settings = {
  hiddenGames: [],
  autoClaim: false,
  frequency: '6h',
  claimHour: 10,
  listOnly: false,
  notifyNewGames: false,
  skipMature: false,
  steamReviewThreshold: null,
  theme: 'system',
  showCovers: true,
  storeAutoClaim: { epic: true, steam: true, gog: false, indiegala: true, primegaming: true, itch: true, fab: false, fanatical: false, ubisoft: false },
  extras: {
    epicMobile: false,
    epicSales: false,
    indiegalaWheel: false,
    steamKeys: false,
    primeTargets: { gog: true, microsoft: false, legacyGames: false, epic: false, amazon: false },
  },
};

export interface StorageSchema {
  schemaVersion: number;
  settings: Settings;
  enabled: Partial<Record<PlatformId, boolean>>;
  games: Partial<Record<PlatformId, GameListState>>;
  claimed: Partial<Record<PlatformId, Record<string, number>>>;
  /** Games that were claimed or already in the store library. */
  library: LibraryGame[];
  attempts: Partial<Record<PlatformId, Record<string, number>>>;
  unavailable: Record<string, number>;
  loginState: Partial<Record<PlatformId, boolean | null>>;
  loginConfirmedAt: Partial<Record<PlatformId, number>>;
  itchVerificationUntil: number;
  health: Partial<Record<PlatformId, HealthRecord>>;
  pendingRedemptions: PendingRedemption[];
  activityLog: LogEntry[];
  lastRun: RunSummary | null;
  lastScheduledAt: number | null;
  claimState: ClaimState;
  installedAt: number;
  installedVersion: string;
  totalClaimed: number;
  seenGames: string[];
  pendingPermission: { group: AccessGroupId; platform: PlatformId } | null;
  primeHost: string | null;
  runState: RunState;
  lastCheckAt: number | null;
  lastCheckResults: Partial<Record<PlatformId, StoreCheckResult>>;
  lastCheckSummary: string | null;
  lastPrimeFallback: number | null;
  gracePending: boolean;
  welcomeDismissed: boolean;
  setupStep: number;
  supportPrompt: SupportPromptState;
}

export function createDefaults(now = Date.now()): StorageSchema {
  return {
    schemaVersion: SCHEMA_VERSION,
    settings: structuredCloneSafe(DEFAULT_SETTINGS),
    enabled: {},
    games: {},
    claimed: {},
    library: [],
    attempts: {},
    unavailable: {},
    loginState: {},
    loginConfirmedAt: {},
    itchVerificationUntil: 0,
    health: {},
    pendingRedemptions: [],
    activityLog: [],
    lastRun: null,
    lastScheduledAt: null,
    claimState: { active: false, current: null, currentPlatform: null, queued: [], pending: 0, total: 0, done: 0, lastTotal: 0, finishedAt: null },
    installedAt: now,
    installedVersion: '',
    totalClaimed: 0,
    seenGames: [],
    pendingPermission: null,
    primeHost: null,
    runState: { running: false, startedAt: null, current: null, message: null },
    lastCheckAt: null,
    lastCheckResults: {},
    lastCheckSummary: null,
    lastPrimeFallback: null,
    gracePending: false,
    welcomeDismissed: false,
    setupStep: 0,
    supportPrompt: structuredCloneSafe(DEFAULT_SUPPORT_PROMPT),
  };
}

function structuredCloneSafe<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** Rebuild Library entries from old claimed maps and stored game lists. */
function deriveLibraryFromClaimed(claimed: unknown, games: unknown): LibraryGame[] {
  const out: LibraryGame[] = [];
  if (!claimed || typeof claimed !== 'object') return out;
  const gameLists = (games && typeof games === 'object' ? games : {}) as Partial<
    Record<PlatformId, GameListState>
  >;
  for (const [platform, map] of Object.entries(claimed as Record<string, unknown>)) {
    if (!map || typeof map !== 'object' || Array.isArray(map)) continue;
    const entry = gameLists[platform as PlatformId];
    const listed = [...(entry?.current ?? []), ...(entry?.upcoming ?? [])];
    for (const [key, at] of Object.entries(map as Record<string, unknown>)) {
      if (typeof at !== 'number') continue;
      const game = listed.find((g) => g.key === key);
      out.push({
        platform: platform as PlatformId,
        key,
        title: game?.title ?? key,
        url: game?.url ?? '',
        ...(game?.imageUrl ? { imageUrl: game.imageUrl } : {}),
        claimedAt: at,
      });
    }
  }
  return out.sort((a, b) => b.claimedAt - a.claimedAt);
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
    hiddenGames: Array.isArray(rawSettings.hiddenGames) ? [...new Set(rawSettings.hiddenGames.filter(k => typeof k === 'string'))].slice(-500) : [],
    autoClaim: rawSettings.autoClaim === true,
    frequency: ['hourly', '6h', '12h', 'daily'].includes(rawSettings.frequency ?? '') ? rawSettings.frequency : defaults.settings.frequency,
    claimHour: Number.isInteger(rawSettings.claimHour) && rawSettings.claimHour! >= 0 && rawSettings.claimHour! <= 23
      ? rawSettings.claimHour : defaults.settings.claimHour,
    storeAutoClaim: {
      ...defaults.settings.storeAutoClaim,
      ...(rawSettings.storeAutoClaim ?? {}),
    },
    extras: {
      ...defaults.settings.extras,
      ...(rawSettings.extras ?? {}),
      primeTargets: {
        ...defaults.settings.extras.primeTargets,
        ...(rawSettings.extras?.primeTargets ?? {}),
        // Previously inert defaults must never opt an existing user into new redemption actions.
        ...(version < 4 ? { epic: false, amazon: false } : {}),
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

  // Claim queue state and library gained fields over time; keep old saved shapes valid.
  merged.claimState = {
    ...defaults.claimState,
    ...((raw.claimState ?? {}) as Partial<ClaimState>),
  };
  if (!Array.isArray(raw.library)) {
    merged.library = deriveLibraryFromClaimed(merged.claimed, merged.games);
  } else {
    merged.library = (raw.library as LibraryGame[]).filter(
      (g) => g && typeof g.platform === 'string' && typeof g.key === 'string',
    );
  }

  if (version < 3) {
    // Older versions sometimes saved a claim map without its corresponding
    // card or a card without its map entry. Preserve the first recorded date.
    const claimed = { ...((merged.claimed ?? {}) as StorageSchema['claimed']) };
    const items = new Map<string, LibraryGame>();
    for (const game of [...(merged.library as LibraryGame[]), ...deriveLibraryFromClaimed(claimed, merged.games)]) {
      const id = game.platform + ':' + game.key;
      if (items.has(id) || !Number.isFinite(game.claimedAt) || typeof game.title !== 'string') continue;
      items.set(id, game);
      claimed[game.platform] = { ...claimed[game.platform], [game.key]: game.claimedAt };
    }
    merged.claimed = claimed;
    merged.library = [...items.values()];
  }
  if (version < 5) {
    // Old Prime listing data could include a redemption link with a key in its query.
    const games=merged.games as StorageSchema['games'];
    const prime=games?.primegaming;
    if (prime) {
      const clean=(items:FreeGame[])=> (Array.isArray(items)?items:[]).map(game=>{
        if(!game?.extra?.externalClaimLink)return game;
        const extra={...game.extra};
        delete extra.externalClaimLink;
        return {...game,extra};
      });
      merged.games={...games,primegaming:{...prime,current:clean(prime.current),upcoming:clean(prime.upcoming)}};
    }
  }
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
  if (key === 'settings') return migrateState({ schemaVersion: SCHEMA_VERSION, settings: value }).settings as StorageSchema[K];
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

// Concurrent adapter responses must not overwrite another store's list or health.
const updates = new Map<StorageKey, Promise<unknown>>();
/** Serialize read-modify-write operations per key within this extension context. */
export async function updateValue<K extends StorageKey>(
  key: K,
  updater: (current: StorageSchema[K]) => StorageSchema[K],
): Promise<StorageSchema[K]> {
  const write = (updates.get(key) ?? Promise.resolve()).then(async () => {
    const next = updater(await getValue(key));
    await setValue(key, next);
    return next;
  });
  updates.set(key, write.then(() => {}, () => {}));
  return write;
}
