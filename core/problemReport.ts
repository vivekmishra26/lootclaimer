import type { StorageSchema } from './storage.ts';
import { PRODUCT_VERSION } from '@/config/brand.ts';
import { PLATFORM_IDS } from './types.ts';

/** Remove secrets and identifiers from free text before it is copied anywhere. */
export function scrubText(input: string): string {
  let out = String(input ?? '');

  // URLs: keep origin + path, drop query and hash.
  out = out.replace(/https?:\/\/[^\s"'<>)]+/gi, (raw) => {
    try {
      const url = new URL(raw);
      return `${url.origin}${url.pathname}`;
    } catch {
      return '[url]';
    }
  });

  // Email addresses.
  out = out.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]');

  // Header-style values first, so "Authorization: Bearer x" keeps its scheme word.
  out = out.replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi, '$1 [redacted]');

  // key=value or key: value for secret-looking names.
  out = out.replace(
    /\b(cookie|cookies|token|access_token|refresh_token|session|sessionid|auth|authorization|password|passwd|secret|csrf|csrfmiddlewaretoken|api[_-]?key|code|redeem[_-]?code|email)\b(\s*[=:]\s*)(?!Bearer\b|Basic\b)("[^"]*"|'[^']*'|\S+)/gi,
    (_m, name: string, sep: string) => `${name}${sep}[redacted]`,
  );

  // Redeem-style codes such as ABCD-1234-EFGH.
  out = out.replace(/\b(?=[A-Z0-9-]*\d)[A-Z0-9]{4,6}(?:-[A-Z0-9]{4,6}){1,4}\b/g, '[code]');

  // Long opaque strings (tokens, session ids, codes).
  out = out.replace(/\b[A-Za-z0-9_-]{28,}\b/g, '[redacted]');

  // Long digit runs (account ids, phone numbers).
  out = out.replace(/\b\d{9,}\b/g, '[redacted]');

  return out;
}

export interface ProblemReportInput {
  state: StorageSchema;
  now: number;
  userAgent?: string;
  version?: string;
}

/** Local diagnostics text. Never includes codes, cookies, tokens, emails or URL queries. */
export function buildProblemReport(input: ProblemReportInput): string {
  const { state, now } = input;
  const lines: string[] = [];
  lines.push(`LootClaimer problem report`);
  lines.push(`Version: ${input.version ?? PRODUCT_VERSION}`);
  lines.push(`Time: ${new Date(now).toISOString()}`);
  if (input.userAgent) lines.push(`Browser: ${scrubText(input.userAgent)}`);
  lines.push(`Schema: ${state.schemaVersion}`);
  lines.push(`Frequency: ${state.settings.frequency}, hour: ${state.settings.claimHour}, list-only: ${state.settings.listOnly}, auto: ${state.settings.autoClaim}`);
  lines.push(`Skip rules: mature=${state.settings.skipMature}, steamReview=${state.settings.steamReviewThreshold ?? 'off'}`);
  lines.push(`Total claimed: ${state.totalClaimed}`);
  if (state.lastRun) {
    lines.push(`Last run: ${new Date(state.lastRun.at).toISOString()} ok=${state.lastRun.ok} failed=${state.lastRun.failed} queued=${state.lastRun.claimed}`);
    lines.push(`Last run message: ${scrubText(state.lastRun.message)}`);
  }
  lines.push('');
  lines.push('Stores:');
  for (const id of PLATFORM_IDS) {
    const enabled = Boolean(state.enabled[id]);
    const login = state.loginState[id];
    const health = state.health[id];
    const loginText = login === true ? 'signed in' : login === false ? 'signed out' : 'unknown';
    const healthText = health ? `${health.status} at ${new Date(health.at).toISOString()}: ${scrubText(health.message)}` : 'no result';
    lines.push(`- ${id}: enabled=${enabled} login=${loginText} health=${healthText}`);
  }
  lines.push('');
  lines.push('Pending redemptions (codes hidden):');
  if (state.pendingRedemptions.length === 0) lines.push('- none');
  for (const p of state.pendingRedemptions) {
    lines.push(`- ${p.store}: ${scrubText(p.title)} (added ${new Date(p.addedAt).toISOString()}) ${scrubText(p.note ?? '')}`);
  }
  lines.push('');
  lines.push('Recent activity:');
  for (const entry of state.activityLog.slice(-40)) {
    lines.push(`- ${new Date(entry.at).toISOString()} [${entry.level}]${entry.platform ? ` ${entry.platform}` : ''} ${scrubText(entry.message)}`);
  }
  return scrubText(lines.join('\n')).replace(/\[redacted\]/g, '[redacted]');
}

/** Build the report from already-scrubbed lines; used to double-check scrubbing in tests. */
export function containsSecret(text: string): boolean {
  return (
    /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(text) ||
    /\?[A-Za-z0-9_]+=/.test(text) ||
    /\b(token|password|cookie|session)[ \t]*[=:][ \t]*(?!\s*\[redacted\])/i.test(text)
  );
}
