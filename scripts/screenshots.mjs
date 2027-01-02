// Capture the built extension with local sample data and no store traffic.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync } from 'node:fs';
import { expect } from '@playwright/test';
import { launchExtension } from './e2e/launch-chromium.mjs';
import { sampleState } from './e2e/seed.mjs';

if (!process.argv.includes('--no-build')) execFileSync('npm', ['run', 'build'], { stdio: 'inherit' });
const { context, worker, popupUrl } = await launchExtension({ headless: true });
const dir = 'docs/screens';
mkdirSync(dir, { recursive: true });
try {
  await context.route(/^https?:/, route => route.abort());
  await expect.poll(() => worker.evaluate(async () =>
    (await chrome.storage.local.get('welcomeDismissed')).welcomeDismissed)).toBe(true);
  const welcome = context.pages().find(p => p.url().endsWith('/welcome.html'));
  await welcome.setViewportSize({ width: 1280, height: 820 });
  await expect(welcome.frameLocator('iframe').locator('#panel-settings')).toBeVisible();
  for (const colorScheme of ['light', 'dark']) {
    await welcome.emulateMedia({ colorScheme });
    await welcome.screenshot({ path: dir + '/welcome-' + colorScheme + '.png', animations: 'disabled' });
  }
  await welcome.close();
  const page = await context.newPage();
  await page.addInitScript(() => { chrome.permissions.contains = async () => true; });
  await page.goto(popupUrl);
  const shot = async name => {
    await page.screenshot({ path: dir + '/popup-' + name + '.png', animations: 'disabled' });
  };
  await expect(page.locator('.btn-run')).toBeVisible();
  await shot('empty');
  const state = sampleState();
  delete state.installedVersion;
  delete state.schemaVersion;
  delete state.settings;
  state.games.steam.current[0].title = 'Silver Ridge';
  state.library[1].title = 'Silver Ridge';
  state.games.epic.current[0].title = state.library[0].title = 'Northern Passage';
  state.games.epic.current[1].title = 'Beacon Island';
  state.games.gog.current[0].title = 'Deepwater Station';
  state.claimed.steam = { 'sample-steam-1': state.library[1].claimedAt };
  state.activityLog[0].message = 'Northern Passage is already in your library.';
  state.activityLog[1].message = 'Silver Ridge added to your library.';
  await worker.evaluate(seed => chrome.storage.local.set(seed), state);
  await page.reload();
  await expect(page.locator('.chip-session').first()).toBeVisible();
  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme });
    await shot('games-' + colorScheme);
  }
  await page.setViewportSize({ width: 320, height: 600 });
  await shot('narrow-320');
  await page.setViewportSize({ width: 400, height: 600 });
  await page.getByText('Beacon Island', {exact:true}).first().evaluate(el => el.scrollIntoView({block:'center'}));
  await shot('results');
  for (const tab of ['library', 'settings', 'activity']) {
    await page.locator('#tab-' + tab).click();
    await expect(page.locator('#panel-' + tab)).toBeVisible();
    await shot(tab);
  }
  await page.locator('#tab-games').click();
  await worker.evaluate(() => chrome.storage.local.set({runState:{running:true,done:4,total:9,results:{}}}));
  await expect(page.locator('.progress-row')).toBeVisible();
  await shot('checking');
  for (const name of ['games-dark', 'games-light', 'checking']) {
    const file = 'popup-' + name + '.png';
    copyFileSync(dir + '/' + file, 'site/assets/screens/' + file);
  }
} finally { await context.close(); }
