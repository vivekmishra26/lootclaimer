import { launchExtension } from './launch-chromium.mjs';
import { expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
const { context, worker, popupUrl } = await launchExtension({
  headless: true,
  viewport: { width: 320, height: 570 },
});
try {
  await expect
    .poll(() =>
      worker.evaluate(async () => (await chrome.storage.local.get('installedVersion')).installedVersion),
    )
    .toBeTruthy();
  await context.route(/^https?:/, (route) => route.abort());
  await worker.evaluate(async () => {
    const now = Date.now();
    const games = ['Zulu', 'Alpha'].map((title, i) => ({
      platform: 'steam',
      key: String(i + 1),
      title,
      url: 'https://store.steampowered.com/app/' + (i + 1) + '/',
    }));
    const { settings } = await chrome.storage.local.get('settings');
    await chrome.storage.local.set({
      welcomeDismissed: true,
      enabled: { steam: true, epic: true },
      settings: { ...settings, theme: 'dark' },
      games: {
        steam: { current: games, upcoming: [], fetchedAt: now },
        epic: {
          current: [],
          upcoming: [
            {
              platform: 'epic',
              key: 'p/next',
              title: 'Next game',
              startDate: new Date(now + 1800000).toISOString(),
              url: 'https://store.epicgames.com/p/next',
            },
          ],
          fetchedAt: now,
        },
      },
      library: games.map((g, i) => ({
        ...g,
        claimedAt: now - i,
        ownership: 'already-owned',
        secret: 'never-export',
      })),
    });
  });
  const page = await context.newPage();
  await page.goto(popupUrl);
  await expect(page.locator('.feature-guide, .setup-guide')).toHaveCount(0);
  await page.locator('#tab-settings').click();
  await expect(page.locator('#panel-settings')).toBeVisible();
  await page.locator('#tab-games').click();
  await page.getByRole('button', { name: 'Hide Zulu' }).click();
  await expect(page.locator('.banner-info')).toContainText('1 game');
  await page.reload();
  await expect(page.getByText('View hidden', { exact: true })).toBeVisible();
  await expect(page.getByText('Zulu', { exact: true })).toHaveCount(0);
  await page.getByText('View hidden', { exact: true }).click();
  await expect(page.getByRole('button', { name: 'Claim all' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Restore Zulu' }).click();
  await page.getByLabel('Show offers').selectOption('upcoming');
  await expect(page.locator('.card')).toHaveCount(1);
  await expect(page.locator('.card')).toContainText('Next game');
  await page.getByLabel('Show offers').selectOption('current');
  await page.getByLabel('Search games').fill('Alph');
  await expect(page.locator('.card')).toHaveCount(1);
  await page.locator('#tab-library').click();
  await page.getByLabel('Sort library').selectOption('title');
  await expect(page.locator('.library-card').first()).toContainText('Alpha');
  await page.getByLabel('Search library').fill('zulu');
  await expect(page.locator('.library-card')).toHaveCount(1);
  const download = page.waitForEvent('download');
  await page.getByText('Export 1 to JSON').click();
  const rows = JSON.parse(await readFile(await (await download).path(), 'utf8'));
  expect(rows).toHaveLength(1);
  expect(rows[0].title).toBe('Zulu');
  expect(rows[0].secret).toBeUndefined();
  expect(rows[0].url).toBeUndefined();
  const csvDownload=page.waitForEvent('download');
  await page.getByText('Export 1 to CSV').click();
  const csv=await readFile(await (await csvDownload).path(),'utf8');
  expect(csv).toContain('Zulu');
  expect(csv).not.toContain('Alpha');
  expect(csv).not.toContain('never-export');
  await page.getByLabel('Recorded month').selectOption({index:1});
  await page.getByLabel('Ownership',{exact:true}).selectOption('claimed');
  await expect(page.locator('.library-card')).toHaveCount(0);
  await page.getByLabel('Ownership',{exact:true}).selectOption('already-owned');
  await expect(page.locator('.library-card')).toHaveCount(1);
  await expect
    .poll(() => worker.evaluate(async () => !!(await chrome.alarms.get('lootclaimer-epic-release'))))
    .toBe(true);
  await page.locator('#tab-settings').click();
  await page.locator('.steam-tags summary').click();
  await page.getByLabel('Horror',{exact:true}).check();
  await expect.poll(()=>worker.evaluate(async()=>(await chrome.storage.local.get('settings')).settings.skipSteamTags)).toEqual(['1667']);
  await page.getByText('Clear tags',{exact:true}).click();
  await page.getByLabel('Check 100% off PC sales').check();
  await expect
    .poll(() =>
      worker.evaluate(async () => (await chrome.storage.local.get('settings')).settings.extras.epicSales),
    )
    .toBe(true);
  for (const tab of ['settings', 'library', 'games', 'activity']) {
    await page.locator('#tab-' + tab).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  console.log('PASS hidden games, search, filters, safe export, release alarm and settings at 320px');
} finally {
  await context.close();
}
