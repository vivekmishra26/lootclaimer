import { t } from '@/core/i18n';
import { useState } from 'react';
import type { GameView } from '@/core/gameView';
import { PLATFORM_LABELS } from '@/core/gameView';
import { safeHttpsImageUrl } from '@/core/storeLinks';
import type { FreeGame } from '@/core/types';
import { Icon } from './Icon.tsx';

interface GameCardProps {
  view: GameView;
  listOnly: boolean;
  onHide?: (game: FreeGame) => void;
  hidden?: boolean;
  now: number;
  showCovers?: boolean;
  onOpen: (game: FreeGame) => void;
  onClaim: (game: FreeGame) => void;
  onRetry?: (game: FreeGame, token: string) => void;
}

/** Short countdown such as "Ends in 2d 4h". */
export function countdownLabel(endAt: number | null, now: number): string {
  if (endAt == null) return '';
  const diff = endAt - now;
  if (diff <= 0) return 'Ended';
  const days = Math.floor(diff / 86_400_000);
  const hours = Math.floor((diff % 86_400_000) / 3_600_000);
  const minutes = Math.floor((diff % 3_600_000) / 60_000);
  if (days > 0) return `Ends in ${days}d ${hours}h`;
  if (hours > 0) return `Ends in ${hours}h ${minutes}m`;
  return `Ends in ${minutes}m`;
}

export function GameCard({
  view,
  listOnly,
  now,
  showCovers = true,
  onOpen,
  onClaim,
  onRetry,
  onHide,
  hidden,
}: GameCardProps) {
  const { game, state, reason, endAt, review } = view;
  const [confirmToken, setConfirmToken] = useState<string | null>(null);
  const confirming = Boolean(review && onRetry && review.token === confirmToken);
  const endText = countdownLabel(endAt, now);
  const store = PLATFORM_LABELS[game.platform];
  const [imageFailed, setImageFailed] = useState(false);
  const initial = (game.title.trim()[0] ?? '?').toUpperCase();
  const coverUrl = safeHttpsImageUrl(game.imageUrl);
  const showImage = showCovers && Boolean(coverUrl) && !imageFailed;

  return (
    <article className={`card card-${state}`} data-state={state}>
      <div className="card-cover" aria-hidden="true">
        {showImage ? (
          <img
            src={coverUrl}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
            decoding="async"
            onError={() => setImageFailed(true)}
          />
        ) : (
          <span className="card-fallback">{initial}</span>
        )}
      </div>
      <div className="card-body">
        <h3 className="card-title" translate="no" title={game.title}>
          <button type="button" className="link-btn card-title-btn" onClick={() => onOpen(game)}>
            {game.title}
          </button>
        </h3>
        <p className="card-meta">
          <span className="store-label">{store}</span>
          {game.extra?.channel && <span>{game.extra.channel}</span>}
          {endText ? <span className="countdown">{endText}</span> : null}
        </p>
        {state === 'in-library' ? (
          <p className="card-state card-state-owned">
            {game.platform === 'primegaming' && game.extra?.externalStore
              ? 'Already claimed on Prime · Check redemption'
              : 'Already claimed · In library'}
          </p>
        ) : null}
        {state === 'unavailable' ? (
          <p className="card-state card-state-unavailable">Not available in your region</p>
        ) : null}
        {reason ? <p className="card-state card-state-skipped">{reason}</p> : null}
        {confirming && (
          <p className="card-state" role="status">Only retry if it’s free and you don’t own it.</p>
        )}
        {state === 'upcoming' ? <p className="card-state card-state-upcoming">Coming soon</p> : null}
      </div>
      <div className="card-actions">
        {!hidden && review && onRetry && (
          <>
            <button
              className="btn btn-small"
              type="button"
              aria-label={confirming ? `Confirm retry for ${game.title}` : `Retry ${game.title}`}
              onClick={() => {
                if (!confirming) return setConfirmToken(review.token);
                setConfirmToken(null);
                onRetry(game, review.token);
              }}
            >
              {confirming ? 'Retry claim' : t('retry', 'Retry')}
            </button>
            {confirming && (
              <button type="button" className="link-btn" onClick={() => setConfirmToken(null)}>
                {t('cancel', 'Cancel')}
              </button>
            )}
          </>
        )}
        {!hidden && state === 'claimable' ? (
          <button type="button" className="btn btn-small btn-primary" onClick={() => onClaim(game)}>
            {t('claim', 'Claim')}
          </button>
        ) : null}
        <button
          type="button"
          className="btn btn-small btn-ghost"
          onClick={() => onOpen(game)}
          aria-label={`${t('openOffer', 'Open')} ${game.title}`}
        >
          {t('openOffer', 'Open')}
        </button>
        {onHide && (
          <button
            className="link-btn offer-hide"
            type="button"
            aria-label={`${hidden ? t('restoreOffer', 'Restore') : t('hideOffer', 'Hide')} ${game.title}`}
            onClick={() => onHide(game)}
          >
            {hidden ? t('restoreOffer', 'Restore') : t('hideOffer', 'Hide')}
          </button>
        )}
        {listOnly && state === 'claimable' ? <Icon name="external" size={12} /> : null}
      </div>
    </article>
  );
}
