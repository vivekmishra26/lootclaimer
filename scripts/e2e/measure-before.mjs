import { launchExtension } from './launch-chromium.mjs';
const { context, worker, popupUrl } = await launchExtension();
const page = await context.newPage();
await page.goto(popupUrl, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(400);
const m = await page.evaluate(() => ({
  innerWidth: window.innerWidth,
  htmlClient: document.documentElement.clientWidth,
  htmlScroll: document.documentElement.scrollWidth,
  bodyW: document.body.getBoundingClientRect().width,
  appW: document.querySelector('.app')?.getBoundingClientRect().width,
  docH: document.documentElement.scrollHeight,
  clipped: [...document.querySelectorAll('*')].filter(e => e.getBoundingClientRect().right > window.innerWidth + 0.5).length,
  fonts: [...new Set([...document.querySelectorAll('*')].filter(e => e.childElementCount === 0 && e.textContent.trim()).map(e => getComputedStyle(e).fontSize))],
}));
console.log(JSON.stringify(m, null, 1));
await context.close();
