// Isolated Chromium fixture test: all HTTP(S) requests are fulfilled locally.
// No store account, checkout request, or real redemption is used.
import { launchExtension } from './launch-chromium.mjs';
import { mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { expect } from '@playwright/test';
const { context, worker, popupUrl } = await launchExtension({ headless: true });
let peak = 0;
const errors = [];
const count = () => {
  const tasks = context.pages().filter(p => p.url().includes('queue-stage.html') || p.url().startsWith('https://store.steampowered.com/'));
  peak = Math.max(peak, tasks.length);
};
context.on('page', page => { page.on('framenavigated', count); page.on('pageerror', e => errors.push(String(e))); });
try {
  await context.route(/^https?:/, route => route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><html><body><div id="global_actions"></div></body></html>' }));
  const games = ['1', '2'].map(key => ({ key, platform: 'steam', title: `Fixture game ${key}`, url: `https://store.steampowered.com/app/${key}/` }));
  await worker.evaluate(async games => {
    await chrome.storage.local.set({ settings: { autoClaim: false, listOnly: true, showCovers: false }, welcomeDismissed: true, installedVersion: '1.2.0', games: { steam: { current: games, upcoming: [], fetchedAt: Date.now() } } });
  }, games);
  let page = await context.newPage(); await page.goto(popupUrl);
  const send = (action, data) => page.evaluate(({ action, data }) => chrome.runtime.sendMessage({ target: 'background', action, data }), { action, data });
  const reply = await send('claimAll', { games: games.map(g => ({ platform: 'steam', gameKey: g.key })) });
  assert.equal(reply.count, 2, JSON.stringify(reply));
  // Hydrate the login header after dispatch to exercise uncertain cancellation.
  await expect.poll(() => worker.evaluate(async () =>
    (await chrome.storage.local.get('durableQueue')).durableQueue?.active?.issued
  ), { timeout: 15000 }).toBe(true);
  const task = context.pages().find(p => p.url().startsWith('https://store.steampowered.com/app/'));
  await task.evaluate(() => {
    const link = document.createElement('a');
    link.href = '/login/';
    link.textContent = 'Sign in';
    document.querySelector('#global_actions').append(link);
  });
  await expect.poll(() => worker.evaluate(async () => (await chrome.storage.local.get('claimState')).claimState?.phase), { timeout: 15000 }).toBe('human');
  const state = await worker.evaluate(async () => (await chrome.storage.local.get('durableQueue')).durableQueue);
  assert.equal(state.waiting.length, 1); assert.equal(state.paused, true); count(); assert.equal(peak, 1);
  await page.close(); page = await context.newPage(); await page.goto(popupUrl);
  await page.getByRole('button', { name: 'Continue on tab', exact: true }).waitFor({ timeout: 5000 }).catch(async error => { console.log('popup', await page.locator('body').innerText()); console.log('progress', await worker.evaluate(async () => (await chrome.storage.local.get('claimState')).claimState)); console.log('page errors', errors); throw error; });
  assert.match(await page.locator('body').innerText(), /Signed out/);
  mkdirSync('/tmp/lootclaimer-queue-e2e', { recursive: true });
  await page.screenshot({ path: '/tmp/lootclaimer-queue-e2e/paused.png', fullPage: true });
  await page.getByRole('button', { name: 'Recover', exact: true }).click();
  await page.getByRole('button', { name: 'Cancel queue', exact: true }).click();
  await expect.poll(() => worker.evaluate(async () => (await chrome.storage.local.get('durableQueue')).durableQueue?.active), { timeout: 15000 }).toBeNull();
  const cancelled = await worker.evaluate(async () => (await chrome.storage.local.get('durableQueue')).durableQueue);
  assert.equal(cancelled.waiting.length, 0); assert.equal(cancelled.history[0].result, 'unconfirmed');
  assert.equal(cancelled.paused, false);
  await context.route('https://store.steampowered.com/**', route => route.fulfill({
    contentType: 'text/html',
    body: '<div id="global_actions"><span id="account_pulldown">Account</span></div><div class="game_area_purchase_game"><div class="game_purchase_status"><span class="owned">In library</span></div></div>',
  }));
  await worker.evaluate(async () => {
    const {settings} = await chrome.storage.local.get('settings');
    await chrome.storage.local.set({settings: {...settings, listOnly: false}, loginState: {steam: true}});
  });
  await page.reload();
  await page.getByRole('button', {name: 'Claim all', exact: true}).click();
  await expect.poll(() => worker.evaluate(async () => (await chrome.storage.local.get('library')).library.map(g => g.key)), {timeout:15000}).toEqual(['2']);
  assert.equal(peak, 1); assert.deepEqual(errors, []);
  console.log('PASS Recover, cancel, reload, Claim all without manual resume or replaying an uncertain claim');
  console.log('[queue-e2e] PASS: fixture sign-out pauses; reopening preserves progress; cancel confirms closure; peak task tabs =', peak);
} finally { await context.close(); }
