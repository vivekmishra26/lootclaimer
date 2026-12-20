import { classifyError, errorMessage } from './errors.ts';
import { getValue, setValue, type HealthRecord, type HealthStatus } from './storage.ts';
import type { PlatformId } from './types.ts';

export function statusFromError(err: unknown): HealthStatus {
  const kind = classifyError(err);
  if (kind === 'changed') return 'changed';
  if (kind === 'network') return 'network';
  if (kind === 'refused') return 'refused';
  return 'unknown';
}

export function describeError(err: unknown): string {
  const kind = classifyError(err);
  const base = errorMessage(err);
  if (kind === 'changed') return `Store page changed: ${base}`;
  if (kind === 'network') return `Network problem: ${base}`;
  if (kind === 'refused') return `Store refused the request: ${base}`;
  return base;
}

export function healthRecord(status: HealthStatus, message: string, now = Date.now()): HealthRecord {
  return { status, message, at: now };
}

export async function recordHealth(platform: PlatformId, record: HealthRecord): Promise<void> {
  const health = { ...(await getValue('health')), [platform]: record };
  await setValue('health', health);
}

export async function recordOk(platform: PlatformId, message = 'Last check worked.', now = Date.now()): Promise<void> {
  await recordHealth(platform, healthRecord('ok', message, now));
}

export function needsAttention(record: HealthRecord | undefined): boolean {
  return Boolean(record && record.status !== 'ok');
}

export function isAuthProblem(record: HealthRecord | undefined): boolean {
  return record?.status === 'auth';
}
