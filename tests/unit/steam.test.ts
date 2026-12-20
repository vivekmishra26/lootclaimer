import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Window } from 'happy-dom';
import { StoreChangedError } from '@/core/errors';
import { parseSteamSearch, stripSteamQuery, readSteamLoginState } from '@/adapters/steam/list';
import {
  addFreeLicenseInMainWorld,
  findFreeSteamOffer,
  isSteamAgeCheckPage,
  isSteamOwned,
} from '@/adapters/steam/freeLicense';
import { answerSteamAgeGate, claimSteamPage } from '@/adapters/steam/claim.content';
import type { ContentCtx } from '@/core/types';

const FIX = join(process.cwd(), 'tests/fixtures/steam');
const DATE = '2026-12-20';

function docFromHtml(html: string, url = 'https://store.steampowered.com/app/5711280/'): { doc: Document; window: Window } {
  const win = new Window({ url });
  win.document.write(html);
  win.document.close();
  return { doc: win.document as unknown as Document, window: win };
}

describe('Steam search parser', () => {
  const html = readFileSync(join(FIX, `search-free-${DATE}.html`), 'utf8');
  const games = parseSteamSearch(html);

  it('keeps the free row from the live fixture and drops the priced row', () => {
    expect(games.map((g) => g.title)).toEqual(['Vampire Party']);
    expect(games[0]!.key).toBe('5711280');
  });

  it('strips the ?snr= query from links', () => {
    expect(games[0]!.url).toBe('https://store.steampowered.com/app/5711280/Vampire_Party/');
    expect(stripSteamQuery('https://store.steampowered.com/app/1/X/?snr=abc&x=1')).toBe('https://store.steampowered.com/app/1/X/');
  });

  it('reads traits from data-ds-tagids and data-ds-descids', () => {
    expect(games[0]!.traits?.tags).toContain('7178');
    expect(games[0]!.traits?.mature).toBe(false);
  });

  it('excludes .ds_owned rows', () => {
    const row = `<a class="search_result_row ds_owned" href="https://store.steampowered.com/app/10/Owned/" data-ds-appid="10" data-price-final="0"><span class="title">Owned</span></a>`;
    const free = `<a class="search_result_row" href="https://store.steampowered.com/app/11/Fresh/" data-ds-appid="11" data-price-final="0"><span class="title">Fresh</span></a>`;
    const out = parseSteamSearch(`<div id="search_result_container">${row}${free}</div>`);
    expect(out.map((g) => g.title)).toEqual(['Fresh']);
  });

  it('an empty container means no results, not a store change', () => {
    expect(parseSteamSearch('<div id="search_result_container"></div>')).toEqual([]);
  });

  it('a missing container throws StoreChangedError', () => {
    expect(() => parseSteamSearch('<html><body>Changed</body></html>')).toThrow(StoreChangedError);
  });

  it('marks mature descriptors', () => {
    const row = `<a class="search_result_row" href="https://store.steampowered.com/app/12/Gore/" data-ds-appid="12" data-price-final="0" data-ds-descids="[4]" data-ds-tagids="[1]"><span class="title">Gore</span></a>`;
    const out = parseSteamSearch(`<div id="search_result_container">${row}</div>`);
    expect(out[0]!.traits?.mature).toBe(true);
  });

  it('drops a row with no price attribute and a non-zero displayed price', () => {
    const row = `<a class="search_result_row" href="https://store.steampowered.com/app/13/Paid/" data-ds-appid="13"><span class="title">Paid</span><div class="discount_final_price">$4.99</div></a>`;
    expect(parseSteamSearch(`<div id="search_result_container">${row}</div>`)).toEqual([]);
  });

  it('reads Steam login state: true, false, unknown', () => {
    expect(readSteamLoginState(docFromHtml('<div id="global_actions"><div id="account_pulldown"></div></div>').doc)).toBe(true);
    expect(readSteamLoginState(docFromHtml('<div id="global_actions"><a href="/login/">login</a></div>').doc)).toBe(false);
    expect(readSteamLoginState(docFromHtml('<div id="other"></div>').doc)).toBe(null);
  });
});

describe('Steam free offer detection', () => {
  const freeBlock = `<div class="game_area_purchase_game"><div class="discount_pct">-100%</div><a href="javascript:addToCart(999)">Add to Account</a></div>`;
  const paidBlock = `<div class="game_area_purchase_game"><div class="discount_pct">-75%</div><a href="javascript:addToCart(111)">Add to Cart</a></div>`;

  it('finds the -100% block', () => {
    const { doc } = docFromHtml(`<html><body>${paidBlock}${freeBlock}</body></html>`);
    expect(findFreeSteamOffer(doc)?.subId).toBe('999');
  });

  it('returns null when only paid blocks exist', () => {
    const { doc } = docFromHtml(`<html><body>${paidBlock}</body></html>`);
    expect(findFreeSteamOffer(doc)).toBe(null);
  });
});

describe('Steam free license POST', () => {
  function formDoc(action: string, name = 'add_to_cart_999'): Document {
    return docFromHtml(
      `<html><body><form name="${name}" action="${action}" method="POST"><input type="hidden" name="subid" value="999"><input type="hidden" name="sessionid" value="abc"></form></body></html>`,
    ).doc;
  }

  it('posts to the same-origin /freelicense/ form and reports ok', async () => {
    const fetchMock = vi.fn(async () => new Response('{"success":1}', { status: 200 }));
    const result = await addFreeLicenseInMainWorld(formDoc('/freelicense/addfreelicense/999/'), '999', fetchMock as unknown as typeof fetch);
    expect(result).toBe('ok');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://store.steampowered.com/freelicense/addfreelicense/999/');
    expect(init.method).toBe('POST');
    expect(String(init.body)).toContain('subid=999');
  });

  it('rejects a foreign origin', async () => {
    const fetchMock = vi.fn();
    const result = await addFreeLicenseInMainWorld(formDoc('https://evil.example/freelicense/x/'), '999', fetchMock as unknown as typeof fetch);
    expect(result).toBe('invalid-form');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects a non-/freelicense/ path', async () => {
    const fetchMock = vi.fn();
    const result = await addFreeLicenseInMainWorld(formDoc('/cart/addtocart/999/'), '999', fetchMock as unknown as typeof fetch);
    expect(result).toBe('invalid-form');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects a missing form or bad subId', async () => {
    const fetchMock = vi.fn();
    expect(await addFreeLicenseInMainWorld(formDoc('/freelicense/x/'), '111', fetchMock as unknown as typeof fetch)).toBe('invalid-form');
    expect(await addFreeLicenseInMainWorld(formDoc('/freelicense/x/'), 'abc', fetchMock as unknown as typeof fetch)).toBe('invalid-form');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('detects a redirect to /login as signed out', async () => {
    const res = new Response('', { status: 200 });
    Object.defineProperty(res, 'url', { value: 'https://store.steampowered.com/login/?redir=freelicense' });
    const fetchMock = vi.fn(async () => res);
    expect(await addFreeLicenseInMainWorld(formDoc('/freelicense/addfreelicense/999/'), '999', fetchMock as unknown as typeof fetch)).toBe('signed-out');
  });

  it('reports rejected on a network error or success:0', async () => {
    const failing = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    expect(await addFreeLicenseInMainWorld(formDoc('/freelicense/addfreelicense/999/'), '999', failing as unknown as typeof fetch)).toBe('rejected');
    const zero = vi.fn(async () => new Response('{"success":0}', { status: 200 }));
    expect(await addFreeLicenseInMainWorld(formDoc('/freelicense/addfreelicense/999/'), '999', zero as unknown as typeof fetch)).toBe('rejected');
  });
});

describe('Steam claim page flow', () => {
  function ctx(nowRef = { t: 0 }): ContentCtx {
    return {
      now: () => nowRef.t,
      bringToFront: async () => undefined,
      sleep: async (ms: number) => {
        nowRef.t += ms;
      },
    };
  }

  it('claims a free offer through the form', async () => {
    const { doc } = docFromHtml(
      `<html><body><div id="global_actions"><div id="account_pulldown"></div></div><div class="game_area_purchase_game"><div class="discount_pct">-100%</div><a href="javascript:addToCart(999)">Add</a><form name="add_to_cart_999" action="/freelicense/addfreelicense/999/"><input type="hidden" name="subid" value="999"></form></div></body></html>`,
    );
    const fetchMock = vi.fn(async () => new Response('{"success":1}', { status: 200 }));
    const outcome = await claimSteamPage(ctx(), doc, fetchMock as unknown as typeof fetch);
    expect(outcome).toEqual({ kind: 'claimed' });
  });

  it('reports signed out when the page has no account pulldown', async () => {
    const { doc } = docFromHtml('<html><body><div id="global_actions"><a href="/login">Login</a></div></body></html>');
    expect(await claimSteamPage(ctx(), doc, vi.fn() as unknown as typeof fetch)).toEqual({ kind: 'signed-out' });
  });

  it('reports already-owned when the page says so', async () => {
    const { doc } = docFromHtml(
      '<html><body><div id="global_actions"><div id="account_pulldown"></div></div><div class="game_area_purchase_game"><div class="game_purchase_status"><span class="owned">In library</span></div></div><p>This item is already in your Steam library</p></body></html>',
    );
    expect(isSteamOwned(doc)).toBe(true);
    expect(await claimSteamPage(ctx(), doc, vi.fn() as unknown as typeof fetch)).toEqual({ kind: 'already-owned' });
  });

  it('reports a store change when no free offer is on the page', async () => {
    const { doc } = docFromHtml(
      '<html><body><div id="global_actions"><div id="account_pulldown"></div></div><div class="game_area_purchase_game"><div class="discount_pct">-50%</div><a href="javascript:addToCart(111)">Add</a></div></body></html>',
    );
    const outcome = await claimSteamPage(ctx(), doc, vi.fn() as unknown as typeof fetch);
    expect(outcome.kind).toBe('store-changed');
  });

  it('answers an age gate once and reports a store change if it appears again', async () => {
    const html = '<html><head><title>Age Check</title></head><body><div id="app_agegate"><select id="ageDay"></select><select id="ageMonth"></select><select id="ageYear"></select><a id="view_product_page_btn">View Page</a></div></body></html>';
    const { doc, window } = docFromHtml(html);
    expect(isSteamAgeCheckPage(doc)).toBe(true);
    const first = answerSteamAgeGate(doc);
    expect(first).toBe('answered');
    expect(window.sessionStorage.getItem('lootclaimer-steam-age-answered')).toBe('1');
    const outcome = await claimSteamPage(ctx(), doc, vi.fn() as unknown as typeof fetch);
    expect(outcome).toMatchObject({ kind: 'store-changed' });
  });
});
