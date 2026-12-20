import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Window } from 'happy-dom';
import { StoreChangedError } from '@/core/errors';
import {
  detectExternalStore,
  extractLunaCsrf,
  parseLunaResponse,
  redeemUrlFor,
} from '@/adapters/primegaming/api';
import { extractCode, findClaimButton, findOfferCard, findDialogCode } from '@/adapters/primegaming/claim.content';
import {
  addPending,
  applyRedemptionResult,
  buildPending,
  keepPendingForManual,
  removePending,
} from '@/core/pendingRedemptions';

const FIX = join(process.cwd(), 'tests/fixtures/primegaming');

function lunaResponse(user: Record<string, unknown>, items: unknown[]) {
  return JSON.stringify({ data: { currentUser: user, items: { items } } });
}

function docFromHtml(html: string) {
  const win = new Window({ url: 'https://luna.amazon.com/claims/home' });
  win.document.write(html);
  win.document.close();
  return win.document as unknown as Document;
}

describe('Luna csrf extraction', () => {
  it('reads the csrf-key from the live signed-out claims page fixture', () => {
    const html = readFileSync(join(FIX, 'claims-home-2026-12-20.html'), 'utf8');
    const csrf = extractLunaCsrf(html);
    expect(typeof csrf).toBe('string');
    expect(csrf!.length).toBeGreaterThan(20);
  });

  it('handles double quotes and either attribute order', () => {
    expect(extractLunaCsrf('<input type="hidden" name="csrf-key" value="abc123">')).toBe('abc123');
    expect(extractLunaCsrf("<input value='xyz' name='csrf-key'>")).toBe('xyz');
  });

  it('returns null when there is no csrf-key', () => {
    expect(extractLunaCsrf('<html><body>no input</body></html>')).toBe(null);
  });
});

describe('Luna GraphQL response parsing', () => {
  it('signed-out is definitive', () => {
    expect(parseLunaResponse(lunaResponse({ isSignedIn: false, isAmazonPrime: false }, []))).toEqual({ state: 'signed-out', games: [] });
  });

  it('signed in without Prime is definitive', () => {
    expect(parseLunaResponse(lunaResponse({ isSignedIn: true, isAmazonPrime: false }, []))).toEqual({ state: 'no-prime', games: [] });
  });

  it('missing membership fields mean unknown', () => {
    expect(parseLunaResponse(lunaResponse({}, [])).state).toBe('unknown');
    expect(parseLunaResponse(lunaResponse({ isSignedIn: true }, [])).state).toBe('unknown');
  });

  it('throws StoreChangedError on bad JSON or missing sections', () => {
    expect(() => parseLunaResponse('nope')).toThrow(StoreChangedError);
    expect(() => parseLunaResponse('{}')).toThrow(StoreChangedError);
    expect(() => parseLunaResponse(JSON.stringify({ data: { currentUser: { isSignedIn: true, isAmazonPrime: true } } }))).toThrow(StoreChangedError);
  });

  it('maps offers, external links and unknown eligibility', () => {
    const json = lunaResponse({ isSignedIn: true, isAmazonPrime: true }, [
      {
        id: 'item-1',
        title: 'Internal Game',
        slug: 'internal-game',
        assets: {},
        offers: { offerSelfConnection: { eligibility: { offerState: 'CLAIMABLE', isClaimed: false, canClaim: true } } },
      },
      {
        id: 'item-2',
        title: 'GOG Game',
        slug: 'gog-game',
        assets: { externalClaimLink: 'https://www.gog.com/redeem?code=XYZ' },
        offers: { offerSelfConnection: { eligibility: { isClaimed: false, canClaim: true } } },
      },
      {
        id: 'item-3',
        title: 'Unknown Game',
        slug: 'unknown-game',
        assets: {},
        offers: { offerSelfConnection: { eligibility: { offerState: 'UNKNOWN' } } },
      },
    ]);
    const result = parseLunaResponse(json);
    expect(result.state).toBe('ok');
    expect(result.games).toHaveLength(3);
    expect(result.games[0]!.extra?.unknownEligibility).toBe(false);
    expect(result.games[1]!.extra?.externalStore).toBe('gog');
    expect(result.games[1]!.extra?.externalClaimLink).toBe('https://www.gog.com/redeem?code=XYZ');
    // Unknown eligibility never counts as unclaimed.
    expect(result.games[2]!.extra?.unknownEligibility).toBe(true);
  });

  it('accepts items as a plain array too', () => {
    const json = JSON.stringify({ data: { currentUser: { isSignedIn: true, isAmazonPrime: true }, items: [] } });
    expect(parseLunaResponse(json)).toEqual({ state: 'ok', games: [] });
  });
});

describe('external platform detection and redeem URLs', () => {
  it('detects each store from its link', () => {
    expect(detectExternalStore('https://www.gog.com/redeem?code=X')).toBe('gog');
    expect(detectExternalStore('https://account.microsoft.com/billing/redeem')).toBe('microsoft');
    expect(detectExternalStore('https://promo.legacygames.com/x')).toBe('legacyGames');
    expect(detectExternalStore('https://store.epicgames.com/redeem')).toBe('epic');
    expect(detectExternalStore('https://gaming.amazon.com/claim')).toBe('amazon');
    expect(detectExternalStore('https://example.com/x')).toBe('other');
    expect(detectExternalStore(null)).toBe('other');
  });

  it('builds encoded redeem URLs and leaves unsupported stores empty', () => {
    expect(redeemUrlFor('gog', 'AB-CD')).toBe('https://www.gog.com/en/redeem?code=AB-CD');
    expect(redeemUrlFor('microsoft', 'A B')).toBe('https://account.microsoft.com/billing/redeem?code=A%20B');
    expect(redeemUrlFor('epic', 'X')).toBe('');
    expect(redeemUrlFor('other', 'X')).toBe('');
  });
});

describe('Prime claims page helpers', () => {
  it('extracts a code with digits and ignores plain words', () => {
    expect(extractCode('Your code: ABCD-1234-EFGH')).toBe('ABCD-1234-EFGH');
    expect(extractCode('No code here HELLO-WORLD')).toBe(null);
    expect(extractCode('Claim your game')).toBe(null);
  });

  it('finds the offer card and its Get game button', () => {
    const doc = docFromHtml(`
      <div class="offer-card"><h3>Epic Freebie</h3><button>Get game</button></div>
      <div class="offer-card"><h3>Other Game</h3><button>Claimed</button></div>
    `);
    const card = findOfferCard(doc, 'Epic Freebie');
    expect(card).toBeTruthy();
    expect(findClaimButton(card!)?.textContent).toBe('Get game');
    const other = findOfferCard(doc, 'Other Game');
    expect(findClaimButton(other!)).toBe(null);
  });

  it('reads a code from a visible dialog', () => {
    const doc = docFromHtml('<div role="dialog"><p>Redeem on GOG</p><code>WXYZ-9876-ABCD</code></div>');
    expect(findDialogCode(doc)).toBe('WXYZ-9876-ABCD');
  });
});

describe('pending redemptions code-never-lost invariant', () => {
  const base = buildPending({ store: 'gog', code: 'ABCD-1234-EFGH', title: 'Some Game', url: 'https://www.gog.com/en/redeem?code=ABCD-1234-EFGH' }, 1000);

  it('adds a pending record with a stable id and dedupes', () => {
    const once = addPending([], base);
    expect(once).toHaveLength(1);
    expect(once[0]!.id).toBe('gog:ABCD-1234-EFGH');
    expect(addPending(once, { ...base, title: 'Renamed' })).toHaveLength(1);
  });

  it('keeps the code on every non-confirmed outcome', () => {
    for (const result of [
      { ok: false },
      { ok: false, note: 'timeout' },
      { ok: false, note: 'GOG rejected the code' },
      { ok: false, note: 'page changed' },
    ]) {
      const next = applyRedemptionResult([], base, result);
      expect(next).toHaveLength(1);
      expect(next[0]!.code).toBe('ABCD-1234-EFGH');
    }
  });

  it('removes the record only when the target store confirmed the code', () => {
    const next = applyRedemptionResult([base], base, { ok: true });
    expect(next).toEqual([]);
  });

  it('keeps the code when the redeem tab cannot run', () => {
    const next = keepPendingForManual([], base, 'No access to gog.com');
    expect(next).toHaveLength(1);
    expect(next[0]!.note).toBe('No access to gog.com');
  });

  it('dismiss removes only the chosen record', () => {
    const other = buildPending({ store: 'microsoft', code: '1111-2222', title: 'Other', url: 'https://x' }, 2000);
    const list = addPending(addPending([], base), other);
    expect(removePending(list, base.id)).toEqual([other]);
  });
});
