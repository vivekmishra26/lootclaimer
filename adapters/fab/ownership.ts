/** Read only the purchase panel of the requested listing, never the global library link.
 * Keep self-contained for browser.scripting.executeScript. */
export function fabOwned(key: string, doc: Document = document): boolean {
  if (
    !key ||
    doc.location?.origin !== 'https://www.fab.com' ||
    doc.location.pathname.replace(/\/+$/, '') !== '/listings/' + key ||
    /^(just a moment|performing security verification|attention required!.*cloudflare|verifying you are human|checking your browser)/i.test(
      doc.title.trim(),
    ) ||
    doc.querySelector(
      '#challenge-form, #challenge-running, #cf-challenge-running, .cf_challenge_container, #challenge-stage',
    )
  )
    return false;
  const panel =
    doc.querySelector('main [data-testid="listing-purchase"]') ?? doc.querySelector('main aside');
  if (!panel) return false;
  return Array.from(panel.querySelectorAll('button,a,[role=status]')).some((el) => {
    const text = el.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    if (
      !/^(in (my )?library|view in (my )?library|already owned)$/i.test(text) ||
      el.closest('[hidden],[aria-hidden=true],template,[inert],dialog:not([open])')
    )
      return false;
    if (el.tagName === 'A') {
      const href = el.getAttribute('href');
      if (href && href !== '#') {
        try {
          const url = new URL(href, doc.location.href);
          if (url.protocol !== 'https:' || url.origin !== 'https://www.fab.com') return false;
          const listingMatch = url.pathname.match(/^\/listings\/([^/]+)/i);
          if (listingMatch && listingMatch[1]!.toLowerCase() !== key.toLowerCase()) return false;
        } catch {
          return false;
        }
      }
    }
    for (let node: Element | null = el; node; node = node.parentElement) {
      const style = doc.defaultView?.getComputedStyle(node);
      if (
        style?.display === 'none' ||
        style?.visibility === 'hidden' ||
        style?.visibility === 'collapse' ||
        style?.opacity === '0'
      )
        return false;
    }
    return true;
  });
}
