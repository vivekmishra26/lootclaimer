import type { GameView } from '@/core/gameView';
import { PLATFORM_LABELS, formatEndDate } from '@/core/gameView';
import type { FreeGame } from '@/core/types';
import { Icon } from './Icon.tsx';

interface GameCardProps {
  view: GameView;
  listOnly: boolean;
  now: number;
  onOpen: (game: FreeGame) => void;
  onClaim: (game: FreeGame) => void;
}

export function GameCard({ view, listOnly, now, onOpen, onClaim }: GameCardProps) {
  const { game, state, reason, endAt } = view;
  const endText = formatEndDate(endAt, now);
  const store = PLATFORM_LABELS[game.platform];

  return (
    <article className={`card card-${state}`} data-state={state}>
      <button
        type="button"
        className="card-image"
        onClick={() => onOpen(game)}
        aria-label={`Open ${game.title}`}
      >
        {game.imageUrl ? (
          <img src={game.imageUrl} alt="" loading="lazy" />
        ) : (
          <span className="card-image-fallback" aria-hidden="true">
            <Icon name="gift" size={20} />
          </span>
        )}
      </button>
      <div className="card-body">
        <h3 className="card-title" translate="no" title={game.title}>
          {game.title}
        </h3>
        <p className="card-meta">
          <span>{store}</span>
          {endText ? <span>{endText}</span> : null}
        </p>
        {state === 'in-library' ? <p className="card-state card-state-owned">In library</p> : null}
        {state === 'unavailable' ? <p className="card-state card-state-unavailable">Not available in your region</p> : null}
        {reason ? <p className="card-state card-state-skipped">{reason}</p> : null}
        {state === 'upcoming' ? <p className="card-state card-state-upcoming">Coming soon</p> : null}
        <div className="card-actions">
          {state === 'upcoming' || state === 'in-library' || state === 'unavailable' || reason ? (
            <button type="button" className="btn btn-small" onClick={() => onOpen(game)}>
              Open
            </button>
          ) : null}
          {state === 'claimable' ? (
            <>
              {listOnly ? (
                <button type="button" className="btn btn-small" onClick={() => onOpen(game)}>
                  Open
                </button>
              ) : null}
              <button type="button" className="btn btn-small btn-primary" onClick={() => onClaim(game)}>
                Claim
              </button>
            </>
          ) : null}
        </div>
      </div>
    </article>
  );
}
