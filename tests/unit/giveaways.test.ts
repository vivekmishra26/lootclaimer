import { expect, it, vi } from 'vitest';
import { Window } from 'happy-dom';
import { browser } from 'wxt/browser';
import { giveaways } from '@/adapters/giveaways';
import { fanaticalAdapter, fanaticalCards } from '@/adapters/fanatical';
import { ubisoftAdapter, ubisoftOffers } from '@/adapters/ubisoft';
import { StoreChangedError } from '@/core/errors';
import { expiryPlan } from '@/core/expiry';
import { classifyGame } from '@/core/gameView';
import { createDefaults } from '@/core/storage';
import { filterClaimable } from '@/core/runner';

const now = Date.parse('2026-01-02T00:00:00Z');
const id = '5cf15f4f39798c0870c076e7';
const tile = (label: string, price = '$0.00') => `<div class="product-tile" data-brand="Example">
  <a class="thumb-link" href="/us/example/${id}.html?lang=en_US"></a>
  <span>${label}</span> <span class="price-sales">${price}</span></div>`;

it('lists only keepable Ubisoft giveaways, with an anonymous read and no duplicate', async () => {
  const html = tile('Free to keep') + tile('100% off');
  const fetch = vi.fn(async () => new Response(html));
  const {current} = await ubisoftAdapter.list({ now, fetch });
  expect(fetch).toHaveBeenCalledWith('https://store.ubisoft.com/us/free-games',
    expect.objectContaining({ credentials: 'omit', redirect: 'manual' }));
  expect(current).toHaveLength(1);
  expect(current[0]).toMatchObject({ key: id, url: 'https://store.ubisoft.com/us/example/' + id + '.html' });
  expect(ubisoftOffers(tile('Free to keep', '$8.99'), now)).toEqual([]);
  expect(ubisoftOffers(tile('Free to keep', ''), now)).toEqual([]);
  expect(() => ubisoftOffers('<html>Verification</html>', now)).toThrow();
});
it('reports regional redirect errors for Ubisoft 3xx and opaque redirects', async () => {
  const redirect302 = vi.fn(async () => new Response('', { status: 302, headers: { location: 'https://store.ubisoft.com/fr/free-games' } }));
  await expect(ubisoftAdapter.list({ now, fetch: redirect302 })).rejects.toThrow(StoreChangedError);
  await expect(ubisoftAdapter.list({ now, fetch: redirect302 })).rejects.toThrow(/regional/i);
  const opaque = vi.fn(async () => ({ type: 'opaqueredirect', status: 0, ok: false } as unknown as Response));
  await expect(ubisoftAdapter.list({ now, fetch: opaque })).rejects.toThrow(/regional/i);
});
it('prefers Ubisoft .product-name over data-brand, ignores hidden tiles, preserves text boundaries, and rejects multi-price conflicts', () => {
  const html = `<div class="product-tile" data-brand="Ubisoft">
    <div class="product-name">Assassin's Creed Syndicate</div>
    <a class="thumb-link" href="/en-us/assassins-creed/${id}.html"></a>
    <span>Free to keep</span><span>$0.00</span><span class="price-sales">$0.00</span></div>`;
  expect(ubisoftOffers(html, now)).toMatchObject([{
    key: id,
    title: "Assassin's Creed Syndicate",
    url: `https://store.ubisoft.com/en-us/assassins-creed/${id}.html`,
  }]);
  expect(ubisoftOffers(html.replace('<span>$0.00</span>', '<span>Sold out</span>'), now)).toEqual([]);
  expect(ubisoftOffers(`<div class="product-tile" hidden>${html.slice(html.indexOf('>') + 1)}<div class="search-result-no-hits"></div>`, now)).toEqual([]);
  expect(ubisoftOffers(`<template>${html}</template><div class="search-result-no-hits"></div>`, now)).toEqual([]);
  expect(ubisoftOffers(`<div aria-hidden="true">${html}</div><div class="search-result-no-hits"></div>`, now)).toEqual([]);
  expect(ubisoftOffers(`<div style="display: none">${html}</div><div class="search-result-no-hits"></div>`, now)).toEqual([]);
  expect(ubisoftOffers(html.replace('</div>', '<span class="price-sales">$19.99</span></div>'), now)).toEqual([]);
});
it.each([
  'Free to Play',
  'Free Access',
  'Free Starter Access',
  'Free weekend',
  'Trial',
  'Free to keep with purchase',
  'Free game key with any purchase',
  'Free game key with a purchase',
  'Free game key when you buy something',
  'Free game key spend $15',
  'Free game key minimum order',
  'Free to keep bonus game',
  'Free to keep bundle',
  'Free to keep soundtrack',
  'Free to keep artbook',
  'Free to keep expansion',
  'Free to keep season pass',
  'Play for free giveaway',
  'Free game key sold-out',
  'Free game key out-of-stock',
  '100% positive reviews',
  'Demo giveaway',
])('excludes Ubisoft %s', label => {
  expect(ubisoftOffers(tile(label), now)).toEqual([]);
});
it('requires zero price unconditionally, tombstones rejected duplicates, and deduplicates case-insensitively', () => {
  expect(giveaways('fanatical', [{
    title: 'Paid Offer',
    url: 'https://www.fanatical.com/en/game/paid-offer',
    label: 'Free to keep giveaway',
    price: '',
  }], now)).toEqual([]);
  expect(giveaways('fanatical', [{
    title: 'Zero Save',
    url: 'https://www.fanatical.com/en/game/zero-save',
    label: 'Save 100%',
    price: '$0.00',
  }], now)).toHaveLength(1);
  // Expired / excluded card first blocks stale duplicate second card
  expect(giveaways('fanatical', [
    { title: 'Sample', url: 'https://www.fanatical.com/en/game/sample', label: 'Free to keep sold out', price: '$0.00', end: '2026-01-01T00:00:00Z' },
    { title: 'Sample', url: 'https://www.fanatical.com/en/game/sample', label: 'Free to keep', price: '$0.00' },
  ], now)).toEqual([]);
  // Valid card first is removed if a later duplicate card is sold out or expired
  expect(giveaways('fanatical', [
    { title: 'Sample', url: 'https://www.fanatical.com/en/game/sample', label: 'Free to keep', price: '$0.00' },
    { title: 'Sample', url: 'https://www.fanatical.com/en/game/sample', label: 'Free to keep sold-out', price: '$0.00' },
  ], now)).toEqual([]);
  // Case-insensitive deduplication
  expect(giveaways('fanatical', [
    { title: 'Sample', url: 'https://www.fanatical.com/en/game/Sample', label: 'Free to keep', price: '$0.00' },
    { title: 'Sample', url: 'https://www.fanatical.com/en/game/sample', label: 'Free to keep', price: '$0.00' },
  ], now).map(g => g.key)).toEqual(['sample']);
  expect(giveaways('ubisoft', [
    { title: 'Sample', url: `https://store.ubisoft.com/us/sample/${id.toUpperCase()}.html`, label: 'Free to keep', price: '$0.00' },
    { title: 'Sample', url: `https://store.ubisoft.com/us/sample/${id}.html`, label: 'Free to keep', price: '$0.00' },
  ], now).map(g => g.key)).toEqual([id]);
});
it('reads the rendered Fanatical card, drops tracking, and rejects expired or unrelated offers', () => {
  const win = new Window({url:'https://www.fanatical.com/en/'});
  const doc = win.document as unknown as Document;
  doc.body.innerHTML = `<div class="HitCard" data-end-date="2026-01-03T00:00:00Z">
    <h3>Sample</h3><a href="/en/game/sample?ref=test">-100%<span class="card-price">$0.00</span></a></div>`;
  const cards = fanaticalCards(doc)!;
  const offers = giveaways('fanatical', cards, now);
  expect(offers).toHaveLength(1);
  expect(offers[0]).toMatchObject({title:'Sample',url:'https://www.fanatical.com/en/game/sample',endDate:'2026-01-03T00:00:00.000Z'});
  expect(giveaways('fanatical', cards, now+86400000)).toEqual([]);
  for(const url of ['https://example.com/en/game/test','https://www.fanatical.com@evil.example/en/game/test','/en/bundle/test','javascript:alert(1)']) {
    expect(giveaways('fanatical', [{...cards[0]!,url}], now)).toEqual([]);
  }
  doc.body.innerHTML = '<nav>Loading</nav>';
  expect(fanaticalCards(doc)).toBeNull();
  // Nav-only link with <main> still loading returns null instead of empty array
  doc.body.innerHTML = '<nav><a href="/en/game/nav-item">Nav</a></nav><main>Loading</main>';
  expect(fanaticalCards(doc)).toBeNull();
  // Turnstile challenge iframe returns null
  doc.body.innerHTML = `<main><iframe src="https://challenges.cloudflare.com/turnstile"></iframe><div class="HitCard"><h3>Stale</h3><a href="/en/game/stale">Free to keep<span class="card-price">$0.00</span></a></div></main>`;
  expect(fanaticalCards(doc)).toBeNull();
});
it('handles Fanatical text boundaries, long labels, hidden cards, and multi-link card bleed', () => {
  const win = new Window({ url: 'https://www.fanatical.com/en/' });
  const doc = win.document as unknown as Document;
  // Glued DOM nodes preserve word boundaries
  doc.body.innerHTML = `<main><div class="HitCard"><h3>GluedKeep</h3><a href="/en/game/glued-keep">Free to keep<span class="card-price">$0.00</span></a></div></main>`;
  expect(giveaways('fanatical', fanaticalCards(doc)!, now).map(g => g.key)).toEqual(['glued-keep']);
  // Long card (>700 chars) preserves trailing exclusion
  doc.body.innerHTML = `<main><div class="HitCard"><h3>Big Card</h3><a href="/en/game/big-card">Free to keep ${'x'.repeat(750)} Sold out with purchase<span class="card-price">$0.00</span></a></div></main>`;
  expect(giveaways('fanatical', fanaticalCards(doc)!, now)).toEqual([]);
  // Card exceeding 4000 chars fails closed
  doc.body.innerHTML = `<main><div class="HitCard"><h3>Huge Card</h3><a href="/en/game/huge-card">Free to keep ${'x'.repeat(4050)}<span class="card-price">$0.00</span></a></div></main>`;
  expect(fanaticalCards(doc)).toEqual([]);
  // aria-hidden / display:none / opacity:0 cards ignored
  doc.body.innerHTML = `<main><div aria-hidden="true" class="HitCard"><h3>A</h3><a href="/en/game/a">Free to keep<span class="card-price">$0.00</span></a></div>
    <div style="display:none" class="HitCard"><h3>B</h3><a href="/en/game/b">Free to keep<span class="card-price">$0.00</span></a></div>
    <div style="opacity:0" class="HitCard"><h3>C</h3><a href="/en/game/c">Free to keep<span class="card-price">$0.00</span></a></div></main>`;
  expect(fanaticalCards(doc)).toBeNull();
  // Multi-link article with distinct slugs is skipped
  doc.body.innerHTML = `<main><article><h3>First Free Game</h3><a href="/en/game/free-one">Free to keep<span class="card-price">$0.00</span></a><a href="/en/game/paid-two">Buy now</a></article></main>`;
  expect(fanaticalCards(doc)).toEqual([]);
  // Duplicate links for the same slug inside one card are still accepted
  doc.body.innerHTML = `<main><article><h3>Same Game</h3><a href="/en/game/same-game">Cover</a><a href="/en/game/SAME-GAME/">Free to keep<span class="card-price">$0.00</span></a></article></main>`;
  expect(giveaways('fanatical', fanaticalCards(doc)!, now).map(g => g.key)).toEqual(['same-game']);
});
it('filters incognito/container Fanatical tabs and prioritizes the English homepage before slicing to 5', async () => {
  const tabs = [
    ...Array.from({ length: 5 }, (_, i) => ({ id: i + 1, url: `https://www.fanatical.com/en/bundle/b${i}`, status: 'complete', discarded: false, active: false, lastAccessed: 100 })),
    { id: 9, url: 'https://www.fanatical.com/en/', status: 'complete', discarded: false, active: false, lastAccessed: 1, incognito: true },
    { id: 10, url: 'https://www.fanatical.com/en/', status: 'complete', discarded: false, active: false, lastAccessed: 1, cookieStoreId: 'firefox-container-1' },
    { id: 11, url: 'https://www.fanatical.com/en/', status: 'complete', discarded: false, active: false, lastAccessed: 1 },
  ];
  const query = vi.spyOn(browser.tabs, 'query').mockResolvedValue(tabs as never);
  const exec = vi.spyOn(browser.scripting, 'executeScript').mockImplementation(async ({ target }) => [
    { frameId: 0, result: target.tabId === 11 ? [{ title: 'Home', url: 'https://www.fanatical.com/en/game/home', label: 'Free to keep', price: '$0.00' }] : null },
  ] as never);
  try {
    const res = await fanaticalAdapter.list({ now, fetch: vi.fn() });
    expect(res.current.map(g => g.key)).toEqual(['home']);
    expect(exec.mock.calls.map(c => c[0].target.tabId)).toEqual([11, 1, 2, 3, 4]);
    expect(exec.mock.calls.some(c => c[0].target.tabId === 9 || c[0].target.tabId === 10)).toBe(false);
  } finally {
    query.mockRestore();
    exec.mockRestore();
  }
});
it.each(['fanatical','ubisoft'] as const)('never queues %s offers even if flags are lost', platform => {
  const state = createDefaults(now);
  const game = {platform, title:'Example', key:'1', url:'https://example.test'};
  expect(classifyGame(game,state,now).state).toBe('inactive');
  expect(filterClaimable(platform,state,[game],now).claimable).toEqual([]);
  expect(state.enabled[platform]).toBeFalsy();
  state.enabled[platform] = true;
  state.games[platform] = {current: [{ ...game, endDate: new Date(now + 3600000).toISOString() }], upcoming: [], fetchedAt: now};
  expect(expiryPlan(state, now, []).due).toHaveLength(1);
  state.settings.hiddenGames = [platform + ':1'];
  expect(expiryPlan(state, now, []).due).toHaveLength(0);
  expect(state.settings.storeAutoClaim[platform]).toBe(false);
});

import { giveawaySession } from '@/core/giveawaySession';

it('recognizes Fanatical account evidence without reading account details', () => {
  const doc = new Window({url:'https://www.fanatical.com/en/'}).document as unknown as Document;
  doc.body.innerHTML = '<div class="dropdown"><a class="nav-account-dropdown">My account</a>' +
    '<div hidden><a href="/en/orders">Orders</a><button class="dropdown-item">Sign out</button></div></div>';
  expect(giveawaySession(doc)).toBe(true);
  doc.querySelector('button')!.remove();
  expect(giveawaySession(doc)).toBeNull();
  doc.body.innerHTML = '<nav><a href="/en/login">Sign in</a></nav>';
  expect(giveawaySession(doc)).toBe(false);
  doc.body.innerHTML += '<div id="challenge-form"></div>';
  expect(giveawaySession(doc)).toBeNull();
});

it('ignores the static Ubisoft Logout link and reads the visible Connect widget', () => {
  const doc = new Window({url:'https://store.ubisoft.com/us/free-games', settings: {disableIframePageLoading:true}}).document as unknown as Document;
  doc.body.innerHTML = '<div class="account-menu"><div class="header-user-menu">' +
    '<a href="/account">My account</a><a class="logout" href="/login-logout">Logout</a></div></div>';
  expect(giveawaySession(doc)).toBeNull();
  doc.body.insertAdjacentHTML('beforeend', '<div class="c-overlaywidget"><div class="with-avatar logged-out">' +
    '<iframe src="https://connect.ubisoft.com/widget"></iframe></div></div>');
  expect(giveawaySession(doc)).toBe(false);
  doc.querySelector('.with-avatar')!.classList.replace('logged-out', 'logged-in');
  expect(giveawaySession(doc)).toBe(true);
  doc.querySelector('iframe')!.src = 'https://connect.ubisoft.com.example.org/';
  expect(giveawaySession(doc)).toBeNull();
  doc.querySelector('iframe')!.src = 'https://connect.ubisoft.com/widget';
  doc.querySelector('.c-overlaywidget')!.setAttribute('hidden','');
  expect(giveawaySession(doc)).toBeNull();
});
