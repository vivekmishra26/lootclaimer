/** Origin-agnostic verification challenge detector for itch.io and creator game pages. */
export function isItchChallenge(doc: Document = document): boolean {
  return (
    /^(just a moment|performing security verification|attention required!.*cloudflare|verifying you are human|checking your browser)/i.test(
      doc.title.trim(),
    ) ||
    Boolean(
      doc.querySelector(
        '#challenge-form, #challenge-running, #cf-challenge-running, .cf_challenge_container, #challenge-stage',
      ),
    ) ||
    /performing security verification|verifying you are human/i.test(
      doc.querySelector('h1, h2, .main-content')?.textContent ?? '',
    )
  );
}

/** Read-only and self-contained so the background can also inspect a pre-install tab.
 * Strictly refuses any origin other than https://itch.io so creator subdomains never act as account authorities. */
export function itchPage(doc: Document = document): boolean | 'verification' | null {
  if (doc.location?.origin !== 'https://itch.io') return null;
  if (
    /^(just a moment|performing security verification|attention required!.*cloudflare|verifying you are human|checking your browser)/i.test(
      doc.title.trim(),
    ) ||
    doc.querySelector(
      '#challenge-form, #challenge-running, #cf-challenge-running, .cf_challenge_container, #challenge-stage',
    ) ||
    /performing security verification|verifying you are human/i.test(
      doc.querySelector('h1, h2, .main-content')?.textContent ?? '',
    )
  ) {
    return 'verification';
  }
  const isVisible = (el: Element): boolean => {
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
  };
  const panels = Array.from(doc.querySelectorAll('#user_panel, .user_panel_widget, .user_menu, .user_wrap')).filter(
    isVisible,
  );
  if (
    panels.some((panel) =>
      Array.from(
        panel.querySelectorAll(
          'a[href="/dashboard"], a[href="/logout"], a[href*="/logout"], form[action="/logout"], .user_name, .avatar, img.user_avatar',
        ),
      ).some(isVisible),
    )
  )
    return true;
  if (
    panels.some((panel) =>
      Array.from(
        panel.querySelectorAll(
          'a[href="/login"], a[href*="itch.io/login"], a[data-label="log_in"], form[action="/login"]',
        ),
      ).some(isVisible),
    ) ||
    panels.some((panel) => /\blog ?in\b|\bsign ?up\b/i.test(panel.textContent ?? ''))
  )
    return false;
  return null;
}

export function readItchLoginState(doc: Document): boolean | null {
  if (doc.location?.origin !== 'https://itch.io') return null;
  const status = itchPage(doc);
  return typeof status === 'boolean' ? status : null;
}

export const ITCH_VERIFY_MESSAGE =
  'Open itch.io and finish security verification without refreshing. Once signed in, choose Check sign-in.';
