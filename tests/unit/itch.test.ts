import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Window } from 'happy-dom';
import { StoreChangedError } from '@/core/errors';
import { parseItchFree } from '@/adapters/itch/list';
import { findItchClaimButton, findItchContinueLink, isItchOwned } from '@/adapters/itch/claim.content';
import { ADAPTERS, getAdapter } from '@/core/registry';

const FIX = join(process.cwd(), 'tests/fixtures/itch');

function doc(html: string) {
  const win = new Window({ url: 'https://rosesrot.itch.io/killer-chat' });
  win.document.write(html);
  win.document.close();
  return win.document as unknown as Document;
}

describe('itch.io free listing (live fixture)', () => {
  const html = readFileSync(join(FIX, 'free-2026-12-20.html'), 'utf8');
  const games = parseItchFree(html);

  it('parses the game grid', () => {
    expect(games.length).toBeGreaterThan(3);
    const first = games.find((g) => g.title === 'Killer Chat! Original Edition');
    expect(first).toBeTruthy();
    expect(first!.platform).toBe('itch');
    expect(first!.url).toBe('https://rosesrot.itch.io/killer-chat');
    expect(first!.key).toBe('2979281');
    expect(first!.imageUrl).toContain('img.itch.zone');
  });

  it('every game has a unique key, title and https URL', () => {
    const keys = new Set(games.map((g) => g.key));
    expect(keys.size).toBe(games.length);
    for (const g of games) {
      expect(g.title.length).toBeGreaterThan(0);
      expect(g.url.startsWith('https://')).toBe(true);
    }
  });

  it('throws StoreChangedError when the grid is missing', () => {
    expect(() => parseItchFree('<html><body>Changed layout</body></html>')).toThrow(StoreChangedError);
  });

  it('an empty grid means no games', () => {
    expect(parseItchFree('<div class="game_grid_widget"></div>')).toEqual([]);
  });
});

describe('itch.io claim helpers', () => {
  it('finds the download/claim button', () => {
    const page = doc('<html><body><a class="button download_btn" href="#">Download or claim</a></body></html>');
    expect(findItchClaimButton(page)?.textContent?.trim()).toBe('Download or claim');
  });

  it('finds the "No thanks" continue link', () => {
    const page = doc('<html><body><div class="lightbox"><a class="button">No thanks, just take me to the downloads</a></div></body></html>');
    expect(findItchContinueLink(page)).toBeTruthy();
  });

  it('detects an owned game', () => {
    expect(isItchOwned(doc('<html><body><p>You own this game</p></body></html>'))).toBe(true);
    expect(isItchOwned(doc('<html><body><p>Name your own price</p></body></html>'))).toBe(false);
  });
});

describe('itch.io registration (extensibility proof)', () => {
  it('is listed through the registry only', () => {
    expect(ADAPTERS.map((a) => a.id)).toContain('itch');
    const adapter = getAdapter('itch');
    expect(adapter?.accessGroup).toBe('itch');
    expect(adapter?.claimMode).toBe('tab');
    expect(adapter?.contentMatches[0]).toBe('https://itch.io/*');
  });
});
