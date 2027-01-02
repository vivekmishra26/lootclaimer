import { describe, it, expect } from 'vitest';
import { buildProblemReport, containsSecret, scrubText } from '@/core/problemReport';
import { createDefaults, type StorageSchema } from '@/core/storage';

const NOW = Date.parse('2026-12-20T12:00:00Z');

function poisonedState(): StorageSchema {
  const state = createDefaults(NOW);
  state.settings = { ...state.settings, listOnly: false };
  state.health = {
    steam: {
      status: 'changed',
      message: 'Fetch failed for https://store.steampowered.com/app/1/?token=SUPERSECRET123&email=secret@example.com cookie=abc123',
      at: NOW,
    },
  };
  state.activityLog = [
    { at: NOW, level: 'info', platform: 'epic', message: 'Cookie: sessionid=abcdef; token=ghp_1234567890abcdefghijklmnopqrstuvwxyz' },
    { at: NOW, level: 'warn', platform: 'gog', message: 'Signed in as secret@example.com with Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig' },
    { at: NOW, level: 'error', message: 'Redeem code ABCD-1234-EFGH for https://www.gog.com/en/redeem?code=ABCD-1234-EFGH failed' },
    { at: NOW, level: 'info', message: 'Account id 12345678901234567890 and csrfmiddlewaretoken: "tok_abcdef"' },
  ];
  state.pendingRedemptions = [
    {
      id: 'gog:WXYZ-9876-ABCD',
      title: 'Some Game secret@example.com',
      store: 'gog',
      code: 'WXYZ-9876-ABCD',
      url: 'https://www.gog.com/en/redeem?code=WXYZ-9876-ABCD',
      addedAt: NOW,
      note: 'token=zzz',
    },
  ];
  return state;
}

describe('problem report scrubbing', () => {
  it('removes emails, URL queries, tokens, cookies, codes and long ids', () => {
    const report = buildProblemReport({ state: poisonedState(), now: NOW, userAgent: 'TestAgent/1.0 secret@example.com' });
    expect(report).not.toContain('secret@example.com');
    expect(report).not.toContain('SUPERSECRET123');
    expect(report).not.toContain('abc123');
    expect(report).not.toContain('sessionid=abcdef');
    expect(report).not.toContain('ghp_1234567890abcdef');
    expect(report).not.toContain('eyJhbGciOiJIUzI1NiJ9');
    expect(report).not.toContain('REPLACE'); // never present
    expect(report).not.toContain('ABCD-1234-EFGH');
    expect(report).not.toContain('WXYZ-9876-ABCD');
    expect(report).not.toContain('12345678901234567890');
    expect(report).not.toContain('tok_abcdef');
    expect(report).not.toContain('?token=');
    expect(report).not.toContain('?code=');
    expect(report).not.toContain('zzz');
    expect(containsSecret(report)).toBe(false);
  });

  it('keeps useful diagnostics: status, store names, timestamps', () => {
    const report = buildProblemReport({ state: poisonedState(), now: NOW });
    expect(report).toContain('LootClaimer problem report');
    expect(report).toContain('2026-12-20T12:00:00.000Z');
    expect(report).not.toContain('https://');
    expect(report).toContain('[url]');
    expect(report).toContain('- steam: enabled=false');
    expect(report).toContain('health=changed');
    expect(report).toContain('Recent activity:');
    expect(report).toContain('[redacted]');
  });

  it('scrubs individual strings predictably', () => {
    expect(scrubText('visit https://example.com/a/b?x=1#frag now')).toBe('visit [url] now');
    expect(scrubText('mail me at a.b+c@example.co.uk')).toBe('mail me at [email]');
    expect(scrubText('password: hunter2')).toBe('password: [redacted]');
    expect(scrubText('Authorization: Bearer abcdefghijkl')).toBe('Authorization: Bearer [redacted]');
    expect(scrubText('plain text stays')).toBe('plain text stays');
  });

  it('empty state produces a report without secrets or crashes', () => {
    const report = buildProblemReport({ state: createDefaults(NOW), now: NOW });
    expect(report).toContain('Pending redemptions (codes hidden):');
    expect(report).toContain('- none');
    expect(containsSecret(report)).toBe(false);
  });

  it('SEC-01 & PG-04: redacts csrf_token, multi-pair cookies, Digest, JWT, queries, fragments, escaped quotes, and extra code shapes', () => {
    expect(scrubText('cookie: a=1; sessionid=secret123; sid=xyz789')).toBe('cookie: [redacted]');
    expect(scrubText('set-cookie: session=abc; HttpOnly; Secure')).toBe('set-cookie: [redacted]');
    expect(scrubText('Authorization: Digest username="alice", response="deadbeef"')).toBe('Authorization: Digest [redacted]');
    expect(scrubText('csrf_token: abcdef123456')).toBe('csrf_token: [redacted]');
    expect(scrubText('password="a\\"b secret"')).toBe('password=[redacted]');
    expect(scrubText('?key=alpha&token=beta #access_token=gamma')).toBe('?[redacted] #[redacted]');
    expect(scrubText('eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.c2lnbmF0dXJl')).toBe('[redacted]');
    expect(scrubText('ABCD-EFGH-IJKL abcd-efgh-ijkl')).toBe('[code] [code]');
    expect(scrubText('ABCD1234EFGH5678 1A2B3C4D5E6F7G8H9I0J')).toBe('[code] [code]');
    expect(scrubText('dGVzdHRva2VuMTIzNDU2Nzg5MDEy')).toBe('[redacted]');
    expect(containsSecret('csrf_token: raw')).toBe(true);
    expect(containsSecret('eyJhbGciOiJIUzI1NiJ9.abc.def')).toBe(true);

    const state = createDefaults(NOW);
    state.pendingRedemptions = [
      { id: '1', title: 'Key test', store: 'gog', code: 'zz99customkey', url: '', addedAt: NOW, note: 'leaked zz99customkey' },
    ];
    const report = buildProblemReport({ state, now: NOW });
    expect(report).not.toContain('zz99customkey');
  });
});
