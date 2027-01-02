import type { AccessGroupId } from './types.ts';
export type { AccessGroupId };

/** Install-time hosts. Never add more here: Chrome disables the extension on update. */
export const CORE_HOST_PERMISSIONS: readonly string[] = [
  'https://store.steampowered.com/*',
  'https://store-site-backend-static-ipv4.ak.epicgames.com/*',
];

/** Optional host groups, requested on user action only. */
export const ACCESS_GROUP_ORIGINS: Record<AccessGroupId, readonly string[]> = {
  epicStore: ['https://store.epicgames.com/*'],
  gog: ['https://www.gog.com/*'],
  indieGala: ['https://freebies.indiegala.com/*', 'https://www.indiegala.com/*'],
  primeGaming: ['https://luna.amazon.com/*', 'https://gaming.amazon.com/*', 'https://www.amazon.com/*'],
  microsoft: ['https://account.microsoft.com/*', 'https://www.microsoft.com/*'],
  legacyGames: ['https://promo.legacygames.com/*', 'https://legacygames.com/*'],
  itch: ['https://itch.io/*', 'https://*.itch.io/*'],
  fab: ['https://www.fab.com/*'],
  fanatical: ['https://www.fanatical.com/*'],
  ubisoft: ['https://store.ubisoft.com/*'],
  steamApi: ['https://api.steampowered.com/*'],
};

export const ACCESS_GROUP_IDS = Object.keys(ACCESS_GROUP_ORIGINS) as AccessGroupId[];

/** Regional Luna hosts that Amazon geo-redirects to. Each is requested alone when detected. */
export const LUNA_REGIONAL_HOSTS: readonly string[] = [
  'luna.amazon.fr',
  'luna.amazon.de',
  'luna.amazon.co.uk',
  'luna.amazon.it',
  'luna.amazon.es',
  'luna.amazon.ca',
  'luna.amazon.nl',
  'luna.amazon.com.be',
  'luna.amazon.pl',
  'luna.amazon.se',
];

export type RuntimeScriptId = 'epic' | 'gog' | 'indiegala' | 'primegaming' | 'microsoft' | 'legacygames' | 'itch' | 'fab';

export interface RuntimeScriptDef {
  group: AccessGroupId;
  matches: string[];
  runAt: 'document_idle';
  allFrames: boolean;
}

/** Content scripts registered at runtime after their host permission is granted. Key = entrypoint name. */
export const RUNTIME_CONTENT_SCRIPTS: Record<RuntimeScriptId, RuntimeScriptDef> = {
  fab: { group: 'fab', matches: ['https://www.fab.com/*'], runAt: 'document_idle', allFrames: false },
  epic: { group: 'epicStore', matches: ['https://store.epicgames.com/*'], runAt: 'document_idle', allFrames: false },
  gog: { group: 'gog', matches: ['https://www.gog.com/*'], runAt: 'document_idle', allFrames: false },
  indiegala: {
    group: 'indieGala',
    matches: ['https://freebies.indiegala.com/*', 'https://www.indiegala.com/*'],
    runAt: 'document_idle',
    allFrames: false,
  },
  primegaming: {
    group: 'primeGaming',
    matches: ['https://gaming.amazon.com/*', 'https://luna.amazon.com/*'],
    runAt: 'document_idle',
    allFrames: false,
  },
  microsoft: {
    group: 'microsoft',
    matches: ['https://account.microsoft.com/*', 'https://www.microsoft.com/*'],
    runAt: 'document_idle',
    allFrames: false,
  },
  legacygames: {
    group: 'legacyGames',
    matches: ['https://promo.legacygames.com/*', 'https://legacygames.com/*'],
    runAt: 'document_idle',
    allFrames: false,
  },
  itch: { group: 'itch', matches: ['https://itch.io/*', 'https://*.itch.io/*'], runAt: 'document_idle', allFrames: false },
};

export const RUNTIME_SCRIPT_IDS = Object.keys(RUNTIME_CONTENT_SCRIPTS) as RuntimeScriptId[];

export const RUNTIME_CONTENT_SCRIPT_MATCHES: readonly string[] = RUNTIME_SCRIPT_IDS.flatMap(
  (id) => RUNTIME_CONTENT_SCRIPTS[id].matches,
);

export const OPTIONAL_HOST_ORIGINS: readonly string[] = [
  ...new Set([...ACCESS_GROUP_IDS.flatMap((id) => [...ACCESS_GROUP_ORIGINS[id]]), ...RUNTIME_CONTENT_SCRIPT_MATCHES]),
];
