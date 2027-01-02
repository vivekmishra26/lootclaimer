import { describe, it, expect, beforeEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { fakeBrowser } from 'wxt/testing';
import { GamesList } from '@/components/GamesList.tsx';
import { GameCard } from '@/components/GameCard.tsx';
import { createDefaults, type StorageSchema } from '@/core/storage';
import { buildGamesFeed, storesWithGames, unclaimedCount } from '@/core/gameView';
import type { FreeGame } from '@/core/types';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const NOW = Date.parse('2026-12-20T12:00:00Z');

function g(platform: FreeGame['platform'], key: string, title: string, extra: Partial<FreeGame> = {}): FreeGame {
  return { platform, key, title, url: `https://example.com/${key}`, ...extra };
}

function stateWith(over: Partial<StorageSchema>): StorageSchema {
  return {
    ...createDefaults(NOW),
    ...over,
  };
}

async function render(element: React.ReactElement): Promise<{ container: HTMLElement; root: Root }> {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(element);
  });
  return { container, root };
}

let roots: Root[] = [];
beforeEach(() => {
  fakeBrowser.reset();
  for (const r of roots) {
    act(() => r.unmount());
  }
  roots = [];
  document.body.innerHTML = '';
});

function track(r: Root): Root {
  roots.push(r);
  return r;
}

describe('games feed helpers', () => {
  it('filter chips only exist for stores that have games', () => {
    const state = stateWith({
      games: {
        steam: { current: [g('steam', 'a', 'Alpha')], upcoming: [], fetchedAt: NOW },
        epic: { current: [], upcoming: [], fetchedAt: NOW },
      },
    });
    expect(storesWithGames(state)).toEqual(['steam']);
  });

  it('does not list a store with an empty list', () => {
    const state = stateWith({ games: { gog: { current: [], upcoming: [], fetchedAt: NOW } } });
    expect(buildGamesFeed(state, NOW)).toEqual([]);
  });

  it('claimed cards sort last', () => {
    const state = stateWith({
      games: {
        steam: {
          current: [g('steam', 'claimed', 'Owned'), g('steam', 'free', 'Free One'), g('steam', 'mature', 'Gore', { traits: { mature: true } })],
          upcoming: [],
          fetchedAt: NOW,
        },
      },
      claimed: { steam: { claimed: NOW } },
      settings: { ...createDefaults().settings, skipMature: true },
    });
    const feed = buildGamesFeed(state, NOW)[0]!;
    expect(feed.current.map((v) => v.state)).toEqual(['claimable', 'skipped-mature', 'in-library']);
  });

  it('counts only claimable games in the badge', () => {
    const state = stateWith({
      games: {
        steam: {
          current: [g('steam', 'a', 'A'), g('steam', 'b', 'B')],
          upcoming: [g('steam', 'c', 'C')],
          fetchedAt: NOW,
        },
      },
      claimed: { steam: { b: NOW } },
    });
    expect(unclaimedCount(state, NOW)).toBe(1);
  });
});

describe('GamesList component', () => {
  it('shows chips only for stores with games and hides empty stores', async () => {
    const state = stateWith({
      games: {
        steam: { current: [g('steam', 'a', 'Alpha Quest')], upcoming: [], fetchedAt: NOW },
        gog: { current: [], upcoming: [], fetchedAt: NOW },
        epic: { current: [g('epic', 'e', 'Epic Freebie')], upcoming: [], fetchedAt: NOW },
      },
    });
    const { container, root } = await render(
      <GamesList state={state} listOnly={false} now={NOW} onOpen={() => undefined} onClaim={() => undefined} />,
    );
    track(root);
    const chips = [...container.querySelectorAll('.chip')].map((c) => c.textContent);
    expect(chips).toEqual(['All', 'Epic Games', 'Steam']);
    expect(container.textContent).not.toContain('GOG');
    expect(container.textContent).toContain('Alpha Quest');
    expect(container.textContent).toContain('Epic Freebie');
  });

  it('shows the list-only labels and buttons', async () => {
    const state = stateWith({
      games: { steam: { current: [g('steam', 'a', 'Alpha Quest')], upcoming: [], fetchedAt: NOW } },
    });
    const { container, root } = await render(
      <GamesList state={state} listOnly={true} now={NOW} onOpen={() => undefined} onClaim={() => undefined} />,
    );
    track(root);
    expect(container.textContent).toContain('Free now');
    const buttons = [...container.querySelectorAll('button')].map((b) => b.textContent?.trim());
    expect(buttons).toContain('Open');
    expect(buttons).toContain('Claim');
  });

  it('marks claimed cards as In library and puts them last', async () => {
    const state = stateWith({
      games: {
        steam: {
          current: [g('steam', 'owned', 'Already Owned'), g('steam', 'fresh', 'Brand New')],
          upcoming: [],
          fetchedAt: NOW,
        },
      },
      claimed: { steam: { owned: NOW } },
    });
    const { container, root } = await render(
      <GamesList state={state} listOnly={false} now={NOW} onOpen={() => undefined} onClaim={() => undefined} />,
    );
    track(root);
    const titles = [...container.querySelectorAll('.card-title')].map((t) => t.textContent);
    expect(titles).toEqual(['Brand New', 'Already Owned']);
    expect(container.textContent).toContain('In library');
  });
});

describe('GameCard component', () => {
  it('shows the amber skip reason and region notice', async () => {
    const feed = buildGamesFeed(
      stateWith({
        games: {
          steam: {
            current: [g('steam', 'm', 'Mature Game', { traits: { mature: true } }), g('steam', 'r', 'Blocked')],
            upcoming: [],
            fetchedAt: NOW,
          },
        },
        unavailable: { 'steam:r': NOW },
        settings: { ...createDefaults().settings, skipMature: true },
      }),
      NOW,
    )[0]!;
    const mature = await render(
      <GameCard view={feed.current[0]!} listOnly={false} now={NOW} onOpen={() => undefined} onClaim={() => undefined} />,
    );
    track(mature.root);
    expect(mature.container.textContent).toContain('Skipped: mature content');
    const blocked = await render(
      <GameCard view={feed.current[1]!} listOnly={false} now={NOW} onOpen={() => undefined} onClaim={() => undefined} />,
    );
    track(blocked.root);
    expect(blocked.container.textContent).toContain('Not available in your region');
  });

  it('calls onClaim when Claim is pressed, and hides Claim for owned games', async () => {
    const onClaim = vi.fn();
    const feed = buildGamesFeed(
      stateWith({ games: { steam: { current: [g('steam', 'x', 'X'), g('steam', 'y', 'Y')], upcoming: [], fetchedAt: NOW } }, claimed: { steam: { y: NOW } } }),
      NOW,
    )[0]!;
    const fresh = await render(
      <GameCard view={feed.current[0]!} listOnly={false} now={NOW} onOpen={() => undefined} onClaim={onClaim} />,
    );
    track(fresh.root);
    const claimBtn = [...fresh.container.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Claim');
    expect(claimBtn).toBeTruthy();
    await act(async () => claimBtn!.click());
    expect(onClaim).toHaveBeenCalledWith(feed.current[0]!.game);

    const owned = await render(
      <GameCard view={feed.current[1]!} listOnly={false} now={NOW} onOpen={() => undefined} onClaim={onClaim} />,
    );
    track(owned.root);
    expect([...owned.container.querySelectorAll('button')].some((b) => b.textContent?.trim() === 'Claim')).toBe(false);
  });
});
