import { expect } from '@playwright/test';
import { launchExtension } from './launch-chromium.mjs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { context, worker, popupUrl } = await launchExtension({ headless: true, viewport: {width: 1280, height: 820} });
try {
  await context.route(/^https?:/, route => route.abort());
  const url = popupUrl.replace('popup.html', 'welcome.html');
  const welcomeTabs = () => context.pages().filter(page => page.url() === url);
  await expect.poll(() => welcomeTabs().length).toBe(1);
  const [page] = welcomeTabs();
  const panel = page.frameLocator('iframe');
  const donate = page.getByRole('link', {name: /Donate/});
  await expect(donate).toBeVisible();
  await expect(panel.locator('#panel-settings')).toBeVisible();
  for (const colorScheme of ['dark', 'light']) {
    await page.emulateMedia({colorScheme});
    for (const width of [1280, 360, 320]) {
      await page.setViewportSize({width, height:820});
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({path:join(tmpdir(), 'welcome-' + colorScheme + width + '.png'),fullPage:true});
    }
  }
  await page.setViewportSize({width:1280, height:820});
  const steam = panel.getByRole('switch', {name:'Enable Steam', exact:true});
  await expect(steam).not.toBeChecked();
  await steam.click();
  await expect(page.getByRole('status')).toContainText('1 store enabled');
  await panel.locator('#tab-games').click();
  await expect(panel.locator('#panel-games')).toBeVisible();
  const popup = await context.newPage();
  await popup.goto(popupUrl);
  await expect(popup.locator('#panel-games')).toBeVisible();
  const link = popup.locator('.donate-link');
  await expect(link).toHaveAttribute('href', await donate.getAttribute('href'));
  const destination = new URL(await link.getAttribute('href'));
  expect(destination.hostname).toBe('buymeacoffee.com');
  expect(destination.search).toBe('');
  for (const width of [400,390,360,320]) {
    await popup.setViewportSize({width,height:600});
    await popup.screenshot({path:join(tmpdir(), 'header-' + width + '.png'),clip:{x:0,y:0,width,height:120}});
    const positions=await popup.locator('.build-version,.donate-link,.health-btn').evaluateAll(els=>els.map(el=>el.getBoundingClientRect().toJSON()));
    expect(positions[0].right).toBeLessThanOrEqual(positions[1].left);
    expect(positions[1].right).toBeLessThanOrEqual(positions[2].left);
    expect(positions[2].right).toBeLessThanOrEqual(width);
  }
  await popup.locator('#tab-settings').click();
  await expect(popup.getByRole('switch', {name:'Enable Steam', exact:true})).toBeChecked();
  const { settings, welcomeDismissed } = await worker.evaluate(() => chrome.storage.local.get(['settings','welcomeDismissed']));
  expect(settings.autoClaim).toBe(false);
  expect(welcomeDismissed).toBe(true);
  expect(welcomeTabs().length).toBe(1);
  // Loading an existing unpacked installation must not require reinstalling.
  await page.close();
  const [reopened] = await Promise.all([
    context.waitForEvent('page'),
    popup.getByRole('link', {name:'Store setup'}).click(),
  ]);
  await expect(reopened).toHaveURL(url);
  const reopenedPanel = reopened.frameLocator('iframe');
  const allow = reopenedPanel.getByRole('button', {name:'Allow all nine stores'});
  await expect(allow).toBeVisible();
  // Decline and approve locally inside this isolated fixture. No actual permission grant.
  await allow.evaluate(() => { chrome.permissions.request = async () => false; });
  await allow.click();
  await expect(reopenedPanel.getByRole('alert')).toContainText('not granted');
  await expect(reopened.getByRole('status')).toContainText('1 store enabled');
  await allow.evaluate(() => {
    chrome.permissions.request = async () => true;
    chrome.permissions.contains = async () => true;
  });
  await allow.click();
  await expect(reopened.getByRole('status')).toContainText('9 stores enabled');
  await expect(allow).toHaveCount(0);
  await context.route('https://store.steampowered.com/**', route => route.fulfill({
    contentType: 'text/html',
    body: '<div id="global_actions"><span id="account_pulldown">Account</span></div>',
  }));
  await popup.locator('#tab-games').click();
  const [store] = await Promise.all([
    context.waitForEvent('page'),
    popup.getByRole('link', {name:'Open Steam to sign in'}).click(),
  ]);
  await expect(store).toHaveURL('https://store.steampowered.com/login/');
  await reopened.bringToFront();
  await expect(reopened.getByRole('status')).toContainText('1 signed in');
  await expect(reopenedPanel.getByRole('link', {name:'Signed in to Steam'})).toBeVisible();
  console.log('PASS reopen setup, bulk permission denial and approval fixtures, store opening and session sync');
  console.log('PASS install, live settings, store sync, donation links, themes and popup widths');
} finally { await context.close(); }
