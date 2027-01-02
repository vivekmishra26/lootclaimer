import type { StorageSchema } from './storage.ts';
import { PRODUCT_VERSION } from '@/config/brand.ts';
import { PLATFORM_IDS } from './types.ts';

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Remove secrets and identifiers from free text before it is copied anywhere. */
export function scrubText(input: string): string {
  let out = String(input ?? '');

  // Paths can carry account IDs, checkout references and activation keys.
  out = out.replace(/https?:\/\/[^\s"'<>]+/gi, '[url]');
  out = out.replace(/\?[^\s"'<>#]+/g, '?[redacted]');
  out = out.replace(/#[^\s"'<>#]+/g, '#[redacted]');

  // JWTs (before generic base64 / opaque rules).
  out = out.replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '[redacted]');

  // Email addresses.
  out = out.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]');

  // Header-style auth values first, keeping scheme words (Bearer/Basic/Digest).
  out = out.replace(/\b(Digest)\s+[^\r\n]+/gi, '$1 [redacted]');
  out = out.replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{6,}/gi, '$1 [redacted]');

  // Full header values for cookie / set-cookie headers (may span spaces and semicolons).
  out = out.replace(/\b(set-cookie|cookie)(\s*[=:]\s*)[^\r\n]+/gi, '$1$2[redacted]');

  // key=value or key: value for secret-looking names, handling escaped quotes.
  out = out.replace(
    /\b(cookies|token|access[_-]?token|refresh[_-]?token|id[_-]?token|auth[_-]?token|session[_-]?token|csrf[_-]?token|xsrf[_-]?token|csrfmiddlewaretoken|csrf|xsrf|session[_-]?id|sessionid|session|sid|auth|authorization|proxy-authorization|password|passwd|passcode|secret|api[_-]?key|code|redeem[_-]?code|email)\b(\s*[=:]\s*)(?!Bearer\b|Basic\b|Digest\b)("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\S+)/gi,
    (_m, name: string, sep: string) => `${name}${sep}[redacted]`,
  );

  // Redeem-style hyphenated codes (3-5 groups of 4-6 chars, case-insensitive, incl. letters-only).
  out = out.replace(/\b[A-Z0-9]{4,6}(?:-[A-Z0-9]{4,6}){2,4}\b/gi, '[code]');
  // Shorter 2-group codes with at least one digit (e.g. ABCD-1234).
  out = out.replace(/\b(?=[A-Z0-9-]*\d)[A-Z0-9]{4,6}-[A-Z0-9]{4,6}\b/g, '[code]');

  // Contiguous 16-27 char alphanumeric keys with uppercase+digit mix.
  out = out.replace(/(?<![A-Za-z0-9])(?=[A-Za-z0-9]*\d)(?=[A-Za-z0-9]*[A-Z])[A-Za-z0-9]{16,27}(?![A-Za-z0-9])/g, '[code]');

  // Long opaque/base64-like strings (tokens, session ids, keys).
  out = out.replace(/\b[A-Za-z0-9._~+/=-]{24,}\b/g, '[redacted]');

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
  let report = scrubText(lines.join('\n')).replace(/\[redacted\]/g, '[redacted]');
  for (const p of state.pendingRedemptions) {
    const code = typeof p.code === 'string' ? p.code.trim() : '';
    if (code.length >= 4) {
      report = report.replace(new RegExp(escapeRegExp(code), 'gi'), '[code]');
    }
  }
  return report;
}

/** Build the report from already-scrubbed lines; used to double-check scrubbing in tests. */
export function containsSecret(text: string): boolean {
  return (
    /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(text) ||
    /\?[A-Za-z0-9_]+=/.test(text) ||
    /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/.test(text) ||
    /\b(token|password|cookie|session|csrf[_-]?token|xsrf[_-]?token|sid)[ \t]*[=:][ \t]*(?!\s*\[redacted\])/i.test(text)
  );
}
