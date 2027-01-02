export class StoreChangedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StoreChangedError';
  }
}

export class NetworkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NetworkError';
  }
}

export class StoreRefusedError extends Error {
  status: number;
  constructor(message: string, status = 403) {
    super(message);
    this.name = 'StoreRefusedError';
    this.status = status;
  }
}

export type ErrorKind = 'changed' | 'network' | 'refused' | 'unknown';

export function classifyError(err: unknown): ErrorKind {
  if (err instanceof StoreChangedError) return 'changed';
  if (err instanceof NetworkError) return 'network';
  if (err instanceof StoreRefusedError) return 'refused';
  if (err instanceof Error) {
    if (err.name === 'StoreChangedError') return 'changed';
    if (err.name === 'NetworkError') return 'network';
    if (err.name === 'StoreRefusedError') return 'refused';
    if (/failed to fetch|networkerror|load failed|network request failed/i.test(err.message)) return 'network';
    if (/timeout|timed out|abort/i.test(err.message)) return 'network';
  }
  return 'unknown';
}

export function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

/** Fetch wrapper that turns HTTP / transport failures into the right error class. */
export async function httpGet(
  fetchImpl: typeof fetch,
  url: string,
  init?: RequestInit,
  now = Date.now(),
): Promise<Response> {
  let res: Response;
  try {
    res = await fetchImpl(url, init);
  } catch (err) {
    throw new NetworkError(errorMessage(err));
  }
  if (res.status === 401 || res.status === 403 || res.status === 429) {
    throw new StoreRefusedError(`HTTP ${res.status} from ${new URL(url).host}`, res.status);
  }
  if (res.status === 404 || res.status === 407 || res.status === 408 || res.status >= 500) {
    throw new NetworkError(`HTTP ${res.status} from ${new URL(url).host}`);
  }
  if (!res.ok) {
    throw new StoreChangedError(`Unexpected HTTP ${res.status} from ${new URL(url).host}`);
  }
  void now;
  return res;
}

export class StoreTabNeededError extends Error {}
