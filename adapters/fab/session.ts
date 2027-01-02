/** Also runs as an isolated, read-only probe in tabs opened before permission was granted.
 * Keep this function self-contained. Only the sign-in result leaves the tab. */
export function fabLogin(doc: Document = document): boolean | null {
  if (doc.location && doc.location.origin !== 'https://www.fab.com') return null;
  if (
    /^(just a moment|performing security verification|attention required!.*cloudflare|verifying you are human|checking your browser)/i.test(
      doc.title.trim(),
    ) ||
    doc.querySelector(
      '#challenge-form, #challenge-running, #cf-challenge-running, .cf_challenge_container, #challenge-stage',
    )
  )
    return null;

  const visible = (selector: string) =>
    Array.from(doc.querySelectorAll(selector)).some((el) => {
      if (el.closest('[hidden], [aria-hidden="true"], [inert], template, dialog:not([open])')) return false;
      const win = doc.defaultView;
      for (let node: Element | null = el; win && node; node = node.parentElement) {
        const style = win.getComputedStyle(node);
        if (
          style.display === 'none' ||
          style.visibility === 'hidden' ||
          style.visibility === 'collapse' ||
          style.opacity === '0'
        )
          return false;
      }
      return true;
    });
  // Check explicit sign-in controls before generic menu attributes.
  if (
    visible('nav button.fabkit-Avatar--interactive[aria-label="Sign in" i], nav [data-testid="sign-in-button"]')
  )
    return false;
  // Fab replaces the navigation controls after Epic sign-in without replacing the initial JSON.
  if (
    visible(
      'nav a[href*="/logout"], nav form[action*="/logout"], nav [data-testid="account-menu"], nav button.fabkit-Avatar--interactive[aria-haspopup="menu"]:not([aria-label="Sign in" i]), nav button.fabkit-Avatar--interactive img, nav button.fabkit-Avatar--interactive [class*="Avatar-initials"]',
    )
  )
    return true;

  try {
    const data = JSON.parse(doc.getElementById('js-json-data-prefetched-data')?.textContent || '{}');
    for (const entry of [data['/i/users/me'], data.initialState?.api?.['/i/users/me']]) {
      const user = entry?.result ?? entry;
      if (typeof user?.isAnonymous === 'boolean') return !user.isAnonymous;
      // Anonymous pages also contain a uid, set to the nil UUID.
      if (
        typeof user?.uid === 'string' &&
        !/^0{8}-0{4}-0{4}-0{4}-0{12}$/.test(user.uid) &&
        user.uid &&
        (user.username || user.displayName)
      )
        return true;
    }
  } catch {
    /* A partially rendered document has no reliable account state yet. */
  }
  return null;
}
