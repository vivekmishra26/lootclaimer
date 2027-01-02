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
import { claimSteamPage } from '@/adapters/steam/claim.content';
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

  it('retains explicit ownership on free Steam rows', () => {
    const row = `<a class="search_result_row ds_owned" href="https://store.steampowered.com/app/10/Owned/" data-ds-appid="10" data-price-final="0"><span class="title">Owned</span><div class="discount_pct" aria-hidden="true">-100%</div></a>`;
    const free = `<a class="search_result_row" href="https://store.steampowered.com/app/11/Fresh/" data-ds-appid="11" data-price-final="0"><span class="title">Fresh</span><div class="discount_pct" aria-hidden="true">-100%</div></a>`;
    const out = parseSteamSearch(`<div id="search_result_container">${row}${free}</div>`);
    expect(out.map((g) => g.title)).toEqual(['Owned', 'Fresh']);
    expect(out[0]?.extra?.owned).toBe(true);
    expect(out[1]?.extra?.owned).toBeUndefined();
  });

  it('an empty container means no results, not a store change', () => {
    expect(parseSteamSearch('<div id="search_result_container"></div>')).toEqual([]);
  });

  it('a missing container throws StoreChangedError', () => {
    expect(() => parseSteamSearch('<html><body>Changed</body></html>')).toThrow(StoreChangedError);
  });

  it('marks mature descriptors', () => {
    const row = `<a class="search_result_row" href="https://store.steampowered.com/app/12/Gore/" data-ds-appid="12" data-price-final="0" data-ds-descids="[4]" data-ds-tagids="[1]"><span class="title">Gore</span><div class="discount_pct" aria-hidden="true">-100%</div></a>`;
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
  const freeBlock = `<div class="game_area_purchase_game"><div class="discount_block" data-price-final="0"><div class="discount_pct" aria-hidden="true">-100%</div><div class="discount_prices" aria-hidden="true"><div class="discount_original_price">$1.99</div><div class="discount_final_price">$0.00</div></div><span class="discount_aria_label">100% off. $1.99 normally, discounted to $0.00</span></div><a href="javascript:addToCart(999)">Add to Account</a></div>`;
  const paidBlock = `<div class="game_area_purchase_game"><div class="discount_pct" aria-hidden="true">-75%</div><a href="javascript:addToCart(111)">Add to Cart</a></div>`;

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

  it.each(['', '{}', '<html>Service unavailable</html>'])('does not confirm an ambiguous response %s', async body => {
    const result = await addFreeLicenseInMainWorld(formDoc('/freelicense/addfreelicense/999/'), '999', (async () => new Response(body)) as typeof fetch);
    expect(result).toBe('unconfirmed');
  });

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

  it('distinguishes a lost response from an explicit rejection', async () => {
    const failing = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    expect(await addFreeLicenseInMainWorld(formDoc('/freelicense/addfreelicense/999/'), '999', failing as unknown as typeof fetch)).toBe('unconfirmed');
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
      `<html><body><div id="global_actions"><div id="account_pulldown"></div></div><div class="game_area_purchase_game"><div class="discount_block" data-price-final="0"><div class="discount_pct" aria-hidden="true">-100%</div><div class="discount_final_price">$0.00</div></div><a href="javascript:addToCart(999)">Add</a><form name="add_to_cart_999" action="/freelicense/addfreelicense/999/"><input type="hidden" name="subid" value="999"><input type="hidden" name="sessionid" value="abc"></form></div></body></html>`,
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

  it('leaves age confirmation to the user', async () => {
    const html = '<html><head><title>Age Check</title></head><body><div id="app_agegate"><select id="ageDay"></select><select id="ageMonth"></select><select id="ageYear"></select><a id="view_product_page_btn">View Page</a></div></body></html>';
    const { doc, window } = docFromHtml(html);
    expect(isSteamAgeCheckPage(doc)).toBe(true);
    const clicked = vi.fn();
    doc.querySelector('#view_product_page_btn')!.addEventListener('click', clicked);
    const outcome = await claimSteamPage(ctx(), doc, vi.fn() as unknown as typeof fetch);
    expect(outcome).toEqual({ kind: 'needs-user', reason: 'age-check' });
    expect(clicked).not.toHaveBeenCalled();
    expect(window.sessionStorage.getItem('lootclaimer-steam-age-answered')).toBeNull();
  });
});

describe('Steam review threshold percentages', () => {
  it('uses counts instead of Steam rating categories and rejects missing evidence', async () => {
    const {fetchSteamReviewScore} = await import('@/adapters/steam/list');
    for (const [summary, score] of [
      [{review_score:8,total_positive:95,total_reviews:100},95],
      [{review_score:8},null],
      [{total_positive:1,total_reviews:0},null],
      [{total_positive:15,total_reviews:10},null],
    ] as const) {
      expect(await fetchSteamReviewScore(async () => Response.json({query_summary:summary}), '1')).toBe(score);
    }
  });
  it('reads a score from search without an extra network request', async () => {
    const {listSteam} = await import('@/adapters/steam/list');
    const html='<div id="search_result_container"><a class="search_result_row" href="https://store.steampowered.com/app/1/" data-price-final="0"><span class="title">Example</span><div class="discount_pct" aria-hidden="true">-100%</div><span class="search_review_summary" data-tooltip-html="Positive&lt;br&gt;94% of the 1,000 user reviews for this game are positive."></span></a></div>';
    const fetch=vi.fn(async()=>new Response(html));
    const games=await listSteam({fetch,now:1,steamReviewThreshold:80});
    expect(games.current[0]?.traits?.reviewScore).toBe(94);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe('Steam price conflicts', () => {
  it.each([
    ['0', '$4.99', '0'],
    ['0', '$0.00', '499'],
    ['0', 'Price pending', '0'],
    ['invalid', '$0.00', '0'],
    ['499', 'Free', '0'],
  ])('drops a listing when %s, %s and %s do not agree on zero', (row, price, nested) => {
    const html = `<div id="search_result_container"><a class="search_result_row" href="https://store.steampowered.com/app/12/" data-price-final="${row}"><span class="title">Test</span><div class="discount_block" data-price-final="${nested}"><span class="discount_final_price">${price}</span></div></a></div>`;
    expect(parseSteamSearch(html)).toEqual([]);
  });

  it.each(['<span class="discount_final_price">$4.99</span>', '<div data-price-final="499"></div>', '<span class="discount_final_price">unknown</span>'])(
    'never submits a free license when a full discount conflicts with %s',
    async (markup) => {
      const { doc } = docFromHtml(`<div class="game_area_purchase_game"><div class="discount_pct">-100%</div>${markup}
        <a href="javascript:addToCart(999)">Add</a><form name="add_to_cart_999" action="/freelicense/addfreelicense/999/"></form></div>`);
      const post = vi.fn(async () => new Response('{"success":1}'));
      expect((await claimSteamPage({now: () => 0, sleep: async () => {}, bringToFront: async () => {}}, doc, post)).kind).toBe('priced');
      expect(post).not.toHaveBeenCalled();
    },
  );
});

describe('Wave 2 Steam reliability regressions', () => {
  it('ES-01: accepts real Steam aria-hidden discount_pct while still rejecting hidden and display:none badges', () => {
    const searchHtml = readFileSync(join(FIX, `search-free-${DATE}.html`), 'utf8');
    const blockMatch = searchHtml.match(/<div class="discount_block search_discount_block" data-price-final="0"[\s\S]*?<\/div>\s*<\/div>/);
    expect(blockMatch).toBeTruthy();
    const real = docFromHtml(`<div class="game_area_purchase_game">${blockMatch![0]}<a href="javascript:addToCart(555)">Add to Account</a></div>`).doc;
    expect(findFreeSteamOffer(real)?.subId).toBe('555');

    const attrHidden = docFromHtml(`<div class="game_area_purchase_game"><div class="discount_pct" hidden>-100%</div><div class="discount_final_price">$0.00</div><a href="javascript:addToCart(555)">Add</a></div>`).doc;
    const cssHidden = docFromHtml(`<div class="game_area_purchase_game"><div class="discount_pct" style="display:none">-100%</div><div class="discount_final_price">$0.00</div><a href="javascript:addToCart(555)">Add</a></div>`).doc;
    expect(findFreeSteamOffer(attrHidden)).toBeNull();
    expect(findFreeSteamOffer(cssHidden)).toBeNull();
  });

  it('ES-07 & ES-21: requires zero final price, preserves earlier conflict, checks navdata_appid, sessionid, and login error fields', async () => {
    const { inspectSteamOffer } = await import('@/adapters/steam/freeLicense');
    expect(inspectSteamOffer(docFromHtml('<div class="game_area_purchase_game"><div class="discount_pct">-100%</div><a href="javascript:addToCart(1)">Add</a></div>').doc)).toBeNull();
    const conflictFirst = docFromHtml(
      '<div class="game_area_purchase_game"><div class="discount_pct">-100%</div><div class="discount_final_price">$4.99</div><a href="javascript:addToCart(1)">Add</a></div>' +
      '<div class="game_area_purchase_game"><div class="discount_pct">-100%</div><div class="discount_final_price">$0.00</div><a href="javascript:addToCart(2)">Add</a></div>',
    ).doc;
    expect(inspectSteamOffer(conflictFirst)).toBe('conflict');

    const mismatchForm = docFromHtml(
      '<form name="add_to_cart_999" action="/freelicense/addfreelicense/999/"><input type="hidden" name="navdata_appid" value="123"><input type="hidden" name="subid" value="999"><input type="hidden" name="sessionid" value="abc"></form>',
    ).doc;
    const post = vi.fn(async () => new Response('{"success":0,"msg":"already owns login bundle"}'));
    expect(await addFreeLicenseInMainWorld(mismatchForm, '999', post, undefined, '999')).toBe('invalid-form');
    expect(post).not.toHaveBeenCalled();

    const noSession = docFromHtml(
      '<form name="add_to_cart_999" action="/freelicense/addfreelicense/999/"><input type="hidden" name="subid" value="999"></form>',
    ).doc;
    expect(await addFreeLicenseInMainWorld(noSession, '999', post)).toBe('invalid-form');
    expect(post).not.toHaveBeenCalled();

    const validForm = docFromHtml(
      '<form name="add_to_cart_999" action="/freelicense/addfreelicense/999/"><input type="hidden" name="navdata_appid" value="999"><input type="hidden" name="subid" value="999"><input type="hidden" name="sessionid" value="abc"></form>',
    ).doc;
    expect(await addFreeLicenseInMainWorld(validForm, '999', post, undefined, '999')).toBe('rejected');
  });

  it('ES-12 / SEC-03: drops search rows without -100% discount, free weekend text, or insecure image URLs', () => {
    const html = `<div id="search_result_container">
      <a class="search_result_row" href="https://store.steampowered.com/app/1/F2P/" data-ds-appid="1" data-price-final="0"><span class="title">F2P</span></a>
      <a class="search_result_row" href="https://store.steampowered.com/app/2/Half/" data-ds-appid="2" data-price-final="0"><span class="title">Half</span><div class="discount_pct">-50%</div></a>
      <a class="search_result_row" href="https://store.steampowered.com/app/3/Weekend/" data-ds-appid="3" data-price-final="0"><span class="title">Weekend</span><div class="discount_block"><div class="discount_pct">-100%</div><span>Free Weekend</span></div></a>
      <a class="search_result_row" href="https://store.steampowered.com/app/4/Valid/" data-ds-appid="4" data-price-final="0"><span class="title">Valid</span><div class="search_capsule"><img src="http://evil.test/x.jpg"></div><div class="discount_pct" aria-hidden="true">-100%</div></a>
    </div>`;
    const out = parseSteamSearch(html);
    expect(out.map((g) => g.key)).toEqual(['4']);
    expect(out[0]?.imageUrl).toBeUndefined();
  });

  it('ES-14 / ES-15 / ES-18 / ES-19 / ES-20: structural login, early claim exit, activation visibility, nested owned, disclosure checks', async () => {
    const { readSteamLoginStateHtml } = await import('@/adapters/steam/list');
    expect(readSteamLoginStateHtml('<div id="global_actions"></div><footer><a href="/login/">Sign in</a></footer>')).toBeNull();
    expect(readSteamLoginStateHtml('<div id="global_actions"></div><script>const x = \'id="account_pulldown"\';</script>')).toBeNull();
    expect(readSteamLoginState(docFromHtml('<div id="global_actions"><div id="account_pulldown" hidden></div><a href="/login">Login</a></div>').doc)).toBe(false);

    let now = 0;
    const sleep = vi.fn(async (ms: number) => { now += ms; });
    const signedOutDoc = docFromHtml('<div id="global_actions"><a href="/login">Login</a></div>').doc;
    expect(await claimSteamPage({ now: () => now, sleep, bringToFront: async () => {} }, signedOutDoc, vi.fn())).toEqual({ kind: 'signed-out' });
    expect(now).toBe(0);

    const nestedOwned = docFromHtml('<div class="game_area_already_owned"><span>This item is already in your Steam library</span></div>').doc;
    const dlcOwned = docFromHtml('<div class="game_area_purchase_game"><div class="dlc"><span class="owned">Owned DLC</span></div></div>').doc;
    expect(isSteamOwned(nestedOwned)).toBe(true);
    expect(isSteamOwned(dlcOwned)).toBe(false);

    const { activateSteamKey } = await import('@/adapters/steam/activate');
    const doneDoc = docFromHtml(
      '<div id="global_actions"><div id="account_pulldown"></div></div><div id="registerkey_success">Activation successful</div>',
      'https://store.steampowered.com/account/registerkey',
    ).doc;
    expect((await activateSteamKey({ now: () => 0, sleep: async () => {}, bringToFront: async () => {} }, doneDoc, 'AAAAA-BBBBB-CCCCC')).ok).toBe(true);

    const { aiDisclosure, checkDisclosures } = await import('@/adapters/steam/disclosures');
    expect(aiDisclosure('<div id="appHubAppName">X</div><div id="game_area_description">Y</div><script><h2>AI Generated Content Disclosure</h2></script>')).toBe(false);
    const games: import('@/core/types').FreeGame[] = [{ platform: 'steam', key: '10', title: 'T', url: 'https://store.steampowered.com/app/10/' }];
    await checkDisclosures(games, async () => new Response('<div id="appHubAppName">X</div><div id="game_area_description">Y</div><h2>AI Generated Content Disclosure</h2>'));
    expect(games[0]?.traits?.aiDisclosure).toBeUndefined();
  });
});
