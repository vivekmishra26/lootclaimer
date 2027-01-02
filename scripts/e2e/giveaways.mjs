// Simulated offers in a fresh profile. No external request is allowed.
import { expect } from '@playwright/test';
import { launchExtension } from './launch-chromium.mjs';

const { context, worker, popupUrl } = await launchExtension({ headless: true });
try {
  await context.route(/^https?:/, route => route.abort());
  await expect.poll(() => worker.evaluate(async () =>
    (await chrome.storage.local.get('installedVersion')).installedVersion)).toBeTruthy();
  const offers = [
    ['fanatical', 'Fanatical', 'https://www.fanatical.com/en/game/sample'],
    ['ubisoft', 'Ubisoft Connect', 'https://store.ubisoft.com/us/sample/5cf15f4f39798c0870c076e7.html'],
  ];
  await worker.evaluate(async rows => {
    const games = {};
    const enabled = {};
    for (const [platform, title, url] of rows) {
      enabled[platform] = true;
      games[platform] = { current: [{ platform, key: 'sample', title: title + ' example', url }], upcoming: [], fetchedAt: Date.now() };
    }
    await chrome.storage.local.set({ games, enabled });
  }, offers);
  const page = await context.newPage();
  await page.goto(popupUrl);
  await expect(page.locator('.card-inactive')).toHaveCount(2);
  await expect(page.getByRole('button', {name:'Claim all',exact:true})).toHaveCount(0);
  for (const [,title] of offers) {
    await expect(page.getByRole('button',{name:'Open ' + title + ' example',exact:true})).toBeVisible();
  }
  await page.locator('#tab-settings').click();
  for (const [,title] of offers) {
    const row = page.locator('.store-row').filter({hasText:title});
    await expect(row.getByRole('switch')).toHaveCount(1);
    await expect(row.getByRole('link')).toHaveText('Open store');
    await expect(row.getByText('Check sign-in')).toHaveCount(0);
  }
  // Simulate optional access only inside this isolated popup.
  await page.addInitScript(() => { chrome.permissions.contains = async () => true; });
  await page.reload();
  await page.locator('#tab-settings').click();
  await expect(page.getByRole('button', { name: 'Check sign-in for Fanatical' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Check sign-in for Ubisoft Connect' })).toBeVisible();
  await worker.evaluate(() => chrome.storage.local.set({ loginState: { fanatical: true, ubisoft: true } }));
  for (const width of [320,360,400]) {
    await page.setViewportSize({width,height:560});
    for (const [,title] of offers) {
      const row = page.locator('.store-row').filter({hasText:title});
      await expect(row.getByRole('link')).toHaveText('Signed in');
      await expect(row.getByRole('switch')).toHaveCount(1);
      expect(await row.evaluate(e => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
    }
  }
  await page.locator('#tab-games').click();
  await expect(page.locator('.store-chip .chip-session')).toHaveCount(2);
  console.log('PASS manual offers, optional sign-in controls and narrow store rows');
} finally {
  await context.close();
}
