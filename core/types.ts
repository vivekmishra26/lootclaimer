export type PlatformId = 'epic' | 'steam' | 'gog' | 'indiegala' | 'primegaming' | 'itch';

export const PLATFORM_IDS: PlatformId[] = ['epic', 'steam', 'gog', 'indiegala', 'primegaming', 'itch'];

export type AccessGroupId =
  | 'epicStore'
  | 'gog'
  | 'indieGala'
  | 'primeGaming'
  | 'microsoft'
  | 'legacyGames'
  | 'itch'
  | 'steamApi';

export type ClaimMode = 'tab' | 'api' | 'redeem-via-other-store';

export interface GameTraits {
  mature?: boolean;
  reviewScore?: number | null;
  tags?: string[];
}

export interface FreeGame {
  /** Stable key, unique inside one platform, e.g. "p/hades" or "12345". */
  key: string;
  platform: PlatformId;
  title: string;
  url: string;
  imageUrl?: string;
  description?: string;
  /** ISO date string or null. */
  endDate?: string | null;
  startDate?: string | null;
  traits?: GameTraits;
  kind?: 'game' | 'bundle';
  /** Adapter-specific data (for example the Luna offer id). */
  extra?: Record<string, string | number | boolean | null>;
}

export interface ListResult {
  current: FreeGame[];
  upcoming: FreeGame[];
  /** true = signed in, false = signed out, null = unknown. */
  loginState: boolean | null;
}

export type ClaimOutcome =
  | { kind: 'claimed' }
  | { kind: 'already-owned' }
  | { kind: 'signed-out' }
  | { kind: 'needs-user'; reason: 'captcha' | 'gate' | 'security-check' | 'age-check' }
  | { kind: 'unavailable-region' }
  | { kind: 'priced' }
  | { kind: 'not-found' }
  | { kind: 'store-changed'; note: string }
  | { kind: 'failed'; note: string };

export interface AdapterCtx {
  now: number;
  fetch: typeof fetch;
}

export interface ContentCtx {
  now: () => number;
  /** The game the background asked this tab to claim, if any. */
  game?: FreeGame;
  bringToFront: () => Promise<void>;
  /** Wait helper; injected so tests can avoid real timers. */
  sleep: (ms: number) => Promise<void>;
  language?: string;
}

export interface StoreParserMap {
  [name: string]: (input: string) => unknown;
}
