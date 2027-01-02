// Real-browser E2E: load the built Chrome extension, click Check now, assert the scan ran.
// Usage: npm run e2e   (uses the production build; optional host groups are not granted, so those
// stores show "access needed" and the scan continues with the install-time hosts).
import { launchExtension } from './launch-chromium.mjs';

const { context, worker, popupUrl } = await launchExtension({ viewport: { width: 400, height: 600 } });
const errors = [];
context.on('page', (p) => p.on('pageerror', (e) => errors.push(String(e))));
try {
  await worker.evaluate((d) => chrome.storage.local.clear().then(() => chrome.storage.local.set(d)), {
    schemaVersion: 2,
    settings: { autoClaim: false, listOnly: false },
    enabled: { epic: true, steam: true, gog: true, primegaming: true, itch: true, indiegala: true, fab: true, fanatical: true, ubisoft: true },
    installedVersion: '1.2.0',
    welcomeDismissed: true,
  });
  const page = await context.newPage();
  await page.goto(popupUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.btn-run');
  const label = (await page.locator('.btn-run').textContent())?.trim();
  if (label !== 'Check now') throw new Error(`Button label is "${label}", expected "Check now"`);
  await page.locator('.btn-run').click();
  await page.waitForFunction(() => {
    const chips = [...document.querySelectorAll('.store-chip')];
    return !document.querySelector('.progress-row') && chips.length === 9 && chips.every((c) => c.getAttribute('data-status') !== 'unknown');
  }, null, { timeout: 30000 });
  const state = await page.evaluate(() => document.querySelector('.store-strip')?.textContent ?? '');
  const chips = await page.locator('.store-chip').count();
  const statuses = await page.locator('.store-chip').evaluateAll((els) => els.map((e) => e.getAttribute('data-status')));
  const summary = await page.evaluate(() => document.querySelector('.hero-sub[role="status"]')?.textContent ?? '');
  console.log('chips:', chips, 'statuses:', statuses.join(','), 'summary:', summary.trim());
  if (chips !== 9) throw new Error(`Expected 9 store chips, got ${chips}`);
  if (statuses.some((s) => !s || s === 'unknown')) throw new Error(`Some store was not checked: ${statuses.join(',')}`);
  if (!summary.trim() || summary.trim() === 'Ready') throw new Error('No summary banner after the scan');
  if (errors.length) throw new Error(`Page errors: ${errors.join('; ')}`);
  console.log('[e2e] PASS: Check now scanned every store and rendered results:', state.slice(0, 80));
} finally {
  await context.close();
}
