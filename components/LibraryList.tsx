import { t } from '@/core/i18n';
import { useMemo, useState } from 'react';
import type { LibraryGame } from '@/core/storage';
import { PLATFORM_LABELS } from '@/core/gameView';
import { ownershipLabel } from '@/core/ownership';
import { libraryCSV, libraryMonth, libraryPlatforms, sortLibrary } from '@/core/library';
import { safeHttpsImageUrl } from '@/core/storeLinks';
import type { PlatformId } from '@/core/types';
import { Icon } from './Icon.tsx';

interface LibraryListProps {
  items: LibraryGame[];
  now?: number;
  showCovers?: boolean;
  onOpen: (game: LibraryGame) => void;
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

function Cover({ item, showCovers }: { item: LibraryGame; showCovers: boolean }) {
  const [failed, setFailed] = useState(false);
  const initial = (item.title.trim()[0] ?? '?').toUpperCase();
  const coverUrl = safeHttpsImageUrl(item.imageUrl);
  const showImage = showCovers && Boolean(coverUrl) && !failed;
  return (
    <div className="card-cover" aria-hidden="true">
      {showImage ? (
        <img
          src={coverUrl}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          decoding="async"
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="card-fallback">{initial}</span>
      )}
    </div>
  );
}

/** The Library tab: games that were really claimed, or were already in the store library. */
export function LibraryList({ items, now = Date.now(), showCovers = true, onOpen }: LibraryListProps) {
  const [filter, setFilter] = useState<PlatformId | 'all'>('all');
  const [query, setQuery] = useState('');
  const [order, setOrder] = useState('recent');
  const [month,setMonth]=useState('');
  const [status,setStatus]=useState('');
  const months=useMemo(()=>[...new Map(sortLibrary(items).map(g=>[libraryMonth(g.claimedAt),g.claimedAt])).entries()],[items]);
  const totals=useMemo(()=>items.reduce<Partial<Record<PlatformId,number>>>((a,g)=>{a[g.platform]=(a[g.platform]??0)+1;return a;},{}),[items]);
  const sorted = useMemo(() => sortLibrary(items), [items]);
  const stores = useMemo(() => libraryPlatforms(items), [items]);
  const activeFilter: PlatformId | 'all' = filter !== 'all' && stores.includes(filter) ? filter : 'all';
  const visible = sorted.filter(
    (g) =>
      (!month || libraryMonth(g.claimedAt)===month) &&
      (!status || (status==='external'?g.external:g.ownership===status)) &&
      (activeFilter === 'all' || g.platform === activeFilter) &&
      g.title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  );
  if (order === 'title') visible.sort((a, b) => a.title.localeCompare(b.title));
  if (order === 'oldest') visible.reverse();
  function exportLibrary(csv=false) {
    // Only export the fields shown in Library. Never include store URLs, pending codes or account data.
    const rows = visible.map(({ platform, title, claimedAt, ownership, external }) => ({
      platform,
      title,
      claimedAt,
      ownership,
      external,
    }));
    const href = URL.createObjectURL(new Blob([csv?libraryCSV(visible):JSON.stringify(rows, null, 2)], { type: csv?'text/csv;charset=utf-8':'application/json' }));
    const a = document.createElement('a');
    a.download = csv?'lootclaimer-library.csv':'lootclaimer-library.json';
    a.href = href;
    a.click();
    setTimeout(() => URL.revokeObjectURL(href), 30000);
  }

  if (items.length === 0) {
    return (
      <section className="empty library-empty" aria-label="Library">
        <span className="library-empty-icon" aria-hidden="true">
          <Icon name="library" size={32} />
        </span>
        <p className="empty-title">Your library is empty</p>
        <p className="empty-text">
          Games you claim appear here. Press Claim all on the Games tab, or press Claim on one game.
        </p>
      </section>
    );
  }

  return (
    <section className="library" aria-label="Library">
      <div className="library-head">
        <h2 className="section-title">Claimed games ({items.length})</h2>
        <p className="hint">Games LootClaimer added to your store library, or found already owned.</p>
      </div>
      {stores.length > 1 ? (
        <div className="chips" role="group" aria-label="Filter library by store">
          <button
            type="button"
            className={`chip ${activeFilter === 'all' ? 'chip-active' : ''}`}
            aria-pressed={activeFilter === 'all'}
            onClick={() => setFilter('all')}
          >
            All
          </button>
          {stores.map((p) => (
            <button
              key={p}
              type="button"
              className={`chip ${activeFilter === p ? 'chip-active' : ''}`}
              aria-pressed={activeFilter === p}
              onClick={() => setFilter(p)}
            >
              {PLATFORM_LABELS[p]} ({totals[p]})
            </button>
          ))}
        </div>
      ) : null}
      <div className="offer-tools">
        <input
          type="search"
          aria-label={t('searchLibrary', 'Search library')}
          placeholder={t('searchLibrary', 'Search library')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select value={order} onChange={(e) => setOrder(e.target.value)} aria-label="Sort library">
          <option value="recent">Newest first</option>
          <option value="oldest">Oldest first</option>
          <option value="title">Title A–Z</option>
        </select>
      </div>
      <div className="offer-tools">
        <select aria-label="Recorded month" value={month} onChange={e=>setMonth(e.target.value)}>
          <option value="">All months</option>
          {months.map(([id,at])=><option key={id} value={id}>{id==='unknown'?'Date unknown':new Date(at).toLocaleDateString(undefined,{month:'long',year:'numeric'})}</option>)}
        </select>
        <select aria-label="Ownership" value={status} onChange={e=>setStatus(e.target.value)}>
          <option value="">All entries</option><option value="claimed">Claimed here</option>
          <option value="already-owned">Already owned</option><option value="external">External codes</option>
        </select>
      </div>
      {visible.length ? (
        <div className="queue-actions">
        <button className="link-btn library-export" onClick={()=>exportLibrary()}>
          Export {visible.length} to JSON
        </button>
        <button className="link-btn library-export" onClick={()=>exportLibrary(true)}>Export {visible.length} to CSV</button></div>
      ) : (
        <p role="status" className="hint">
          No matches.{' '}
          <button
            className="link-btn"
            onClick={() => {
              setMonth('');setStatus('');setQuery('');
              setFilter('all');
            }}
          >
            Clear filters
          </button>
        </p>
      )}
      <div className="cards">
        {visible.map((item) => (
          <article key={`${item.platform}:${item.key}`} className="card library-card">
            <Cover item={item} showCovers={showCovers} />
            <div className="card-body">
              <h3 className="card-title" translate="no" title={item.title}>
                {item.url ? (
                  <button type="button" className="link-btn card-title-btn" onClick={() => onOpen(item)}>
                    {item.title}
                  </button>
                ) : (
                  item.title
                )}
              </h3>
              <p className="card-meta">
                <span className="store-label">{PLATFORM_LABELS[item.platform]}</span>
                <span className="countdown">
                  {item.ownership === 'claimed' ? 'Claimed' : 'Recorded'} {timeLabel(item.claimedAt, now)}
                </span>
              </p>
              <p className="card-state card-state-owned">{ownershipLabel(item)}</p>
            </div>
            <div className="card-actions">
              {item.url ? (
                <button
                  type="button"
                  className="btn btn-small btn-ghost"
                  onClick={() => onOpen(item)}
                  aria-label={`Open ${item.title}`}
                >
                  {t('openOffer', 'Open')}
                </button>
              ) : null}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
