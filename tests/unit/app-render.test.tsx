// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import axe from 'axe-core';
import { fakeBrowser } from 'wxt/testing';
import App from '@/entrypoints/popup/App.tsx';
import { createDefaults, type StorageSchema } from '@/core/storage.ts';
import { SUPPORT } from '@/config/links.ts';
import { PRODUCT_VERSION } from '@/config/brand.ts';
import type { FreeGame, PlatformId } from '@/core/types.ts';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const NOW = Date.parse('2026-12-20T12:00:00Z');

let roots: Root[] = [];
let consoleError: ReturnType<typeof vi.spyOn>;
let consoleWarn: ReturnType<typeof vi.spyOn>;

function game(platform: PlatformId, key: string, title: string): FreeGame {
  return { platform, key, title, url: `https://store.test/${platform}/${key}` };
}

function seed(over: Partial<StorageSchema>): Promise<void> {
  const state: StorageSchema = { ...createDefaults(NOW), installedAt: NOW, installedVersion: '1.1.1', ...over };
  return fakeBrowser.storage.local.set(state as unknown as Record<string, unknown>);
}

async function flush(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function mountApp(): Promise<{ container: HTMLElement; root: Root }> {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(<App />);
  });
  await flush();
  roots.push(root);
  return { container, root };
}

async function click(element: Element | null): Promise<void> {
  expect(element, 'element to click').toBeTruthy();
  await act(async () => {
    (element as HTMLElement).click();
  });
  await flush();
}

async function axeViolations(container: HTMLElement): Promise<Array<{ id: string; impact?: string | null; nodes: number; html?: string }>> {
  // axe can take longer than the popup's 1 s tick timer. Wrap it in act so the
  // timer's state update does not log an act warning under load.
  const held: { results?: axe.AxeResults } = {};
  await act(async () => {
    held.results = await axe.run(container, {
      rules: {
        // jsdom has no layout or paint, so colour contrast cannot be computed here.
        'color-contrast': { enabled: false },
      },
    });
  });
  // TS does not see the assignment inside act, so cast past the control-flow narrowing.
  const results = held.results as axe.AxeResults;
  return results.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, html: v.nodes[0]?.html }));
}

function expectCleanConsole(): void {
  expect(consoleError.mock.calls, 'console.error calls').toEqual([]);
  expect(consoleWarn.mock.calls, 'console.warn calls').toEqual([]);
}

const ALL_STORES: PlatformId[] = ['epic', 'steam', 'gog', 'indiegala', 'primegaming', 'itch', 'fab', 'fanatical', 'ubisoft'];

beforeEach(() => {
  fakeBrowser.reset();
  for (const event of [fakeBrowser.permissions.onAdded, fakeBrowser.permissions.onRemoved]) {
    vi.spyOn(event, 'addListener').mockImplementation(() => {});
    vi.spyOn(event, 'removeListener').mockImplementation(() => {});
  }
  for (const root of roots) act(() => root.unmount());
  roots = [];
  document.body.innerHTML = '';
  SUPPORT.enabled = true;
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  consoleError.mockRestore();
  consoleWarn.mockRestore();
});

describe('popup App headless render', () => {
  it('state 1: first-run Games tab renders without console errors and exposes the footer and support rules', async () => {
    await seed({});
    const { container } = await mountApp();

    expect(container.querySelector('.btn-run')).toBeTruthy();
    const footer = container.querySelector('footer.footer');
    expect(footer).toBeTruthy();
    const links = [...footer!.querySelectorAll('a')];
    expect(links.length).toBe(4);
    const byText = (part: string) => links.find((a) => a.textContent?.includes(part));
    expect(byText('Buy Me a Coffee')?.getAttribute('href')).toBe(SUPPORT.bmcUrl);
    expect(byText('GitHub')?.getAttribute('href')).toBe(SUPPORT.githubUrl);
    expect(byText('Report a problem')?.getAttribute('href')).toContain('/issues/new?');
    expect(byText('Star on GitHub')?.getAttribute('href')).toBe(SUPPORT.githubUrl);
    for (const link of links) {
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('rel')).toBe('noopener noreferrer');
      expect(link.getAttribute('href')).toMatch(/^https:\/\//);
    }
    // Fewer than 5 claimed games: no support card.
    expect(container.querySelector('.support-card')).toBeNull();

    // About section lives on the Settings tab.
    const settingsTab = [...container.querySelectorAll('button[role="tab"]')].find((b) => b.textContent === 'Settings');
    await click(settingsTab ?? null);
    const about = container.querySelector('.about');
    expect(about).toBeTruthy();
    expect(about!.textContent).toContain('LootClaimer');
    expect(about!.textContent).toContain(`v${PRODUCT_VERSION}`);
    expect(about!.textContent).toContain('MIT License');
    const aboutLinks = [...about!.querySelectorAll('a')];
    expect(aboutLinks.length).toBe(5);
    for (const link of aboutLinks) expect(link.getAttribute('rel')).toBe('noopener noreferrer');

    expect(await axeViolations(container)).toEqual([]);
    expectCleanConsole();
  });

  it('state 2: games from all 9 stores render with chips and no console errors', async () => {
    const games = Object.fromEntries(
      ALL_STORES.map((platform) => [
        platform,
        { current: [game(platform, `${platform}-1`, `${platform} free game`)], upcoming: [], fetchedAt: NOW },
      ]),
    );
    await seed({
      games,
      welcomeDismissed: true,
      lastRun: { at: NOW, ok: 9, failed: 0, claimed: 0, message: '9 stores checked' },
    });
    const { container } = await mountApp();

    expect(container.querySelector('.welcome')).toBeNull();
    const chips = [...container.querySelectorAll('.chip')].map((c) => c.textContent);
    expect(chips[0]).toBe('All');
    expect(chips.length).toBe(ALL_STORES.length + 1);
    for (const platform of ALL_STORES) {
      expect(container.textContent).toContain(`${platform} free game`);
    }
    expect(container.querySelector('.support-card')).toBeNull();
    expect(await axeViolations(container)).toEqual([]);
    expectCleanConsole();
  });

  it('state 3: run in progress disables Claim now and shows Working', async () => {
    await seed({
      welcomeDismissed: true,
      runState: { running: true, startedAt: NOW, current: 'epic', message: 'Checking Epic Games' },
      lastRun: { at: NOW - 1000, ok: 0, failed: 0, claimed: 0, message: 'Ready' },
    });
    const { container } = await mountApp();

    expect(container.querySelector('.status')?.textContent).toContain('Checking Epic Games');
    const runButton = container.querySelector('.btn-run') as HTMLButtonElement | null;
    expect(runButton).toBeTruthy();
    expect(runButton!.disabled).toBe(true);
    expect(runButton!.textContent).toContain('Working');
    expect(await axeViolations(container)).toEqual([]);
    expectCleanConsole();
  });

  it('state 4: health error dialog opens, lists the problem, and has a report link', async () => {
    await seed({
      welcomeDismissed: true,
      health: {
        epic: { status: 'changed', message: 'Store page changed: missing Get button', at: NOW },
        gog: { status: 'ok', message: '', at: NOW },
      },
      loginState: { epic: false },
      lastRun: { at: NOW, ok: 1, failed: 1, claimed: 0, message: '1 store needs attention' },
    });
    const { container } = await mountApp();

    await click(container.querySelector('.health-btn'));
    const dialog = container.querySelector('[role="dialog"]');
    expect(dialog).toBeTruthy();
    expect(dialog!.textContent).toContain('Store page changed');
    expect(dialog!.textContent).toContain('missing Get button');
    const reportLink = [...dialog!.querySelectorAll('a')].find((a) => a.textContent?.includes('Report a problem'));
    expect(reportLink).toBeTruthy();
    expect(reportLink!.getAttribute('href')).toContain('/issues/new?');
    expect(reportLink!.getAttribute('rel')).toBe('noopener noreferrer');
    expect(dialog!.querySelector('[aria-label="Close health dialog"]')).toBeTruthy();

    // Close it again.
    await click(dialog!.querySelector('[aria-label="Close health dialog"]'));
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(await axeViolations(container)).toEqual([]);
    expectCleanConsole();
  });

  it('support card follows the rules: 5 claims shows it, 4 does not, SUPPORT.enabled=false hides it', async () => {
    await seed({
      welcomeDismissed: true,
      lastRun: { at: NOW, ok: 1, failed: 0, claimed: 0, message: 'Ready' },
      totalClaimed: 4,
    });
    const low = await mountApp();
    expect(low.container.querySelector('.support-card')).toBeNull();
    act(() => low.root.unmount());
    roots = [];
    document.body.innerHTML = '';

    await seed({
      welcomeDismissed: true,
      lastRun: { at: NOW, ok: 1, failed: 0, claimed: 0, message: 'Ready' },
      totalClaimed: 5,
    });
    const high = await mountApp();
    expect(high.container.querySelector('.support-card')).toBeTruthy();
    act(() => high.root.unmount());
    roots = [];
    document.body.innerHTML = '';

    SUPPORT.enabled = false;
    await seed({
      welcomeDismissed: true,
      lastRun: { at: NOW, ok: 1, failed: 0, claimed: 0, message: 'Ready' },
      totalClaimed: 25,
    });
    const off = await mountApp();
    expect(off.container.querySelector('.support-card')).toBeNull();
    expect(off.container.textContent).not.toContain('Buy Me a Coffee');
    expect(off.container.querySelectorAll('footer.footer a').length).toBe(3);
    expectCleanConsole();
  });

  it('axe reports no serious or critical violations in the four main states', async () => {
    // State 1 data is already covered above; this test funnels the four states through one assertion.
    const states: Array<Partial<StorageSchema>> = [
      {},
      {
        welcomeDismissed: true,
        games: Object.fromEntries(
          ALL_STORES.map((platform) => [
            platform,
            { current: [game(platform, `${platform}-1`, `${platform} free game`)], upcoming: [], fetchedAt: NOW },
          ]),
        ),
        lastRun: { at: NOW, ok: 9, failed: 0, claimed: 0, message: '9 stores checked' },
      },
      {
        welcomeDismissed: true,
        runState: { running: true, startedAt: NOW, current: 'steam', message: 'Checking Steam' },
        lastRun: { at: NOW - 1000, ok: 0, failed: 0, claimed: 0, message: 'Ready' },
      },
      {
        welcomeDismissed: true,
        health: { itch: { status: 'network', message: 'Network problem', at: NOW } },
        lastRun: { at: NOW, ok: 0, failed: 1, claimed: 0, message: '1 store failed' },
      },
    ];
    for (const state of states) {
      fakeBrowser.reset();
  for (const event of [fakeBrowser.permissions.onAdded, fakeBrowser.permissions.onRemoved]) {
    vi.spyOn(event, 'addListener').mockImplementation(() => {});
    vi.spyOn(event, 'removeListener').mockImplementation(() => {});
  }
      await seed(state);
      const { container } = await mountApp();
      if (state.health) await click(container.querySelector('.health-btn'));
      const serious = (await axeViolations(container)).filter((v) => v.impact === 'serious' || v.impact === 'critical');
      expect(serious, JSON.stringify(serious)).toEqual([]);
      act(() => roots.pop()!.unmount());
      document.body.innerHTML = '';
    }
    expectCleanConsole();
  });
});

it('opens Settings directly when no store is enabled and ignores saved setup steps', async () => {
  await seed({ setupStep: 1, welcomeDismissed: false, enabled: {} });
  const { container } = await mountApp();
  expect(container.querySelector('.setup-guide, .feature-guide')).toBeNull();
  await click(container.querySelector('.btn-run'));
  expect(container.querySelector('#panel-settings')).toBeTruthy();
  expect(container.textContent).toContain('Choose a store in Settings');
});

it('Q-15/QA-14: hides Open Library on single unconfirmed finish, avoids multi-item redeem banner, and avoids null Skip label', async () => {
  await seed({
    claimState: {
      active: false,
      current: null,
      currentPlatform: null,
      queued: [],
      pending: 0,
      total: 0,
      done: 0,
      lastTotal: 1,
      finishedAt: NOW,
      results: [{ id: 'claim:steam:1', title: 'One', result: 'unconfirmed' }],
    },
  });
  const unconf = await mountApp();
  expect(unconf.container.textContent).not.toContain('Open Library');
  act(() => unconf.root.unmount());
  roots = [];
  document.body.innerHTML = '';

  await seed({
    claimState: {
      active: false,
      current: null,
      currentPlatform: null,
      queued: [],
      pending: 0,
      total: 0,
      done: 0,
      lastTotal: 2,
      finishedAt: NOW,
      results: [
        { id: 'redeem:r1', title: 'Key', result: 'claimed' },
        { id: 'claim:steam:1', title: 'One', result: 'claimed' },
      ],
    },
  });
  const multi = await mountApp();
  expect(multi.container.textContent).not.toContain('Code redemption confirmed by the store.');
  expect(multi.container.textContent).toContain('Queue finished. Review recent results.');
  act(() => multi.root.unmount());
  roots = [];
  document.body.innerHTML = '';

  await seed({
    claimState: {
      active: true,
      current: null,
      currentPlatform: 'steam',
      queued: [],
      pending: 1,
      total: 1,
      done: 0,
      lastTotal: 0,
      finishedAt: null,
      skipToken: 'tok-1',
    },
  });
  const active = await mountApp();
  expect(active.container.querySelector('.queue-skip')?.getAttribute('aria-label')).toBe('Skip current game');
});
