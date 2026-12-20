// Generates store-page fixtures for the Epic adapter unit tests.
// The live store page answers signed-out curl/Playwright requests with a Cloudflare challenge
// (saved as cloudflare-challenge-2026-12-20.html), so the product-page states below are synthetic
// HTML that mirrors the selectors and labels described in the build spec (Appendix B / 6.1).
// Re-check them against a real signed-in page with docs/MANUAL_QA.md.
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const date = '2026-12-20';

const nav = (loggedIn) =>
  `<egs-navigation isloggedin="${loggedIn}"><a href="/en-US/">Store</a><a href="/en-US/login">Sign in</a></egs-navigation>`;

function page({ title = 'Free Game', body = '', loggedIn = 'true', navHtml }) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title></head><body>${
    navHtml !== undefined ? navHtml : nav(loggedIn)
  }${body}</body></html>`;
}

const buy = (label, cls = '_sidebarBuyButton_abc') => `<button class="${cls}" aria-label="${label}">${label}</button>`;
const sidebar = (inner) => `<section class="_sidebar_xyz">${inner}</section>`;

const fixtures = {
  'state-get': page({ body: sidebar(`<div class="_price_">Free</div>${buy('Get')}`) }),
  'state-get-fr': page({ body: sidebar(buy('Obtenir')) }),
  'state-get-cta': page({ body: sidebar('<button data-testid="purchase-cta-button">Get</button>') }),
  'state-owned': page({ body: sidebar(`<div class="price">Free</div>${buy('In Library')}`) }),
  'state-signedout': page({ loggedIn: 'false', body: sidebar(buy('Get')) }),
  'state-priced': page({ body: sidebar(`<div class="price">$59.99</div>${buy('Buy Now')}`) }),
  'state-other': page({ body: sidebar(buy('Redeem code')) }),
  'state-loading': page({ body: sidebar(buy('Loading')) }),
  'state-loading-gate': page({ body: '<div data-testid="content-gate-loading">Loading</div>' }),
  'state-gate-region': page({ body: '<section data-testid="content-gate"><h1>Content unavailable</h1><p>This game is not available in your region.</p></section>' }),
  'state-gate-age': page({ body: '<section data-testid="content-gate"><h1>This game is rated 18+</h1><p>Enter your date of birth to continue.</p></section>' }),
  'state-gate-error': page({ body: '<section data-testid="content-gate"><h1>Content unavailable</h1><p>Something went wrong.</p></section>' }),
  'state-security': `<html><head><title>Just a moment...</title></head><body><div id="challenge-form"><noscript>Enable JavaScript</noscript></div></body></html>`,
  'state-notfound': page({ title: 'Page Not Found', body: '' }),
  'state-unknown': page({ body: '<main>Hello</main>' }),
};

// Negative fixtures: pages with paid or owned labels. The state machine must never say "get".
const paidLabels = ['Buy Now', 'Buy', 'Purchase', 'Pre-Purchase', 'Add to Cart', 'In Library', 'Jetzt kaufen', 'Acheter', '$59.99'];
for (let i = 0; i < paidLabels.length; i++) {
  fixtures[`negative-paid-${i}`] = page({ body: sidebar(buy(paidLabels[i])) });
}

mkdirSync(here, { recursive: true });
for (const [name, html] of Object.entries(fixtures)) {
  writeFileSync(join(here, `${name}-${date}.html`), html, 'utf8');
}
console.log(`wrote ${Object.keys(fixtures).length} fixtures to ${here}`);
