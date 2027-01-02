import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ADAPTERS } from '@/core/registry';
import {
  ACCESS_GROUP_ORIGINS,
  CORE_HOST_PERMISSIONS,
  RUNTIME_CONTENT_SCRIPTS,
  type RuntimeScriptId,
} from '@/core/accessGroups';
import { readItchLoginStateHtml } from '@/adapters/itch/list';
import { readSteamLoginStateHtml } from '@/adapters/steam/list';
import type { StoreAdapter } from '@/core/adapter';

const RUNTIME_ID: Partial<Record<StoreAdapter['id'], RuntimeScriptId>> = {
  epic: 'epic',
  gog: 'gog',
  indiegala: 'indiegala',
  primegaming: 'primegaming',
  itch: 'itch',
  fab: 'fab',
};

function hostOf(pattern: string): string {
  return new URL(pattern.replace('*.', '')).hostname.toLowerCase();
}

function patternMatchesHost(pattern: string, host: string): boolean {
  const raw = pattern.replace(/^https?:\/\//, '').replace(/\/.*$/, '').toLowerCase();
  if (raw.startsWith('*.')) {
    const base = raw.slice(2);
    return host === base || host.endsWith(`.${base}`);
  }
  return host === raw;
}

function allowedPatterns(adapter: StoreAdapter): string[] {
  if (adapter.accessGroup) return [...ACCESS_GROUP_ORIGINS[adapter.accessGroup]];
  return [...CORE_HOST_PERMISSIONS];
}

function hostAllowed(adapter: StoreAdapter, url: string): boolean {
  const host = new URL(url).hostname.toLowerCase();
  return allowedPatterns(adapter).some((p) => patternMatchesHost(p, host));
}

/** Extract the quote strings from the matches array in an entrypoint content script. */
function entrypointMatches(file: string): string[] {
  const source = readFileSync(join(process.cwd(), 'entrypoints', file), 'utf8');
  const block = source.match(/matches:\s*\[([\s\S]*?)\]/);
  if (!block) return [];
  return [...block[1]!.matchAll(/['"]([^'"]+)['"]/g)].map((m) => m[1]!);
}

describe('store pages are correctly mapped', () => {
  it('every adapter has the required fields', () => {
    expect(ADAPTERS.map((a) => a.id)).toEqual(['epic', 'steam', 'gog', 'indiegala', 'primegaming', 'itch', 'fab', 'fanatical', 'ubisoft']);
    for (const a of ADAPTERS) {
      expect(a.displayName.length, a.id).toBeGreaterThan(0);
      expect(a.loginUrl, a.id).toMatch(/^https:\/\//);
      expect(a.claimMode, a.id).toBe(['fanatical','ubisoft'].includes(a.id) ? 'manual' : 'tab');
      expect(typeof a.list, a.id).toBe('function');
    }
  });

  it('every adapter page is covered by its host permission group', () => {
    for (const a of ADAPTERS) {
      expect(hostAllowed(a, a.loginUrl), `${a.id} loginUrl ${a.loginUrl}`).toBe(true);
      if (a.claimMode !== 'manual') expect(a.listFallbackUrl, `${a.id} fallback`).toBeTruthy();
      if (a.listFallbackUrl) expect(hostAllowed(a, a.listFallbackUrl), `${a.id} listFallbackUrl ${a.listFallbackUrl}`).toBe(true);
      for (const match of a.contentMatches) {
        expect(hostAllowed(a, match.replace('*.', '')), `${a.id} contentMatch ${match}`).toBe(true);
      }
      for (const key of Object.keys(a.parsers)) {
        expect(typeof a.parsers[key], `${a.id} parser ${key}`).toBe('function');
      }
    }
  });

  it('runtime content scripts match each adapter contentMatches list', () => {
    for (const a of ADAPTERS) {
      const runtimeId = RUNTIME_ID[a.id];
      if (!runtimeId) continue;
      const runtime = RUNTIME_CONTENT_SCRIPTS[runtimeId];
      expect([...runtime.matches].sort(), `${a.id} runtime matches`).toEqual([...a.contentMatches].sort());
      for (const match of runtime.matches) {
        const pattern = match.replace('*.', '');
        expect(hostAllowed(a, pattern), `${a.id} runtime host ${match}`).toBe(true);
      }
    }
  });

  it('entrypoint content scripts match each adapter contentMatches list', () => {
    for (const a of ADAPTERS) {
      if (a.claimMode === 'manual') {
        expect(RUNTIME_ID[a.id]).toBeUndefined();
        continue;
      }
      const matches = entrypointMatches(`${a.id}.content.ts`);
      expect(matches.length, `${a.id} entrypoint matches`).toBeGreaterThan(0);
      expect([...matches].sort(), `${a.id} entrypoint matches`).toEqual([...a.contentMatches].sort());
    }
  });

  it('every store with optional hosts has a login state reader or page script', () => {
    for (const a of ADAPTERS) {
      if (a.claimMode === 'manual') {
        expect(a.loginStateFromDocument).toBeUndefined();
        continue;
      }
      const hasReader = typeof a.loginStateFromDocument === 'function';
      const runtime = RUNTIME_ID[a.id];
      const hasRuntime = runtime ? Boolean(RUNTIME_CONTENT_SCRIPTS[runtime]) : true;
      expect(hasReader || a.id === 'steam' || a.id === 'gog', `${a.id} login reader`).toBe(true);
      expect(hasRuntime, `${a.id} runtime script`).toBe(true);
    }
  });

  it('itch login state is read from the live listing HTML', () => {
    const html = readFileSync(join(process.cwd(), 'tests/fixtures/itch/free-2026-12-20.html'), 'utf8');
    expect(readItchLoginStateHtml(html)).toBe(false);
    expect(readItchLoginStateHtml('<div id="user_panel"><a href="/logout">Log out</a></div>')).toBe(true);
    expect(readItchLoginStateHtml('<html><body>Changed</body></html>')).toBeNull();
  });

  it('steam login state is read from the search HTML', () => {
    expect(readSteamLoginStateHtml('<div id="global_actions"><div id="account_pulldown">me</div></div>')).toBe(true);
    expect(readSteamLoginStateHtml('<div id="global_actions"><a href="https://store.steampowered.com/login/?redir=x">login</a></div>')).toBe(false);
    expect(readSteamLoginStateHtml('<div id="search_result_container"></div>')).toBeNull();
  });

  it('login URLs point at real store hosts', () => {
    const expected: Record<string, string> = {
      epic: 'store.epicgames.com',
      steam: 'store.steampowered.com',
      gog: 'www.gog.com',
      indiegala: 'www.indiegala.com',
      primegaming: 'luna.amazon.com',
      itch: 'itch.io',
      fab: 'www.fab.com',
      fanatical: 'www.fanatical.com',
      ubisoft: 'store.ubisoft.com',
    };
    for (const a of ADAPTERS) {
      expect(hostOf(a.loginUrl), a.id).toBe(expected[a.id]);
    }
  });
});
