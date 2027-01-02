/** Standalone for scripting.executeScript. Only a boolean crosses the tab boundary. */
export async function storeSession(store: string, inTab = true): Promise<boolean | null> {
  if (!['gog', 'fab'].includes(store)) return null;
  const origin = store === 'gog' ? 'https://www.gog.com' : 'https://www.fab.com';
  if (inTab && location.origin !== origin) return null;
  const path = store === 'gog' ? '/userData.json' : '/i/users/me';
  try {
    const response = await fetch(origin + path, {
      credentials: 'include',
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(4000),
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      if (
        store === 'fab' &&
        response.status === 401 &&
        (await response.json()).detail === 'Authentication credentials were not provided.'
      )
        return false;
      return null;
    }
    const data = await response.json();
    if (store === 'gog') return typeof data?.isLoggedIn === 'boolean' ? data.isLoggedIn : null;
    const user = data?.result ?? data;
    if (typeof user?.isAnonymous === 'boolean') return !user.isAnonymous;
    return typeof user?.uid === 'string' &&
      user.uid &&
      !/^0{8}-0{4}-0{4}-0{4}-0{12}$/.test(user.uid) &&
      (user.username || user.displayName)
      ? true
      : null;
  } catch {
    return null;
  }
}
