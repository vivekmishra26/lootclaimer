// Captures popup screenshots from the built Chrome extension with a seeded mock state.
// Usage: npm run screenshots   (builds the extension first; needs Playwright Chromium and its system libraries)
// Output: docs/screens/popup-games.png, popup-settings.png, popup-activity.png, popup-games-dark.png
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';

const extensionPath = resolve('dist/chrome-mv3');
if (!process.argv.includes('--no-build') || !existsSync(extensionPath)) {
  execFileSync('npm', ['run', 'build'], { stdio: 'inherit' });
}

const outDir = resolve('docs/screens');
mkdirSync(outDir, { recursive: true });

const NOW = Date.now();
const seed = {
  schemaVersion: 2,
  settings: {
    autoClaim: true,
    frequency: '6h',
    claimHour: 10,
    listOnly: false,
    notifyNewGames: false,
    skipMature: true,
    steamReviewThreshold: 70,
    extras: {
      epicMobile: false,
      epicSales: false,
      indiegalaWheel: false,
      primeTargets: { gog: true, microsoft: true, legacyGames: true, epic: true, amazon: true },
    },
  },
  enabled: { epic: true, steam: true, gog: true, itch: true },
  games: {
    epic: {
      current: [
        { platform: 'epic', key: 'epic-demo-1', title: 'Demo Giveaway One', url: 'https://store.epicgames.com/en-US/p/demo-one', description: 'Free until Thursday.' },
        { platform: 'epic', key: 'epic-demo-2', title: 'Demo Giveaway Two', url: 'https://store.epicgames.com/en-US/p/demo-two' },
      ],
      upcoming: [],
      fetchedAt: NOW,
    },
    steam: {
      current: [
        { platform: 'steam', key: 'steam-demo-1', title: 'Demo Free To Keep', url: 'https://store.steampowered.com/app/1/', traits: { reviewScore: 86 } },
        { platform: 'steam', key: 'steam-demo-2', title: 'Demo Low Rated', url: 'https://store.steampowered.com/app/2/', traits: { reviewScore: 42 } },
      ],
      upcoming: [],
      fetchedAt: NOW,
    },
    gog: {
      current: [{ platform: 'gog', key: 'gog-demo-1', title: 'Demo GOG Giveaway', url: 'https://www.gog.com/game/demo' }],
      upcoming: [],
      fetchedAt: NOW,
    },
    itch: {
      current: [{ platform: 'itch', key: 'itch-demo-1', title: 'Demo Itch Free Game', url: 'https://demo.itch.io/free' }],
      upcoming: [],
      fetchedAt: NOW,
    },
  },
  claimed: { epic: { 'epic-demo-1': NOW - 3600_000 } },
  loginState: { epic: true, steam: true, gog: true, itch: false },
  health: { epic: { status: 'ok', message: '', at: NOW }, itch: { status: 'auth', message: 'Sign in to itch.io', at: NOW } },
  lastRun: { at: NOW - 600_000, ok: 4, failed: 1, claimed: 1, message: 'Run finished: 4 stores ok, 1 claimed, 1 needs attention' },
  totalClaimed: 7,
  activityLog: [
    { at: NOW - 600_000, level: 'info', platform: 'epic', message: 'Demo Giveaway One: already in library' },
    { at: NOW - 700_000, level: 'info', platform: 'steam', message: 'Demo Free To Keep: claim started' },
    { at: NOW - 800_000, level: 'warn', platform: 'itch', message: 'Sign in to itch.io' },
  ],
  welcomeDismissed: true,
  installedVersion: '1.1.0',
};

const userDataDir = mkdtempSync(join(tmpdir(), 'lootclaimer-shots-'));
const context = await chromium.launchPersistentContext(userDataDir, {
  headless: true,
  args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
  viewport: { width: 360, height: 720 },
  deviceScaleFactor: 2,
});

let [worker] = context.serviceWorkers();
if (!worker) worker = await context.waitForEvent('serviceworker', { timeout: 15000 });
const extensionId = new URL(worker.url()).host;
await worker.evaluate((data) => chrome.storage.local.set(data), seed);

const page = await context.newPage();
const errors = [];
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(msg.text());
});
page.on('pageerror', (err) => errors.push(String(err)));

await page.goto(`chrome-extension://${extensionId}/popup.html`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('.brand');
await page.waitForTimeout(400);

async function shot(name, tabLabel) {
  if (tabLabel) {
    await page.getByRole('tab', { name: tabLabel }).click();
    await page.waitForTimeout(250);
  }
  const file = join(outDir, name);
  await page.screenshot({ path: file, fullPage: true });
  console.log('wrote', file);
}

await shot('popup-games.png');
await shot('popup-settings.png', 'Settings');
await shot('popup-activity.png', 'Activity');
await page.getByRole('tab', { name: 'Games' }).click();
await page.emulateMedia({ colorScheme: 'dark' });
await page.waitForTimeout(250);
await shot('popup-games-dark.png');

await context.close();
if (errors.length > 0) {
  console.error('Console errors:', errors);
  process.exit(1);
}
console.log(dirname(join(outDir, 'x')));
