import { launchExtension } from './launch-chromium.mjs';
import { expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const { context, worker, popupUrl } = await launchExtension({ headless: true });
const images = '/tmp/lootclaimer-navigation';
const errors = [];
try {
  mkdirSync(images, { recursive: true });
  await context.route(/^https?:/, (route) => route.abort());
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async () => {
          throw new Error('denied');
        },
      },
    }),
  );
  await page.goto(popupUrl);
  await expect(page.locator('.btn-run')).toBeVisible();
  await worker.evaluate(async () => {
    await chrome.storage.local.set({
      welcomeDismissed: true,
      enabled: { steam: true },
      loginState: { primegaming: true },
      health: {
        epic: { status: 'network', message: 'Network error', at: Date.now() },
        primegaming: { status: 'ok', manualOffers: true, message: 'Check eligibility on Luna.', at: Date.now() },
      },
      activityLog: [{ at: Date.now(), platform: 'steam', message: 'Local fixture', level: 'info' }],
      claimState: {
        active: true, total: 4, done: 1, current: 'Fixture', pending: 3, phase: 'running',
        queued: ['Third game', 'Fourth game'].map((title) => ({ platform: 'steam', title })),
      },
      library: [
        {
          platform: 'steam',
          key: 'game',
          url: 'https://store.steampowered.com/app/1/',
          title: 'Fixture game',
          claimedAt: Date.now(),
        },
      ],
    });
  });
  const button = (name) => page.getByRole('button', { name, exact: true });
  const main = page.locator('.btn-run,.claim-ring,[aria-label="Claim queue controls"]');
  await expect(main).toHaveCount(3);
  for (const width of [400, 360, 320]) {
    await page.setViewportSize({ width, height: 540 });
    for (const tab of ['library', 'settings', 'activity', 'games']) {
      await page.locator('#tab-' + tab).click();
      await expect(page.locator('#panel-' + tab)).toBeVisible();
      await expect(page.locator('.tab-active[aria-selected="true"]')).toHaveId('tab-' + tab);
      await expect(page.locator('.tabs .tab-active')).toHaveCSS('transition-property', 'transform');
      await expect(main).toHaveCount(tab === 'games' ? 3 : 0);
      await expect.poll(() => page.evaluate(() => document.body.scrollTop)).toBe(0);
      await page.screenshot({ path: images + '/' + tab + '-' + width + '.png', animations: 'disabled' });
      const overflow = await page.evaluate(() =>
        [...document.querySelectorAll('button, a, select, input')]
          .filter((e) => {
            const box = e.getBoundingClientRect();
            return box.width > 0 && (box.left < -1 || box.right > innerWidth + 1);
          })
          .map((e) => e.textContent || e.ariaLabel),
      );
      expect(overflow, tab + ' at ' + width).toEqual([]);
    }
  }
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#tab-library')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  const epic = page.locator('.store-row').filter({ hasText: 'Epic Games' });
  await expect(epic.locator('.store-main .switch-row')).toHaveText('Disabled');
  await expect(epic.locator('.store-controls')).toHaveCount(0);
  await expect(
    page.locator('.store-row').filter({ has: page.locator('.store-name', { hasText: /^Steam$/ }) }).locator('.store-main .switch-row'),
  ).toHaveText('Enabled');
  await button('Check sign-in for Steam').click();
  await expect(page.locator('.login-feedback')).toContainText('Steam: sign-in could not be confirmed. Open the store in this browser profile');
  await expect(page.locator('.action-note')).toHaveCount(0);
  await page.getByLabel('Claim automatically for Steam').click();
  await expect(page.getByLabel('Enable Steam')).toBeChecked();
  await page.getByLabel('Check frequency').selectOption('hourly');
  await expect
    .poll(() =>
      worker.evaluate(async () => (await chrome.alarms.get('lootclaimer-periodic'))?.periodInMinutes),
    )
    .toBe(60);
  await page.getByLabel('Theme', { exact: true }).selectOption('dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.locator('#tab-activity').click();
  await button('Copy problem report').click();
  await expect(page.getByRole('status')).toContainText('Copy failed');
  await button('Store health').click();
  const luna = page.locator('.health-row').filter({ hasText: 'Prime Gaming' });
  await expect(luna).toContainText('Offers synced');
  await expect(luna).toContainText('Signed in');
  await expect(luna).toContainText('Check eligibility on Luna.');
  await expect(luna.getByRole('button', { name: 'Refresh' })).toBeVisible();
  await expect(page.locator('.health-row-problem')).toHaveCount(1);
  await button('Try again').click();
  await expect(page.locator('.health-feedback')).toContainText('Allow Epic Games in Settings first');
  await button('Copy problem report').last().click();
  await expect(page.locator('.health-feedback')).toContainText('Copy failed');
  await page.keyboard.press('Escape');
  await expect(button('Store health')).toBeFocused();
  await button('Clear').click();
  await expect(page.locator('.empty-title')).toHaveText('Nothing yet');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('.claim-ring-pct')).toHaveText('25%');
  await expect(page.locator('.claim-queue-item')).toHaveCount(2);
  expect(errors).toEqual([]);
  console.log(
    'PASS: popup navigation, widths, keyboard, settings, alarm, copy denial, retry feedback, activity, persisted theme and queue progress',
  );
} finally {
  await context.close();
}
