// Loads the built Chrome extension in Chromium and screenshots the popup page.
// Usage: node tests/smoke/popup-smoke.mjs [outputPng]
import { chromium } from 'playwright';
import { mkdtempSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';

const out = resolve(process.argv[2] ?? 'docs/screens/popup.png');
const extensionPath = resolve('dist/chrome-mv3');
mkdirSync(dirname(out), { recursive: true });

const userDataDir = mkdtempSync(join(tmpdir(), 'lootclaimer-smoke-'));
const context = await chromium.launchPersistentContext(userDataDir, {

  headless: true,
  args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
  viewport: { width: 360, height: 720 },
});

let [worker] = context.serviceWorkers();
if (!worker) worker = await context.waitForEvent('serviceworker', { timeout: 15000 });
const extensionId = new URL(worker.url()).host;

const page = await context.newPage();
const errors = [];
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(msg.text());
});
page.on('pageerror', (err) => errors.push(String(err)));

await page.goto(`chrome-extension://${extensionId}/popup.html`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('.brand');
await page.waitForTimeout(400);
await page.screenshot({ path: out, fullPage: true });

console.log(JSON.stringify({ extensionId, title: await page.title(), brand: await page.textContent('.brand'), errors, screenshot: out }, null, 2));
await context.close();
if (errors.length > 0) process.exit(1);
