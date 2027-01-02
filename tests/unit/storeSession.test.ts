import { afterEach, expect, it, vi } from 'vitest';
import { Window } from 'happy-dom';
import { storeSession } from '@/core/storeSession';
import { readItchLoginState, readItchLoginStateHtml } from '@/adapters/itch/list';
import { isItchSignedOut } from '@/adapters/itch/claim.content';
import { readPrimeLoginState } from '@/adapters/primegaming/claim.content';

function docAt(url: string, html: string): Document {
  const doc = new Window({ url }).document as unknown as Document;
  doc.body.innerHTML = html;
  return doc;
}

afterEach(() => { vi.unstubAllGlobals(); document.body.innerHTML = ''; });

it.each([
  ['gog', { isLoggedIn: false }, false],
  ['gog', { isLoggedIn: true }, true],
  ['gog', { isLoggedIn: 'true' }, null],
  ['fab', { isAnonymous: false }, true],
  ['fab', { isAnonymous: true }, false],
  ['fab', { detail: 'challenge' }, null],
] as const)('reads only explicit %s account evidence %j', async (store, data, expected) => {
  const request = vi.fn(async () => Response.json(data));
  vi.stubGlobal('fetch', request);
  expect(await storeSession(store, false)).toBe(expected);
  expect(request).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({
    credentials: 'include', cache: 'no-store', redirect: 'error',
  }));
});

it('avoids account requests from other origins', async () => {
  const request = vi.fn();
  vi.stubGlobal('fetch', request);
  expect(await storeSession('gog')).toBeNull();
  expect(request).not.toHaveBeenCalled();
});

it('keeps a login link in unrelated itch text from overriding the account menu', () => {
  const html = '<div class="user_panel_widget"><a href="/dashboard">Dashboard</a></div><a href="/login">Log in</a>';
  const doc = docAt('https://itch.io/games/free', html);
  expect(readItchLoginState(doc)).toBe(true);
  expect(readItchLoginStateHtml(html)).toBe(true);
  expect(isItchSignedOut(doc)).toBe(false);
  expect(readItchLoginState(docAt('https://creator.itch.io/game', html))).toBeNull();
});

it('never treats a generic Amazon account link as sign-in confirmation', () => {
  const doc = docAt('https://luna.amazon.com/claims/home', '<a id="nav-link-accountList">Account</a>');
  expect(readPrimeLoginState(doc)).toBeNull();
});

it('reads Luna account controls and ignores hidden sign-in prompts', () => {
  expect(readPrimeLoginState(docAt('https://luna.amazon.com/claims/home', '<button class="tw-interactive tw-button">Sign in</button>'))).toBe(false);
  expect(readPrimeLoginState(docAt('https://gaming.amazon.com/', '<button class="tw-interactive tw-button">Sign in</button>'))).toBeNull();
  expect(readPrimeLoginState(docAt('https://luna.amazon.com/claims/home', '<div hidden><button>Sign in</button></div><button>Manage profiles</button>'))).toBe(true);
});

it('distinguishes a rejected Fab session from a challenge page', async () => {
  vi.stubGlobal('fetch', async () => Response.json({ detail: 'Authentication credentials were not provided.' }, { status: 401 }));
  expect(await storeSession('fab', false)).toBe(false);
  vi.stubGlobal('fetch', async () => new Response('Challenge', { status: 403 }));
  expect(await storeSession('fab', false)).toBeNull();
});

it('recognizes Luna’s collapsed account menu even when Try Prime is shown', () => {
  const doc = docAt('https://luna.amazon.com/claims/home', `<button data-a-target="try-prime-button">Try Prime</button>
    <div class="amazon-dropdown user-dropdown">
      <button data-a-target="amazon-dropdown-header-interactable">
        <div data-a-target="amazon-dropdown-header-message"><figure aria-label="NavProfile"></figure></div>
      </button>
      <div class="tw-hide"><div data-a-target="amazon-user-dropdown">
        <button data-a-target="user-dropdown__sign-out">Sign out</button>
      </div></div>
    </div>`);
  expect(readPrimeLoginState(doc)).toBe(true);
  const menu = doc.querySelector<HTMLElement>('.user-dropdown')!;
  menu.hidden = true;
  expect(readPrimeLoginState(doc)).toBeNull();
  menu.hidden = false;
  const signIn = doc.createElement('button');
  signIn.textContent = 'Sign in';
  doc.body.append(signIn);
  expect(readPrimeLoginState(doc)).toBe(false);
  signIn.remove();
  menu.querySelector('.tw-hide')!.remove();
  expect(readPrimeLoginState(doc)).toBeNull();
});

it('FU-09: giveawaySession enforces opacity/collapse/dialog, Fanatical conflicts, and visible Ubisoft Connect iframe', async () => {
  const { Window } = await import('happy-dom');
  const { giveawaySession } = await import('@/core/giveawaySession');

  const fanWin = new Window({ url: 'https://www.fanatical.com/en/' });
  const fanDoc = fanWin.document as unknown as Document;
  fanDoc.body.innerHTML =
    '<div class="dropdown" style="opacity:0"><a class="nav-account-dropdown">Account</a><div><a href="/orders">Orders</a><button class="dropdown-item">Sign out</button></div></div>' +
    '<header><button>Sign in</button></header>';
  expect(giveawaySession(fanDoc)).toBe(false);

  // Conflicting visible signed-in and signed-out signals return null.
  (fanDoc.querySelector('.dropdown') as HTMLElement).style.opacity = '1';
  expect(giveawaySession(fanDoc)).toBeNull();

  // Closed dialog hides sign-in control.
  fanDoc.body.innerHTML = '<dialog><header><button>Sign in</button></header></dialog>';
  expect(giveawaySession(fanDoc)).toBeNull();

  const ubiWin = new Window({ url: 'https://store.ubisoft.com/us/free-games', settings: { disableIframePageLoading: true } });
  const ubiDoc = ubiWin.document as unknown as Document;
  ubiDoc.body.innerHTML =
    '<div class="c-overlaywidget"><div class="with-avatar logged-in">' +
    '<iframe src="https://ads.example/frame"></iframe>' +
    '<iframe src="https://connect.ubisoft.com/widget" style="visibility:collapse"></iframe>' +
    '</div></div>';
  expect(giveawaySession(ubiDoc)).toBeNull();

  (ubiDoc.querySelectorAll('iframe')[1] as HTMLElement).style.visibility = 'visible';
  expect(giveawaySession(ubiDoc)).toBe(true);
});
