import { describe, it, expect, vi } from 'vitest';
import { Window } from 'happy-dom';
import { claimFab } from '@/adapters/fab/claim';
import { activateSteamKey } from '@/adapters/steam/activate';
const ctx = { now: () => Date.parse('2026-12-27'), sleep: async () => {}, bringToFront: async () => {} };
const key = 'AAAAA-BBBBB-CCCCC';
const steam = 'https://store.steampowered.com/account/registerkey';
function page(url: string, body: string) {
  const win = new Window({ url });
  win.document.body.innerHTML = body;
  return win.document as unknown as Document;
}
const form =
  '<div id="global_actions"><div id="account_pulldown"></div></div><input id="product_key"><input type="checkbox" id="accept_ssa"><button id="register_btn">Continue</button>';
describe('Steam key activation', () => {
  it('fills only on Steam, leaves agreement unchecked, submits once after review', async () => {
    const doc = page(steam, form);
    const click = vi.fn(() =>
      doc.body.insertAdjacentHTML('beforeend', '<div id="registerkey_success">Activation successful</div>'),
    );
    doc.querySelector('button')!.onclick = click;
    expect(await activateSteamKey(ctx, doc, key)).toMatchObject({ needsUser: true });
    const agree = doc.querySelector<HTMLInputElement>('#accept_ssa')!;
    expect(agree.checked).toBe(false);
    expect(doc.querySelector('input')!.value).toBe(key);
    expect(click).not.toHaveBeenCalled();
    agree.checked = true;
    expect((await activateSteamKey(ctx, doc, key)).ok).toBe(true);
    await activateSteamKey(ctx, doc, key);
    expect(click).toHaveBeenCalledTimes(1);
  });
  it.each(['https://other.example/account/registerkey', 'https://store.steampowered.com/login/'])(
    'never fills %s',
    async (url) => {
      const doc = page(url, form);
      await activateSteamKey(ctx, doc, key);
      expect(doc.querySelector('input')!.value).toBe('');
    },
  );
  it('keeps key on missing confirmation', async () => {
    const doc = page(steam, form);
    doc.querySelector<HTMLInputElement>('#accept_ssa')!.checked = true;
    expect((await activateSteamKey(ctx, doc, key)).ok).toBe(false);
  });
});
const uuid = '01234567-0123-4567-8901-012345678901';
const url = 'https://www.fab.com/listings/' + uuid;
const fabCtx = { ...ctx, game: { key: uuid, platform: 'fab' as const, title: 'Example', url } };
function fab(text: string, cost = 0) {
  const data = {
    '/i/users/me': { isAnonymous: false },
    ['/i/listings/' + uuid]: {
      uid: uuid,
      licenses: [
        {
          priceTier: {
            discountedPrice: cost,
            price: 50,
            effectiveDiscountPercentage: 100,
            discountStartDate: '2026-12-25',
            discountEndDate: '2026-12-28',
          },
        },
      ],
    },
  };
  return page(
    url,
    `<script id="js-json-data-prefetched-data" type="application/json">${JSON.stringify(data)}</script><main><aside>Free <button>${text}</button></aside></main>`,
  );
}
describe('Fab evidence', () => {
  it.each([
    ['Buy now', 0],
    ['Add to library', 1],
    ['Choose license', 0],
  ])('never clicks an unsafe action %s', async (text, cost) => {
    const doc = fab(text, cost);
    const click = vi.fn();
    doc.querySelector('button')!.onclick = click;
    await claimFab(fabCtx, doc);
    expect(click).not.toHaveBeenCalled();
  });
  it('waits for library evidence', async () => {
    const doc = fab('Add to library');
    const button = doc.querySelector('button')!;
    button.onclick = () => {
      button.textContent = 'In my library';
    };
    expect((await claimFab(fabCtx, doc)).kind).toBe('claimed');
    expect((await claimFab(fabCtx, doc)).kind).toBe('already-owned');
  });
});

it('recognizes Fab library evidence even when a CAPTCHA frame is present, without clicking', async () => {
  const doc = fab('View in My Library');
  doc.body.insertAdjacentHTML('beforeend', '<iframe src="about:blank#captcha"></iframe>');
  const click = vi.fn();
  doc.querySelector('button')!.onclick = click;
  expect((await claimFab(fabCtx, doc)).kind).toBe('already-owned');
  doc.querySelector('button')!.textContent = 'Add to library';
  expect((await claimFab(fabCtx, doc)).kind).toBe('needs-user');
  expect(click).not.toHaveBeenCalled();
});

it('does not accept hidden, unrelated or mismatched Fab ownership labels', async () => {
  const { fabOwned } = await import('@/adapters/fab/ownership');
  const doc = fab('View in My Library');
  expect(fabOwned('other', doc)).toBe(false);
  doc.querySelector('button')!.style.display = 'none';
  doc.body.insertAdjacentHTML('afterbegin','<nav><a>View in My Library</a></nav>');
  expect(fabOwned(uuid, doc)).toBe(false);
  doc.querySelector('button')!.style.display = '';
  doc.body.insertAdjacentHTML('afterbegin','<div id="challenge-form"></div>');
  expect(fabOwned(uuid, doc)).toBe(false);
});

it('never auto-clicks multi-tier, picker, royalty-free priced, ARIA-unchecked, or Cloudflare-challenged Fab pages', async () => {
  const { fabOwned } = await import('@/adapters/fab/ownership');
  const { fabLogin } = await import('@/adapters/fab/session');
  const { syncFabOwnership } = await import('@/adapters/fab');
  const tier = {
    discountedPrice: 0,
    price: 50,
    effectiveDiscountPercentage: 100,
    discountStartDate: '2026-12-25',
    discountEndDate: '2026-12-28',
  };
  const make = (licenses: unknown[], asideHtml: string, extraBody = '') => {
    const data = {
      '/i/users/me': { isAnonymous: false },
      ['/i/listings/' + uuid]: { uid: uuid, licenses },
    };
    return page(
      url,
      `<script id="js-json-data-prefetched-data" type="application/json">${JSON.stringify(data)}</script><main>${asideHtml}</main>${extraBody}`,
    );
  };
  const cases = [
    make([{ priceTier: tier }, { priceTier: tier }], '<aside>Free <button>Add to library</button></aside>'),
    make([{ priceTier: tier }], '<aside>Free <select><option>Personal</option></select><button>Add to library</button></aside>'),
    make([{ priceTier: tier }], '<aside>Free Choose a license <button>Add to library</button></aside>'),
    make([{ priceTier: tier }], '<aside>Royalty-Free $49.99 <button>Add to library</button></aside>'),
    make([{ priceTier: tier }], '<aside>Free <div role="checkbox" aria-checked="false">Agree</div><button>Add to library</button></aside>'),
    make([{ priceTier: tier }], '<aside>Free <button>Add to library</button></aside>', '<iframe src="https://challenges.cloudflare.com/cdn-cgi/challenge"></iframe>'),
  ];
  for (const doc of cases) {
    const click = vi.fn();
    doc.querySelector('button')!.onclick = click;
    expect((await claimFab(fabCtx, doc)).kind).toBe('needs-user');
    expect(click).not.toHaveBeenCalled();
  }
  const badJson = page(url, '<nav><a href="/logout">Logout</a></nav><script id="js-json-data-prefetched-data" type="application/json">{bad</script><main><aside>Free <button>Add to library</button></aside></main>');
  expect((await claimFab(fabCtx, badJson)).kind).toBe('store-changed');

  // A frozen clock with unknown login must terminate cleanly after bounded hydration waits.
  const unknownDoc = page(url, '<main><aside>Free <button>Add to library</button></aside></main>');
  const frozenSleep = vi.fn(async () => {});
  expect((await claimFab({ ...fabCtx, sleep: frozenSleep }, unknownDoc)).kind).toBe('needs-user');
  expect(frozenSleep).toHaveBeenCalledTimes(16);

  const infPrice = make([{ priceTier: { ...tier, price: 'Infinity' } }], '<aside>Free <button>Add to library</button></aside>');
  expect((await claimFab(fabCtx, infPrice)).kind).toBe('priced');

  // Hydration wait lets delayed purchase panel render before claiming.
  const start = ctx.now();
  let elapsed = start;
  const hydrating = page(url, `<script id="js-json-data-prefetched-data" type="application/json">${JSON.stringify({ '/i/users/me': { isAnonymous: false }, ['/i/listings/' + uuid]: { uid: uuid, licenses: [{ priceTier: tier }] } })}</script><main></main>`);
  const waitCtx = {
    ...fabCtx,
    now: () => elapsed,
    sleep: async (ms: number) => {
      elapsed += ms;
      if (elapsed - start === 1000) {
        hydrating.querySelector('main')!.innerHTML = '<aside>Free <button>Add to library</button></aside>';
        hydrating.querySelector('button')!.onclick = () => { hydrating.querySelector('button')!.textContent = 'In my library'; };
      }
    },
  };
  expect((await claimFab(waitCtx, hydrating)).kind).toBe('claimed');

  // Ownership prefers listing-purchase over unrelated earlier aside and checks visibility: collapse / challenge.
  const ownedDoc = page(url, '<main><aside><a href="/listings/other">View in My Library</a></aside><div data-testid="listing-purchase"><button>Add to library</button></div></main>');
  expect(fabOwned(uuid, ownedDoc)).toBe(false);
  const collapsed = page(url, '<main><div data-testid="listing-purchase"><button style="visibility:collapse">View in My Library</button></div></main>');
  expect(fabOwned(uuid, collapsed)).toBe(false);
  const hiddenDialog = make([{ priceTier: tier }], '<aside>Free <button>Add to library</button></aside>', '<div role="dialog" hidden></div>');
  hiddenDialog.querySelector('button')!.onclick = () => { hiddenDialog.querySelector('button')!.textContent = 'In my library'; };
  expect((await claimFab(fabCtx, hiddenDialog)).kind).toBe('claimed');

  // fabLogin enforces origin, computed visibility, and Sign-in before aria-haspopup.
  const otherOrigin = page('https://other.example/listings/' + uuid, '<nav><a href="/logout">Logout</a></nav>');
  expect(fabLogin(otherOrigin)).toBeNull();
  const signInMenu = page(url, '<nav><button class="fabkit-Avatar--interactive" aria-haspopup="menu" aria-label="Sign in"></button></nav>');
  expect(fabLogin(signInMenu)).toBe(false);
  const hiddenLogout = page(url, '<nav><a href="/logout" style="display:none">Logout</a></nav>');
  expect(fabLogin(hiddenLogout)).toBeNull();

  // syncFabOwnership matches query/trailing-slash URLs and ignores incognito tabs.
  const { browser } = await import('wxt/browser');
  const query = vi.spyOn(browser.tabs, 'query').mockResolvedValue([
    { id: 1, status: 'complete', incognito: true, url: url + '/' },
    { id: 2, status: 'complete', url: url + '/?ref=test' },
  ] as any);
  const probe = vi.spyOn(browser.scripting, 'executeScript').mockResolvedValue([{ frameId: 0, result: true }] as any);
  try {
    const item = { ...fabCtx.game, extra: { fabVerified: true } as Record<string, string | number | boolean | null> };
    await syncFabOwnership({ current: [item], upcoming: [], loginState: null });
    expect(probe).toHaveBeenCalledTimes(1);
    expect(probe).toHaveBeenCalledWith(expect.objectContaining({ target: { tabId: 2, frameIds: [0] } }));
    expect(item.extra.owned).toBe(true);
  } finally {
    query.mockRestore();
    probe.mockRestore();
  }
});
