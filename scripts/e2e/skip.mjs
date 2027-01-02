// All store pages are local test fixtures. No sign-in or claim is submitted.
import { launchExtension } from './launch-chromium.mjs';
import { expect } from '@playwright/test';

const { context, worker, popupUrl } = await launchExtension({
  headless: true,
  viewport: { width: 320, height: 560 },
});
try {
  await expect
    .poll(
      () =>
        worker.evaluate(
          async () =>
            (await chrome.storage.local.get('installedVersion')).installedVersion ===
            chrome.runtime.getManifest().version,
        ),
      { timeout: 15000 },
    )
    .toBe(true);
  const opened = [];
  const posts = [];
  await context.route(/^https?:/, (route) => {
    const req = route.request();
    if (req.method() !== 'GET') posts.push(req.method());
    const key = new URL(req.url()).pathname.split('/')[2];
    if (req.resourceType() === 'document') opened.push(key);
    return route.fulfill({
      contentType: 'text/html',
      body:
        key === '1'
          ? '<div id="global_actions"><a href="/login/">Sign in</a></div><div class="game_area_purchase_game"></div>'
          : '<div id="global_actions"><span id="account_pulldown">Account</span></div><div class="game_area_purchase_game"><div class="game_purchase_status"><span class="owned">In library</span></div></div>',
    });
  });
  await worker.evaluate(async () =>
    chrome.storage.local.set({
      welcomeDismissed: true,
      loginState: { steam: true },
      games: {
        steam: {
          current: ['1', '2', '3'].map((key) => ({
            key,
            platform: 'steam',
            title: 'Game ' + key,
            url: 'https://store.steampowered.com/app/' + key + '/',
          })),
          upcoming: [],
          fetchedAt: Date.now(),
        },
      },
    }),
  );
  const page = await context.newPage();
  await page.goto(popupUrl);
  const button = (name) => page.getByRole('button', { name, exact: true });
  const queue = () =>
    worker.evaluate(async () => (await chrome.storage.local.get('durableQueue')).durableQueue);
  await button('Claim all').click();
  await expect.poll(async () => (await queue())?.active?.phase, { timeout: 15000 }).toBe('human');
  expect((await queue()).active.issued).toBe(false);
  await expect(page.locator('.queue-skip')).toHaveCount(3);
  await page.locator('.claim-progress').screenshot({ path: '/tmp/lootclaimer-skip.png' });
  await button('Skip Game 2 on Steam').click();
  await expect(page.locator('.claim-queue-item')).toHaveCount(1);
  expect(opened).toEqual(['1']);
  await page.reload();
  await expect(button('Skip Game 3 on Steam')).toBeVisible();
  await expect(button('Skip Game 2 on Steam')).toHaveCount(0);
  // Simulate a restored session so the remaining task can open normally.
  await worker.evaluate(async () => chrome.storage.local.set({ loginState: { steam: true } }));
  await button('Skip current game: Game 1').click();
  await expect.poll(async () => (await queue()).done, { timeout: 15000 }).toBe(3);
  const final = await queue();
  expect(final.active).toBeNull();
  expect(final.history.map((h) => [h.job.game.key, h.result])).toEqual([
    ['3', 'already-owned'],
    ['1', 'skipped'], // Signed out before handoff, so no claim was issued.
    ['2', 'skipped'],
  ]);
  expect(opened).toEqual(['1', '3']);
  expect(posts).toEqual([]);
  await expect(page.locator('.claim-done')).toContainText('2 skipped');
  await page.locator('#tab-library').click();
  await expect(page.locator('.library-card')).toHaveCount(1);
  await expect(page.locator('.library-card')).toContainText('Game 3');
  console.log(
    'PASS waiting skip, popup reload, current skip, queue continuation, Library and zero submissions',
  );
} finally {
  await context.close();
}
