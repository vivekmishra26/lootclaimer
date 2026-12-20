import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Window } from 'happy-dom';
import { StoreChangedError } from '@/core/errors';
import { parsePromotions, resolveEpicSlug } from '@/adapters/epic/list';
import { detectEpicPageState, readEpicLoginState, type EpicPageState } from '@/adapters/epic/pageState';
import { parseOrderTotal, readOrderTotal, toAsciiDigits } from '@/adapters/epic/order';
import { PAID_LABEL_PATTERN, isGetLabel, isPaidOrderLabel } from '@/adapters/epic/labels';
import { clickCheckoutButton, findVisibleCaptcha } from '@/adapters/epic/claim.content';

const FIX = join(process.cwd(), 'tests/fixtures/epic');
const DATE = '2026-12-20';

function docFromFile(name: string): Document {
  const html = readFileSync(join(FIX, `${name}-${DATE}.html`), 'utf8');
  const win = new Window({ url: 'https://store.epicgames.com/en-US/p/test-game' });
  win.document.write(html);
  win.document.close();
  return win.document as unknown as Document;
}

function docFromHtml(html: string): { doc: Document; window: Window } {
  const win = new Window({ url: 'https://store.epicgames.com/en-US/p/test-game' });
  win.document.write(html);
  win.document.close();
  return { doc: win.document as unknown as Document, window: win };
}

describe('Epic promotions listing', () => {
  const json = readFileSync(join(FIX, `freeGamesPromotions-${DATE}.json`), 'utf8');
  const result = parsePromotions(json);

  it('parses the live captured fixture (signed out)', () => {
    expect(result.current.length).toBeGreaterThanOrEqual(1);
    const game = result.current.find((g) => g.title === '1000xRESIST');
    expect(game).toBeTruthy();
    expect(game!.url).toBe('https://store.epicgames.com/en-US/p/1000xresist-fd0537');
    expect(game!.key).toBe('p/1000xresist-fd0537');
    expect(game!.platform).toBe('epic');
    expect(game!.endDate).toBe('2026-12-20T16:00:00.000Z');
    expect(game!.imageUrl).toContain('cdn1.epicgames.com');
    expect(result.loginState).toBe(null);
  });

  it('puts 0% upcoming offers in the upcoming list and falls back to urlSlug', () => {
    const upcoming = result.upcoming.find((g) => g.title.startsWith('Mystery Game 5'));
    expect(upcoming).toBeTruthy();
    expect(upcoming!.key).toBe('p/holidaysale-mysterygame5-2026');
    expect(upcoming!.startDate).toBe('2026-12-20T16:00:00.000Z');
  });

  it('throws StoreChangedError on invalid JSON and on a missing elements list', () => {
    expect(() => parsePromotions('not json')).toThrow(StoreChangedError);
    expect(() => parsePromotions('{}')).toThrow(StoreChangedError);
    expect(() => parsePromotions('{"data":{"Catalog":{"searchStore":{}}}}')).toThrow(StoreChangedError);
  });

  it('returns empty lists for an empty elements array', () => {
    const empty = parsePromotions('{"data":{"Catalog":{"searchStore":{"elements":[]}}}}');
    expect(empty).toEqual({ current: [], upcoming: [], loginState: null });
  });

  it('dedupes a title that is current and upcoming during the weekly changeover', () => {
    const changeover = {
      data: {
        Catalog: {
          searchStore: {
            elements: [
              {
                title: 'Same Game',
                productSlug: 'same-game',
                price: { totalPrice: { discountPrice: 0 } },
                promotions: {
                  promotionalOffers: [{ promotionalOffers: [{ startDate: 'a', endDate: '2026-12-20T16:00:00.000Z', discountSetting: { discountPercentage: 0 } }] }],
                  upcomingPromotionalOffers: [{ promotionalOffers: [{ startDate: 'b', endDate: '2026-12-27T16:00:00.000Z', discountSetting: { discountPercentage: 0 } }] }],
                },
              },
            ],
          },
        },
      },
    };
    const parsed = parsePromotions(JSON.stringify(changeover));
    expect(parsed.current.map((g) => g.title)).toEqual(['Same Game']);
    expect(parsed.upcoming).toEqual([]);
  });

  it('ignores offers that are not 100% off', () => {
    const notFree = {
      data: {
        Catalog: {
          searchStore: {
            elements: [
              {
                title: 'Paid Game',
                productSlug: 'paid-game',
                price: { totalPrice: { discountPrice: 999 } },
                promotions: {
                  promotionalOffers: [{ promotionalOffers: [{ endDate: '2026-12-27T16:00:00.000Z', discountSetting: { discountPercentage: 50 } }] }],
                  upcomingPromotionalOffers: [{ promotionalOffers: [{ endDate: '2026-12-27T16:00:00.000Z', discountSetting: { discountPercentage: 20 } }] }],
                },
              },
            ],
          },
        },
      },
    };
    const parsed = parsePromotions(JSON.stringify(notFree));
    expect(parsed.current).toEqual([]);
    expect(parsed.upcoming).toEqual([]);
  });
});

describe('Epic slug resolver', () => {
  it('prefers catalogNs mappings', () => {
    expect(
      resolveEpicSlug({
        title: 'T',
        productSlug: 'old/home',
        catalogNs: { mappings: [{ pageSlug: 'catalog-slug', pageType: 'productHome' }] },
        offerMappings: [{ pageSlug: 'offer-slug', pageType: 'offer' }],
      })?.key,
    ).toBe('p/catalog-slug');
  });

  it('falls back to offerMappings', () => {
    expect(resolveEpicSlug({ offerMappings: [{ pageSlug: 'offer-slug', pageType: 'offer' }] })?.url).toBe(
      'https://store.epicgames.com/en-US/p/offer-slug',
    );
  });

  it('strips /home from productSlug and takes the first segment', () => {
    expect(resolveEpicSlug({ productSlug: 'hades/home' })?.key).toBe('p/hades');
    expect(resolveEpicSlug({ productSlug: 'hades' })?.key).toBe('p/hades');
  });

  it('uses /bundle/ for bundle mappings', () => {
    expect(resolveEpicSlug({ catalogNs: { mappings: [{ pageSlug: 'mega-bundle', pageType: 'bundle' }] } })).toEqual({
      key: 'bundle/mega-bundle',
      url: 'https://store.epicgames.com/en-US/bundle/mega-bundle',
      kind: 'bundle',
    });
  });

  it('falls back to urlSlug when productSlug is the empty bundle marker "[]"', () => {
    expect(resolveEpicSlug({ productSlug: '[]', urlSlug: 'mystery-game-5' })?.key).toBe('p/mystery-game-5');
  });

  it('returns null when no slug exists', () => {
    expect(resolveEpicSlug({ productSlug: '[]', urlSlug: 'null' })).toBe(null);
  });
});

describe('Epic page state machine (fixtures)', () => {
  const cases: Array<[string, EpicPageState['kind']]> = [
    ['state-get', 'get'],
    ['state-get-fr', 'get'],
    ['state-get-cta', 'get'],
    ['state-owned', 'owned'],
    ['state-signedout', 'signedOut'],
    ['state-priced', 'priced'],
    ['state-other', 'otherButton'],
    ['state-loading', 'loading'],
    ['state-loading-gate', 'loading'],
    ['state-gate-region', 'unavailable'],
    ['state-gate-age', 'gate'],
    ['state-gate-error', 'pageError'],
    ['state-security', 'securityCheck'],
    ['state-notfound', 'notFound'],
    ['state-unknown', 'unknown'],
  ];
  for (const [name, kind] of cases) {
    it(`${name} => ${kind}`, () => {
      expect(detectEpicPageState(docFromFile(name)).kind).toBe(kind);
    });
  }

  it('a /site/ path is notFound', () => {
    const { doc } = docFromHtml('<html><head><link rel="canonical" href="https://store.epicgames.com/en-US/site/unknown"></head><body></body></html>');
    expect(detectEpicPageState(doc).kind).toBe('notFound');
  });

  it('reads the login state as true / false / null', () => {
    expect(readEpicLoginState(docFromFile('state-get'))).toBe(true);
    expect(readEpicLoginState(docFromFile('state-signedout'))).toBe(false);
    expect(readEpicLoginState(docFromFile('state-security'))).toBe(null);
  });
});

describe('Epic negative suite: no paid label is ever clicked', () => {
  it('state machine never returns "get" for paid or owned fixtures', () => {
    const files = readdirSync(FIX).filter((f) => f.startsWith('negative-paid-'));
    expect(files.length).toBeGreaterThanOrEqual(6);
    for (const f of files) {
      const html = readFileSync(join(FIX, f), 'utf8');
      const { doc } = docFromHtml(html);
      const state = detectEpicPageState(doc);
      expect(state.kind, f).not.toBe('get');
    }
  });

  it('every paid label is recognised as paid', () => {
    for (const label of ['Buy Now', 'Buy', 'Purchase', 'Pre-Purchase', 'In Library', 'Jetzt kaufen', 'Acheter', '$59.99', 'Place Order', 'Complete Order', 'Pay', 'Pay Now', 'Pay $3.99', 'Purchase']) {
      expect(isGetLabel(label), label).toBe(false);
    }
    for (const label of ['Place Order', 'Place your order', 'Complete Order', 'Pay', 'Pay Now', 'Pay $3.99', 'Purchase', 'Complete Purchase', 'Confirm Purchase']) {
      expect(isPaidOrderLabel(label), label).toBe(true);
    }
    expect(PAID_LABEL_PATTERN.test('place order')).toBe(true);
    expect(isPaidOrderLabel('Add to Library')).toBe(false);
  });

  it('does not click a paid order button when the total is missing, unknown or priced', () => {
    for (const totalHtml of ['', '<p>Total: $5.99</p>', '<p>Total: $0.00 $5.99</p>']) {
      const { doc } = docFromHtml(`<html><body><button id="pay">Place Order</button>${totalHtml}</body></html>`);
      let clicks = 0;
      doc.getElementById('pay')!.addEventListener('click', () => clicks++);
      const result = clickCheckoutButton(doc);
      expect(result).toBe(totalHtml.includes('5.99') ? 'priced' : 'none');
      expect(clicks).toBe(0);
    }
  });

  it('clicks a paid label only when the total reads exactly free', () => {
    const { doc } = docFromHtml('<html><body><p>Total: Free</p><button id="pay">Place Order</button></body></html>');
    let clicks = 0;
    doc.getElementById('pay')!.addEventListener('click', () => clicks++);
    expect(clickCheckoutButton(doc)).toBe('clicked-paid-with-free-total');
    expect(clicks).toBe(1);
  });

  it('clicks "Add to Library" but never when the total says priced', () => {
    const free = docFromHtml('<html><body><p>Total: $0.00</p><button id="b">Add to Library</button></body></html>');
    let clicks = 0;
    free.doc.getElementById('b')!.addEventListener('click', () => clicks++);
    expect(clickCheckoutButton(free.doc)).toBe('clicked-free');
    expect(clicks).toBe(1);

    const priced = docFromHtml('<html><body><p>Total: $9.99</p><button id="b">Add to Library</button></body></html>');
    let clicks2 = 0;
    priced.doc.getElementById('b')!.addEventListener('click', () => clicks2++);
    expect(clickCheckoutButton(priced.doc)).toBe('priced');
    expect(clicks2).toBe(0);
  });
});

describe('Epic order total parser', () => {
  it('reads free totals', () => {
    expect(parseOrderTotal('Free')).toBe('free');
    expect(parseOrderTotal('Total Free')).toBe('free');
    expect(parseOrderTotal('Total: $0.00')).toBe('free');
    expect(parseOrderTotal('Total 0,00 €')).toBe('free');
    expect(parseOrderTotal('Total: ¥0')).toBe('free');
    expect(parseOrderTotal('Total: USD 0.00')).toBe('free');
  });

  it('reads priced and ambiguous totals as not free', () => {
    expect(parseOrderTotal('Total: $5.99')).toBe('priced');
    expect(parseOrderTotal('Total: $0.00 $5.99')).toBe('priced');
    expect(parseOrderTotal('Total: 1,299.00 INR')).toBe('priced');
    expect(parseOrderTotal('Total: €12.49')).toBe('priced');
    expect(parseOrderTotal('')).toBe('unknown');
    expect(parseOrderTotal('Total')).toBe('unknown');
  });

  it('handles non-Latin digits', () => {
    expect(toAsciiDigits('٠١٢٣٤٥٦٧٨٩')).toBe('0123456789');
    expect(toAsciiDigits('۰۱۲۳۴۵۶۷۸۹')).toBe('0123456789');
    expect(toAsciiDigits('०१२३४५६७८९')).toBe('0123456789');
    expect(parseOrderTotal('المجموع ٠٫٠٠')).toBe('free');
    expect(parseOrderTotal('المجموع ٥٫٩٩')).toBe('priced');
    expect(parseOrderTotal('合計 ￥0')).toBe('free');
    expect(parseOrderTotal('合计 ０．００')).toBe('free');
    expect(parseOrderTotal('Итого 0,00 ₽')).toBe('free');
    expect(parseOrderTotal('Итого 1 299,00 ₽')).toBe('priced');
  });

  it('reads the total from a checkout document with Total and Total rows', () => {
    const free = docFromHtml('<html><body><div><span>Total</span><span>$0.00</span></div></body></html>');
    expect(readOrderTotal(free.doc)).toBe('free');
    const priced = docFromHtml('<html><body><div><span>Total</span><span>$4.99</span></div></body></html>');
    expect(readOrderTotal(priced.doc)).toBe('priced');
    const none = docFromHtml('<html><body><p>Nothing here</p></body></html>');
    expect(readOrderTotal(none.doc)).toBe('unknown');
  });
});

describe('Epic captcha visibility', () => {
  it('ignores zero-size captcha frames', () => {
    const { doc } = docFromHtml('<html><body><iframe src="https://newassets.hcaptcha.com/captcha/v1/frame" width="0" height="0"></iframe></body></html>');
    const frame = doc.querySelector('iframe') as unknown as { getBoundingClientRect: () => DOMRect };
    frame.getBoundingClientRect = () => ({ width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    expect(findVisibleCaptcha(doc)).toBe(false);
  });

  it('detects a visible, sized captcha frame', () => {
    const { doc } = docFromHtml('<html><body><iframe src="https://newassets.hcaptcha.com/captcha/v1/frame"></iframe></body></html>');
    const frame = doc.querySelector('iframe') as unknown as { getBoundingClientRect: () => DOMRect };
    frame.getBoundingClientRect = () => ({ width: 300, height: 78, top: 0, left: 0, right: 300, bottom: 78, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    expect(findVisibleCaptcha(doc)).toBe(true);
  });
});
