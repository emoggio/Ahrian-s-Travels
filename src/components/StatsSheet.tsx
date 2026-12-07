import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { Sheet } from './Sheet';
import { Stats } from '../lib/stats';
import { MapDoc, PlaceKey } from '../lib/model';
import { CONTINENTS, COUNTRIES } from '../lib/places';
import { parentCountry } from '../state/useTravel';

interface Props {
  open: boolean;
  onClose: () => void;
  stats: Stats | null;
  doc: MapDoc | null;
  name: string;
  onPick: (key: PlaceKey) => void;
}

export function StatsSheet({ open, onClose, stats, doc, name, onPick }: Props) {
  return (
    <Sheet open={open} onClose={onClose} label="Travel stats" title="Your travels" eyebrow={name} side="left">
      {stats && doc && <Body stats={stats} doc={doc} onPick={onPick} />}
    </Sheet>
  );
}

function Body({ stats, doc, onPick }: { stats: Stats; doc: MapDoc; onPick: (k: PlaceKey) => void }) {
  if (stats.places === 0)
    return <p className="py-6 text-sm text-ink-2">Nothing scratched yet. Rub a country on the map, or search for a place, and your numbers will show up here.</p>;

  const peopled = stats.continents.filter((c) => c.name !== 'Antarctica');
  return (
    <div className="space-y-8">
      <div>
        <div className="flex items-baseline gap-2">
          <span className="num font-serif text-3xl text-ink">{stats.countries}</span>
          <span className="text-sm text-ink-2">of {stats.totalCountries} countries</span>
        </div>
        <Meter value={stats.countries} total={stats.totalCountries} label={`${stats.percent}% of the world${stats.territories ? ` · plus ${stats.territories} ${stats.territories === 1 ? 'territory' : 'territories'}` : ''}`} big />
      </div>

      <dl className="grid grid-cols-3 gap-2">
        <Tile k="Continents" v={`${peopled.filter((c) => c.visited).length}`} sub={`of ${peopled.length}`} />
        <Tile k="Cities" v={String(stats.cities)} />
        <Tile k="States" v={String(stats.statesTotal)} />
      </dl>

      <section>
        <h3 className="mb-3 font-sans text-sm font-medium text-ink">By continent</h3>
        <ul className="space-y-3">
          {peopled.map((c) => (
            <li key={c.name}>
              <div className="mb-1 flex justify-between text-sm">
                <span className="text-ink">{c.name}</span>
                <span className="num text-ink-2">{c.visited} / {c.total}</span>
              </div>
              <Meter value={c.visited} total={c.total} />
            </li>
          ))}
        </ul>
      </section>

      {stats.states.length > 0 && (
        <section>
          <h3 className="mb-3 font-sans text-sm font-medium text-ink">States and provinces</h3>
          <ul className="space-y-3">
            {stats.states.map((s) => (
              <li key={s.country}>
                <div className="mb-1 flex justify-between text-sm">
                  <span className="text-ink">{COUNTRIES[s.country]?.n}</span>
                  <span className="num text-ink-2">{s.visited} / {s.total}</span>
                </div>
                <Meter value={s.visited} total={s.total} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {stats.byYear.length > 0 && <Years data={stats.byYear} undated={countUndated(doc)} />}

      <PlaceList doc={doc} onPick={onPick} />
    </div>
  );
}

function countUndated(doc: MapDoc) {
  return Object.values(doc.visits).filter((v) => v.key.startsWith('c:') && !v.date).length;
}

function Tile({ k, v, sub }: { k: string; v: string; sub?: string }) {
  return (
    <div className="rounded-md bg-sunk px-3 py-3">
      <dt className="text-xs text-ink-2">{k}</dt>
      <dd className="num mt-1 font-serif text-xl text-ink">
        {v} {sub && <span className="font-sans text-xs text-ink-2">{sub}</span>}
      </dd>
    </div>
  );
}

function Meter({ value, total, label, big }: { value: number; total: number; label?: string; big?: boolean }) {
  const pct = total ? Math.min(100, (value / total) * 100) : 0;
  return (
    <div>
      <div
        className={`overflow-hidden rounded-full bg-ink/10 ${big ? 'mt-3 h-2' : 'h-1.5'}`}
        role="meter"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={value}
        aria-label={label}
      >
        <div className="h-full rounded-full bg-ink transition-[width] duration-500 ease-out" style={{ width: `${Math.max(pct, value ? 2 : 0)}%` }} />
      </div>
      {label && <div className="mt-1.5 text-xs text-ink-2">{label}</div>}
    </div>
  );
}

/** Countries visited per year, from the dates added to visits. One series, ink bars. */
function Years({ data, undated }: { data: { year: string; count: number }[]; undated: number }) {
  const [hover, setHover] = useState<string | null>(null);
  const max = Math.max(...data.map((d) => d.count));
  const shown = data.slice(-12);
  return (
    <section>
      <h3 className="mb-1 font-sans text-sm font-medium text-ink">Countries by year</h3>
      <p className="mb-3 text-xs text-ink-2">From the dates you add to each country{undated ? ` · ${undated} without a date` : ''}</p>
      <div className="flex h-28 items-end gap-1.5 border-b hairline" role="list">
        {shown.map((d) => (
          <div
            key={d.year}
            role="listitem"
            aria-label={`${d.year}: ${d.count} ${d.count === 1 ? 'country' : 'countries'}`}
            className="group relative flex h-full flex-1 flex-col justify-end"
            onPointerEnter={() => setHover(d.year)}
            onPointerLeave={() => setHover(null)}
          >
            {hover === d.year && (
              <div className="num absolute -top-1 left-1/2 z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-sm bg-ink px-2 py-1 text-xs text-paper">
                {d.year} · {d.count}
              </div>
            )}
            <div className={`rounded-t-[4px] ${hover && hover !== d.year ? 'bg-ink/40' : 'bg-ink'}`} style={{ height: `${(d.count / max) * 100}%`, minHeight: 2 }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-1.5">
        {shown.map((d) => (
          <div key={d.year} className="num flex-1 text-center text-[11px] text-ink-3">
            {shown.length > 6 ? `’${d.year.slice(2)}` : d.year}
          </div>
        ))}
      </div>
    </section>
  );
}

function PlaceList({ doc, onPick }: { doc: MapDoc; onPick: (k: PlaceKey) => void }) {
  const countries = Object.keys(doc.visits)
    .filter((k) => k.startsWith('c:'))
    .map((k) => k.slice(2))
    .filter((id) => COUNTRIES[id]);
  const inside: Record<string, number> = {};
  for (const k of Object.keys(doc.visits)) {
    const p = parentCountry(k);
    if (p) inside[p] = (inside[p] || 0) + 1;
  }
  const groups = CONTINENTS.map((k) => ({
    k,
    list: countries.filter((id) => COUNTRIES[id].k === k).sort((a, b) => COUNTRIES[a].n.localeCompare(COUNTRIES[b].n)),
  })).filter((g) => g.list.length);
  return (
    <section>
      <h3 className="mb-2 font-sans text-sm font-medium text-ink">Every place</h3>
      {groups.map((g) => (
        <div key={g.k} className="mb-4">
          <div className="mb-1 text-xs text-ink-2">{g.k}</div>
          <ul className="divide-y divide-ink/5 rounded-md border hairline">
            {g.list.map((id) => (
              <li key={id}>
                <button className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-ink/5" onClick={() => onPick(`c:${id}` as PlaceKey)}>
                  <span className="flex-1 text-sm text-ink">{COUNTRIES[id].n}</span>
                  {inside[id] ? <span className="num text-xs text-ink-2">{inside[id]} {inside[id] === 1 ? 'place' : 'places'}</span> : null}
                  <ChevronRight size={16} strokeWidth={1.5} className="text-ink-3" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
