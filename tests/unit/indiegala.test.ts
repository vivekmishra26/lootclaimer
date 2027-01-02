import { describe, it, vi, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Window } from 'happy-dom';
import { NetworkError, StoreChangedError } from '@/core/errors';
import { parseIndieGalaFreebies, listIndieGala } from '@/adapters/indiegala/list';
import {
  addToLibraryUrl,
  claimIndieGalaPage,
  mapAddToLibrary,
  readCsrfToken,
  readIndieGalaLoginState,
} from '@/adapters/indiegala/claim.content';
import { freeSpin, spinWheel } from '@/adapters/indiegala/wheel';
import { StoreRefusedError } from '@/core/errors';

const FIX = join(process.cwd(), 'tests/fixtures/indiegala');

describe('IndieGala freebies listing (live fixture)', () => {
  const html = readFileSync(join(FIX, 'freebies-2026-12-20.html'), 'utf8');
  const games = parseIndieGalaFreebies(html);

  it('parses the cards', () => {
    expect(games.length).toBeGreaterThanOrEqual(3);
    const first = games.find((g) => g.title === 'My Darkest Witch');
    expect(first).toBeTruthy();
    expect(first!.url).toBe('https://freebies.indiegala.com/my-darkest-witch');
    expect(first!.key).toBe('my-darkest-witch');
    expect(first!.extra?.productId).toBe('9303ce41-bad2-40e2-8b3f-728d85fcb2dc');
    expect(first!.extra?.slug).toBe('my-darkest-witch');
    expect(first!.imageUrl).toContain('/imgs/devs/freebies/products/9303ce41-bad2-40e2-8b3f-728d85fcb2dc/');
  });

  it('every parsed game has a title, url and platform', () => {
    for (const g of games) {
      expect(g.title.length).toBeGreaterThan(0);
      expect(g.url.startsWith('https://freebies.indiegala.com/')).toBe(true);
      expect(g.platform).toBe('indiegala');
    }
  });

  it('throws StoreChangedError when the layout is missing', () => {
    expect(() => parseIndieGalaFreebies('<html><body>Totally different page</body></html>')).toThrow(StoreChangedError);
  });

  it('an empty cards container means no freebies', () => {
    expect(parseIndieGalaFreebies('<html><body><div class="products-row"></div></body></html>')).toEqual([]);
  });
});

describe('IndieGala claim response mapping', () => {
  it('maps ok, added and login', () => {
    expect(mapAddToLibrary(200, '{"status":"ok"}')).toBe('ok');
    expect(mapAddToLibrary(200, '{"status":"added"}')).toBe('added');
    expect(mapAddToLibrary(200, '{"status":"login"}')).toBe('login');
  });

  it('404 is an outage (NetworkError), not a store change', () => {
    expect(() => mapAddToLibrary(404, '')).toThrow(NetworkError);
  });

  it('401/403 means signed out; other statuses and odd bodies fail', () => {
    expect(mapAddToLibrary(401, '')).toBe('login');
    expect(mapAddToLibrary(403, '')).toBe('login');
    expect(mapAddToLibrary(500, '{"status":"ok"}')).toBe('failed');
    expect(mapAddToLibrary(200, 'not json')).toBe('failed');
    expect(mapAddToLibrary(200, '{"status":"weird"}')).toBe('failed');
  });

  it('builds the add-to-library URL with the product id and slug', () => {
    expect(addToLibraryUrl('abc-123', 'my-game')).toBe(
      'https://freebies.indiegala.com/developers/ajax/add-to-library/abc-123/my-game/freebies',
    );
  });
});

describe('IndieGala login state and CSRF', () => {
  function doc(html: string) {
    const win = new Window();
    win.document.write(html);
    win.document.close();
    return win.document as unknown as Document;
  }

  it('freebies subdomain: notlogged inside header-top-user means signed out', () => {
    expect(readIndieGalaLoginState(doc('<div class="header-top-user"><div class="header-top-notlogged">Login</div></div>'), 'freebies.indiegala.com')).toBe(false);
  });

  it('freebies subdomain: a logged-in marker means signed in', () => {
    expect(readIndieGalaLoginState(doc('<div class="header-top-user"><span class="header-top-logged"></span></div>'), 'freebies.indiegala.com')).toBe(true);
  });

  it('freebies subdomain: nothing readable means unknown, not signed out', () => {
    expect(readIndieGalaLoginState(doc('<div class="header-top-user"></div>'), 'freebies.indiegala.com')).toBe(null);
  });

  it('www subdomain: only visible header logged marker counts as signed in', () => {
    expect(readIndieGalaLoginState(doc('<header><div class="logged"></div></header>'), 'www.indiegala.com')).toBe(true);
    expect(readIndieGalaLoginState(doc('<div class="logged"></div>'), 'www.indiegala.com')).toBe(null);
    expect(readIndieGalaLoginState(doc('<header><div class="logged" hidden></div></header>'), 'www.indiegala.com')).toBe(null);
    expect(readIndieGalaLoginState(doc('<div class="header-top-notlogged"></div>'), 'www.indiegala.com')).toBe(null);
  });

  it('reads the CSRF token from the hidden input and anchors cookie matching', () => {
    expect(readCsrfToken(doc('<form><input type="hidden" name="csrfmiddlewaretoken" value="tok123"></form>'))).toBe('tok123');
    const cookieDoc = doc('<div></div>');
    Object.defineProperty(cookieDoc, 'cookie', { value: 'bad_csrftoken=wrong; csrftoken=real123' });
    expect(readCsrfToken(cookieDoc)).toBe('real123');
    expect(readCsrfToken(doc('<div></div>'))).toBe('');
  });
});

it('recognizes the signed-in Showcase download panel without posting again', async () => {
  const productId = '9303ce41-bad2-40e2-8b3f-728d85fcb2dc';
  const win = new Window({ url: 'https://freebies.indiegala.com/test' });
  const doc = win.document as unknown as Document;
  doc.body.innerHTML = `<div class="header-top-user"><div class="header-top-userlogged">
    <span class="header-top-userlogged-name">Profile</span></div></div>
    <div class="developer-product-download">To download the game just go to your
    <a href="https://www.indiegala.com/library">Library</a> in the "Showcase" section.</div>`;
  const fetcher = vi.fn();
  expect(await claimIndieGalaPage({
    game: { platform: 'indiegala', key: 'test', title: 'Test', url: doc.URL, extra: { slug: 'test', productId } },
    now: Date.now, bringToFront: async () => {}, sleep: async () => {},
  }, doc, fetcher)).toEqual({ kind: 'already-owned' });
  expect(fetcher).not.toHaveBeenCalled();
});

it('validates listing origins, slugs, image URLs, dedupe and productId', () => {
  const uuid = '9303ce41-bad2-40e2-8b3f-728d85fcb2dc';
  const card = (href: string, img = `https://www.indiegalacdn.com/imgs/devs/freebies/products/${uuid}/prodmain/1.png`) =>
    `<div class="products-col-inner"><div class="product-title">Game</div><a class="fit-click" href="${href}"></a><img data-img-src="${img}"></div>`;
  const html = `<div class="products-row">${[
    card('https://evil.example/a'),
    card('//evil.example/b'),
    card('https://freebies.indiegala.com/nested/slug'),
    card('https://freebies.indiegala.com/missing-id', 'https://www.indiegalacdn.com/other.png'),
    card('https://freebies.indiegala.com/valid-game', `http://insecure.example/products/${uuid}/a.png`),
    card('https://freebies.indiegala.com/valid-game'),
  ].join('')}</div>`;
  const games = parseIndieGalaFreebies(html);
  expect(games).toHaveLength(1);
  expect(games[0]!.key).toBe('valid-game');
  expect(games[0]!.imageUrl).toBeUndefined();
});

it('rejects nested paths, bad productId, mismatched page UUID, hidden Showcase/age-gate, empty CSRF and signed-in 403', async () => {
  const uuid = '9303ce41-bad2-40e2-8b3f-728d85fcb2dc';
  const otherUuid = 'a095a1a9-53c9-45f7-b9f0-8031ed3287f8';
  const makeDoc = (url: string, html: string) => {
    const win = new Window({ url });
    win.document.body.innerHTML = html;
    return win.document as unknown as Document;
  };
  const header = '<div class="header-top-user"><div class="header-top-userlogged"><span class="header-top-userlogged-name">Me</span></div></div>';
  const ctx = (slug = 'test', productId = uuid) => ({
    game: { platform: 'indiegala' as const, key: slug, title: 'Test', url: `https://freebies.indiegala.com/${slug}`, extra: { slug, productId } },
    now: Date.now, bringToFront: async () => {}, sleep: async () => {},
  });
  const fetcher = vi.fn();

  expect(await claimIndieGalaPage(ctx(), makeDoc('https://freebies.indiegala.com/developers/test', header), fetcher)).toMatchObject({ kind: 'store-changed' });
  expect(await claimIndieGalaPage(ctx('test', '123'), makeDoc('https://freebies.indiegala.com/test', header), fetcher)).toMatchObject({ kind: 'store-changed' });
  expect(await claimIndieGalaPage(ctx(), makeDoc('https://freebies.indiegala.com/test', `${header}<img src="https://www.indiegalacdn.com/products/${otherUuid}/a.png">`), fetcher)).toMatchObject({ kind: 'store-changed' });
  expect(await claimIndieGalaPage(ctx(), makeDoc('https://freebies.indiegala.com/test', `${header}<div class="developer-product-download">To download the game just go to your <a hidden href="https://evil.example/library">Library</a> in the "Showcase" section.</div>`), fetcher)).toMatchObject({ kind: 'needs-user' });
  expect(await claimIndieGalaPage(ctx(), makeDoc('https://freebies.indiegala.com/test', `${header}<a class="adult-check-confirm" hidden>Confirm</a>`), fetcher)).toMatchObject({ kind: 'needs-user', reason: 'gate' });
  expect(fetcher).not.toHaveBeenCalled();

  const csrfDoc = makeDoc('https://freebies.indiegala.com/test', `${header}<input name="csrfmiddlewaretoken" value="tok">`);
  fetcher.mockResolvedValueOnce(new Response('CSRF failed', { status: 403 }));
  expect(await claimIndieGalaPage(ctx(), csrfDoc, fetcher)).toMatchObject({ kind: 'failed' });
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it('detects HTTP 200 challenge pages in listIndieGala', async () => {
  await expect(listIndieGala({
    now: 1,
    fetch: async () => new Response('<title>Just a moment...</title>', { status: 200 }),
  })).rejects.toThrow(StoreRefusedError);
});

it('rejects hidden wheel controls, GalaSilver/negated terms, and handles non-key continuation', async () => {
  const win = new Window({ url: 'https://www.indiegala.com/' });
  const doc = win.document as unknown as Document;
  const base = (bottom: string, extra = '', readyAttrs = '') =>
    `<li class="menu-fortune-wheel"><a ${readyAttrs}>Wheel of Fortune ready!</a></li><section class="popup-time-prize"><div class="fortune-wheel-cont"><div class="fortune-wheel-outer"><button>Spin</button></div><div class="fortune-wheel-bottom">${bottom}</div>${extra}</div></section>`;
  for (const html of [
    base('Free spin requires 50 GalaSilver'),
    base('Not a free spin'),
    base('Free spin with any bundle'),
    base('Free spin', '<span>Costs 10 silver</span>'),
    base('Free spin', '', 'hidden'),
  ]) {
    doc.body.innerHTML = html;
    expect(freeSpin(doc)).toBeNull();
  }
  doc.body.innerHTML = base('Free daily spin');
  const button = doc.querySelector('button')!;
  button.onclick = () => {
    doc.querySelector('section')!.insertAdjacentHTML('beforeend', '<div class="fortune-wheel-results"><h4><span>You win:</span><span>10 GalaSilver</span></h4></div>');
  };
  let elapsed = 0;
  const ctx = { now: () => elapsed, sleep: async (ms: number) => { elapsed += ms; }, bringToFront: async () => {} };
  expect((await spinWheel(ctx, doc, async () => true)).kind).toBe('wheel-reward');
  expect((await spinWheel(ctx, doc, async () => true)).kind).toBe('wheel-reward');
});
