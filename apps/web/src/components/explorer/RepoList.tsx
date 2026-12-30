import { memo, useEffect, useRef, useState } from 'react';
import { Star } from 'lucide-react';
import type { CityBuilding } from '@gitcity/shared-types';

const ROW = 52;
/** Below this the whole list is real DOM, so browser find-in-page reaches every repository. */
const VIRTUALISE_FROM = 150;
const OVERSCAN = 8;

interface RepoListProps {
  buildings: CityBuilding[];
  selectedId: string | null;
  onSelect: (building: CityBuilding) => void;
  /** The element that scrolls; the list may sit below other content in it. */
  scrollRef: React.RefObject<HTMLElement | null>;
  label: string;
}

const RepoRow = memo(function RepoRow({
  building: b,
  selected,
  onSelect,
}: {
  building: CityBuilding;
  selected: boolean;
  onSelect: (building: CityBuilding) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onSelect(b)}
      aria-current={selected || undefined}
      data-repo={b.name}
      className={`repo-row w-full h-[52px] flex items-center gap-3 px-3 text-left rounded-xl cursor-pointer ${
        selected ? 'btn-primary' : 'hover:bg-[var(--bg-hover)]'
      }`}
    >
      <span className="w-1.5 h-7 rounded-full shrink-0" style={{ backgroundColor: b.color }} aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold truncate">{b.name}</span>
        <span className={`block text-xs truncate ${selected ? 'opacity-90' : 'text-[var(--text-secondary)]'}`}>
          {b.isAggregatedCluster ? `${b.aggregatedRepoCount} repositories in one building` : (b.primaryLanguage ?? 'No language reported')}
          {b.isArchived ? ', archived' : ''}
        </span>
      </span>
      <span className="flex items-center gap-1 text-xs font-semibold font-mono-stat shrink-0">
        <Star className="w-3.5 h-3.5" aria-label="Stars" /> {b.metrics.stars.toLocaleString()}
      </span>
    </button>
  );
});

export function RepoList({ buildings, selectedId, onSelect, scrollRef, label }: RepoListProps) {
  const listRef = useRef<HTMLUListElement>(null);
  const virtual = buildings.length >= VIRTUALISE_FROM;
  const [range, setRange] = useState({ from: 0, to: 40 });

  useEffect(() => {
    const scroller = scrollRef.current;
    if (!virtual || !scroller) return;
    const measure = () => {
      const list = listRef.current;
      if (!list) return;
      const above = scroller.getBoundingClientRect().top - list.getBoundingClientRect().top;
      const from = Math.max(0, Math.floor(above / ROW) - OVERSCAN);
      const to = Math.ceil((above + scroller.clientHeight) / ROW) + OVERSCAN;
      setRange((r) => (r.from === from && r.to === to ? r : { from, to }));
    };
    measure();
    scroller.addEventListener('scroll', measure, { passive: true });
    window.addEventListener('resize', measure);
    return () => {
      scroller.removeEventListener('scroll', measure);
      window.removeEventListener('resize', measure);
    };
  }, [virtual, buildings, scrollRef]);

  const from = virtual ? range.from : 0;
  const shown = virtual ? buildings.slice(from, range.to) : buildings;

  return (
    <ul
      ref={listRef}
      aria-label={label}
      data-testid="repo-list"
      style={virtual ? { height: buildings.length * ROW, paddingTop: from * ROW } : undefined}
    >
      {shown.map((b, i) => (
        <li key={b.id} aria-setsize={buildings.length} aria-posinset={from + i + 1}>
          <RepoRow building={b} selected={b.id === selectedId} onSelect={onSelect} />
        </li>
      ))}
    </ul>
  );
}
