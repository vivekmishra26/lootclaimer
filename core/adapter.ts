import type {
  AccessGroupId,
  AdapterCtx,
  ClaimMode,
  ClaimOutcome,
  ContentCtx,
  FreeGame,
  ListResult,
  PlatformId,
  StoreParserMap,
} from './types.ts';

/**
 * One store = one adapter folder + one registry line.
 * The runner, popup, permissions, scheduler, health and canary all read the registry.
 */
export interface StoreAdapter {
  id: PlatformId;
  displayName: string;
  /** Optional host-permission group. null = install-time host only. */
  accessGroup: AccessGroupId | null;
  /** Content-script match patterns (for documentation and runtime registration). */
  contentMatches: string[];
  loginUrl: string;
  /** Public, session-agnostic listing. Throws StoreChangedError / NetworkError / StoreRefusedError. */
  list(ctx: AdapterCtx): Promise<ListResult>;
  claimMode: ClaimMode;
  /** Page that can list free games from a tab when the background fetch is refused. */
  listFallbackUrl?: string;
  /** Pure parsers shared by runtime and canary; unit-testable offline. */
  parsers: StoreParserMap;
  /** Read login state from the store's page document (content script side). */
  loginStateFromDocument?: (doc: Document) => boolean | null;
  /** Extra settings flags shown under the store in Settings. */
  extraFlags?: Array<{ path: 'epicMobile' | 'epicSales' | 'indiegalaWheel'; label: string }>;
  /** Claim URLs opened in a tab. Default: game.url. */
  claimUrl?: (game: FreeGame) => string;
}

/** Content side contract. Never throws: always returns an outcome. */
export interface StoreClaimScript {
  claimCurrentPage(ctx: ContentCtx): Promise<ClaimOutcome>;
}
