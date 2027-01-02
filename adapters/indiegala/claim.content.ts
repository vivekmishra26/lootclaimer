import { isStoreElementVisible } from '@/core/visible';
import { NetworkError } from '@/core/errors.ts';
import type { ClaimOutcome, ContentCtx } from '@/core/types.ts';

export const INDIEGALA_API_ORIGIN = 'https://freebies.indiegala.com';
const UUID_EXACT_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PRODUCT_UUID_RE = /\/products\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\//gi;
const SLUG_PATH_RE = /^\/([a-z0-9_-]+)\/?$/i;
const CHALLENGE_BODY_RE =
  /just a moment|performing security verification|attention required!.*cloudflare|id=["']?(?:challenge-form|challenge-running|cf-challenge-running)/i;

export type AddToLibraryResult = 'ok' | 'added' | 'login' | 'failed';

/** Map the add-to-library AJAX response. 404 is an outage, not a store change. */
export function mapAddToLibrary(status: number, bodyText: string): AddToLibraryResult {
  if (status === 404) throw new NetworkError('IndieGala returned 404 (outage)');
  if (status === 401 || status === 403) return 'login';
  if (status < 200 || status >= 300) return 'failed';
  try {
    const data = JSON.parse(bodyText) as { status?: unknown };
    if (data?.status === 'ok') return 'ok';
    if (data?.status === 'added') return 'added';
    if (data?.status === 'login') return 'login';
    return 'failed';
  } catch {
    return 'failed';
  }
}

export function addToLibraryUrl(productId: string, slug: string): string {
  return `${INDIEGALA_API_ORIGIN}/developers/ajax/add-to-library/${encodeURIComponent(productId)}/${encodeURIComponent(slug)}/freebies`;
}

export function readIndieGalaLoginState(doc: Document, hostname = doc.location?.hostname ?? ''): boolean | null {
  if (/^freebies\.indiegala\.com$/i.test(hostname)) {
    const box = doc.querySelector('.header-top-user');
    if (box) {
      if (Array.from(box.querySelectorAll('.header-top-notlogged')).some((el) => isStoreElementVisible(el))) return false;
      if (
        Array.from(
          box.querySelectorAll(
            '.header-top-logged, .logged, .header-top-username, .header-top-userlogged .header-top-userlogged-name',
          ),
        ).some((el) => isStoreElementVisible(el)) ||
        (isStoreElementVisible(box) && /\blogged\b/.test(box.className))
      )
        return true;
    }
    if (Array.from(doc.querySelectorAll('.header-top-notlogged')).some((el) => isStoreElementVisible(el))) return false;
    return null;
  }
  if (/^(?:www\.)?indiegala\.com$/i.test(hostname)) {
    // Scope to visible header account markup; never trust bare global ".logged".
    const headers = Array.from(doc.querySelectorAll('.header-top-user, header, .header-user, nav')).filter(
      (el) => isStoreElementVisible(el),
    );
    if (
      headers.some((h) =>
        Array.from(
          h.querySelectorAll('.header-top-notlogged, .login-button, a[href*="/login"]'),
        ).some((el) => isStoreElementVisible(el)),
      ) &&
      !headers.some((h) =>
        Array.from(
          h.querySelectorAll(
            '.header-top-userlogged .header-top-userlogged-name, .header-top-logged, .header-top-username, .logged',
          ),
        ).some((el) => isStoreElementVisible(el)),
      )
    )
      return false;
    if (
      headers.some(
        (h) =>
          Array.from(
            h.querySelectorAll(
              '.header-top-userlogged .header-top-userlogged-name, .header-top-logged, .header-top-username, .logged',
            ),
          ).some((el) => isStoreElementVisible(el)) || /\blogged\b/.test(h.className),
      )
    )
      return true;
  }
  return null;
}

export function readCsrfToken(doc: Document): string {
  const input = doc.querySelector('input[name="csrfmiddlewaretoken"]') as HTMLInputElement | null;
  if (input?.value) return input.value;
  const meta = doc.querySelector('meta[name="csrf-token"]')?.getAttribute('content');
  if (meta) return meta;
  try {
    const match = doc.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/);
    if (match) return decodeURIComponent(match[1]!);
  } catch {
    // ignore
  }
  return '';
}

function pageHasConflictingProductId(doc: Document, productId: string): boolean {
  const ids = new Set<string>();
  const collect = (raw: string | null | undefined) => {
    if (!raw) return;
    for (const match of raw.matchAll(PRODUCT_UUID_RE)) ids.add(match[1]!.toLowerCase());
  };
  const ogImage = doc.querySelector('meta[property="og:image"]')?.getAttribute('content');
  collect(ogImage);
  for (const el of Array.from(doc.querySelectorAll('img[src*="/products/"], img[data-img-src*="/products/"], form[action*="/products/"]'))) {
    if (el.closest('.products-row, .products-col, .related')) continue;
    collect(el.getAttribute('data-img-src'));
    collect(el.getAttribute('src'));
    collect(el.getAttribute('action'));
  }
  return ids.size > 0 && !ids.has(productId.toLowerCase());
}

function hasShowcaseLibraryLink(panel: Element, baseUrl: string): boolean {
  return Array.from(panel.querySelectorAll('a[href*="/library"]')).some((link) => {
    if (!isStoreElementVisible(link)) return false;
    try {
      const target = new URL(link.getAttribute('href') ?? '', baseUrl);
      return (
        target.protocol === 'https:' &&
        (target.origin === 'https://www.indiegala.com' || target.origin === INDIEGALA_API_ORIGIN)
      );
    } catch {
      return false;
    }
  });
}

export async function claimIndieGalaPage(
  ctx: ContentCtx,
  doc: Document = document,
  fetchImpl: typeof fetch = fetch,
  href: string = doc.location?.href ?? '',
): Promise<ClaimOutcome> {
  let parsed: URL;
  try {
    parsed = new URL(href);
  } catch {
    return { kind: 'store-changed', note: 'IndieGala product mismatch.' };
  }
  const pathMatch = parsed.pathname.match(SLUG_PATH_RE);
  const slugFromUrl = pathMatch?.[1] ?? '';
  const extraSlug = typeof ctx.game?.extra?.slug === 'string' ? ctx.game.extra.slug : '';
  const productId = typeof ctx.game?.extra?.productId === 'string' ? ctx.game.extra.productId : '';
  const slug = extraSlug || (ctx.game?.key ?? '');
  if (!productId || !slug) return { kind: 'failed', note: 'No IndieGala product id was listed for this game' };

  if (
    doc.location?.origin !== INDIEGALA_API_ORIGIN ||
    parsed.origin !== INDIEGALA_API_ORIGIN ||
    !slugFromUrl ||
    slugFromUrl !== slug ||
    (ctx.game?.key && ctx.game.key !== slug) ||
    !/^[a-z0-9_-]+$/i.test(slug) ||
    !UUID_EXACT_RE.test(productId) ||
    pageHasConflictingProductId(doc, productId)
  ) {
    return { kind: 'store-changed', note: 'IndieGala product mismatch.' };
  }

  if (Array.from(doc.querySelectorAll('a.adult-check-confirm')).some((el) => isStoreElementVisible(el))) {
    return { kind: 'needs-user', reason: 'age-check' };
  }

  const login = readIndieGalaLoginState(doc);
  // A generic Library navigation link is present on every product. Only
  // the product download panel can confirm entitlement before a POST.
  const panel = doc.querySelector('.developer-product-download');
  if (
    login === true &&
    panel &&
    isStoreElementVisible(panel) &&
    hasShowcaseLibraryLink(panel, href) &&
    /to download the game just go to your library in the ["“]showcase["”] section/i.test(
      panel.textContent?.replace(/\s+/g, ' ') ?? '',
    )
  )
    return { kind: 'already-owned' };

  if (login === false) return { kind: 'signed-out' };
  if (login == null) return { kind: 'needs-user', reason: 'gate' };
  const csrf = readCsrfToken(doc);
  if (!csrf) return { kind: 'needs-user', reason: 'gate' };

  let res: Response;
  try {
    res = await fetchImpl(addToLibraryUrl(productId, slug), {
      method: 'POST',
      redirect: 'error',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRFToken': csrf,
        'X-CSRF-Token': csrf,
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({}),
    });
  } catch {
    return { kind: 'unconfirmed' };
  }

  if (res.status >= 500 || res.status === 408) return { kind: 'unconfirmed' };
  let body = '';
  try {
    body = await res.text();
  } catch {
    return { kind: 'unconfirmed' };
  }

  // Distinguish CSRF/WAF 403 on a signed-in page from actual sign-out so Continue does not loop POSTs.
  if (res.status === 403) {
    if (CHALLENGE_BODY_RE.test(body)) return { kind: 'needs-user', reason: 'security-check' };
    try {
      const parsedBody = JSON.parse(body) as { status?: unknown };
      if (parsedBody?.status === 'login') return { kind: 'signed-out' };
    } catch {
      // Non-JSON 403 while signed in is treated as blocked/refused below.
    }
    if (readIndieGalaLoginState(doc) === true) {
      return { kind: 'failed', note: 'IndieGala blocked the claim (HTTP 403)' };
    }
  }

  try {
    const result = mapAddToLibrary(res.status, body);
    if (result === 'ok') return { kind: 'claimed' };
    if (result === 'added') return { kind: 'already-owned' };
    if (result === 'login') return { kind: 'signed-out' };
    if (res.ok) return { kind: 'unconfirmed' };
    return { kind: 'failed', note: `IndieGala refused the claim (HTTP ${res.status})` };
  } catch (err) {
    if (err instanceof NetworkError) return { kind: 'failed', note: err.message };
    return { kind: 'failed', note: 'Unexpected IndieGala response' };
  }
}
