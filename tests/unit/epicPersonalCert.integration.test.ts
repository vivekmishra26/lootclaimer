import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Window } from 'happy-dom';
import { browser } from 'wxt/browser';
import { fakeBrowser } from 'wxt/testing';
import { claimEpicPage, epicPersonalConfirmation, removeClaimNotice } from '@/adapters/epic/claim.content';
import { runStoreContentScript } from '@/core/contentBridge';
import { recordOwnership } from '@/core/ownership';
import { QueueCoordinator, emptyQueue, type QueueDeps, type QueueJob, type QueueRecord } from '@/core/queueRecovery';
import { createDefaults, getState } from '@/core/storage';
import type { ClaimOutcome, FreeGame } from '@/core/types';

function makeEpicDoc(html: string, url = 'https://store.epicgames.com/en-US/p/payday-3') {
  const win = new Window({ url });
  win.document.write(html);
  win.document.close();
  return { win, doc: win.document as unknown as Document };
}

function makeQueueHarness() {
  let disk = emptyQueue();
  let now = 1_000_000;
  let seq = 0;
  const tabs = new Map<number, { url: string; owned: boolean }>();
  const ownershipWrites: Array<{ key: string; result: 'claimed' | 'already-owned' }> = [];
  const deps: QueueDeps = {
    load: async () => structuredClone(disk),
    save: async (r) => { disk = structuredClone(r); },
    now: () => now,
    id: () => `id-${++seq}`,
    random: () => 0,
    stage: async () => {
      const id = ++seq;
      tabs.set(id, { url: 'https://store.epicgames.com/en-US/p/payday-3', owned: true });
      return id;
    },
    findStage: async () => [...tabs.keys()],
    target: async (job) => ({ url: job.kind === 'claim' ? job.game.url : 'https://store.steampowered.com/app/1/' }),
    navigate: async (id, url) => { const t = tabs.get(id); if (t) t.url = url; },
    inspect: async (a) => {
      const t = tabs.get(a.tabId!);
      if (!t) return 'absent';
      return t.owned ? 'owned' : 'unknown';
    },
    remove: async (id) => { tabs.delete(id); },
    focus: async () => {},
    wake: async () => {},
    changed: async () => {},
    apply: async (job, result) => {
      if (job.kind === 'claim' && (result === 'claimed' || result === 'already-owned')) {
        ownershipWrites.push({ key: job.game.key, result });
        await recordOwnership([job.game], result);
      }
    },
  };
  let q = new QueueCoordinator(deps);
  return {
    deps,
    tabs,
    ownershipWrites,
    get q() { return q; },
    get disk() { return structuredClone(disk); },
    setDisk(r: QueueRecord) { disk = r; },
    advance(ms: number) { now += ms; },
    async restart() { q = new QueueCoordinator(deps); await q.initialize(); },
  };
}

const payday3: FreeGame = {
  platform: 'epic',
  key: 'p/payday-3',
  title: 'PAYDAY 3',
  url: 'https://store.epicgames.com/en-US/p/payday-3',
};
const nextGame: FreeGame = {
  platform: 'steam',
  key: '1',
  title: 'Next Game',
  url: 'https://store.steampowered.com/app/1/',
};
const epicJob: QueueJob = { id: 'claim:epic:p/payday-3', kind: 'claim', platform: 'epic', title: 'PAYDAY 3', game: payday3 };
const steamJob: QueueJob = { id: 'claim:steam:1', kind: 'claim', platform: 'steam', title: 'Next Game', game: nextGame };

describe('Epic PAYDAY 3 personal-certification integration', () => {
  beforeEach(async () => {
    fakeBrowser.reset();
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    await browser.storage.local.set(createDefaults(1_000_000));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('pauses without clicking certification, ignores hidden receipts/DLC ownership, survives restart, detects replaced iframe receipt once, clears only certification hold, removes notice, and advances queue', async () => {
    const h = makeQueueHarness();
    await h.q.enqueue([epicJob, steamJob]);
    const active = h.disk.active!;
    const tabId = active.tabId!;

    const { doc } = makeEpicDoc(
      `<section class="_sidebar_abc">
        <button data-testid="purchase-cta-button">Get</button>
        <button>In Library</button>
      </section>
      <div data-testid="purchase-done" hidden>Stale order complete</div>`,
    );
    const getClicks = vi.fn(() => {
      doc.querySelector('[data-testid="purchase-cta-button"]')!.setAttribute('aria-disabled', 'true');
      const frame = doc.createElement('iframe');
      frame.title = 'checkout';
      const fWin = new Window({ url: 'https://store.epicgames.com/checkout' });
      fWin.document.write(
        '<body><div role="dialog"><p>Total: $0.00</p><button id="cert">Add to library</button><p>By selecting Add to library, you certify that you are over 18.</p></div></body>',
      );
      fWin.document.close();
      Object.defineProperty(frame, 'contentDocument', { value: fWin.document });
      doc.body.appendChild(frame);
    });
    doc.querySelector('[data-testid="purchase-cta-button"]')!.addEventListener('click', getClicks);
    const certClicks = vi.fn();
    doc.addEventListener('click', (e) => {
      if ((e.target as Element)?.id === 'cert') certClicks();
    });

    // Wire real claimEpicPage + epicPersonalConfirmation + removeClaimNotice into QueueCoordinator via mocked runtime messaging.
    const runtimeListeners: Array<(msg: unknown, sender: unknown, respond: (v: unknown) => void) => unknown> = [];
    vi.spyOn(browser.runtime.onMessage, 'addListener').mockImplementation((fn) => {
      runtimeListeners.push(fn as never);
    });
    vi.spyOn(browser.runtime, 'sendMessage').mockImplementation(async (msg: unknown) => {
      const m = msg as { action: string; data?: { outcome?: ClaimOutcome; gameKey?: string; attempt?: string } };
      if (m.action === 'claimTabReady') {
        const ready = await h.q.ready(tabId, payday3.url, 'doc-1');
        return ready ? { attempt: ready.attempt, game: payday3 } : null;
      }
      if (m.action === 'claimReport' && m.data?.outcome) {
        const ok = await h.q.report(tabId, m.data.attempt!, m.data.outcome, payday3.url, 'doc-1');
        return { ok };
      }
      return { ok: true };
    });

    // Temporarily run against global document/location using stubbed properties.
    const origDoc = globalThis.document;
    const origWin = globalThis.window;
    const origLoc = globalThis.location;
    const fakeWin = {
      top: null as unknown,
      addEventListener: () => {},
      document: doc,
    };
    fakeWin.top = fakeWin;
    vi.stubGlobal('document', doc);
    vi.stubGlobal('window', fakeWin);
    vi.stubGlobal('location', { href: payday3.url, reload: vi.fn() });

    try {
      runStoreContentScript({
        platform: 'epic',
        readPersonalConfirmation: () => epicPersonalConfirmation(doc),
        clearNotice: removeClaimNotice,
        claim: (ctx) => claimEpicPage(ctx, doc),
      });

      // Let initial claim run hit the certification dialog (1s poll inside claimEpicPage).
      await vi.advanceTimersByTimeAsync(1500);

      expect(getClicks).toHaveBeenCalledTimes(1);
      expect(certClicks).toHaveBeenCalledTimes(0);
      expect(h.disk.paused).toBe(true);
      expect(h.disk.active?.phase).toBe('human');
      expect(h.disk.active?.certificationPending).toBe(true);
      expect(doc.getElementById('lootclaimer-notice')).toBeTruthy();

      // Closing dialog without claiming (even with hidden receipt and sibling DLC "In Library") must record zero ownership.
      doc.querySelector('iframe')!.remove();
      await vi.advanceTimersByTimeAsync(3000);
      expect(h.ownershipWrites).toEqual([]);
      expect(getClicks).toHaveBeenCalledTimes(1);
      expect(h.disk.paused).toBe(true);

      // Worker restart with transient queueProbe miss keeps certificationPending hold intact.
      h.tabs.get(tabId)!.owned = false;
      await h.restart();
      expect(h.disk.active?.phase).toBe('human');
      expect(h.disk.active?.certificationPending).toBe(true);
      h.tabs.get(tabId)!.owned = true;

      // User completes certification and Epic mounts a replaced checkout iframe with a fresh visible receipt.
      const frame2 = doc.createElement('iframe');
      frame2.title = 'checkout';
      const f2Win = new Window({ url: 'https://store.epicgames.com/checkout-complete' });
      f2Win.document.write('<body><div data-testid="purchase-done">Order confirmed</div></body>');
      f2Win.document.close();
      Object.defineProperty(frame2, 'contentDocument', { value: f2Win.document });
      doc.body.appendChild(frame2);

      await vi.advanceTimersByTimeAsync(2000);

      expect(h.ownershipWrites).toEqual([{ key: 'p/payday-3', result: 'claimed' }]);
      expect((await getState()).library.map((g) => g.key)).toEqual(['p/payday-3']);
      expect(h.disk.paused).toBe(false);
      expect(h.disk.active).toBeNull();
      expect(doc.getElementById('lootclaimer-notice')).toBeNull();

      // Duplicate report is ignored and ownership stays at 1.
      expect(await h.q.report(tabId, active.attempt, { kind: 'claimed' }, payday3.url, 'doc-1')).toBe(false);
      expect(h.ownershipWrites).toHaveLength(1);

      // Next queued game starts after Epic spacing.
      h.advance(91_000);
      await h.q.tick();
      expect(h.disk.active?.job.id).toBe('claim:steam:1');
      expect(getClicks).toHaveBeenCalledTimes(1);
    } finally {
      vi.stubGlobal('document', origDoc);
      vi.stubGlobal('window', origWin);
      vi.stubGlobal('location', origLoc);
    }
  });

  it('preserves explicit user pause on confirmation and stops polling cleanly after 10 minutes with no ownership', async () => {
    const h = makeQueueHarness();
    await h.q.enqueue([epicJob, steamJob]);
    const active = h.disk.active!;
    const tabId = active.tabId!;

    const { doc } = makeEpicDoc(
      '<button data-testid="purchase-cta-button">Get</button><div role="dialog"><button>Add to library</button>You certify that you are over 18</div>',
    );
    const reports: ClaimOutcome[] = [];
    const origDoc = globalThis.document;
    const origWin = globalThis.window;
    const origLoc = globalThis.location;
    const fakeWin = { top: null as unknown, addEventListener: () => {}, document: doc };
    fakeWin.top = fakeWin;

    vi.spyOn(browser.runtime.onMessage, 'addListener').mockImplementation(() => {});
    vi.spyOn(browser.runtime, 'sendMessage').mockImplementation(async (msg: unknown) => {
      const m = msg as { action: string; data?: { outcome?: ClaimOutcome; attempt?: string } };
      if (m.action === 'claimTabReady') {
        const ready = await h.q.ready(tabId, payday3.url, 'doc-2');
        return ready ? { attempt: ready.attempt, game: payday3 } : null;
      }
      if (m.action === 'claimReport' && m.data?.outcome) {
        reports.push(m.data.outcome);
        return { ok: await h.q.report(tabId, m.data.attempt!, m.data.outcome, payday3.url, 'doc-2') };
      }
      return { ok: true };
    });

    vi.stubGlobal('document', doc);
    vi.stubGlobal('window', fakeWin);
    vi.stubGlobal('location', { href: payday3.url, reload: vi.fn() });

    try {
      const spy = vi.fn(() => epicPersonalConfirmation(doc));
      runStoreContentScript({
        platform: 'epic',
        readPersonalConfirmation: spy,
        clearNotice: removeClaimNotice,
        claim: (ctx) => claimEpicPage(ctx, doc),
      });

      await vi.advanceTimersByTimeAsync(1500);
      expect(h.disk.active?.certificationPending).toBe(true);

      // Explicit pause must survive confirmation.
      await h.q.control('pause');
      expect(h.disk.reason).toBe('Paused by you.');

      // Expire the 10-minute observation window without completing certification.
      await vi.advanceTimersByTimeAsync(10 * 60_000 + 5_000);
      const callsAtExpiry = spy.mock.calls.length;
      await vi.advanceTimersByTimeAsync(30_000);
      expect(spy.mock.calls.length).toBe(callsAtExpiry);
      expect(doc.getElementById('lootclaimer-notice')?.textContent).toMatch(/ended/i);
      expect(h.ownershipWrites).toEqual([]);
      expect(h.disk.paused).toBe(true);
      expect(h.disk.reason).toBe('Paused by you.');
      expect(reports).toEqual([{ kind: 'needs-user', reason: 'age-check' }]);

      // Direct late confirmation while explicitly paused still records ownership once but keeps pause.
      expect(await h.q.report(tabId, active.attempt, { kind: 'already-owned' }, payday3.url, 'doc-2')).toBe(true);
      expect(h.ownershipWrites).toEqual([{ key: 'p/payday-3', result: 'already-owned' }]);
      expect(h.disk.paused).toBe(true);
      expect(h.disk.reason).toBe('Paused by you.');
      expect(h.disk.waiting.map((j) => j.id)).toEqual(['claim:steam:1']);
    } finally {
      vi.stubGlobal('document', origDoc);
      vi.stubGlobal('window', origWin);
      vi.stubGlobal('location', origLoc);
    }
  });
});
