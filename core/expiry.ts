import { browser } from 'wxt/browser';
import { buildGamesFeed, gameKey } from './gameView';
import { hasNotificationPermission } from './notify';
import { getState, type StorageSchema } from './storage';

export const EXPIRY_ALARM = 'lootclaimer-expiring';
const lead = 6 * 3600000;
export function expiryPlan(state: StorageSchema, now: number, seen: string[]) {
  const skip = new Set(seen);
  const hidden = new Set(state.settings.hiddenGames);
  const offers = buildGamesFeed(state, now)
    .flatMap((feed) => (state.enabled[feed.platform] ? feed.current : []))
    .filter(
      (v) => {
        const started = !v.game.startDate || (Number.isFinite(Date.parse(v.game.startDate)) && Date.parse(v.game.startDate) <= now);
        return (
          (v.state === 'claimable' ||
            (v.state === 'inactive' &&
              started &&
              (v.game.platform === 'fanatical' || v.game.platform === 'ubisoft'))) &&
          v.endAt != null &&
          v.endAt > now &&
          !hidden.has(gameKey(v.game))
        );
      },
    )
    .map((v) => ({ id: gameKey(v.game) + '@' + v.endAt, title: v.game.title, when: v.endAt! - lead }))
    .filter((v) => !skip.has(v.id))
    .sort((a, b) => a.when - b.when);
  return { due: offers.filter((v) => v.when <= now), next: offers.find((v) => v.when > now)?.when };
}

let pending = Promise.resolve();
export function syncExpiry() {
  pending = pending
    .catch(() => {})
    .then(async () => {
      const state = await getState();
      if (
        !state.settings.notifyNewGames ||
        !state.settings.expiryReminder ||
        !(await hasNotificationPermission())
      ) {
        await browser.alarms.clear(EXPIRY_ALARM);
        return;
      }
      const { expirySeen } = await browser.storage.local.get('expirySeen');
      const seen: string[] = Array.isArray(expirySeen) ? expirySeen : [];
      const { due, next } = expiryPlan(state, Date.now(), seen);
      if (next) await browser.alarms.create(EXPIRY_ALARM, { when: next });
      else await browser.alarms.clear(EXPIRY_ALARM);
      if (!due.length) return;
      await browser.notifications.create(EXPIRY_ALARM, {
        type: 'basic',
        iconUrl: browser.runtime.getURL('/icon/128.png'),
        title: 'Free offers ending within six hours',
        message:
          due
            .slice(0, 4)
            .map((v) => v.title)
            .join(', ') + (due.length > 4 ? ` (+${due.length - 4} more)` : ''),
      });
      await browser.storage.local.set({ expirySeen: [...new Set([...seen, ...due.map((v) => v.id)])].slice(-500) });
    });
  return pending;
}
