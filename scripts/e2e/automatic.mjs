// Run the production alarm and queue against local Steam fixtures in a fresh profile.
import { expect } from '@playwright/test';
import { launchExtension } from './launch-chromium.mjs';

const { context, worker } = await launchExtension({ headless: true });
try {
  const requests = [];
  const ids = ['101', '102', '103'];
  await context.route(/^https?:/, route => {
    const request = route.request();
    if (request.method() === 'POST') {
      requests.push([request.url(), request.postData()]);
      return route.fulfill({ json: { success: 1 } });
    }
    if (request.url().endsWith('/app/102/')) return route.fulfill({
      contentType: 'text/html',
      body: '<div id="global_actions"><span id="account_pulldown">Account</span></div>' +
        '<div class="game_area_purchase_game"><div class="discount_pct">-100%</div>' +
        '<div class="discount_final_price">$0.00</div><a href="javascript:addToCart(999)">Add</a>' +
        '<form name="add_to_cart_999" action="/freelicense/addfreelicense/999/">' +
        '<input type="hidden" name="subid" value="999"><input type="hidden" name="sessionid" value="fixture"></form></div>',
    });
    return route.fulfill({
      contentType: 'text/html',
      body: '<div id="global_actions"><span id="account_pulldown">Account</span></div>' +
        '<div class="game_area_purchase_game"><div class="game_purchase_status"><span class="owned">In library</span></div></div>',
    });
  });
  await expect.poll(() => worker.evaluate(async () =>
    (await chrome.storage.local.get('installedVersion')).installedVersion
  ), { timeout: 15000 }).toBeTruthy();
  await worker.evaluate(async keys => {
    const { settings } = await chrome.storage.local.get('settings');
    const rows = keys.map(id =>
      '<a class="search_result_row" href="https://store.steampowered.com/app/' + id +
      '/" data-price-final="0"><span class="discount_pct">-100%</span><span class="title">Test ' + id + '</span></a>'
    ).join('');
    self.fetch = async () => new Response('<div id="global_actions"><span id="account_pulldown"></span></div>' +
      '<div id="search_result_container">' + rows + '</div>');
    await chrome.storage.local.set({
      enabled: { steam: true }, settings: { ...settings, autoClaim: true }, gracePending: false,
    });
    await chrome.alarms.create('lootclaimer-offline-retry', { when: Date.now() + 1000 });
  }, ids);
  await expect.poll(() => worker.evaluate(async () => {
    const { library, lastScheduledAt, claimState } = await chrome.storage.local.get(['library', 'lastScheduledAt', 'claimState']);
    return lastScheduledAt && !claimState.active ? library.map(g => g.key).sort() : [];
  }), { timeout: 45000 }).toEqual(ids);
  expect(requests).toEqual([['https://store.steampowered.com/freelicense/addfreelicense/999/', 'subid=999&sessionid=fixture']]);
  console.log('PASS scheduled queue recorded two owned fixtures and submitted one simulated zero-price license');
} finally {
  await context.close();
}
