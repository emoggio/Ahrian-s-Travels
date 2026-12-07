import { useEffect, useMemo, useRef, useState } from 'react';
import { MapHandle, MapView } from './MapView';
import { PlaceSheet } from './PlaceSheet';
import { Centered } from './MapScreen';
import { useGeo } from '../state/useGeo';
import { SharedMap, decodeShare } from '../lib/share';
import { MapDoc, PlaceKey } from '../lib/model';
import { computeStats } from '../lib/stats';
import { foilSwatch } from '../lib/theme';

/** Read-only view of a map someone shared by link. */
export function ShareView({ code, dark, onLeave }: { code: string; dark: boolean; onLeave: () => void }) {
  const [shared, setShared] = useState<SharedMap | null | 'bad'>(null);
  const geo = useGeo();
  const mapRef = useRef<MapHandle>(null);
  const [selected, setSelected] = useState<PlaceKey | null>(null);

  useEffect(() => {
    decodeShare(code).then((s) => setShared(s ?? 'bad'));
  }, [code]);

  const doc = useMemo<MapDoc | null>(() => {
    if (!shared || shared === 'bad') return null;
    const visits: MapDoc['visits'] = {};
    for (const key of shared.keys) visits[key] = { key, addedAt: 0 };
    return { v: 2, visits, updatedAt: 0 };
  }, [shared]);
  const visited = useMemo(() => new Set(Object.keys(doc?.visits ?? {})), [doc]);
  // City-based stats need the city list.
  const stats = useMemo(() => (doc && geo.citiesReady ? computeStats(doc) : null), [doc, geo.citiesReady]);

  useEffect(() => {
    if (shared && shared !== 'bad') document.title = `${shared.name}’s scratch map`;
  }, [shared]);

  if (shared === 'bad')
    return (
      <Centered>
        <p className="text-sm text-ink-2">This link looks incomplete. Ask for it to be shared again.</p>
        <button className="btn-primary mt-4" onClick={onLeave}>Open your own map</button>
      </Centered>
    );
  if (geo.error)
    return (
      <Centered>
        <p className="text-sm text-ink-2">The map could not load.</p>
        <button className="btn-primary mt-4" onClick={geo.retry}>Try again</button>
      </Centered>
    );
  if (!shared || !geo.countries || !doc) return <Centered><p className="text-sm text-ink-2">Loading map</p></Centered>;

  return (
    <div className="relative h-full w-full overflow-hidden">
      <MapView
        ref={mapRef}
        countries={geo.countries}
        states={geo.states}
        visited={visited}
        foil={shared.foil}
        dark={dark}
        mode="explore"
        readOnly
        selected={selected}
        onSelect={setSelected}
      />
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-wrap items-start justify-between gap-2 p-3 pt-[max(12px,env(safe-area-inset-top))] md:p-4">
        <div className="pointer-events-auto flex items-center gap-3 rounded-md border hairline bg-surface/95 py-2 pl-2 pr-4 shadow-float backdrop-blur">
          <span className="flex h-9 w-9 items-center justify-center rounded-full text-sm font-medium text-[#3a352b]" style={{ background: foilSwatch(shared.foil) }}>
            {shared.name.slice(0, 1).toUpperCase()}
          </span>
          <div>
            <h1 className="text-base leading-5 text-ink">{shared.name}’s map</h1>
            <p className="num text-xs text-ink-2">
              {stats ? `${stats.countries} of ${stats.totalCountries} countries · ${stats.percent}% of the world${stats.cities ? ` · ${stats.cities} ${stats.cities === 1 ? 'city' : 'cities'}` : ''}` : ' '}
            </p>
          </div>
        </div>
        <button className="btn-primary pointer-events-auto shadow-float" onClick={onLeave}>Start your own map</button>
      </div>
      <PlaceSheet placeKey={selected} onClose={() => setSelected(null)} shapes={geo.shapes} visits={doc.visits} dark={dark} foil={shared.foil} readOnly onSelect={(k) => { setSelected(k); mapRef.current?.flyTo(k); }} />
    </div>
  );
}
