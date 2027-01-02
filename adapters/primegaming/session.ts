/** Standalone for executeScript on Luna tabs opened before permission was granted. */
export function readPrimeLoginState(doc?: Document): boolean | null {
  const page = doc ?? document;
  if (page.location && page.location.origin !== 'https://luna.amazon.com') return null;
  if (!doc && location.origin !== 'https://luna.amazon.com') return null;
  const visible = (selector: string) => Array.from(page.querySelectorAll(selector)).filter(el => {
    if (el.closest('[hidden],[inert],[aria-hidden="true"],template,dialog:not([open]),.tw-hide')) return false;
    for (let node: Element | null = el; node; node = node.parentElement) {
      const style = page.defaultView?.getComputedStyle(node);
      if (style?.display === 'none' || style?.visibility === 'hidden' || style?.visibility === 'collapse' || style?.opacity === '0') return false;
    }
    return true;
  });
  const labels = visible('button,[role="button"],a.tw-interactive').map(el =>
    (el.getAttribute('aria-label') || el.textContent || '').trim());
  if (visible('a[href*="/ap/signin"],#nav-link-accountList a[href*="signin"],[data-testid="sign-in"],form[name="signIn"]').length ||
      labels.some(label => /^(sign in|log in)(?: (?:with|to) (?:amazon|luna))?$/i.test(label))) return false;

  // Luna mounts Sign out inside a collapsed menu. Pair it with its own
  // visible profile trigger. Neither the icon nor Try Prime proves sign-in.
  for (const trigger of visible('button[data-a-target="amazon-dropdown-header-interactable"]')) {
    if (trigger.querySelector('[data-a-target="amazon-dropdown-header-message"] [aria-label="NavProfile"]') &&
        trigger.closest('.user-dropdown')?.querySelector('[data-a-target="amazon-user-dropdown"] button[data-a-target="user-dropdown__sign-out"]')) return true;
  }
  if (visible('a[href*="/signout"],a[href*="/logout"],[data-testid="sign-out"],[data-testid="account-menu"],[data-testid="profile-menu"]').length ||
      labels.some(label => /^(sign out|log out|switch profiles?|manage profiles?)$/i.test(label))) return true;
  return null;
}
