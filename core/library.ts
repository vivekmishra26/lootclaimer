import type { LibraryGame } from './storage.ts';
import type { PlatformId } from './types.ts';

export interface LibraryInput {
  platform: PlatformId;
  key: string;
  title: string;
  url?: string;
  imageUrl?: string;
  ownership?: LibraryGame['ownership'];
  external?: boolean;
}

/**
 * Add or refresh one game in the Library. One entry per platform + key.
 * Newest claims come first.
 */
export function upsertLibrary(list: LibraryGame[], input: LibraryInput, now = Date.now()): LibraryGame[] {
  const entry: LibraryGame = {
    platform: input.platform,
    key: input.key,
    title: input.title,
    url: input.url ?? '',
    ...(input.imageUrl ? { imageUrl: input.imageUrl } : {}),
    claimedAt: now,
    ...(input.ownership ? { ownership: input.ownership } : {}),
    ...(input.external ? { external: true } : {}),
  };
  const rest = list.filter((g) => !(g.platform === entry.platform && g.key === entry.key));
  return [entry, ...rest].sort((a, b) => b.claimedAt - a.claimedAt);
}

export function sortLibrary(list: LibraryGame[]): LibraryGame[] {
  return [...list].sort((a, b) => b.claimedAt - a.claimedAt);
}

export function libraryPlatforms(list: LibraryGame[]): PlatformId[] {
  const seen: PlatformId[] = [];
  for (const item of sortLibrary(list)) {
    if (!seen.includes(item.platform)) seen.push(item.platform);
  }
  return seen;
}

export function libraryMonth(at:number) {
  const d=new Date(at);
  return Number.isFinite(d.getTime()) ? d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0') : 'unknown';
}

/** Quote every field and neutralize spreadsheet formulas from untrusted store titles. */
export function libraryCSV(items:LibraryGame[]) {
  function cell(value:unknown){
    const text=String(value??'').replace(/[\r\n\t]/g,' ');
    const safe=/^[\s\u0000-\u001f\u200B-\u200F\u202A-\u202E\u2060\uFEFF]*[=+@|\-\uFF1D\uFF0B\uFF0D\uFF20]/.test(text)?"'"+text:text;
    return '"'+safe.replaceAll('"','""')+'"';
  }
  const rows=items.map(g=>[g.platform,g.title,Number.isFinite(new Date(g.claimedAt).getTime())?new Date(g.claimedAt).toISOString():'',g.ownership??'recorded',g.external?'check redemption':''].map(cell).join(','));
  return '\uFEFFStore,Title,Recorded UTC,Ownership,External redemption\r\n'+rows.join('\r\n')+'\r\n';
}
