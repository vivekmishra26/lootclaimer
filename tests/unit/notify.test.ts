import { describe, it, expect, beforeEach, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing';
import { addSeenGames, gameId, newGamesMessage, notifyNewGames, seedSeenGames } from '@/core/notify';
import { getValue, setValue } from '@/core/storage';
import { SEEN_GAMES_MAX } from '@/core/constants';
import type { FreeGame } from '@/core/types';

function g(platform: FreeGame['platform'], key: string, title = key): FreeGame {
  return { platform, key, title, url: `https://example.com/${key}` };
}

describe('notifications', () => {
  beforeEach(() => fakeBrowser.reset());

  it('caps the seen record', () => {
    const many = Array.from({ length: SEEN_GAMES_MAX + 20 }, (_, i) => g('steam', `k${i}`));
    const seen = addSeenGames([], many);
    expect(seen).toHaveLength(SEEN_GAMES_MAX);
    expect(seen[0]).toBe('steam:k20');
  });

  it('builds the message text', () => {
    const msg = newGamesMessage([g('steam', 'a', 'Alpha'), g('gog', 'b', 'Beta')]);
    expect(msg.title).toContain('2 new free games');
    expect(msg.message).toBe('Alpha, Beta');
    expect(newGamesMessage([g('steam', 'a', 'Alpha')]).title).toContain('1 new free game');
  });

  it('stays silent when notifications are off, but still records seen games', async () => {
    const createNotification = vi.fn();
    await notifyNewGames([g('steam', 'a', 'Alpha')], {
      notifyEnabled: false,
      hasPermission: async () => true,
      createNotification,
      now: () => 1,
    });
    expect(createNotification).not.toHaveBeenCalled();
    expect(await getValue('seenGames')).toContain('steam:a');
  });

  it('sends one notification when enabled and permitted', async () => {
    const createNotification = vi.fn();
    await notifyNewGames([g('epic', 'p/hades', 'Hades')], {
      notifyEnabled: true,
      hasPermission: async () => true,
      createNotification,
      now: () => 42,
    });
    expect(createNotification).toHaveBeenCalledTimes(1);
    const [id, options] = createNotification.mock.calls[0]!;
    expect(id).toBe('lootclaimer-new-42');
    expect(options.message).toContain('Hades');
    expect(options.title).toContain('1 new free game');
    expect(options.iconUrl).toContain('icon/128.png');
  });

  it('does not notify without the permission', async () => {
    const createNotification = vi.fn();
    await notifyNewGames([g('epic', 'p/x', 'X')], {
      notifyEnabled: true,
      hasPermission: async () => false,
      createNotification,
    });
    expect(createNotification).not.toHaveBeenCalled();
  });

  it('does not throw when the OS rejects the notification', async () => {
    await expect(
      notifyNewGames([g('epic', 'p/x', 'X')], {
        notifyEnabled: true,
        hasPermission: async () => true,
        createNotification: async () => {
          throw new Error('blocked');
        },
      }),
    ).resolves.toBeUndefined();
  });

  it('enabling notifications starts silently by marking current games as seen', async () => {
    await setValue('games', {
      steam: { current: [g('steam', 'a', 'Alpha')], upcoming: [g('gog', 'b', 'Beta')], fetchedAt: 1 },
    });
    await seedSeenGames();
    const seen = await getValue('seenGames');
    expect(seen).toEqual(expect.arrayContaining([gameId(g('steam', 'a')), 'gog:b']));
  });
});
