import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Window } from 'happy-dom';
import { NetworkError, StoreChangedError } from '@/core/errors';
import { parseIndieGalaFreebies } from '@/adapters/indiegala/list';
import {
  addToLibraryUrl,
  mapAddToLibrary,
  readCsrfToken,
  readIndieGalaLoginState,
} from '@/adapters/indiegala/claim.content';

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

  it('www subdomain: only .logged counts as signed in', () => {
    expect(readIndieGalaLoginState(doc('<div class="logged"></div>'), 'www.indiegala.com')).toBe(true);
    expect(readIndieGalaLoginState(doc('<div class="header-top-notlogged"></div>'), 'www.indiegala.com')).toBe(null);
  });

  it('reads the CSRF token from the hidden input', () => {
    expect(readCsrfToken(doc('<form><input type="hidden" name="csrfmiddlewaretoken" value="tok123"></form>'))).toBe('tok123');
    expect(readCsrfToken(doc('<div></div>'))).toBe('');
  });
});
