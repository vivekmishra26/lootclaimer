// Launches the built Chrome extension in the system Chromium with Playwright.
// Usage as a script: node scripts/e2e/launch-chromium.mjs
// Usage as a module: import { launchExtension } from './launch-chromium.mjs';
import { chromium } from 'playwright';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const EXTENSION_PATH = resolve('dist/chrome-mv3');

export function chromiumExecutable() {
  const candidates = [process.env.LC_CHROMIUM, '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome'].filter(Boolean);
  const found = candidates.find((p) => existsSync(p));
  if (!found) throw new Error('No system Chromium found. Set LC_CHROMIUM to its path.');
  return found;
}

/** Start Chromium with the extension loaded and a fresh temporary profile. */
export async function launchExtension({ viewport = { width: 400, height: 600 }, headless } = {}) {
  if (!existsSync(join(EXTENSION_PATH, 'manifest.json'))) {
    throw new Error('dist/chrome-mv3 is missing. Run: npm run build');
  }
  const useHeadless = headless ?? !process.env.DISPLAY;
  const userDataDir = mkdtempSync(join(tmpdir(), 'lootclaimer-chromium-'));
  const context = await chromium.launchPersistentContext(userDataDir, {
    executablePath: chromiumExecutable(),
    headless: useHeadless,
    chromiumSandbox: true,
    args: [
      `--disable-extensions-except=${EXTENSION_PATH}`,
      `--load-extension=${EXTENSION_PATH}`,
    ],
    viewport,
  });
  let [worker] = context.serviceWorkers();
  if (!worker) worker = await context.waitForEvent('serviceworker', { timeout: 20000 });
  const extensionId = new URL(worker.url()).host;
  return {
    context,
    worker,
    extensionId,
    userDataDir,
    popupUrl: `chrome-extension://${extensionId}/popup.html`,
  };
}

async function main() {
  const { context, popupUrl } = await launchExtension();
  const page = await context.newPage();
  await page.goto(popupUrl, { waitUntil: 'domcontentloaded' });
  console.log(`popup ready: ${popupUrl}`);
  await context.close();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(String(err));
    process.exit(1);
  });
}
