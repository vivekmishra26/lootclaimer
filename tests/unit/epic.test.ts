import { describe, it, expect, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Window } from 'happy-dom';
import { StoreChangedError } from '@/core/errors';
import { parsePromotions, resolveEpicSlug } from '@/adapters/epic/list';
import { detectEpicPageState, readEpicLoginState, type EpicPageState } from '@/adapters/epic/pageState';
import { parseOrderTotal, readOrderTotal, toAsciiDigits } from '@/adapters/epic/order';
import { PAID_LABEL_PATTERN, isGetLabel, isPaidOrderLabel } from '@/adapters/epic/labels';
import { claimEpicPage, clickCheckoutButton, findVisibleCaptcha } from '@/adapters/epic/claim.content';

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

it('refuses a free-labelled checkout confirmation when the total is absent', () => {
  const { doc } = docFromHtml('<html><body><button id="confirm">Add to Library</button></body></html>');
  const click = vi.fn();
  doc.getElementById('confirm')!.addEventListener('click', click);
  expect(clickCheckoutButton(doc)).toBe('none');
  expect(click).not.toHaveBeenCalled();
});

it('rejects subtotal-only checkout and unrelated free or zero text', () => {
  for (const text of ['Free trial', 'Total: not free', 'Total: 0 items', 'Total: $0.00 + tax pending', 'Total: 0%']) {
    expect(parseOrderTotal(text)).not.toBe('free');
  }
  expect(readOrderTotal(docFromHtml('<div data-testid="subtotal">$0.00</div>').doc)).toBe('unknown');
  expect(readOrderTotal(docFromHtml('<div data-testid="order-total">$0.00</div>').doc)).toBe('free');
});

describe('Epic checkout evidence', () => {
  it.each([
    '<div hidden><p>Total: $0</p></div><button>Place Order</button>',
    '<p style="display:none">Total: $0</p><button>Place Order</button>',
    '<p>Total: <span hidden>$0</span></p><button>Place Order</button>',
    '<div data-testid="order-total"><span><b hidden>$0</b></span></div><button>Place Order</button>',
    '<p>Total: $0</p><div role="dialog"><button>Place Order</button></div>',
    '<p>Total: $0</p><button>Pay $5.99</button>',
    '<p>Total: $0</p><button aria-label="Add to Library">Pay ५</button>',
    '<p>Total: $0</p><button aria-disabled="true">Place Order</button>',
    '<p>Total: $0</p><button hidden>Place Order</button>',
    '<p>Total: $0</p><div role="dialog"><p>Total: $9</p></div><button>Place Order</button>',
  ])('does not accept hidden, unrelated or contradictory evidence in %s', markup => {
    const { doc } = docFromHtml(markup);
    const click = vi.fn();
    doc.querySelector('button')!.addEventListener('click', click);
    expect(clickCheckoutButton(doc)).not.toContain('clicked');
    expect(click).not.toHaveBeenCalled();
  });

  it.each(['Total', '合計', 'المجموع', 'รวม', 'Toplam', 'Łącznie'])('reads a split %s and amount in the checkout dialog', label => {
    const { doc } = docFromHtml(`<div role="dialog"><div data-testid="order-total"><span>${label}</span><span>$0.00</span></div>
      <p>Security check 123.45.67.89</p><button>Add to Library</button></div>`);
    const click = vi.fn();
    doc.querySelector('button')!.addEventListener('click', click);
    expect(clickCheckoutButton(doc)).toBe('clicked-free');
    expect(click).toHaveBeenCalledTimes(1);
  });
});

describe('Epic product and receipt visibility', () => {
  it('ignores a hidden Get button when the page shows Buy Now', () => {
    const { doc } = docFromHtml('<button data-testid="purchase-cta-button" hidden>Get</button><button data-testid="purchase-cta-button">Buy Now</button>');
    expect(detectEpicPageState(doc).kind).toBe('priced');
  });
  it('does not act on an explicit price hidden behind an accessible label', () => {
    const { doc } = docFromHtml('<button data-testid="purchase-cta-button" aria-label="Get">Get $4.99</button>');
    expect(detectEpicPageState(doc).kind).not.toBe('get');
  });

  it('ignores hidden and unrelated receipt text while refusing a paid checkout', async () => {
    const { doc } = docFromHtml(`<button data-testid="purchase-cta-button">Get</button>
      <p hidden data-testid="purchase-done">Payment successful</p>
      <script type="application/json">{"success":"Thank you for your order"}</script>
      <div role="dialog"><p>Total: $8.99</p><button>Place order</button></div>`);
    const click = vi.fn();
    doc.querySelector('[role=dialog] button')!.addEventListener('click', click);
    let now = 0;
    const outcome = await claimEpicPage({ now: () => now, sleep: async ms => { now += ms; }, bringToFront: async () => {} }, doc);
    expect(outcome.kind).toBe('priced');
    expect(click).not.toHaveBeenCalled();
  });

  it('recognizes a visible receipt after exactly one free confirmation', async () => {
    const { doc } = docFromHtml(`<button data-testid="purchase-cta-button">Get</button>
      <div role="dialog"><p>Total: $0.00</p><button>Add to Library</button></div>`);
    const click = vi.fn(() => { doc.querySelector('[role=dialog]')!.innerHTML = '<h2>Thank you for your order!</h2>'; });
    doc.querySelector('[role=dialog] button')!.addEventListener('click', click);
    let now = 0;
    const outcome = await claimEpicPage({ now: () => now, sleep: async ms => { now += ms; }, bringToFront: async () => {} }, doc);
    expect(outcome.kind).toBe('claimed');
    expect(click).toHaveBeenCalledTimes(1);
  });
});

it('waits for a slow Epic checkout but stops a blank one after two minutes without clicking Get twice', async () => {
  for (const slow of [false, true]) {
    const { doc } = docFromHtml('<button data-testid="purchase-cta-button">Get</button><p>Total: $0</p>');
    const get = vi.fn();
    doc.querySelector('button')!.addEventListener('click', get);
    let now = 0;
    const result = await claimEpicPage({
      now: () => now,
      bringToFront: async () => {},
      sleep: async ms => {
        now += ms;
        if (slow && now === 100000) {
          doc.body.insertAdjacentHTML('beforeend', '<div role="dialog"><p>Total: $0</p><button>Add to Library</button></div>');
          doc.querySelector('[role=dialog] button')!.addEventListener('click', () => {
            doc.body.insertAdjacentHTML('beforeend', '<div data-testid="purchase-done">Order confirmed</div>');
          });
        }
      },
    }, doc);
    expect(get).toHaveBeenCalledTimes(1);
    expect(result.kind).toBe(slow ? 'claimed' : 'failed');
    expect(now).toBe(slow ? 101000 : 120000);
  }
});

it('activates a hidden Epic tab and checks the product again before Get', async () => {
  const { doc } = docFromHtml('<button data-testid="purchase-cta-button">Get</button>');
  const click = vi.fn();
  doc.querySelector('button')!.addEventListener('click', click);
  Object.defineProperty(doc, 'hidden', { configurable: true, value: true });
  const bringToFront = vi.fn(async () => {
    Object.defineProperty(doc, 'hidden', { value: false });
    doc.querySelector('button')!.textContent = 'Buy Now';
  });
  let now = 0;
  const outcome = await claimEpicPage({ now: () => now, sleep: async ms => { now += ms; }, bringToFront }, doc);
  expect(bringToFront).toHaveBeenCalledOnce();
  expect(outcome.kind).toBe('needs-user');
  expect(click).not.toHaveBeenCalled();
});

it('leaves personal certification to the user and only checks ownership on continuation', async () => {
  const { doc } = docFromHtml(`<button data-testid="purchase-cta-button">Get</button>
    <div role="dialog">This is free. Add it to your library to get started.
    <button>Add to library</button>By selecting ‘Add to library’, you certify that you are over 18.</div>`);
  const click = vi.fn();
  doc.addEventListener('click', click);
  let now = 0;
  const ctx = { now: () => now, sleep: async (ms: number) => { now += ms; }, bringToFront: async () => {} };
  expect(await claimEpicPage(ctx, doc)).toEqual({ kind: 'needs-user', reason: 'age-check' });
  expect((await claimEpicPage(ctx, doc)).kind).toBe('needs-user');
  doc.querySelector('button')!.textContent = 'In Library';
  expect((await claimEpicPage(ctx, doc)).kind).toBe('already-owned');
  expect(click).toHaveBeenCalledTimes(1);
});

it('recognizes a new personal checkout receipt without clicking the certification', async () => {
  const { epicPersonalConfirmation } = await import('@/adapters/epic/claim.content');
  const { doc } = docFromHtml('<button data-testid="purchase-cta-button">Get</button><div role="dialog"><button>Add to library</button>You certify that you are over 18</div>');
  const click = vi.fn();
  doc.querySelector('[role=dialog] button')!.addEventListener('click', click);
  let now = 0;
  await claimEpicPage({now:()=>now, sleep:async ms=>{now+=ms;},bringToFront:async()=>{}}, doc);
  expect(epicPersonalConfirmation(doc)).toBeNull();
  doc.querySelector('[role=dialog]')!.remove();
  expect(epicPersonalConfirmation(doc)).toBeNull();
  doc.body.insertAdjacentHTML('beforeend','<div data-testid="purchase-done" hidden>Order complete</div>');
  expect(epicPersonalConfirmation(doc)).toBeNull();
  doc.querySelector('[data-testid="purchase-done"]')!.removeAttribute('hidden');
  expect(epicPersonalConfirmation(doc)).toBe('claimed');
  expect(click).not.toHaveBeenCalled();
});

describe('Wave 2 Epic reliability regressions', () => {
  it('ES-02: pauses for broadened, localized, and alternate-button certification prompts without clicking', async () => {
    const cases = [
      '<div role="dialog"><p>Total: $0.00</p><p>By selecting Place your order, you agree to the terms.</p><button>Place your order</button></div>',
      '<div role="dialog"><p>Total: $0.00</p><p>You confirm that you are at least 17 years old.</p><button>Confirm order</button></div>',
      '<div role="dialog"><p>Total: $0.00</p><p>You are of legal age in your country.</p><button>Add to library</button></div>',
      '<div role="dialog"><p>Total: 0,00 €</p><p>Vous certifiez que vous avez plus de 18 ans.</p><button>Ajouter à la bibliothèque</button></div>',
      '<div role="dialog"><p>Total: 0,00 €</p><p>Sie bestätigen, dass Sie mindestens 18 Jahre alt sind.</p><button>Zur Bibliothek hinzufügen</button></div>',
      '<div role="dialog"><p>Total: 0,00 €</p><p>Confirmas que tienes la edad mínima y aceptas los términos y condiciones.</p><button>Añadir a la biblioteca</button></div>',
    ];
    for (const dialog of cases) {
      const { doc } = docFromHtml(`<button data-testid="purchase-cta-button">Get</button>${dialog}`);
      const confirmClick = vi.fn();
      doc.querySelector('[role=dialog] button')!.addEventListener('click', confirmClick);
      let now = 0;
      const outcome = await claimEpicPage({ now: () => now, sleep: async (ms) => { now += ms; }, bringToFront: async () => {} }, doc);
      expect(outcome, dialog).toEqual({ kind: 'needs-user', reason: 'age-check' });
      expect(confirmClick, dialog).not.toHaveBeenCalled();
    }
  });

  it('ES-03: ignores hidden purchase-done and purchase-done-modal in detectEpicPageState and personal confirmation', async () => {
    const { epicPersonalConfirmation } = await import('@/adapters/epic/claim.content');
    const { doc } = docFromHtml(
      '<button data-testid="purchase-cta-button">Get</button><div data-testid="purchase-done" hidden>Order complete</div><div role="dialog"><button>Add to library</button>You certify that you are over 18</div>',
    );
    let now = 0;
    await claimEpicPage({ now: () => now, sleep: async (ms) => { now += ms; }, bringToFront: async () => {} }, doc);
    doc.querySelector('[role=dialog]')!.remove();
    doc.querySelector('[data-testid="purchase-cta-button"]')!.remove();
    expect(detectEpicPageState(doc).kind).not.toBe('owned');
    expect(epicPersonalConfirmation(doc)).toBeNull();
    expect(detectEpicPageState(docFromHtml('<div data-testid="purchase-done-modal" style="display:none">Done</div>').doc).kind).not.toBe('owned');
  });

  it('ES-04: does not treat a sibling sidebar In Library button as ownership when a primary CTA is visible', async () => {
    const { epicPersonalConfirmation } = await import('@/adapters/epic/claim.content');
    const disabledGet = docFromHtml(
      '<section class="_sidebar_abc"><button data-testid="purchase-cta-button" aria-disabled="true">Get</button><button>In Library</button></section><div role="dialog"><button>Add to library</button>You certify that you are over 18</div>',
    ).doc;
    expect(detectEpicPageState(disabledGet).kind).not.toBe('owned');
    const buyNow = docFromHtml(
      '<section class="_sidebar_abc"><button data-testid="purchase-cta-button">Buy Now</button><button>In Library</button></section>',
    ).doc;
    expect(detectEpicPageState(buyNow).kind).toBe('priced');
    const certDoc = docFromHtml(
      '<section class="_sidebar_abc"><button data-testid="purchase-cta-button">Get</button><button>In Library</button></section><div role="dialog"><button>Add to library</button>You certify that you are over 18</div>',
    ).doc;
    let now = 0;
    await claimEpicPage({ now: () => now, sleep: async (ms) => { now += ms; }, bringToFront: async () => {} }, certDoc);
    certDoc.querySelector('[data-testid="purchase-cta-button"]')!.setAttribute('aria-disabled', 'true');
    expect(epicPersonalConfirmation(certDoc)).toBeNull();
  });

  it('ES-08: detects fresh receipt in a replaced checkout iframe and on outer doc behind an unrelated iframe', async () => {
    const { epicPersonalConfirmation } = await import('@/adapters/epic/claim.content');
    const { doc, window } = docFromHtml('<button data-testid="purchase-cta-button">Get</button>');
    const frame1 = doc.createElement('iframe');
    frame1.title = 'checkout';
    const f1Win = new Window({ url: 'https://store.epicgames.com/checkout' });
    f1Win.document.write('<body><button>Add to library</button><p>You certify that you are over 18</p></body>');
    f1Win.document.close();
    Object.defineProperty(frame1, 'contentDocument', { value: f1Win.document });
    doc.body.appendChild(frame1);
    let now = 0;
    expect(await claimEpicPage({ now: () => now, sleep: async (ms) => { now += ms; }, bringToFront: async () => {} }, doc)).toEqual({
      kind: 'needs-user',
      reason: 'age-check',
    });
    expect(epicPersonalConfirmation(doc)).toBeNull();

    // Replace frame1 with frame2 carrying a visible receipt.
    frame1.remove();
    const frame2 = doc.createElement('iframe');
    frame2.title = 'checkout';
    const f2Win = new Window({ url: 'https://store.epicgames.com/checkout-done' });
    f2Win.document.write('<body><div data-testid="purchase-done">Order confirmed</div></body>');
    f2Win.document.close();
    Object.defineProperty(frame2, 'contentDocument', { value: f2Win.document });
    doc.body.appendChild(frame2);
    expect(epicPersonalConfirmation(doc)).toBe('claimed');

    // Also test outer receipt behind a non-receipt visible iframe.
    f2Win.document.body.innerHTML = '<button>Close</button>';
    doc.body.insertAdjacentHTML('beforeend', '<div data-testid="purchase-done">Order confirmed</div>');
    expect(epicPersonalConfirmation(doc)).toBe('claimed');
    void window;
  });

  it('ES-09: handles table totals, order-total-row, R$ 0,00, nested dialogs, and blocks recurring/trial/subscription masking', () => {
    expect(parseOrderTotal('Total: R$ 0,00')).toBe('free');
    expect(parseOrderTotal('Total: 0,00 zł')).toBe('free');
    expect(parseOrderTotal('Total: 0,00 kč')).toBe('free');
    expect(parseOrderTotal('Total: Rp 0')).toBe('free');
    expect(parseOrderTotal('Total: 0.00 COP')).toBe('free');
    expect(readOrderTotal(docFromHtml('<table><tr><th>Total</th><td>$9.99</td></tr></table>').doc)).toBe('priced');
    expect(readOrderTotal(docFromHtml('<div class="order-total-row">$0.00</div>').doc)).toBe('free');
    expect(readOrderTotal(docFromHtml('<div class="checkout-total">$4.99</div>').doc)).toBe('priced');
    expect(readOrderTotal(docFromHtml('<div class="grand-total">$0.00</div>').doc)).toBe('free');

    const trialDoc = docFromHtml(
      '<div role="dialog"><p>Total: $0.00</p><p>Renews at $9.99/month after 7-day free trial</p><button>Add to Library</button></div>',
    ).doc;
    const trialClick = vi.fn();
    trialDoc.querySelector('button')!.addEventListener('click', trialClick);
    expect(clickCheckoutButton(trialDoc)).toBe('priced');
    expect(trialClick).not.toHaveBeenCalled();

    const maskedDoc = docFromHtml(
      '<div role="dialog"><p>Total: $0.00</p><button aria-label="Add to Library">Subscribe now</button></div>',
    ).doc;
    const maskedClick = vi.fn();
    maskedDoc.querySelector('button')!.addEventListener('click', maskedClick);
    expect(clickCheckoutButton(maskedDoc)).toBe('priced');
    expect(maskedClick).not.toHaveBeenCalled();

    const nestedDoc = docFromHtml(
      '<div role="dialog"><div aria-modal="true"><p>Total: $0.00</p><button>Add to Library</button></div></div>',
    ).doc;
    const nestedClick = vi.fn();
    nestedDoc.querySelector('button')!.addEventListener('click', nestedClick);
    expect(clickCheckoutButton(nestedDoc)).toBe('clicked-free');
    expect(nestedClick).toHaveBeenCalledTimes(1);
  });

  it('ES-10 / SEC-03 / SEC-07: picks active 0% offer, ties bundle to winner, rejects unsafe slugs and image URLs, dedupes by key', () => {
    expect(resolveEpicSlug({ productSlug: 'bad%2fslug' })).toBeNull();
    expect(resolveEpicSlug({ productSlug: '..' })).toBeNull();
    expect(
      resolveEpicSlug({
        catalogNs: { mappings: [{ pageSlug: '[]', pageType: 'bundle' }] },
        offerMappings: [{ pageSlug: 'real-product', pageType: 'productHome' }],
      }),
    ).toEqual({
      key: 'p/real-product',
      url: 'https://store.epicgames.com/en-US/p/real-product',
      kind: 'product',
    });

    const now = Date.parse('2026-12-20T12:00:00Z');
    const json = JSON.stringify({
      data: {
        Catalog: {
          searchStore: {
            elements: [
              {
                title: 'Zero NonFree Pct',
                productSlug: 'not-pct-zero',
                price: { totalPrice: { discountPrice: 0 } },
                promotions: {
                  promotionalOffers: [{ promotionalOffers: [{ startDate: '2026-12-19T00:00:00Z', endDate: '2026-12-21T00:00:00Z', discountSetting: { discountPercentage: 100 } }] }],
                },
              },
              {
                title: 'Multi Promo',
                productSlug: 'multi-promo',
                keyImages: [{ type: 'OfferImageWide', url: 'http://insecure.example/img.jpg' }, { type: 'Thumbnail', url: 'https://cdn1.epicgames.com/ok.jpg' }],
                price: { totalPrice: { discountPrice: 0 } },
                promotions: {
                  promotionalOffers: [
                    { promotionalOffers: [{ startDate: '2026-12-10T00:00:00Z', endDate: '2026-12-15T00:00:00Z', discountSetting: { discountPercentage: 0 } }] },
                    { promotionalOffers: [{ startDate: '2026-12-19T00:00:00Z', endDate: '2026-12-22T00:00:00Z', discountSetting: { discountPercentage: 0 } }] },
                  ],
                },
              },
              {
                title: 'Same Title',
                productSlug: 'edition-a',
                price: { totalPrice: { discountPrice: 0 } },
                promotions: {
                  promotionalOffers: [{ promotionalOffers: [{ startDate: '2026-12-19T00:00:00Z', endDate: '2026-12-22T00:00:00Z', discountSetting: { discountPercentage: 0 } }] }],
                },
              },
              {
                title: 'Same Title',
                productSlug: 'edition-b',
                price: { totalPrice: { discountPrice: 100 } },
                promotions: {
                  upcomingPromotionalOffers: [{ promotionalOffers: [{ startDate: '2026-12-25T00:00:00Z', endDate: '2026-12-26T00:00:00Z', discountSetting: { discountPercentage: 0 } }] }],
                },
              },
            ],
          },
        },
      },
    });
    const parsed = parsePromotions(json, now);
    expect(parsed.current.map((g) => g.key)).toEqual(['p/multi-promo', 'p/edition-a']);
    expect(parsed.current[0]?.endDate).toBe('2026-12-22T00:00:00Z');
    expect(parsed.current[0]?.imageUrl).toBe('https://cdn1.epicgames.com/ok.jpg');
    expect(parsed.upcoming.map((g) => g.key)).toEqual(['p/edition-b']);
  });

  it('ES-11: rejects Get Trial / Get support, hidden login/loading nodes, and masked In Library labels', () => {
    expect(isGetLabel('Get Trial')).toBe(false);
    expect(isGetLabel('Get Started')).toBe(false);
    const supportDoc = docFromHtml('<p>Total: $0.00</p><button>Get support</button>').doc;
    expect(clickCheckoutButton(supportDoc)).toBe('none');

    const hiddenLogin = docFromHtml(
      '<a data-testid="sign-in-button" hidden>Sign in</a><div data-testid="account-menu">Me</div>',
    ).doc;
    expect(readEpicLoginState(hiddenLogin)).toBe(true);

    const hiddenGate = docFromHtml(
      '<div data-testid="content-gate-loading" hidden>Loading</div><button data-testid="purchase-cta-button">Get</button>',
    ).doc;
    expect(detectEpicPageState(hiddenGate).kind).toBe('get');

    const maskedOwned = docFromHtml(
      '<button data-testid="purchase-cta-button" aria-label="In Library">Buy Now</button>',
    ).doc;
    expect(detectEpicPageState(maskedOwned).kind).toBe('priced');
  });

  it('ES-17: rejects priced discount cards and avoids PC prefix when epicSales is off', async () => {
    const { parseDiscounts, withDiscounts } = await import('@/adapters/epic/discounts');
    const pricedCard =
      '<section><ul><li><div data-testid="card"><a href="/p/ex"></a><span>Base Game</span><span data-testid="card-title">Ex</span><span>-100%</span><span>Free</span><span>$19.99</span></div></li></ul></section>';
    expect(parseDiscounts(pricedCard, 'PC')).toEqual([]);

    const androidCard =
      '<section><ul><li><div data-testid="card"><a href="/p/weekly"></a><span>Base Game</span><span data-testid="card-title">Weekly</span><span>-100%</span><span>Free</span></div></li></ul></section>';
    const merged = await withDiscounts(
      { current: [{ key: 'p/weekly', platform: 'epic', title: 'Weekly', url: 'https://store.epicgames.com/en-US/p/weekly' }], upcoming: [], loginState: null },
      {
        now: 0,
        fetch: async (url) => new Response(String(url).includes('tag=Android') ? androidCard : '<section>No results found</section>'),
        extras: { epicMobile: true, epicSales: false, indiegalaWheel: false },
      },
    );
    expect(merged.current[0]?.extra?.channel).toBe('Android');
  });
});
