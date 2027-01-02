// Shared sample state for popup screenshots and UI checks. Sample data only.
export function sampleState(now = Date.now()) {
  const inHours = (h) => new Date(now + h * 3_600_000).toISOString();
  return {
    schemaVersion: 2,
    settings: {
      autoClaim: true,
      frequency: '6h',
      claimHour: 10,
      listOnly: false,
      notifyNewGames: false,
      skipMature: false,
      steamReviewThreshold: null,
      extras: {
        epicMobile: false,
        epicSales: false,
        indiegalaWheel: false,
        primeTargets: { gog: true, microsoft: true, legacyGames: true, epic: true, amazon: true },
      },
    },
    enabled: { epic: true, steam: true, gog: true, primegaming: true, itch: true },
    games: {
      epic: {
        current: [
          { platform: 'epic', key: 'sample-epic-1', title: 'Sample Giveaway One', url: 'https://store.epicgames.com/en-US/p/sample-one', endDate: inHours(52), imageUrl: '' },
          { platform: 'epic', key: 'sample-epic-2', title: 'Sample Giveaway Two', url: 'https://store.epicgames.com/en-US/p/sample-two', endDate: inHours(120), imageUrl: '' },
        ],
        upcoming: [],
        fetchedAt: now - 120_000,
      },
      steam: {
        current: [
          { platform: 'steam', key: 'sample-steam-1', title: 'Sample Free Weekend Game', url: 'https://store.steampowered.com/app/1/', endDate: inHours(30), traits: { reviewScore: 86 } },
        ],
        upcoming: [],
        fetchedAt: now - 120_000,
      },
      gog: {
        current: [{ platform: 'gog', key: 'sample-gog-1', title: 'Sample GOG Giveaway', url: 'https://www.gog.com/game/sample', endDate: inHours(75) }],
        upcoming: [],
        fetchedAt: now - 120_000,
      },
      primegaming: { current: [], upcoming: [], fetchedAt: now - 120_000 },
      itch: { current: [], upcoming: [], fetchedAt: now - 120_000 },
    },
    claimed: { epic: { 'sample-epic-1': now - 3_600_000 } },
    library: [
      {
        platform: 'epic',
        key: 'sample-epic-1',
        title: 'Sample Giveaway One',
        url: 'https://store.epicgames.com/en-US/p/sample-one',
        claimedAt: now - 3_600_000,
      },
      {
        platform: 'steam',
        key: 'sample-steam-1',
        title: 'Sample Free Weekend Game',
        url: 'https://store.steampowered.com/app/1/',
        claimedAt: now - 26 * 3_600_000,
      },
    ],
    loginState: { epic: true, steam: true, gog: true, primegaming: false, itch: null },
    health: {
      epic: { status: 'ok', message: 'Last check worked.', at: now - 120_000 },
      steam: { status: 'ok', message: 'Last check worked.', at: now - 120_000 },
      gog: { status: 'ok', message: 'Last check worked.', at: now - 120_000 },
      primegaming: { status: 'auth', message: 'You are signed out.', at: now - 120_000 },
    },
    lastCheckAt: now - 120_000,
    lastCheckResults: {
      epic: { status: 'ok', free: 2, at: now - 120_000 },
      steam: { status: 'ok', free: 1, at: now - 120_000 },
      gog: { status: 'ok', free: 1, at: now - 120_000 },
      indiegala: { status: 'none', free: 0, at: now - 120_000 },
      primegaming: { status: 'signed-out', free: 0, at: now - 120_000 },
      itch: { status: 'none', free: 0, at: now - 120_000 },
    },
    lastCheckSummary: 'Found 4 free games. 1 needs you to sign in to Prime Gaming.',
    lastRun: { at: now - 120_000, ok: 4, failed: 1, claimed: 1, message: 'Found 4 free games. 1 needs you to sign in to Prime Gaming.' },
    totalClaimed: 3,
    activityLog: [
      { at: now - 120_000, level: 'info', platform: 'epic', message: 'Sample Giveaway One: already in library' },
      { at: now - 180_000, level: 'info', platform: 'steam', message: 'Sample Free Weekend Game: claim started' },
      { at: now - 240_000, level: 'warn', platform: 'primegaming', message: 'You are signed out. Use the Log in link in Settings.' },
    ],
    welcomeDismissed: true,
    installedVersion: '1.1.1',
  };
}
