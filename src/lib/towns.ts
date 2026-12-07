// Smaller towns are not in the bundled city list. When the device is online, the search also
// asks Photon (photon.komoot.io, a public search over OpenStreetMap) for them. Only the text
// typed into the search box is sent; nothing about the map or its owner.
import { useEffect, useState } from 'react';
import { PlaceKey, keyOf } from './model';
import { COUNTRIES, PlaceInfo, allCities, fold, placeInfo, registerTown } from './places';

const ENDPOINT = 'https://photon.komoot.io/api/';

let byA2: Map<string, string> | null = null;
const countryOfA2 = (a2: string) => {
  byA2 ??= new Map(Object.entries(COUNTRIES).filter(([, c]) => c.a2).map(([id, c]) => [c.a2, id]));
  return byA2.get(a2.toUpperCase());
};

interface Feature {
  properties?: { name?: string; countrycode?: string; state?: string; county?: string };
  geometry?: { coordinates?: [number, number] };
}

/** Turns a Photon reply into places, pointing at the bundled city where there is one. */
export function townsFromPhoton(data: unknown, country?: string): PlaceKey[] {
  const features: Feature[] = Array.isArray((data as { features?: unknown })?.features) ? (data as { features: Feature[] }).features : [];
  const out: PlaceKey[] = [];
  for (const f of features) {
    const p = f.properties ?? {};
    const [lng, lat] = f.geometry?.coordinates ?? [];
    const id = p.countrycode ? countryOfA2(p.countrycode) : undefined;
    if (!p.name || !id || typeof lat !== 'number' || typeof lng !== 'number') continue;
    if (country && id !== country) continue;
    const name = fold(p.name);
    // Already in the bundled list (same name nearby, or the same spot under a local name)? Use that entry.
    let near: { id: string; d: number } | null = null;
    for (const r of allCities()) {
      if (r[2] !== id) continue;
      const d = Math.hypot(r[4] - lat, (r[5] - lng) * Math.cos((lat * Math.PI) / 180));
      if (d < (fold(r[1]) === name ? 0.5 : 0.08) && (!near || d < near.d)) near = { id: r[0], d };
    }
    const town = near ? near.id : registerTown([p.name, id, p.state || p.county || '', Math.round(lat * 1000) / 1000, Math.round(lng * 1000) / 1000]);
    const key = town && keyOf('t', town);
    if (key && !out.includes(key)) out.push(key);
  }
  return out;
}

export async function searchTowns(query: string, signal?: AbortSignal, country?: string): Promise<PlaceInfo[]> {
  const q = country ? `${query}, ${COUNTRIES[country]?.n ?? ''}` : query;
  const res = await fetch(`${ENDPOINT}?q=${encodeURIComponent(q)}&limit=8&lang=en&layer=city`, { signal });
  if (!res.ok) throw new Error(`towns ${res.status}`);
  return townsFromPhoton(await res.json(), country)
    .map((k) => placeInfo(k))
    .filter((x): x is PlaceInfo => !!x);
}

/** Towns matching what is typed, looked up after a short pause. Empty when offline. */
export function useTowns(query: string, country?: string, limit = 5): { towns: PlaceInfo[]; busy: boolean } {
  const [state, setState] = useState<{ q: string; towns: PlaceInfo[] }>({ q: '', towns: [] });
  const q = query.trim();
  const wanted = q.length >= 3;
  useEffect(() => {
    if (!wanted) return;
    const ctl = new AbortController();
    const t = setTimeout(() => {
      searchTowns(q, ctl.signal, country)
        .then((towns) => setState({ q, towns: towns.slice(0, limit) }))
        .catch(() => !ctl.signal.aborted && setState({ q, towns: [] }));
    }, 350);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [q, wanted, country, limit]);
  if (!wanted) return { towns: [], busy: false };
  return { towns: state.q === q ? state.towns : [], busy: state.q !== q };
}
