import { parse } from 'node-html-parser';
import { redemptionTarget } from '@/core/storeLinks';
import { LUNA_REGIONAL_HOSTS } from '@/core/accessGroups';
import { getValue, setValue, type RedemptionStore } from '@/core/storage.ts';
import { StoreChangedError, StoreRefusedError, httpGet } from '@/core/errors.ts';
import { hasPermissionForOrigins } from '@/core/runtimeScripts.ts';
import type { AdapterCtx, FreeGame, ListResult } from '@/core/types.ts';

export const LUNA_HOST = 'luna.amazon.com';
export const LUNA_ORIGIN = `https://${LUNA_HOST}`;

/** Extract the hidden csrf-key input value from the Luna claims page HTML. */
export function extractLunaCsrf(html: string): string | null {
  const root = parse(html);
  const input = root.querySelector('input[name="csrf-key"]');
  const value = input?.getAttribute('value')?.trim();
  return value ? value : null;
}

/** Keep the query shape in one place. Trimmed variants can return null eligibility. */
export const LUNA_FREE_GAMES_QUERY = `query GetUserAndFreeGames($pageSize: Int!) {
  currentUser { isSignedIn isAmazonPrime }
  items(collectionType: FREE_GAMES, pageSize: $pageSize) {
    items {
      id
      title
      slug
      assets { externalClaimLink }
      offers {
        offerSelfConnection {
          eligibility { offerState isClaimed canClaim }
        }
      }
    }
  }
}`;

export type LunaState = 'ok' | 'signed-out' | 'no-prime' | 'unknown';

export interface LunaResult {
  state: LunaState;
  games: FreeGame[];
}

/** Detect which store an external claim link belongs to. */
export function detectExternalStore(url: string | undefined | null): RedemptionStore {
  if (!url) return 'other';
  let host = '';
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port) return 'other';
    host = parsed.hostname.toLowerCase();
  } catch {
    return 'other';
  }
  const belongsTo = (domain: string) => host === domain || host.endsWith('.' + domain);
  if (belongsTo('gog.com')) return 'gog';
  if (belongsTo('microsoft.com') || belongsTo('xbox.com')) return 'microsoft';
  if (belongsTo('legacygames.com')) return 'legacyGames';
  if (belongsTo('epicgames.com')) return 'epic';
  if (belongsTo('amazon.com') || belongsTo('a2z.com') || belongsTo('amazon.co.uk') || belongsTo('amazon.de')) return 'amazon';
  return 'other';
}

export function redeemUrlFor(store: RedemptionStore, _code: string): string {
  return redemptionTarget(store) ?? '';
}

interface LunaItem {
  id?: string;
  title?: string;
  slug?: string;
  assets?: { externalClaimLink?: string };
  offers?: { offerSelfConnection?: { eligibility?: { offerState?: string; isClaimed?: unknown; canClaim?: unknown } } };
}

/** Parse the Luna GraphQL response. Unknown eligibility stays unknown, never "unclaimed". */
export function parseLunaResponse(rawText: string): LunaResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new StoreChangedError('Luna response is not JSON');
  }
  const data = (parsed as { data?: { currentUser?: { isSignedIn?: unknown; isAmazonPrime?: unknown }; items?: unknown } })?.data;
  if (!data || typeof data !== 'object') throw new StoreChangedError('Luna response has no data');
  const user = data.currentUser;
  if (!user || typeof user !== 'object') throw new StoreChangedError('Luna response has no currentUser');
  if (user.isSignedIn === false) return { state: 'signed-out', games: [] };
  if (user.isSignedIn !== true) return { state: 'unknown', games: [] };
  if (user.isAmazonPrime === false) return { state: 'no-prime', games: [] };
  if (user.isAmazonPrime !== true) return { state: 'unknown', games: [] };

  const itemsContainer = data.items as { items?: unknown } | unknown[] | null | undefined;
  const rawItems = Array.isArray(itemsContainer)
    ? itemsContainer
    : Array.isArray((itemsContainer as { items?: unknown })?.items)
      ? ((itemsContainer as { items: unknown[] }).items)
      : null;
  if (!rawItems) throw new StoreChangedError('Luna response has no items list');

  const games: FreeGame[] = [];
  for (const raw of rawItems as LunaItem[]) {
    if (!raw || typeof raw.id !== 'string' || typeof raw.title !== 'string') continue;
    const eligibility = raw.offers?.offerSelfConnection?.eligibility;
    const unknownEligibility = typeof eligibility?.isClaimed !== 'boolean' || (eligibility.isClaimed === false && typeof eligibility.canClaim !== 'boolean');
    const claimedInLuna = eligibility?.isClaimed === true;
    const terminalOfferState = typeof eligibility?.offerState === 'string' && /^(?:expired|ended|ineligible|unavailable)$/i.test(eligibility.offerState.trim());
    const externalClaimLink = raw.assets?.externalClaimLink ?? null;
    const externalStore = externalClaimLink ? detectExternalStore(externalClaimLink) : null;
    const slug = raw.slug ?? raw.id;
    const url = `${LUNA_ORIGIN}/claims/${encodeURIComponent(slug)}/dp/${encodeURIComponent(raw.id)}`;
    games.push({
      key: raw.id,
      platform: 'primegaming',
      title: raw.title,
      url,
      extra: {
        itemId: raw.id,
        slug,
        externalStore,
        unknownEligibility,
        claimedInLuna,
        canClaim: eligibility?.canClaim === true && !terminalOfferState,
      },
    });
  }
  return { state: 'ok', games };
}

function originForHost(host: string): string {
  return `https://${host}/*`;
}

export async function listPrime(ctx: AdapterCtx): Promise<ListResult> {
  let host = (await getValue('primeHost')) || LUNA_HOST;
  if (host !== LUNA_HOST && !LUNA_REGIONAL_HOSTS.includes(host)) host = LUNA_HOST;
  if (host !== LUNA_HOST) {
    const granted = await hasPermissionForOrigins([originForHost(host)]);
    if (!granted) host = LUNA_HOST;
  }

  const pageUrl = `https://${host}/claims/home`;
  async function lunaRequest(url: string, init: RequestInit, step: string) {
    try {
      return await httpGet(ctx.fetch, url, init, ctx.now);
    } catch (error) {
      if (error instanceof StoreRefusedError && error.status === 403)
        throw new StoreRefusedError('Luna blocked the ' + step + ' (403). Check offers directly in Luna. This does not confirm a sign-out.', 403);
      throw error;
    }
  }
  const page = await lunaRequest(pageUrl, {
    credentials: 'include',
    headers: { Accept: 'text/html,application/xhtml+xml', 'Accept-Language': 'en-US,en;q=0.9' },
  }, 'claims page');

  // Regional redirect: use the final host, and only if its origin is granted.
  let finalHost = host;
  let finalPath = '';
  try {
    const parsedFinal = new URL(page.url);
    finalHost = parsedFinal.hostname.toLowerCase() || host;
    finalPath = parsedFinal.pathname;
  } catch {
    finalHost = host;
  }
  if (finalHost !== host) {
    if (/^(?:www\.)?amazon\.[a-z]{2,}(?:\.[a-z]{2})?$/.test(finalHost) && /^\/ap\/signin(?:\/|$)/i.test(finalPath)) {
      return { current: [], upcoming: [], loginState: false };
    }
    if (finalHost !== LUNA_HOST && !LUNA_REGIONAL_HOSTS.includes(finalHost)) {
      throw new StoreChangedError(`Luna redirected to an unexpected host ${finalHost}`);
    }
    const granted = await hasPermissionForOrigins([originForHost(finalHost)]);
    await setValue('primeHost', finalHost);
    if (!granted) {
      throw new StoreRefusedError(`Prime redirected to ${finalHost}. Open Luna directly to check offers in your region.`, 403);
    }
    host = finalHost;
  }

  const html = await page.text();
  const csrf = extractLunaCsrf(html);
  if (!csrf) {
    // Signed-out pages can still carry the csrf-key; without it the layout changed or a login wall is shown.
    if (/<form\b[^>]*(?:ap_signin|name=["']signIn["']|action=["'][^"']*\/ap\/signin)/i.test(html)) return { current: [], upcoming: [], loginState: false };
    throw new StoreChangedError('Luna claims page has no csrf-key input');
  }

  const res = await lunaRequest(
    `https://${host}/graphql`,
    {
      method: 'POST',
      redirect: 'error',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'csrf-token': csrf,
        'x-amz-csrf-token': csrf,
      },
      body: JSON.stringify({ query: LUNA_FREE_GAMES_QUERY, variables: { pageSize: 50 } }),
    },
    'offer request',
  );
  const json = await res.text();
  const result = parseLunaResponse(json);
  if (result.state === 'signed-out') return { current: [], upcoming: [], loginState: false };
  if (result.state === 'no-prime') return { current: [], upcoming: [], loginState: true, noPrimeMembership: true };
  if (result.state === 'unknown') {
    throw new StoreChangedError('Luna returned an unexpected membership state');
  }
  return { current: result.games, upcoming: [], loginState: true };
}
