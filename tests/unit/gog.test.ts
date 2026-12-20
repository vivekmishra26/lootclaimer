import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Window } from 'happy-dom';
import { StoreChangedError } from '@/core/errors';
import { parseGogGiveaway, parseGiveawayClaim, parseGiveawayStatus } from '@/adapters/gog/giveaway';
import { setReactInputValue, codeFromRedeemUrl, isGogRedeemUrl } from '@/adapters/gog/redeem';
import { readGogLoginState } from '@/adapters/gog/claim.content';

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

  it('reads the code from a redeem URL and recognises redeem pages', () => {
    expect(codeFromRedeemUrl('https://www.gog.com/en/redeem?code=XYZ-123')).toBe('XYZ-123');
    expect(codeFromRedeemUrl('https://www.gog.com/en/redeem')).toBe(null);
    expect(isGogRedeemUrl('https://www.gog.com/en/redeem?code=XYZ')).toBe(true);
    expect(isGogRedeemUrl('https://www.gog.com/en/game/circle_empires')).toBe(false);
  });

  it('reads GOG login state', () => {
    const loginWin = new Window();
    loginWin.document.write('<div class="menu-user__avatar"></div>');
    expect(readGogLoginState(loginWin.document as unknown as Document)).toBe(true);
    const anonWin = new Window();
    anonWin.document.write('<a class="menu-user__login">Sign in</a>');
    expect(readGogLoginState(anonWin.document as unknown as Document)).toBe(false);
    const emptyWin = new Window();
    emptyWin.document.write('<div></div>');
    expect(readGogLoginState(emptyWin.document as unknown as Document)).toBe(null);
  });
});
