import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Window } from 'happy-dom';
import { StoreChangedError } from '@/core/errors';
import { parseGogGiveaway, parseGiveawayClaim, parseGiveawayStatus, listGog } from '@/adapters/gog/giveaway';
import { setReactInputValue, isGogRedeemUrl, redeemGogCode, findButtonByText } from '@/adapters/gog/redeem';
import { claimGogPage, readGogLoginState } from '@/adapters/gog/claim.content';

const FIX = join(process.cwd(), 'tests/fixtures/gog');
const NOW = Date.parse('2026-12-20T12:00:00Z');

function stateHtml(state: unknown): string {
  return `<html><body><script id="gogcom-store-state" type="application/json">${JSON.stringify(state)}</script></body></html>`;
}

function shapeB(sections: unknown[]): string {
  return stateHtml({ page: { sections } });
}

describe('GOG giveaway from the live homepage fixture', () => {
  const html = readFileSync(join(FIX, 'home-2026-12-20.html'), 'utf8');
  const game = parseGogGiveaway(html, NOW);

  it('finds the GIVEAWAY_SECTION in the live store state', () => {
    expect(game).toBeTruthy();
    expect(game!.platform).toBe('gog');
    expect(game!.title).toBe('Circle Empires');
    expect(game!.key).toBe('1625340469');
    expect(game!.url).toBe('https://www.gog.com/en/game/circle_empires');
    expect(game!.endDate).toBe('2026-12-21T16:00:59.000+02:00');
    expect(game!.imageUrl).toContain('images.gog-statics.com');
  });

  it('drops the giveaway once endDate is past', () => {
    expect(parseGogGiveaway(html, Date.parse('2026-12-22T00:00:00Z'))).toBe(null);
  });
});

describe('GOG giveaway parsing edge cases', () => {
  it('returns null when no giveaway section is present', () => {
    expect(parseGogGiveaway(shapeB([{ type: 'HERO_SECTION' }, { type: 'PRODUCTS_SECTION' }]), NOW)).toBe(null);
  });

  it('supports the documented page.sections shape with product and endDate', () => {
    const html = shapeB([
      {
        type: 'GIVEAWAY_SECTION',
        properties: {
          endDate: '2026-12-27T16:00:00Z',
          product: { id: '123', title: 'Freebie', slug: 'freebie', coverHorizontal: 'https://img/x.png' },
        },
      },
    ]);
    const game = parseGogGiveaway(html, NOW);
    expect(game?.title).toBe('Freebie');
    expect(game?.url).toBe('https://www.gog.com/en/game/freebie');
  });

  it('throws StoreChangedError when the state script is missing', () => {
    expect(() => parseGogGiveaway('<html><body>no state</body></html>', NOW)).toThrow(StoreChangedError);
  });

  it('throws StoreChangedError when the state is not JSON', () => {
    expect(() => parseGogGiveaway('<script id="gogcom-store-state">{oops</script>', NOW)).toThrow(StoreChangedError);
  });

  it('throws StoreChangedError when the structure is missing sections', () => {
    expect(() => parseGogGiveaway(stateHtml({ page: { nope: true } }), NOW)).toThrow(StoreChangedError);
    expect(() => parseGogGiveaway(stateHtml({ somethingElse: 1 }), NOW)).toThrow(StoreChangedError);
  });

  it('throws StoreChangedError when the giveaway section has no product', () => {
    expect(() => parseGogGiveaway(shapeB([{ type: 'GIVEAWAY_SECTION', properties: {} }]), NOW)).toThrow(StoreChangedError);
  });
});

describe('GOG status and claim mapping', () => {
  it('maps /giveaway/status responses', () => {
    expect(parseGiveawayStatus(401, '')).toBe('signed-out');
    expect(parseGiveawayStatus(403, '')).toBe('signed-out');
    expect(parseGiveawayStatus(404, '')).toBe('none');
    expect(parseGiveawayStatus(200, '{"isClaimed":true}')).toBe('claimed');
    expect(parseGiveawayStatus(200, '{"isClaimed":false}')).toBe('available');
    expect(parseGiveawayStatus(200, '{}')).toBe('unknown');
    expect(parseGiveawayStatus(200, 'not json')).toBe('unknown');
    expect(parseGiveawayStatus(500, '')).toBe('unknown');
  });

  it('maps /giveaway/claim responses', () => {
    expect(parseGiveawayClaim(200, '{}')).toBe('claimed');
    expect(parseGiveawayClaim(200, '')).toBe('claimed');
    expect(parseGiveawayClaim(200, '{"message":"already claimed"}')).toBe('already-claimed');
    expect(parseGiveawayClaim(400, 'Gift already claimed by you')).toBe('already-claimed');
    expect(parseGiveawayClaim(401, '')).toBe('signed-out');
    expect(parseGiveawayClaim(403, '')).toBe('signed-out');
    expect(parseGiveawayClaim(200, '{"message":"something else"}')).toBe('failed');
    expect(parseGiveawayClaim(500, '{}')).toBe('failed');
  });
});

describe('GOG redeem helpers', () => {
  it('writes the code through the native value setter so React sees it', () => {
    const win = new Window({ url: 'https://www.gog.com/en/redeem?code=ABC' });
    win.document.write('<html><body><input id="codeInput" /></body></html>');
    win.document.close();
    const doc = win.document as unknown as Document;
    const input = doc.querySelector('#codeInput') as HTMLInputElement;
    let inputEvents = 0;
    input.addEventListener('input', () => inputEvents++);
    setReactInputValue(doc, input, 'ABCD-1234');
    expect(input.value).toBe('ABCD-1234');
    expect(inputEvents).toBe(1);
  });

  it('recognises redeem pages and rejects ?code= URL redemption in claimGogPage', async () => {
    expect(isGogRedeemUrl('https://www.gog.com/en/redeem?code=XYZ')).toBe(true);
    expect(isGogRedeemUrl('https://www.gog.com/de-DE/redeem/')).toBe(true);
    expect(isGogRedeemUrl('https://www.gog.com/en/game/circle_empires')).toBe(false);
    const win = new Window({ url: 'https://www.gog.com/en/redeem?code=XYZ-123' });
    expect(await claimGogPage({ now: () => 0, sleep: async () => {}, bringToFront: async () => {} }, win.document as unknown as Document)).toEqual({ kind: 'unconfirmed' });
  });

  it('requires visible new .success-message and ignores stale FAQ rejection text or owned-count bumps', async () => {
    let t = 0;
    const clock = { now: () => t, sleep: async (ms: number) => { t += ms; } };
    const win = new Window({ url: 'https://www.gog.com/en/redeem' });
    win.document.write('<html><body><div class="success-message" hidden>Old</div><p>Expired codes cannot be used.</p><input id="codeInput" /><button hidden>Continue</button><button>Continue</button></body></html>');
    win.document.close();
    const doc = win.document as unknown as Document;
    expect(findButtonByText(doc, /^continue$/i)?.hidden).toBe(false);
    const buttons = doc.querySelectorAll('button');
    buttons[1]!.addEventListener('click', () => {
      const redeem = doc.createElement('button');
      redeem.textContent = 'Redeem';
      redeem.addEventListener('click', () => {
        // Simulate unrelated owned game increment without explicit .success-message
      });
      doc.body.append(redeem);
    });
    const fetchMock = async () => Response.json({ owned: [1, 2, 3] });
    expect((await redeemGogCode('ABCD-1234', { doc, fetchImpl: fetchMock, timeoutMs: 2500, ...clock })).ok).toBe(false);

    t = 0;
    const win2 = new Window({ url: 'https://www.gog.com/en/redeem' });
    win2.document.write('<html><body><p>What if your code is expired?</p><input id="codeInput" /><button>Continue</button></body></html>');
    win2.document.close();
    const doc2 = win2.document as unknown as Document;
    doc2.querySelector('button')!.addEventListener('click', () => {
      const redeem = doc2.createElement('button');
      redeem.textContent = 'Redeem';
      redeem.addEventListener('click', () => {
        const msg = doc2.createElement('div');
        msg.className = 'success-message';
        msg.textContent = 'Redeemed!';
        doc2.body.append(msg);
      });
      doc2.body.append(redeem);
    });
    expect((await redeemGogCode('ABCD-1234', { doc: doc2, fetchImpl: fetchMock, timeoutMs: 3000, ...clock })).ok).toBe(true);
  });

  it('rejects unsafe slugs and insecure imageUrl, and drops giveaway when /giveaway/status is 404', async () => {
    expect(() => parseGogGiveaway(shapeB([{
      type: 'GIVEAWAY_SECTION',
      properties: { product: { id: '1', title: 'Bad', slug: '../evil' } },
    }]), NOW)).toThrow(StoreChangedError);
    const insecure = parseGogGiveaway(shapeB([{
      type: 'GIVEAWAY_SECTION',
      properties: { product: { id: '1', title: 'Ok', slug: 'ok_game', coverHorizontal: 'http://insecure.example/x.png' } },
    }]), NOW);
    expect(insecure?.imageUrl).toBeUndefined();
    const html = shapeB([{ type: 'GIVEAWAY_SECTION', properties: { product: { id: '1', title: 'Ended', slug: 'ended' } } }]);
    const list = await listGog({
      now: NOW,
      fetch: async (url) => String(url).includes('/giveaway/status') ? new Response('', { status: 404 }) : new Response(html),
    });
    expect(list.current).toEqual([]);
  });

  it('reads GOG login state and ignores hidden login controls', () => {
    const loginWin = new Window();
    loginWin.document.write('<div hidden><a class="menu-user__login">Sign in</a></div><div class="menu-user__avatar"></div>');
    expect(readGogLoginState(loginWin.document as unknown as Document)).toBe(true);
    const anonWin = new Window();
    anonWin.document.write('<a class="menu-user__login">Sign in</a>');
    expect(readGogLoginState(anonWin.document as unknown as Document)).toBe(false);
    const emptyWin = new Window();
    emptyWin.document.write('<div></div>');
    expect(readGogLoginState(emptyWin.document as unknown as Document)).toBe(null);
  });
});

it('waits for the GOG v3 menu and prioritizes its logged-in state over hidden sign-in controls', () => {
  document.body.innerHTML = '<nav class="menu-v3 menu-v3--auth-pending"><button class="menu-v3__top-bar-anonymous-only"></button></nav>';
  expect(readGogLoginState(document)).toBeNull();
  document.querySelector('nav')!.className = 'menu-v3 menu-v3--logged-in';
  expect(readGogLoginState(document)).toBe(true);
  document.querySelector('nav')!.className = 'menu-v3';
  expect(readGogLoginState(document)).toBe(false);
});

it('ignores nested GOG section payloads when the page has no giveaway', () => {
  const page = 'sections.gog/v1/pages/2f';
  expect(parseGogGiveaway(stateHtml({
    [page + '/sections/hero?locale=en']: {body:{properties:{},colors:{}}},
    [page + '?locale=en']: {body:{sections:[{sectionType:'HERO_SECTION'}]}},
  }), NOW)).toBeNull();
});
it('matches the exact giveaway section, not a similar ID', () => {
  const page = 'sections.gog/v1/pages/2f';
  const section = (id:string) => ({body:{properties:{product:{id,title:id,slug:id}}}});
  expect(parseGogGiveaway(stateHtml({
    [page]:{body:{sections:[{sectionType:'GIVEAWAY_SECTION',sectionId:'abc'}]}},
    [page+'/sections/abc123']:section('wrong'),
    [page+'/sections/abc?locale=en']:section('right'),
  }),NOW)?.key).toBe('right');
});
