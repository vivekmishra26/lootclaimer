export type PlatformId = 'epic' | 'steam' | 'gog' | 'indiegala' | 'primegaming' | 'itch' | 'fab' | 'fanatical' | 'ubisoft';

export const PLATFORM_IDS: PlatformId[] = ['epic', 'steam', 'gog', 'indiegala', 'primegaming', 'itch', 'fab', 'fanatical', 'ubisoft'];

export type AccessGroupId =
  | 'epicStore'
  | 'gog'
  | 'indieGala'
  | 'primeGaming'
  | 'microsoft'
  | 'legacyGames'
  | 'itch'
  | 'fab'
  | 'fanatical'
  | 'ubisoft'
  | 'steamApi';

export type ClaimMode = 'manual' | 'tab' | 'api' | 'redeem-via-other-store';

export interface GameTraits {
  mature?: boolean;
  aiDisclosure?: boolean | null;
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
  /** Successful list read from an open tab. Membership is not proven. */
  manualOffers?: boolean;
  noPrimeMembership?: boolean;
  warnings?: string[];
  current: FreeGame[];
  upcoming: FreeGame[];
  /** true = signed in, false = signed out, null = unknown. */
  loginState: boolean | null;
}

export type ClaimOutcome =
  | { kind: 'wheel-reward' | 'wheel-skipped' }
  | { kind: 'unconfirmed' }
  | { kind: 'rate-limited'; retryAfter?: string }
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
  openBrowseCards?: (channel: 'PC' | 'Android' | 'iOS') => Promise<string | null>;
  skipSteamAI?: boolean;
  steamReviewThreshold?: number | null;
  extras?: Pick<import('./storage').Settings['extras'], 'epicMobile' | 'epicSales' | 'indiegalaWheel'>;
}

export interface ContentCtx {
  now: () => number;
  attempt?: string;
  rateLimit?: { retryAfter?: string };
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
