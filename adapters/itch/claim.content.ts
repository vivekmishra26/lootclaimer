import { matchesStoreUrl } from '@/core/storeLinks';
import { isStoreElementVisible } from '@/core/visible';
import { isItchChallenge, readItchLoginState } from './session';
import type { ClaimOutcome, ContentCtx } from '@/core/types.ts';

const ITCH_MATCHES = ['https://itch.io/*', 'https://*.itch.io/*'] as const;
const EXCLUDED_CONTENT =
  ':disabled,[aria-disabled=true],.comments,.comment,.formatted_description,.devlog_body,.post_body,.game_cell,.related_games,template';
const POSITIVE_PRICE_RE =
  /[$€£¥₹]\s*(?:0*[1-9]|\d+[.,]\d*[1-9])|(?:0*[1-9]|\d+[.,]\d*[1-9])\s*(?:USD|EUR|GBP|JPY|INR)\b/i;

function textOf(el: Element): string {
  return (el.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function sameGameAction(rawUrl: string | null, doc: Document): boolean {
  try {
    const url = new URL(rawUrl || doc.URL, doc.URL);
    return (
      url.origin === doc.location.origin &&
      !url.username &&
      !url.password &&
      url.pathname.split('/')[1] === doc.location.pathname.split('/')[1]
    );
  } catch {
    return false;
  }
}

/** A download alone does not grant a library license. */
export function findItchClaimButton(doc: Document): HTMLElement | null {
  const candidates = Array.from(
    doc.querySelectorAll('a.button, button, .buy_btn, .download_btn, .download_btn_widget a'),
  );
  for (const el of candidates) {
    const t = textOf(el).toLowerCase();
    if (!t || !isStoreElementVisible(el) || el.closest(EXCLUDED_CONTENT)) continue;
    if (el.tagName === 'A') {
      if (!sameGameAction(el.getAttribute('href'), doc)) continue;
    } else if (el.tagName === 'BUTTON') {
      const form = el.closest('form');
      const formAction = el.getAttribute('formaction') ?? form?.getAttribute('action');
      if (formAction && !sameGameAction(formAction, doc)) continue;
    }
    if (/no thanks|just take me/.test(t)) continue;
    if (/^(?:download or claim|claim(?: for free)?)$/.test(t)) {
      if (el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true') continue;
      return el as HTMLElement;
    }
  }
  return null;
}

/** Recognize the download-only path without following it. */
export function findItchContinueLink(doc: Document): HTMLElement | null {
  const candidates = Array.from(doc.querySelectorAll('a, button'));
  for (const el of candidates) {
    if (!isStoreElementVisible(el) || el.closest('.comments,.comment,.formatted_description,template')) continue;
    const t = textOf(el).toLowerCase();
    if (/^(?:no thanks,? )?(?:just )?take me to the downloads[.!]?$/.test(t)) return el as HTMLElement;
  }
  return null;
}

export function isItchOwned(doc: Document): boolean {
  return Array.from(
    doc.querySelectorAll('.game_owned,.purchase_banner,.purchase_message,.buy_row p,.game_buy_widget p'),
  ).some(
    (el) =>
      !el.closest('.comments,.comment,.formatted_description,.devlog_body,.post_body,.game_cell,.related_games,script,template') &&
      isStoreElementVisible(el) &&
      /^(?:you own this game|you have purchased this game)[.!]?$/i.test(textOf(el)),
  );
}

/** Re-confirm live 100%-off / $0 pricing on the product page before clicking any claim control. */
export function hasConfirmedItchGiveawayPrice(doc: Document): boolean {
  const excluded = '.comments,.comment,.formatted_description,.devlog_body,.post_body,.game_cell,.related_games,script,template';
  const buyRoots = Array.from(doc.querySelectorAll('.buy_row,.game_buy_widget')).filter(
    (el) => !el.closest(excluded) && isStoreElementVisible(el),
  );
  const priceRoots = buyRoots.length ? buyRoots : [doc.body];
  for (const root of priceRoots) {
    const prices = Array.from(root.querySelectorAll('.price_value,.dollars,.buy_message')).filter(
      (el) => !el.closest(excluded + ',.original_price,s,del') && isStoreElementVisible(el),
    );
    if (prices.some((el) => POSITIVE_PRICE_RE.test(textOf(el)))) return false;
  }
  const hasFullDiscount = priceRoots.some((root) =>
    Array.from(root.querySelectorAll('.sale_tag')).some(
      (el) => !el.closest(excluded) && isStoreElementVisible(el) && textOf(el) === '-100%',
    ),
  );
  const hasZeroPrice = priceRoots.some((root) =>
    Array.from(root.querySelectorAll('.price_value,.dollars')).some(
      (el) =>
        !el.closest(excluded + ',.original_price,s,del') &&
        isStoreElementVisible(el) &&
        /^(?:free|[$€£¥₹]\s*0+(?:[.,]0+)?|0+(?:[.,]0+)?\s*[$€£¥₹])$/i.test(textOf(el)),
    ),
  );
  return hasFullDiscount || hasZeroPrice;
}

/** Local claim-tab-only signed-out hint on creator subdomains; never exported as account authority. */
function isClaimTabSignedOut(doc: Document): boolean {
  const panels = Array.from(doc.querySelectorAll('.user_panel_widget')).filter((el) => isStoreElementVisible(el));
  if (
    panels.some((panel) =>
      Array.from(panel.querySelectorAll('a[href="/dashboard"],a[href="/logout"],.user_name,.avatar')).some(
        (el) => isStoreElementVisible(el),
      ),
    )
  )
    return false;
  return panels.some((panel) =>
    Array.from(
      panel.querySelectorAll('a[href="/login"],a[href*="itch.io/login"],a[data-label="log_in"]'),
    ).some((el) => isStoreElementVisible(el)),
  );
}

export function isItchSignedOut(doc: Document): boolean {
  return readItchLoginState(doc) === false;
}

export async function claimItchPage(ctx: ContentCtx, doc: Document = document): Promise<ClaimOutcome> {
  if (isItchChallenge(doc)) return { kind: 'needs-user', reason: 'security-check' };
  if (ctx.game?.extra?.itchGiveaway !== true) return { kind: 'priced' };

  let expected: URL;
  try {
    expected = new URL(ctx.game.url);
  } catch {
    return { kind: 'not-found' };
  }
  if (
    !doc.location?.href ||
    !matchesStoreUrl(doc.location.href, ITCH_MATCHES) ||
    doc.location.origin !== expected.origin ||
    doc.location.pathname.replace(/\/+$/, '') !== expected.pathname.replace(/\/+$/, '')
  ) {
    return { kind: 'not-found' };
  }

  if (isItchOwned(doc)) return { kind: 'already-owned' };

  const deadline = ctx.now() + 12_000;
  let clicked = false;
  let sawUnverifiedButton = false;

  for (let i = 0; i < 12 && ctx.now() < deadline; i++) {
    if (isItchChallenge(doc)) return clicked ? { kind: 'unconfirmed' } : { kind: 'needs-user', reason: 'security-check' };
    if (readItchLoginState(doc) === false || isClaimTabSignedOut(doc)) {
      return clicked ? { kind: 'unconfirmed' } : { kind: 'signed-out' };
    }
    const proceed = clicked && findItchContinueLink(doc);
    if (proceed) {
      if (isItchChallenge(doc)) return { kind: 'unconfirmed' };
      if (isItchOwned(doc)) return { kind: 'claimed' };
      // Download access alone does not establish store library ownership.
      return { kind: 'unconfirmed' };
    }

    if (!clicked) {
      const button = findItchClaimButton(doc);
      if (button) {
        if (hasConfirmedItchGiveawayPrice(doc)) {
          button.click();
          clicked = true;
        } else {
          sawUnverifiedButton = true;
        }
      }
    } else if (isItchOwned(doc)) {
      return { kind: 'claimed' };
    }
    await ctx.sleep(1000);
  }

  if (!clicked) {
    if (sawUnverifiedButton) return { kind: 'priced' };
    return { kind: 'store-changed', note: 'No download or claim button found on the itch.io page' };
  }
  return { kind: 'unconfirmed' };
}
