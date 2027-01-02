import { browser } from 'wxt/browser';
import { sendMessage, sendQueueMessage, type AppMessage, type ClaimTabAssignment } from './messaging';
import type { ClaimOutcome, ContentCtx, PlatformId } from './types';

export interface RedeemAssignment { id: string; code: string; title: string; store: string }
export interface ContentBridgeOptions {
  platform: PlatformId;
  readLoginState?: () => boolean | null;
  readPersonalConfirmation?: () => 'claimed' | 'already-owned' | null;
  clearNotice?: (doc: Document) => void;
  claim: (ctx: ContentCtx) => Promise<ClaimOutcome>;
  redeem?: (ctx: ContentCtx, redeem: RedeemAssignment) => Promise<{ ok: boolean; note?: string; needsUser?:boolean }>;
}
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

/** A document receives a single durable attempt; a reload never silently replays checkout. */
export function runStoreContentScript(options: ContentBridgeOptions): void {
  if (window.top !== window) return;
  let lastLogin: boolean | null | undefined;
  const readLogin = () => {
    try { return options.readLoginState?.() ?? null; } catch { return null; }
  };
  const reportLogin = () => {
    const login = readLogin();
    if (login !== lastLogin) {
      lastLogin = login;
      if (login !== null) void sendMessage({ target: 'background', action: 'reportLoginState', data: { platform: options.platform, login } });
    }
  };
  // Login UI often hydrates or changes after navigation. Observing it must never replay claims.
  let loginTimer: ReturnType<typeof setTimeout> | undefined;
  const observer = new MutationObserver(() => {
    if (!loginTimer) loginTimer = setTimeout(() => { loginTimer = undefined; reportLogin(); }, 500);
  });
  if (options.readLoginState) {
    const observe = () => observer.observe(document.documentElement, { childList: true, subtree: true,
      attributes: true, attributeFilter: ['class', 'id', 'href', 'isloggedin', 'data-isloggedin', 'data-logged-in', 'data-testid', 'aria-label', 'aria-expanded', 'aria-haspopup', 'hidden', 'src'] });
    observe();
    window.addEventListener('focus', reportLogin);
    document.addEventListener('visibilitychange', reportLogin);
    window.addEventListener('pagehide', () => {
      observer.disconnect();
      clearTimeout(loginTimer);
      loginTimer = undefined;
    });
    window.addEventListener('pageshow', event => {
      if (event.persisted) { observe(); reportLogin(); }
    });
  }
  let running = false;
  let lease: { attempt: string; url: string } | null = null;
  let canContinue = false;
  let checkTimer: ReturnType<typeof setInterval> | undefined;
  const stopChecking = () => { clearInterval(checkTimer); checkTimer = undefined; };
  window.addEventListener('pagehide', stopChecking);
  async function main() {
    if (running) return;
    running = true;
    try {
      const login = readLogin();
      lastLogin = login;
      if (login !== null) await sendMessage({ target: 'background', action: 'reportLoginState', data: { platform: options.platform, login } });
      const assignment = await sendMessage({ target: 'background', action: 'claimTabReady' }) as ClaimTabAssignment | null;
      if (!assignment?.attempt) return;
      lease = { attempt: assignment.attempt, url: location.href };
      if (assignment.skipOnly) {
        await sendMessage({ target: 'background', action: 'skipTabReady', data: { attempt: assignment.attempt } });
        return;
      }
      if (assignment.ageCheckOnly) {
        await sendMessage({ target: 'background', action: 'ageCheckReady', data: { attempt: assignment.attempt } });
        return;
      }
      if (assignment.verificationOnly) { canContinue = true; return; }
      const ctx: ContentCtx = {
        now: Date.now, game: assignment.game ?? undefined, attempt: assignment.attempt, sleep, language: navigator.language,
        bringToFront: async () => { await sendMessage({ target: 'background', action: 'bringTabToFront', data: { attempt: assignment.attempt } }); },
      };
      if (assignment.redeem) {
        if (!options.redeem) return;
        const result = await options.redeem(ctx, assignment.redeem).catch(() => ({ ok: false, note: 'Redemption was not confirmed.' }));
        canContinue = 'needsUser' in result && result.needsUser === true;
        await sendQueueMessage({ target: 'background', action: 'redeemReport', data: { id: assignment.redeem.id, attempt: assignment.attempt, ...result, ...(ctx.rateLimit ? { rateLimit: ctx.rateLimit } : {}) } });
        return;
      }
      if (!assignment.game) return;
      let outcome: ClaimOutcome;
      try { outcome = await options.claim(ctx); } catch { outcome = { kind: 'unconfirmed' }; }
      if (ctx.rateLimit) outcome = { kind: 'rate-limited', ...ctx.rateLimit };
      canContinue = outcome.kind === 'needs-user' || outcome.kind === 'signed-out';
      const ack = await sendQueueMessage({ target: 'background', action: 'claimReport', data: { platform: options.platform, gameKey: assignment.game.key, attempt: assignment.attempt, outcome } });
      if (ack.ok === true && options.platform === 'epic' && options.readPersonalConfirmation &&
          outcome.kind === 'needs-user' && outcome.reason === 'age-check') {
        const original = lease;
        const gameKey = assignment.game.key;
        const until = Date.now() + 10 * 60_000;
        stopChecking();
        checkTimer = setInterval(() => {
          if (Date.now() >= until || !canContinue || original !== lease ||
              original.url.split('#')[0] !== location.href.split('#')[0]) {
            if (Date.now() >= until && canContinue && original === lease &&
                original.url.split('#')[0] === location.href.split('#')[0]) {
              const notice = document.getElementById('lootclaimer-notice');
              if (notice) notice.textContent = 'LootClaimer: automatic ownership check ended. Use Check ownership in LootClaimer if you finished adding this game.';
            }
            return stopChecking();
          }
          if (running) return;
          const kind = options.readPersonalConfirmation?.();
          if (!kind) return;
          stopChecking();
          running = true;
          void sendQueueMessage({ target: 'background', action: 'claimReport', data: {
            platform: options.platform, gameKey, attempt: original.attempt, outcome: { kind },
          } }).then(reply => {
            if (reply.ok) {
              canContinue = false;
              if (options.clearNotice) options.clearNotice(document);
              else document.getElementById('lootclaimer-notice')?.remove();
            } else {
              const notice = document.getElementById('lootclaimer-notice');
              if (notice) notice.textContent = 'LootClaimer: ownership update was not accepted. Open LootClaimer to check status.';
            }
          })
            .catch(() => { /* The explicit verification button remains available. */ })
            .finally(() => { running = false; });
        }, 1200);
      }
      if (ack.ok === true && options.platform==='epic' && outcome.kind==='failed' && outcome.note==='reload-once' && location.href.split('#')[0]===lease.url.split('#')[0]) location.reload();
    } catch {
      // Do not retry an uncertain submission. The persisted deadline exposes recovery in the popup.
    } finally { running = false; }
  }
  browser.runtime.onMessage.addListener(((message: unknown, sender: { id?: string }, respond: (value: unknown) => void) => {
    const msg = message as AppMessage;
    if (sender.id !== browser.runtime.id || msg?.target !== 'content') return false;
    if (msg.action === 'refreshLoginState') { const login = readLogin(); respond({ login }); return false; }
    if (msg.action === 'queueProbe') {
      // A fragment change on the original document does not invalidate its lease.
      // A reload has no lease. Never extend proof across paths or query changes.
      const current = location.href;
      respond(lease && lease.url.split('#')[0] === current.split('#')[0]
        ? { attempt: lease.attempt, url: current } : null);
      return false;
    }
    if (msg.action === 'queueResume' && !running && !lease) void main();
    if (msg.action === 'queueContinue') {
      const ok = canContinue && !running;
      if (ok) { stopChecking(); canContinue = false; void main(); }
      respond({ ok });
    }
    return false;
  }) as never);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => void main(), { once: true });
  else void main();
}

/** Record 429 without replaying requests or reading response bodies. */
export function claimFetch(ctx: ContentCtx, fetchImpl: typeof fetch = fetch): typeof fetch {
  return (async (...args: Parameters<typeof fetch>) => {
    const response = await fetchImpl(...args);
    if (response.status === 429 || (response.status === 503 && response.headers.get('Retry-After'))) {
      ctx.rateLimit = { retryAfter: response.headers.get('Retry-After') ?? undefined };
    }
    return response;
  }) as typeof fetch;
}
