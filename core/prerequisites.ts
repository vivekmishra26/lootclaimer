import { getAdapter } from './registry';
import type { AccessGroupId, FreeGame, PlatformId } from './types';
export interface ClaimBlock { platform: PlatformId; reason: 'access' | 'signed-out' | 'unknown'; }
export function claimPrerequisites(games: FreeGame[], granted: ReadonlySet<AccessGroupId>, login: Partial<Record<PlatformId, boolean | null>>, acknowledgeUnknown = false): ClaimBlock[] {
  const blocks: ClaimBlock[] = [];
  for (const platform of new Set(games.map(g => g.platform))) {
    const adapter = getAdapter(platform);
    if (!adapter) continue;
    if (adapter.accessGroup && !granted.has(adapter.accessGroup)) blocks.push({ platform, reason: 'access' });
    else if (login[platform] === false) blocks.push({ platform, reason: 'signed-out' });
    else if (login[platform] !== true && !acknowledgeUnknown) blocks.push({ platform, reason: 'unknown' });
  }
  return blocks;
}
