import { browser } from 'wxt/browser';

/** Look up a UI string in the extension locale catalog, with an English fallback. */
export function t(key: string, fallback: string): string {
  try {
    const api = (browser as unknown as { i18n?: { getMessage?: (k: string) => string } }).i18n;
    const value = api?.getMessage?.(key);
    return value && value.length > 0 ? value : fallback;
  } catch {
    return fallback;
  }
}
