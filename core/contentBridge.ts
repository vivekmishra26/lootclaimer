import { browser } from 'wxt/browser';
import { sendMessage, type AppMessage, type ClaimTabAssignment } from './messaging.ts';
import type { ClaimOutcome, ContentCtx, PlatformId } from './types.ts';

export interface ContentBridgeOptions {
  platform: PlatformId;
  readLoginState?: () => boolean | null;
  claim: (ctx: ContentCtx) => Promise<ClaimOutcome>;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function bringToFront(): Promise<void> {
  try {
    await sendMessage({ target: 'background', action: 'bringTabToFront' });
  } catch {
    // ignore
  }
}

/**
 * Shared content-script handshake:
 * 1. Tell the background the tab is ready and ask what to claim.
 * 2. Run the store's claim function when the background assigned a game.
 * 3. Report the outcome, then close the tab when the background asks.
 */
export function runStoreContentScript(options: ContentBridgeOptions): void {
  let started = false;

  async function main() {
    if (started) return;
    started = true;

    // Report login state on every store page visit (cheap, useful for the popup).
    try {
      const login = options.readLoginState?.() ?? null;
      if (login !== null) {
        await sendMessage({ target: 'background', action: 'reportLoginState', data: { platform: options.platform, login } });
      }
    } catch {
      // ignore
    }

    let assignment: ClaimTabAssignment | null = null;
    try {
      assignment = (await sendMessage({
        target: 'background',
        action: 'claimTabReady',
        data: { url: location.href },
      })) as ClaimTabAssignment | null;
    } catch {
      assignment = null;
    }

    if (!assignment || !assignment.game) {
      // Not a claim tab: stay quiet so normal browsing is not disturbed.
      return;
    }

    const ctx: ContentCtx = {
      now: () => Date.now(),
      game: assignment.game,
      bringToFront,
      sleep,
      language: navigator.language,
    };

    let outcome: ClaimOutcome;
    try {
      outcome = await options.claim(ctx);
    } catch (err) {
      outcome = { kind: 'failed', note: err instanceof Error ? err.message : String(err) };
    }

    await sendMessage({
      target: 'background',
      action: 'claimReport',
      data: { platform: options.platform, gameKey: assignment.game.key, title: assignment.game.title, outcome },
    });
  }

  // Background may send a direct "claimListedGame" message on fallback/list tabs.
  browser.runtime.onMessage.addListener((message: unknown) => {
    const msg = message as AppMessage | undefined;
    if (msg && msg.target === 'content' && msg.action === 'claimListedGame') {
      void main();
    }
    return undefined;
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => void main(), { once: true });
  } else {
    void main();
  }
}
