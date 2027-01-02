// Simulated store pages in an isolated browser profile. Never submit a claim.
import { launchExtension } from './launch-chromium.mjs';
import { expect } from '@playwright/test';

const { context, worker, popupUrl } = await launchExtension({
  headless: true,
  viewport: { width: 320, height: 560 },
});
try {
  await expect.poll(() => worker.evaluate(async () =>
    (await chrome.storage.local.get('installedVersion')).installedVersion,
  )).toBeTruthy();
  const opened = [];
  const submissions = [];
  let owned = false;
  await context.route(/^https?:/, (route) => {
    const request = route.request();
    if (request.method() !== 'GET') submissions.push(request.method());
    if (request.resourceType() !== 'document') return route.abort();
    const key = new URL(request.url()).pathname.split('/')[2];
    opened.push(key);
    const offer = key === '1' && !owned
      ? '<div class="discount_pct">-100%</div><div class="discount_final_price">$9.99</div>' +
        '<a href="javascript:addToCart(42)">Add</a><form name="add_to_cart_42" action="/freelicense/addfreelicense/42/"></form>'
      : '<div class="game_purchase_status"><span class="owned">In library</span></div>';
    return route.fulfill({ contentType: 'text/html',
      body: '<div id="global_actions"><span id="account_pulldown">Account</span></div>' +
        '<div class="game_area_purchase_game">' + offer + '</div>' });
  });
  await worker.evaluate(async () => {
    const { settings } = await chrome.storage.local.get('settings');
    await chrome.storage.local.set({
      welcomeDismissed: true, loginState: { steam: true },
      settings: { ...settings, theme: 'dark', listOnly: false },
      games: { steam: { current: ['1', '2'].map((key) => ({
        platform: 'steam', key, title: 'Offer ' + key,
        url: 'https://store.steampowered.com/app/' + key + '/',
      })), upcoming: [], fetchedAt: Date.now() } },
    });
  });
  const page = await context.newPage();
  await page.goto(popupUrl);
  const button = (name) => page.getByRole('button', { name, exact: true });
  const review = page.locator('article[data-state="review"]');
  const badge = () => worker.evaluate(() => chrome.action.getBadgeText({}));
  await expect.poll(badge).toBe('2');
  await page.locator('article').filter({hasText: 'Offer 1'}).getByRole('button', {name:'Claim',exact:true}).click();
  await expect(review).toContainText('Couldn’t confirm this offer is free', {timeout: 15000});
  await expect(page.locator('.claim-done')).toContainText('Couldn’t confirm this offer is free');
  await expect.poll(badge).toBe('1');
  await page.reload();
  await expect(review).toContainText('Offer 1');
  await button('Claim all').click();
  await expect.poll(() => worker.evaluate(async () =>
    (await chrome.storage.local.get('library')).library.map((item) => item.key),
  ), { timeout: 15000 }).toEqual(['2']);
  await expect.poll(badge).toBe('');
  expect(opened).toEqual(['1', '2']);
  await page.getByLabel('Show offers').selectOption('review');
  await expect(page.locator('.card')).toHaveCount(1);
  await expect(button('Claim all')).toHaveCount(0);
  await button('Retry Offer 1').click();
  await expect(review).toContainText('Only retry');
  await review.screenshot({path: '/tmp/lootclaimer-offer-review.png'});
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await review.getByRole('button', { name: 'Cancel' }).click();
  await page.setViewportSize({ width: 400, height: 600 });
  await worker.evaluate(async () => {
    const { settings } = await chrome.storage.local.get('settings');
    await chrome.storage.local.set({ settings: { ...settings, theme: 'light' } });
  });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await review.screenshot({ path: '/tmp/lootclaimer-offer-review-light.png' });
  expect(opened).toEqual(['1', '2']);
  owned = true;
  await button('Retry Offer 1').click();
  await button('Confirm retry for Offer 1').click();
  await expect(review).toHaveCount(0, { timeout: 15000 });
  await page.locator('#tab-library').click();
  await expect(page.locator('.library-card')).toHaveCount(2);
  expect(opened).toEqual(['1', '2', '1']);
  expect(submissions).toEqual([]);
  console.log('PASS conflicting Steam price, review, badge, reload, bulk exclusion, cancel, explicit retry and Library with zero submissions');
} finally {
  await context.close();
}
