import { Window } from 'happy-dom';
import { expect, it, vi } from 'vitest';
import { claimIndieGalaPage } from '@/adapters/indiegala/claim.content';
import { claimPrimePage, findClaimButton, findDialogCode, findOfferCard } from '@/adapters/primegaming/claim.content';
import { findItchClaimButton, isItchOwned } from '@/adapters/itch/claim.content';
import { isSteamOwned, findFreeSteamOffer } from '@/adapters/steam/freeLicense';
import { offerUnavailable } from '@/core/gameView';
import type { ContentCtx, FreeGame } from '@/core/types';

function page(html: string, url = 'https://luna.amazon.com/claims/home') {
  const doc = new Window({ url }).document as unknown as Document;
  doc.body.innerHTML = html;
  return doc;
}
function context(game: FreeGame): ContentCtx {
  let now = 0;
  return { game, now: () => now, sleep: async ms => { now += ms; }, bringToFront: async () => {} };
}

it.each(['primegaming','itch','gog','fab','fanatical','ubisoft'] as const)('keeps legacy %s offers with no eligibility data out of Claim All', platform => {
  expect(offerUnavailable({ platform, key: '1', title: 'One', url: 'https://example.org' }, Date.now())).toBeTruthy();
});

it('requires a unique exact Luna title and a single visible claim action', () => {
  const card = '<section><h2>One</h2><button>Claim</button></section>';
  expect(findOfferCard(page(card + card), 'One')).toBeNull();
  expect(findOfferCard(page(card.replace('One','One Deluxe')), 'One')).toBeNull();
  const doc = page(card + '<div hidden role="dialog">ABCD-1234</div>');
  const found = findOfferCard(doc, 'One')!;
  expect(findDialogCode(doc)).toBeNull();
  expect(findClaimButton(found)).toBe(doc.querySelector('button'));
  found.append(doc.querySelector('button')!.cloneNode(true));
  expect(findClaimButton(found)).toBeNull();
});

it('never replays a Luna click after a card disappears', async () => {
  const doc = page('<section><h2>One</h2><button>Claim</button></section>');
  const click = vi.fn(() => doc.querySelector('section')!.remove());
  doc.querySelector('button')!.addEventListener('click', click);
  const ctx = context({ platform: 'primegaming', key: 'one', title: 'One', url: doc.URL,
    extra: { canClaim: true, unknownEligibility: false, claimedInLuna: false } });
  expect(await claimPrimePage(ctx, doc)).toEqual({kind:'unconfirmed'});
  expect(click).toHaveBeenCalledTimes(1);
});

it('rejects hidden ownership and unrelated itch.io links', () => {
  const doc = page('<div hidden class="game_purchase_status"><span class="owned">Owned</span></div>' +
    '<div class="formatted_description"><p>You own this game</p></div><p hidden>You own this game</p>' +
    '<a class="button" href="https://example.org/">Claim</a><a class="button" href="http://[">Claim</a>', 'https://creator.itch.io/game');
  doc.body.insertAdjacentHTML('beforeend', '<div class="formatted_description"><button>Claim</button></div>' +
    '<a class="button" href="/other">Claim</a><div class="game_purchase_status"><span hidden>Already in your Steam library</span></div>' +
    '<div class="game_area_purchase_game"><div class="discount_pct" hidden>-100%</div><a href="javascript:addToCart(111)">Add</a></div>');
  expect(findFreeSteamOffer(doc)).toBeNull();
  expect(isSteamOwned(doc)).toBe(false);
  expect(isItchOwned(doc)).toBe(false);
  expect(findItchClaimButton(doc)).toBeNull();
});

it('requires a matching IndieGala product and session, then treats a lost response as uncertain', async () => {
  const doc = page('', 'https://freebies.indiegala.com/one');
  const ctx = context({ platform: 'indiegala', key: 'one', title: 'One', url: doc.URL,
    extra: { slug: 'one', productId: '12345678-aaaa-bbbb-cccc-123456789012' } });
  const post = vi.fn().mockRejectedValue(new Error('offline'));
  expect(await claimIndieGalaPage(ctx, doc, post)).toMatchObject({kind:'needs-user'});
  doc.body.innerHTML = '<div class="header-top-user logged"></div>';
  expect(await claimIndieGalaPage(ctx, doc, post, doc.URL+'two')).toMatchObject({kind:'store-changed'});
  expect(await claimIndieGalaPage(ctx, doc, post)).toMatchObject({kind:'needs-user'});
  expect(post).not.toHaveBeenCalled();
  doc.body.insertAdjacentHTML('beforeend', '<input name="csrfmiddlewaretoken" value="fixture">');
  expect(await claimIndieGalaPage(ctx, doc, post)).toEqual({kind:'unconfirmed'});
  expect(post).toHaveBeenCalledTimes(1);
  expect(post.mock.calls[0]?.[1]).toMatchObject({ method: 'POST', redirect: 'error' });
});
