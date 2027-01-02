// A simulated store already owns the game even though a free CTA is present.
// The actual extension must avoid submission and update all three surfaces.
import { launchExtension } from './launch-chromium.mjs';
import { expect } from '@playwright/test';
const { context, worker, popupUrl } = await launchExtension({ headless: true });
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
  const posts = [];
  await context.route(/^https?:/, (route) => {
    if (route.request().method() !== 'GET') posts.push(route.request().method());
    return route.fulfill({
      contentType: 'text/html',
      body: '<div id="global_actions"><span id="account_pulldown">Account</span></div><div class="game_area_purchase_game"><div class="game_purchase_status"><span class="owned">In library</span></div><span class="discount_pct">-100%</span><a href="javascript:addToCart(1)">Add</a><form name="add_to_cart_1" action="/freelicense/addfreelicense/1/"></form></div>',
    });
  });
  const page = await context.newPage();
  await page.goto(popupUrl);
  await expect(page.locator('.btn-run')).toBeVisible();
  await worker.evaluate(() =>
    chrome.storage.local.set({
      welcomeDismissed: true,
      loginState: { steam: true },
      games: {
        steam: {
          current: [
            {
              key: '1',
              platform: 'steam',
              title: 'Example game',
              url: 'https://store.steampowered.com/app/1/',
            },
          ],
          upcoming: [],
          fetchedAt: Date.now(),
        },
      },
    }),
  );
  await page.getByRole('button', { name: 'Claim', exact: true }).click();
  await expect(page.locator('.card-state-owned')).toContainText('Already claimed', { timeout: 15000 });
  await expect(page.getByRole('button', { name: 'Claim', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Claim all', exact: true })).toHaveCount(0);
  await expect(page.locator('.claim-done')).toContainText('Already claimed');
  await page.locator('#tab-library').click();
  await expect(page.locator('.library-card')).toHaveCount(1);
  await expect(page.locator('.library-card')).toContainText('Already claimed · In library');
  await page.locator('#tab-activity').click();
  await expect(page.locator('.activity')).toContainText('Example game · Already claimed · In library');
  await page.reload();
  await expect(page.locator('.card-state-owned')).toContainText('Already claimed');
  expect(
    await worker.evaluate(async () => (await chrome.storage.local.get('totalClaimed')).totalClaimed),
  ).toBe(0);
  expect(posts).toEqual([]);
  console.log(
    'PASS simulated owned Steam item, no submission, no duplicate, three tabs and persisted ownership',
  );
} finally {
  await context.close();
}
