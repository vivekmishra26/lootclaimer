import type { ClaimOutcome, ContentCtx } from '@/core/types.ts';

function textOf(el: Element): string {
  return (el.textContent ?? '').replace(/\s+/g, ' ').trim();
}

/** Main action on a free itch.io game page: "Download" / "Download or claim" / "Name your own price". */
export function findItchClaimButton(doc: Document): HTMLElement | null {
  const candidates = Array.from(doc.querySelectorAll('a.button, button, .buy_btn, .download_btn, .download_btn_widget a'));
  for (const el of candidates) {
    const t = textOf(el).toLowerCase();
    if (!t) continue;
    if (/no thanks|just take me/.test(t)) continue;
    if (/download|claim|name your own price|get it|buy now/.test(t)) {
      if (el.getAttribute('aria-disabled') === 'true') continue;
      return el as HTMLElement;
    }
  }
  return null;
}

/** After the first click itch.io may show "No thanks, just take me to the downloads" (this claims the game). */
export function findItchContinueLink(doc: Document): HTMLElement | null {
  const candidates = Array.from(doc.querySelectorAll('a, button'));
  for (const el of candidates) {
    const t = textOf(el).toLowerCase();
    if (/no thanks|just take me to the downloads|take me to the downloads/.test(t)) return el as HTMLElement;
  }
  return null;
}

export function isItchOwned(doc: Document): boolean {
  const text = (doc.body?.textContent ?? '').toLowerCase();
  return text.includes('you own this game') || text.includes('you have purchased this game') || doc.querySelector('.game_owned, .owned') !== null;
}

export function isItchSignedOut(doc: Document): boolean {
  const header = doc.querySelector('.user_menu, .header .user_wrap');
  if (header && /log ?in|sign ?up/i.test(header.textContent ?? '')) return true;
  return Boolean(doc.querySelector('a[href="/login"], a[href*="itch.io/login"]'));
}

export async function claimItchPage(ctx: ContentCtx, doc: Document = document): Promise<ClaimOutcome> {
  if (isItchOwned(doc)) return { kind: 'already-owned' };

  const deadline = ctx.now() + 60_000;
  let clicked = false;

  while (ctx.now() < deadline) {
    const proceed = findItchContinueLink(doc);
    if (proceed) {
      proceed.click();
      await ctx.sleep(1500);
      if (isItchOwned(doc)) return { kind: 'claimed' };
      // The downloads page or "You own this game" is the confirmation.
      if (/downloads|you own this game/i.test(doc.body?.textContent ?? '') || doc.location?.pathname?.includes('/download/')) {
        return { kind: 'claimed' };
      }
      return { kind: 'failed', note: 'Clicked "No thanks" but could not confirm the claim' };
    }

    if (!clicked) {
      const button = findItchClaimButton(doc);
      if (button) {
        button.click();
        clicked = true;
      }
    } else if (isItchOwned(doc)) {
      return { kind: 'claimed' };
    } else if (isItchSignedOut(doc)) {
      return { kind: 'signed-out' };
    }
    await ctx.sleep(1000);
  }

  if (!clicked) return { kind: 'store-changed', note: 'No download or claim button found on the itch.io page' };
  return { kind: 'failed', note: 'itch.io claim was not confirmed in time' };
}
