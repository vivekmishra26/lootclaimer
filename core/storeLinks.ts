export function matchesStoreUrl(raw: string, patterns: readonly string[]): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' || u.username || u.password || u.port) return false;
    return patterns.some((pattern) => {
      if (!pattern.startsWith('https://')) return false;
      const isWild = pattern.startsWith('https://*.');
      const normalized = isWild ? `https://${pattern.slice('https://*.'.length)}` : pattern;
      const p = new URL(normalized);
      if (p.protocol !== 'https:' || p.username || p.password || p.port) return false;
      return u.hostname === p.hostname || (isWild && u.hostname.endsWith(`.${p.hostname}`));
    });
  } catch {
    return false;
  }
}

export function safeHttpsImageUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'https:' || u.username || u.password || u.port) return undefined;
    return u.href;
  } catch {
    return undefined;
  }
}

export function isDefaultContextTab(tab: { incognito?: boolean; cookieStoreId?: string }): boolean {
  return !tab.incognito && (!tab.cookieStoreId || tab.cookieStoreId === 'firefox-default');
}

export const redeemTargets = {
  steam: 'https://store.steampowered.com/account/registerkey',
  epic: 'https://store.epicgames.com/redeem?lang=en-US',
  amazon: 'https://luna.amazon.com/claims/redeem',
  gog: 'https://www.gog.com/en/redeem',
  microsoft: 'https://account.microsoft.com/billing/redeem',
  legacyGames: 'https://promo.legacygames.com/redeem',
} as const;

export function redemptionTarget(store: string) {
  return Object.hasOwn(redeemTargets, store) ? redeemTargets[store as keyof typeof redeemTargets] : null;
}

export function redeemGroupFor(store: string) {
  switch (store) {
    case 'epic': return 'epicStore';
    case 'amazon': return 'primeGaming';
    case 'gog': case 'legacyGames': case 'microsoft': return store;
    default: return null;
  }
}
