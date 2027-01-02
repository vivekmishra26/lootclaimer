import { describe, it, expect } from 'vitest';
import {
  NetworkError,
  StoreChangedError,
  StoreRefusedError,
  classifyError,
  httpGet,
} from '@/core/errors';

describe('error classification', () => {
  it('classifies StoreChangedError as changed', () => {
    expect(classifyError(new StoreChangedError('markup moved'))).toBe('changed');
  });

  it('classifies NetworkError as network', () => {
    expect(classifyError(new NetworkError('offline'))).toBe('network');
  });

  it('classifies StoreRefusedError as refused', () => {
    expect(classifyError(new StoreRefusedError('403', 403))).toBe('refused');
  });

  it('classifies a TypeError fetch failure as network', () => {
    expect(classifyError(new TypeError('Failed to fetch'))).toBe('network');
  });

  it('classifies an abort as network', () => {
    expect(classifyError(new Error('The operation was aborted'))).toBe('network');
  });

  it('classifies unknown errors as unknown', () => {
    expect(classifyError(new Error('weird'))).toBe('unknown');
    expect(classifyError('nope')).toBe('unknown');
  });

  it('httpGet maps 403 and 429 to StoreRefusedError and 404/408 to NetworkError', async () => {
    const fetch403 = (async () => new Response('', { status: 403 })) as typeof fetch;
    await expect(httpGet(fetch403, 'https://example.com/a')).rejects.toBeInstanceOf(StoreRefusedError);
    const fetch429 = (async () => new Response('', { status: 429 })) as typeof fetch;
    await expect(httpGet(fetch429, 'https://example.com/a')).rejects.toMatchObject({ name: 'StoreRefusedError', status: 429 });
    const fetch404 = (async () => new Response('', { status: 404 })) as typeof fetch;
    await expect(httpGet(fetch404, 'https://example.com/a')).rejects.toBeInstanceOf(NetworkError);
    const fetch408 = (async () => new Response('', { status: 408 })) as typeof fetch;
    await expect(httpGet(fetch408, 'https://example.com/a')).rejects.toBeInstanceOf(NetworkError);
  });

  it('httpGet maps a thrown fetch to NetworkError', async () => {
    const failing = (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch;
    await expect(httpGet(failing, 'https://example.com/a')).rejects.toBeInstanceOf(NetworkError);
  });

  it('httpGet returns a successful response', async () => {
    const ok = (async () => new Response('{}', { status: 200 })) as typeof fetch;
    const res = await httpGet(ok, 'https://example.com/a');
    expect(res.status).toBe(200);
  });
});
