/** Runs in the top frame only. Return a tri-state, never names or account markup. */
export function giveawaySession(doc: Document = document): boolean | null {
  if (doc.querySelector('#challenge-form,#challenge-running,iframe[src*="challenges.cloudflare.com"]')) return null;
  const visible = (el: Element | null) => {
    if (!el || el.closest('[hidden], [aria-hidden="true"], template, [inert], dialog:not([open])')) return false;
    for (let node: Element | null = el; node; node = node.parentElement) {
      const style = doc.defaultView?.getComputedStyle(node);
      if (
        style?.display === 'none' ||
        style?.visibility === 'hidden' ||
        style?.visibility === 'collapse' ||
        (style?.opacity != null && style.opacity !== '' && parseFloat(style.opacity) <= 0.01)
      )
        return false;
    }
    return true;
  };
  if (doc.location.origin === 'https://www.fanatical.com') {
    // The signed-in dropdown mounts its sign-out control before it is expanded.
    let signedIn = false;
    for (const trigger of doc.querySelectorAll('.nav-account-dropdown')) {
      const menu = trigger.closest('.dropdown');
      if (visible(trigger) && menu?.querySelector('a[href*="/orders"]') &&
          Array.from(menu.querySelectorAll('button.dropdown-item')).some(button =>
            /^(sign out|log out)$/i.test(button.textContent?.trim() ?? '') || button.querySelector('.fa-right-from-bracket'))) {
        signedIn = true;
        break;
      }
    }
    const signedOut = Array.from(doc.querySelectorAll('header a[href*="/login"],header button,nav a[href*="/login"],nav button,button.sign-in-btn'))
      .some(el => visible(el) && /^(sign in|log in|login)$/i.test(el.textContent?.trim() ?? ''));
    if (signedIn !== signedOut) return signedIn;
    return null;
  }
  if (doc.location.origin === 'https://store.ubisoft.com') {
    // The account menu contains a hidden Logout link even for visitors.
    // Only the visible store widget states reflect the Connect session.
    const widgets = Array.from(doc.querySelectorAll('.c-overlaywidget .with-avatar'))
      .filter(el => {
        if (!visible(el)) return false;
        return Array.from(el.querySelectorAll<HTMLIFrameElement>('iframe[src]')).some(frame => {
          if (!visible(frame)) return false;
          try {
            const url = new URL(frame.src);
            return url.protocol === 'https:' && url.host === 'connect.ubisoft.com' && !url.username && !url.password;
          } catch { return false; }
        });
      });
    const signedIn = widgets.some(el => el.classList.contains('logged-in'));
    const signedOut = widgets.some(el => el.classList.contains('logged-out'));
    if (signedIn !== signedOut) return signedIn;
  }
  return null;
}
