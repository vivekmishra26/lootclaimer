export type Channel = 'PC' | 'Android' | 'iOS';

export function browseUrl(channel: Channel) {
  // The spelling of tierDiscouted is part of the store's public filter URL.
  const url = new URL(
    'https://store.epicgames.com/browse?lang=en-US&sortBy=currentPrice&sortDir=ASC&priceTier=tierDiscouted&category=Game&count=40',
  );
  if (channel !== 'PC') url.searchParams.set('tag', channel);
  return url.href;
}

export function matchesBrowseUrl(raw: string, channel: Channel) {
  try {
    const url = new URL(raw);
    const expected = new URL(browseUrl(channel));
    url.searchParams.sort();
    expected.searchParams.sort();
    return url.href === expected.href;
  } catch {
    return false;
  }
}
