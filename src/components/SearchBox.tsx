import { useEffect, useRef, useState } from 'react';
import { Check, Search, X } from 'lucide-react';
import { PlaceKey } from '../lib/model';
import { PlaceInfo } from '../lib/places';
import { useTowns } from '../lib/towns';
import { Flag } from './PlaceSheet';

interface Props {
  search: (q: string) => PlaceInfo[];
  isVisited: (key: string) => boolean;
  onPick: (key: PlaceKey) => void;
  ready: boolean;
}

export function SearchBox({ search, isVisited, onPick, ready }: Props) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const local = q.trim() ? search(q) : [];
  // Smaller towns come from an online lookup and are listed after the built-in places.
  const { towns, busy } = useTowns(q);
  const results = [...local, ...towns.filter((t) => !local.some((l) => l.key === t.key))];

  useEffect(() => setActive(0), [q]);

  // "/" focuses search on desktop.
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === '/' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement)) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);

  const pick = (r: PlaceInfo) => {
    onPick(r.key);
    setQ('');
    setOpen(false);
    inputRef.current?.blur();
  };

  return (
    <div className="relative w-full">
      <label className="relative block">
        <span className="sr-only">Search countries, states and cities</span>
        <Search size={16} strokeWidth={1.75} className="pointer-events-none absolute z-10 left-3.5 top-1/2 -translate-y-1/2 text-ink-3" />
        <input
          ref={inputRef}
          role="combobox"
          aria-expanded={open && results.length > 0}
          aria-controls="search-results"
          aria-autocomplete="list"
          className="h-11 w-full rounded-md border hairline bg-surface/95 pl-10 pr-10 text-base text-ink shadow-float backdrop-blur placeholder:text-ink-3 focus:border-ink/30 focus:outline-none"
          placeholder={ready ? 'Search a place' : 'Loading places'}
          value={q}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="search"
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActive((a) => Math.min(results.length - 1, a + 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActive((a) => Math.max(0, a - 1));
            } else if (e.key === 'Enter' && results[active]) {
              pick(results[active]);
            } else if (e.key === 'Escape') {
              setQ('');
              inputRef.current?.blur();
            }
          }}
        />
        {q && (
          <button className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center text-ink-3 hover:text-ink" onClick={() => setQ('')} aria-label="Clear search">
            <X size={16} strokeWidth={1.75} />
          </button>
        )}
      </label>
      {open && q.trim() && (
        <ul
          id="search-results"
          role="listbox"
          className="absolute inset-x-0 top-12 z-30 max-h-[min(60dvh,420px)] overflow-y-auto rounded-md border hairline bg-surface py-1 shadow-float"
        >
          {results.length === 0 && !busy && <li className="px-4 py-3 text-sm text-ink-2">No places match “{q.trim()}”</li>}
          {results.map((r, i) => (
            <li key={r.key} role="option" aria-selected={i === active}>
              <button
                className={`flex w-full items-center gap-3 px-4 py-2.5 text-left ${i === active ? 'bg-ink/5' : ''}`}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(r)}
              >
                <span className="flex w-8 shrink-0 justify-center"><Flag country={r.country} size={18} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-ink">{r.name}</span>
                  <span className="block truncate text-xs text-ink-2">{r.subtitle}</span>
                </span>
                {isVisited(r.key) && <Check size={16} strokeWidth={2} className="shrink-0 text-ink" aria-label="Scratched" />}
              </button>
            </li>
          ))}
          {busy && <li className="px-4 py-2.5 text-xs text-ink-3" role="status">Looking for smaller towns…</li>}
        </ul>
      )}
    </div>
  );
}
