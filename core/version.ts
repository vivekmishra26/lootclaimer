import { PRODUCT_VERSION } from '@/config/brand';

interface RuntimeLike {
  runtime?: { getManifest?: () => { version?: string } | undefined };
}

/** Version shown in the UI. Prefers the built manifest version, falls back to the brand constant. */
export function manifestVersion(): string {
  try {
    const runtime = (globalThis as unknown as { browser?: RuntimeLike; chrome?: RuntimeLike }).browser?.runtime
      ?? (globalThis as unknown as { chrome?: RuntimeLike }).chrome?.runtime;
    const version = runtime?.getManifest?.()?.version;
    return version && version.length > 0 ? version : PRODUCT_VERSION;
  } catch {
    return PRODUCT_VERSION;
  }
}
