import { useMemo, useState } from 'react';
import { buildGamesFeed, PLATFORM_LABELS, storesWithGames } from '@/core/gameView';
import type { StorageSchema } from '@/core/storage';
import type { FreeGame, PlatformId } from '@/core/types';
import { GameCard } from './GameCard.tsx';

interface GamesListProps {
  state: StorageSchema;
  listOnly: boolean;
  now?: number;
  onOpen: (game: FreeGame) => void;
  onClaim: (game: FreeGame) => void;
}

export function GamesList({ state, listOnly, now = Date.now(), onOpen, onClaim }: GamesListProps) {
  const [filter, setFilter] = useState<PlatformId | 'all'>('all');
  const feed = useMemo(() => buildGamesFeed(state, now), [state, now]);
  const chips = useMemo(() => storesWithGames(state), [state]);
  const activeFilter: PlatformId | 'all' = filter !== 'all' && chips.includes(filter) ? filter : 'all';
  const visible = feed.filter((f) => activeFilter === 'all' || f.platform === activeFilter);
  const current = visible.flatMap((f) => f.current);
  const upcoming = visible.flatMap((f) => f.upcoming);

  if (feed.length === 0) {
    return (
      <section className="empty" aria-label="Free games">
        <p className="empty-title">No games listed yet</p>
        <p className="empty-text">
          Turn on a store in Settings and press {listOnly ? 'Check now' : 'Claim now'}. Free games will show here.
        </p>
      </section>
    );
  }

  return (
    <section className="games" aria-label="Free games">
      <div className="chips" role="group" aria-label="Filter by store">
        <button
          type="button"
          className={`chip ${activeFilter === 'all' ? 'chip-active' : ''}`}
          aria-pressed={activeFilter === 'all'}
          onClick={() => setFilter('all')}
        >
          All
        </button>
        {chips.map((p) => (
          <button
            key={p}
            type="button"
            className={`chip ${activeFilter === p ? 'chip-active' : ''}`}
            aria-pressed={activeFilter === p}
            onClick={() => setFilter(p)}
          >
            {PLATFORM_LABELS[p]}
          </button>
        ))}
      </div>

      {current.length > 0 ? (
        <div className="section">
          <h2 className="section-title">Free now</h2>
          <div className="cards">
            {current.map((view) => (
              <GameCard
                key={`${view.game.platform}:${view.game.key}`}
                view={view}
                listOnly={listOnly}
                now={now}
                onOpen={onOpen}
                onClaim={onClaim}
              />
            ))}
          </div>
        </div>
      ) : null}

      {upcoming.length > 0 ? (
        <div className="section">
          <h2 className="section-title">Coming next</h2>
          <div className="cards">
            {upcoming.map((view) => (
              <GameCard
                key={`${view.game.platform}:${view.game.key}`}
                view={view}
                listOnly={listOnly}
                now={now}
                onOpen={onOpen}
                onClaim={onClaim}
              />
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}
