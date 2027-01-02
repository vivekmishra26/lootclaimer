import AxeBuilder from '@axe-core/playwright';
import { launchExtension } from './launch-chromium.mjs';
import { expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
const { context, worker, popupUrl } = await launchExtension({
  headless: true,
  viewport: { width: 360, height: 560 },
});
const dir = '/tmp/lc-theme';
mkdirSync(dir, { recursive: true });
try {
  // A worker can exist before the install handler finishes initializing storage.
  // Do not let a fresh-install write race the test's simulated account state.
  await expect
    .poll(
      () =>
        worker.evaluate(async () => {
          const { installedVersion } = await chrome.storage.local.get('installedVersion');
          return installedVersion === chrome.runtime.getManifest().version;
        }),
      { timeout: 15000 },
    )
    .toBe(true);
  await context.route(/^https?:/, (r) => r.abort());
  const game = {
    platform: 'steam',
    key: '123',
    title: 'Orchard Valley',
    url: 'https://store.steampowered.com/app/123/',
  };
  await worker.evaluate(
    async (game) =>
      chrome.storage.local.set({
        welcomeDismissed: true,
        settings: { theme: 'dark', showCovers: false },
        enabled: { steam: true },
        loginState: { steam: true },
        health: {
          steam: { status: 'ok', at: Date.now() },
          epic: { status: 'network', message: 'Check your connection and try again.', at: Date.now() },
        },
        library: [{ ...game, claimedAt: Date.now(), ownership: 'already-owned' }],
        claimed: { steam: { 123: Date.now() } },
        activityLog: [
          {
            at: Date.now(),
            level: 'info',
            message: 'Orchard Valley · Already claimed · In library',
            platform: 'steam',
          },
        ],
        games: { steam: { current: [game], upcoming: [], fetchedAt: Date.now() } },
      }),
    game,
  );
  const page = await context.newPage();
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await page.goto(popupUrl);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  for (const tab of ['games', 'library', 'settings', 'activity', 'health']) {
    await page.locator(tab === 'health' ? '.health-btn' : '#tab-' + tab).click();
    await expect(page.locator(tab === 'health' ? '.health-dialog' : '#panel-' + tab)).toBeVisible();
    await expect(page.locator('body')).toHaveCSS('color-scheme', 'dark');
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(11, 16, 32)');
    if (tab === 'health')
      await expect(page.locator('.health-dialog')).toHaveCSS('background-color', 'rgb(18, 28, 49)');
    if (tab === 'library' || tab === 'games')
      await expect(page.locator('.card-state-owned')).toContainText('Already claimed');
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(
      results.violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
      tab,
    ).toEqual([]);
    await page.screenshot({ path: dir + '/' + tab + '.png', animations: 'disabled' });
  }
  await page.keyboard.press('Escape');
  await page.locator('#tab-settings').click();
  const theme = page.getByLabel('Theme', { exact: true });
  await page.emulateMedia({ colorScheme: 'dark' });
  await theme.selectOption('light');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(244, 246, 251)');
  await theme.selectOption('system');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(11, 16, 32)');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(244, 246, 251)');
  console.log('PASS all tabs, Health, light and dark overrides and system changes');
} finally {
  await context.close();
}
