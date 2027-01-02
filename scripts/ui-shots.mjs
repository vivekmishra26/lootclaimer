// Real-browser popup screenshots and layout/contrast assertions with the built Chrome extension.
// Usage: npm run ui:shots              (after screenshots in docs/screens and /tmp/lc-shots + assertions)
//        node scripts/ui-shots.mjs before   (only /tmp/lc-shots/before-*.png; baseline of 1.1.1)
import { existsSync, mkdirSync, copyFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { launchExtension } from './e2e/launch-chromium.mjs';
import { sampleState } from './e2e/seed.mjs';

const mode = process.argv.includes('before') ? 'before' : 'after';
const ext = resolve('dist/chrome-mv3');
if (!existsSync(join(ext, 'manifest.json'))) {
  execFileSync('npm', ['run', 'build'], { stdio: 'inherit' });
}

const tmpOut = '/tmp/lc-shots';
const docOut = resolve('docs/screens');
mkdirSync(tmpOut, { recursive: true });
if (mode === 'after') mkdirSync(docOut, { recursive: true });

const NOW = Date.now();
const sample = sampleState(NOW);
const firstRun = { schemaVersion: 2, installedAt: NOW, installedVersion: '1.2.0' };

async function seedState(worker, data) {
  await worker.evaluate((d) => chrome.storage.local.clear().then(() => chrome.storage.local.set(d)), data);
}

async function openPopup(context, popupUrl, viewport) {
  const page = await context.newPage();
  if (viewport) await page.setViewportSize(viewport);
  await page.goto(popupUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(450);
  return page;
}

const results = [];
async function check(page, label) {
  const metrics = await page.evaluate(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const visible = (el) => {
      if (el.classList.contains('sr-only')) return false;
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0;
    };
    const all = [...document.querySelectorAll('body *')].filter(visible);
    const clipped = all
      .filter((el) => {
        const r = el.getBoundingClientRect();
        if (r.right > vw + 0.6 || r.left < -0.6) return true;
        const s = getComputedStyle(el);
        return (s.overflowX === 'hidden' || s.overflowX === 'clip') && el.scrollWidth > el.clientWidth + 1 && el.tagName !== 'HTML';
      })
      .map((el) => `${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}:${Math.round(el.getBoundingClientRect().right)}`);
    const smallFonts = [];
    for (const el of all) {
      const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 0);
      if (!hasText) continue;
      const fs = parseFloat(getComputedStyle(el).fontSize);
      if (fs < 12) smallFonts.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}:${fs}px`);
    }
    const primary = document.querySelector('.btn-run');
    const primaryH = primary ? Math.round(primary.getBoundingClientRect().height) : 0;
    const footer = document.querySelector('footer.footer');
    const footerH = footer ? Math.round(footer.getBoundingClientRect().height) : 0;
    const autoLabel = document.querySelector('.auto-label');
    const autoH = autoLabel ? Math.round(autoLabel.getBoundingClientRect().height) : 0;
    const panel = document.querySelector('.panel');
    const panelOverflowY = panel ? getComputedStyle(panel).overflowY : '';
    const bodyOverflowY = getComputedStyle(document.body).overflowY;
    return {
      htmlOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      bodyScroll: document.body.scrollHeight > document.body.clientHeight + 1,
      bodyOverflowY,
      panelOverflowY,
      clipped,
      smallFonts,
      primaryH,
      footerH,
      autoH,
    };
  });
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const serious = axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  const problems = [];
  if (metrics.htmlOverflow) problems.push('html horizontal overflow');
  if (metrics.bodyOverflowY !== 'auto') problems.push(`body is not the scroller (overflow-y: ${metrics.bodyOverflowY})`);
  if (metrics.panelOverflowY === 'auto' || metrics.panelOverflowY === 'scroll') {
    problems.push(`panel has its own scrollbar (overflow-y: ${metrics.panelOverflowY})`);
  }
  if (metrics.clipped.length) problems.push(`clipped: ${metrics.clipped.slice(0, 4).join(', ')}`);
  if (metrics.smallFonts.length) problems.push(`font < 12px: ${metrics.smallFonts.slice(0, 4).join(', ')}`);
  if (metrics.primaryH < 44) problems.push(`primary button ${metrics.primaryH}px < 44`);
  if (metrics.autoH > 24) problems.push(`Auto-claim label wraps (${metrics.autoH}px)`);
  if (metrics.footerH > 56) problems.push(`footer wraps (${metrics.footerH}px)`);
  if (serious.length) problems.push(`axe: ${serious.map((v) => `${v.id}(${v.nodes.length}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')})`).join(', ')}`);
  results.push({ label, ok: problems.length === 0, metrics, problems });
  console.log(`[check] ${label}: ${problems.length === 0 ? 'PASS' : 'FAIL ' + problems.join('; ')} (button ${metrics.primaryH}px, footer ${metrics.footerH}px, auto-label ${metrics.autoH}px)`);
}

const shots = [];
async function shot(page, name, dir, fullPage = false) {
  const file = join(dir, name);
  await page.screenshot({ path: file, fullPage });
  shots.push(file);
  console.log('wrote', file);
}

const { context, worker, popupUrl } = await launchExtension({ viewport: { width: 400, height: 600 } });
const errors = [];
context.on('page', (p) => p.on('pageerror', (e) => errors.push(String(e))));

try {
  if (mode === 'before') {
    await seedState(worker, firstRun);
    let page = await openPopup(context, popupUrl);
    await shot(page, 'before-first-run.png', tmpOut);
    await page.close();

    await seedState(worker, sample);
    page = await openPopup(context, popupUrl);
    await shot(page, 'before-games.png', tmpOut);
    await page.getByRole('tab', { name: 'Settings' }).click();
    await page.waitForTimeout(200);
    await shot(page, 'before-settings.png', tmpOut);
    await page.getByRole('tab', { name: 'Activity' }).click();
    await page.waitForTimeout(200);
    await shot(page, 'before-activity.png', tmpOut);
    await page.close();
  } else {
    const lightSample = { ...sample, settings: { ...sample.settings, theme: 'light' } };
    const darkSample = { ...sample, settings: { ...sample.settings, theme: 'dark' } };

    // 1. First run (welcome card visible), dark.
    await seedState(worker, { ...firstRun, settings: { ...sample.settings, theme: 'dark' }, welcomeDismissed: false });
    let page = await openPopup(context, popupUrl);
    await check(page, 'first-run-dark');
    await page.close();

    // 2. Checking state with progress.
    const checking = {
      ...darkSample,
      runState: {
        running: true,
        startedAt: NOW - 4000,
        current: 'gog',
        message: 'Checking GOG',
        total: 6,
        done: 2,
        results: {
          epic: { status: 'ok', free: 2, at: NOW },
          steam: { status: 'ok', free: 1, at: NOW },
        },
      },
    };
    await seedState(worker, checking);
    page = await openPopup(context, popupUrl);
    await check(page, 'checking-dark');
    await shot(page, 'popup-checking.png', docOut);
    copyFileSync(join(docOut, 'popup-checking.png'), join(tmpOut, 'after-checking.png'));
    await page.close();

    // 3. Results with games, dark and light.
    for (const [name, data] of [['dark', darkSample], ['light', lightSample]]) {
      await seedState(worker, data);
      page = await openPopup(context, popupUrl);
      await check(page, `results-${name}`);
      await shot(page, `popup-results-${name}.png`, tmpOut);
      if (name === 'dark') await shot(page, 'popup-games-dark.png', docOut);
      else await shot(page, 'popup-games-light.png', docOut);
      await shot(page, 'popup-results.png', docOut);
      await page.close();
    }

    // 4. Empty state after a check.
    const empty = {
      ...darkSample,
      games: {},
      lastCheckAt: NOW - 60_000,
      lastCheckResults: {
        epic: { status: 'none', free: 0, at: NOW },
        steam: { status: 'none', free: 0, at: NOW },
        gog: { status: 'none', free: 0, at: NOW },
        primegaming: { status: 'signed-out', free: 0, at: NOW },
        itch: { status: 'none', free: 0, at: NOW },
      },
      lastCheckSummary: 'No free games right now.',
      lastRun: { at: NOW - 60_000, ok: 4, failed: 1, claimed: 0, message: 'No free games right now.' },
    };
    await seedState(worker, empty);
    page = await openPopup(context, popupUrl);
    await check(page, 'empty-dark');
    await shot(page, 'popup-empty.png', docOut);
    copyFileSync(join(docOut, 'popup-empty.png'), join(tmpOut, 'after-empty.png'));
    await page.close();

    // 5. Error state with store statuses.
    const errorState = {
      ...darkSample,
      lastCheckAt: NOW - 30_000,
      lastCheckResults: {
        epic: { status: 'ok', free: 2, at: NOW },
        steam: { status: 'network-error', free: 0, at: NOW, message: 'Network problem' },
        gog: { status: 'signed-out', free: 0, at: NOW },
        indiegala: { status: 'none', free: 0, at: NOW },
        primegaming: { status: 'prime-no-membership', free: 0, at: NOW },
        itch: { status: 'access-needed', free: 0, at: NOW },
      },
      lastCheckSummary: 'Found 2 free games. 1 needs you to sign in to GOG.',
      lastRun: { at: NOW - 30_000, ok: 3, failed: 3, claimed: 0, message: 'Found 2 free games. 1 needs you to sign in to GOG.' },
    };
    await seedState(worker, errorState);
    page = await openPopup(context, popupUrl);
    await check(page, 'error-dark');
    await shot(page, 'after-error.png', tmpOut);
    await page.close();

    // 6. Settings and Activity, dark + light.
    for (const [name, data] of [['dark', darkSample], ['light', lightSample]]) {
      await seedState(worker, data);
      page = await openPopup(context, popupUrl);
      await page.getByRole('tab', { name: 'Settings' }).click();
      await page.waitForTimeout(300);
      await check(page, `settings-${name}`);
      if (name === 'dark') await shot(page, 'popup-settings.png', docOut);
      await page.getByRole('tab', { name: 'Library' }).click();
      await page.waitForTimeout(300);
      await check(page, `library-${name}`);
      if (name === 'dark') await shot(page, 'popup-library.png', docOut);
      await page.getByRole('tab', { name: 'Activity' }).click();
      await page.waitForTimeout(300);
      await check(page, `activity-${name}`);
      if (name === 'dark') await shot(page, 'popup-activity.png', docOut);
      await page.close();
    }

    // 7. Keyboard tab navigation.
    await seedState(worker, darkSample);
    page = await openPopup(context, popupUrl);
    await page.getByRole('tab', { name: 'Games' }).focus();
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(150);
    const activeTab = await page.evaluate(() => document.activeElement?.textContent?.trim());
    if (activeTab !== 'Library') {
      results.push({ label: 'keyboard-tabs', ok: false, problems: [`ArrowRight moved to ${activeTab}`], metrics: {} });
      console.log(`[check] keyboard-tabs: FAIL (${activeTab})`);
    } else {
      results.push({ label: 'keyboard-tabs', ok: true, problems: [], metrics: {} });
      console.log('[check] keyboard-tabs: PASS');
    }
    await page.close();

    // 8. Narrow 320 px variant.
    await seedState(worker, darkSample);
    page = await openPopup(context, popupUrl, { width: 320, height: 600 });
    await check(page, 'narrow-320');
    await shot(page, 'popup-narrow-320.png', docOut);
    copyFileSync(join(docOut, 'popup-narrow-320.png'), join(tmpOut, 'after-narrow-320.png'));
    await page.close();
  }
} finally {
  await context.close();
}

if (errors.length > 0) {
  console.error('Page errors:', errors);
  process.exit(1);
}
if (mode === 'after') {
  const failed = results.filter((r) => !r.ok);
  console.log(`[ui:shots] after: ${shots.length} screenshot(s), ${results.length} checks, ${failed.length} failed`);
  if (failed.length > 0) {
    for (const f of failed) console.error(`  FAIL ${f.label}: ${f.problems.join('; ')}`);
    process.exit(1);
  }
} else {
  console.log(`[ui:shots] before: ${shots.length} screenshot(s)`);
}
