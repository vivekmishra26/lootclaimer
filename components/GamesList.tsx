import { t } from '@/core/i18n';
import { useMemo, useState } from 'react';
import { buildGamesFeed, gameKey, PLATFORM_LABELS, storesWithGames } from '@/core/gameView';
import { isListStale } from '@/core/runner';
import type { StorageSchema } from '@/core/storage';
import type { FreeGame, PlatformId } from '@/core/types';
import { GameCard } from './GameCard.tsx';
import { Icon } from './Icon.tsx';

interface GamesListProps {
  state: StorageSchema;
  listOnly: boolean;
  now?: number;
  showCovers?: boolean;
  filter?: PlatformId | 'all';
  onHiddenChange?: (keys: string[]) => void;
  onFilter?: (next: PlatformId | 'all') => void;
  onOpen: (game: FreeGame) => void;
  onClaim: (game: FreeGame) => void;
  onRetry?: (game: FreeGame, token: string) => void;
  /** Claim several games in one queue run (stable 1 of N progress). */
  onClaimAll?: (games: FreeGame[]) => void;
}

/** Original empty-state illustration: a gift box with a magnifier (no store brands). */
function EmptyArt() {
  return (
    <svg className="empty-art" viewBox="0 0 160 110" role="img" aria-label="Empty gift box with a magnifier">
      <defs>
        <linearGradient id="lc-gift" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--primary)" />
          <stop offset="1" stopColor="var(--primary-2)" />
        </linearGradient>
      </defs>
      <rect x="26" y="48" width="78" height="50" rx="9" fill="url(#lc-gift)" opacity="0.92" />
      <rect x="20" y="38" width="90" height="18" rx="7" fill="var(--primary-2)" />
      <rect x="58" y="38" width="14" height="60" fill="var(--surface)" opacity="0.85" />
      <path
        d="M65 38c-10 0-18-4-18-11 0-6 5-9 10-8 6 1 8 8 8 19zm0 0c10 0 18-4 18-11 0-6-5-9-10-8-6 1-8 8-8 19z"
        fill="var(--gold)"
      />
      <circle cx="118" cy="72" r="20" fill="var(--surface)" stroke="var(--text)" strokeWidth="4" />
      <circle cx="118" cy="72" r="13" fill="var(--accent-soft)" />
      <path d="M132 87l16 16" stroke="var(--text)" strokeWidth="6" strokeLinecap="round" />
      <path
        d="M112 72l4 4 8-9"
        fill="none"
        stroke="var(--primary)"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function timeLabel(at: number, now: number): string {
  const diff = Math.max(0, now - at);
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.floor(hours / 24)} d ago`;
}

export function GamesList({
  state,
  listOnly,
  now = Date.now(),
  showCovers = true,
  filter: filterProp,
  onFilter,
  onHiddenChange,
  onOpen,
  onClaim,
  onRetry,
  onClaimAll,
}: GamesListProps) {
  const [innerFilter, setInnerFilter] = useState<PlatformId | 'all'>('all');
  const filter = filterProp ?? innerFilter;
  const setFilter = onFilter ?? setInnerFilter;
  const feed = useMemo(() => buildGamesFeed(state, now), [state, now]);
  const chips = useMemo(() => storesWithGames(state), [state]);
  const activeFilter = filter;
  const visible = feed.filter((f) => activeFilter === 'all' || f.platform === activeFilter);
  const [scope, setScope] = useState('all');
  const [search, setSearch] = useState('');
  const hidden = new Set(state.settings.hiddenGames ?? []);
  const toggle = (game: FreeGame) => {
    const id = gameKey(game);
    if (!hidden.delete(id)) hidden.add(id);
    onHiddenChange?.([...hidden].slice(-500));
  };
  const matches = ({ game }: { game: FreeGame }) =>
    hidden.has(gameKey(game)) === (scope === 'hidden') &&
    game.title.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase());
  const matched = visible.flatMap((f) => f.current).filter(matches);
  const current = ['upcoming', 'review'].includes(scope)
    ? []
    : matched.filter((v) => v.state !== 'review' && (scope !== 'claimable' || v.state === 'claimable'));
  const review = ['upcoming', 'claimable', 'current'].includes(scope)
    ? []
    : matched.filter((v) => v.state === 'review');
  const upcoming = ['current', 'claimable', 'review'].includes(scope)
    ? []
    : visible.flatMap((f) => f.upcoming).filter(matches);
  const hiddenCount = visible
    .flatMap((f) => [...f.current, ...f.upcoming])
    .filter((v) => hidden.has(gameKey(v.game))).length;

  const anyFeed = feed.length > 0;
  const staleStores = Object.entries(state.games)
    .filter(([, entry]) => entry && isListStale(entry.fetchedAt, now))
    .map(([platform]) => PLATFORM_LABELS[platform as PlatformId]);
  const claimable = scope === 'hidden' ? [] : current.filter((v) => v.state === 'claimable');

  if (activeFilter !== 'all' && !visible.length) {
    return (
      <section className="empty" aria-label="Free games">
        <p className="empty-title">No games listed for {PLATFORM_LABELS[activeFilter]}</p>
        <p className="empty-text">Check the store status above for access or sign-in issues.</p>
        <button className="btn btn-small" onClick={() => setFilter('all')}>
          Show all stores
        </button>
      </section>
    );
  }
  if (!anyFeed) {
    const checked = state.lastCheckAt != null;
    const incomplete = Object.values(state.lastCheckResults ?? {}).some(
      (r) => r && !['none', 'ok'].includes(r.status),
    );
    return (
      <section className="empty" aria-label="Free games">
        <EmptyArt />
        <p className="empty-title">
          {state.runState.running
            ? 'Checking stores…'
            : incomplete
              ? 'Some stores need attention'
              : checked
                ? 'No free games right now'
                : 'No games listed yet'}
        </p>
        <p className="empty-text">
          {state.runState.running
            ? 'Results will appear as checks finish.'
            : incomplete
              ? 'Check access and sign-in above, then try again.'
              : checked
                ? 'Nothing free was found. Check again later, or look at the store status above for details.'
                : 'Press Check now. LootClaimer scans every store and lists free games here.'}
        </p>
        {checked && state.lastCheckResults ? (
          <p className="empty-text">
            Checked {timeLabel(state.lastCheckAt!, now)}: {Object.keys(state.lastCheckResults).length} stores
            checked.
          </p>
        ) : null}
      </section>
    );
  }

  return (
    <section className="games" aria-label="Free games">
      {staleStores.length > 0 && !state.runState.running ? (
        <div className="banner banner-warn" role="status">
          <Icon name="clock" size={14} />
          <span>List older than 24 hours for {staleStores.join(', ')}. Press Check now to refresh.</span>
        </div>
      ) : null}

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

      <div className="offer-tools">
        <input
          type="search"
          placeholder={t('searchGames', 'Search games')}
          aria-label={t('searchGames', 'Search games')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select aria-label="Show offers" value={scope} onChange={(e) => setScope(e.target.value)}>
          <option value="all">{t('allOffers', 'All offers')}</option>
          <option value="current">{t('freeNow', 'Free now')}</option>
          <option value="upcoming">{t('comingNext', 'Coming next')}</option>
          <option value="claimable">Claimable</option>
          <option value="review">Needs review</option>
          <option value="hidden">Hidden ({hiddenCount})</option>
        </select>
      </div>
      {hiddenCount > 0 && (
        <p className="hint">
          {hiddenCount} hidden. Hiding keeps automatic claims on for eligible offers.{' '}
          <button
            type="button"
            className="link-btn"
            onClick={() => {
              setScope(scope === 'hidden' ? 'all' : 'hidden');
              setSearch('');
            }}
          >
            {scope === 'hidden' ? 'Back to offers' : 'View hidden'}
          </button>
        </p>
      )}
      {!current.length && !review.length && !upcoming.length && !state.runState.running && (
        <p className="hint" role="status">
          No matching offers.{' '}
          <button
            className="link-btn"
            onClick={() => {
              setScope('all');
              setSearch('');
              setFilter('all');
            }}
          >
            Clear filters
          </button>
        </p>
      )}
      {!listOnly && claimable.length > 0 && !state.runState.running && !state.claimState?.active ? (
        <div className="banner banner-info">
          <span>
            {claimable.length} game{claimable.length === 1 ? '' : 's'} can be claimed now.
          </span>
          <button
            type="button"
            className="btn btn-small btn-primary"
            onClick={() => {
              const games = claimable.map((view) => view.game);
              if (onClaimAll) onClaimAll(games);
              else games.forEach((g) => onClaim(g));
            }}
          >
            {t('claimAll', 'Claim all')}
          </button>
        </div>
      ) : null}

      {state.runState.running ? (
        <div className="cards" aria-hidden="true">
          <div className="skeleton" />
          <div className="skeleton" />
        </div>
      ) : null}

      {[
        { id: 'current', name: t('freeNow', 'Free now'), views: current },
        { id: 'review', name: 'Needs review', views: review },
        { id: 'upcoming', name: t('comingNext', 'Coming next'), views: upcoming },
      ].map(({ id, name, views }) => views.length > 0 && (
        <div className="section" key={id}>
          <h2 className="section-title">{name} ({views.length})</h2>
          <div className="cards">
            {views.map((view) => (
              <GameCard
                key={gameKey(view.game)}
                view={view}
                onHide={onHiddenChange ? toggle : undefined}
                hidden={scope === 'hidden'}
                listOnly={listOnly}
                now={now}
                showCovers={showCovers}
                onOpen={onOpen}
                onClaim={onClaim}
                onRetry={state.claimState?.active || state.runState.running ? undefined : onRetry}
              />
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}
