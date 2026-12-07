import countriesJson from '../data/countries.json';
import statesJson from '../data/states.json';
import { Kind, PlaceKey, idOf, keyOf, kindOf } from './model';

export interface CountryMeta {
  n: string; // name
  a2: string; // ISO alpha-2
  k: string; // continent
  cap: string; // capital
  cur: string; // currencies
  lang: string; // languages
  s: boolean; // counts as a sovereign country (UN member, Vatican, Palestine)
  col: number; // 1..7, Natural Earth map colour so neighbours differ
  pop: number; // people, 0 when unknown
  area: number; // km², 0 when unknown
  dial: string; // calling code, "+41"
  left: boolean; // drives on the left
  bord: string[]; // ids of countries it borders
  alt: string[]; // alternative names for search
}
export interface StateMeta {
  n: string;
  c: string; // country id
  t: string; // "State", "Province", ...
}
/** [id, name, countryId, region, lat, lng, population, isCapital] */
export type CityRow = [string, string, string, string, number, number, number, 0 | 1];

export const COUNTRIES = countriesJson as Record<string, CountryMeta>;
export const STATES = statesJson as Record<string, StateMeta>;
export const SOVEREIGN_TOTAL = Object.values(COUNTRIES).filter((c) => c.s).length;
export const COUNTRIES_WITH_STATES = new Set(Object.values(STATES).map((s) => s.c));
export const STATE_TOTALS: Record<string, number> = {};
for (const s of Object.values(STATES)) STATE_TOTALS[s.c] = (STATE_TOTALS[s.c] || 0) + 1;

export const CONTINENTS = ['Europe', 'Asia', 'Africa', 'North America', 'South America', 'Oceania', 'Antarctica'] as const;
export const CONTINENT_TOTALS: Record<string, number> = {};
for (const c of Object.values(COUNTRIES)) if (c.s) CONTINENT_TOTALS[c.k] = (CONTINENT_TOTALS[c.k] || 0) + 1;

let cityRows: CityRow[] | null = null;
let cityIndex: Map<string, CityRow> | null = null;
let cityPromise: Promise<CityRow[]> | null = null;

export function loadCities(): Promise<CityRow[]> {
  if (cityRows) return Promise.resolve(cityRows);
  if (!cityPromise) {
    cityPromise = fetch(`${import.meta.env.BASE_URL}data/cities.json`)
      .then((r) => {
        if (!r.ok) throw new Error(`cities ${r.status}`);
        return r.json();
      })
      .then((rows: CityRow[]) => {
        setCities(rows);
        return rows;
      })
      .catch((e) => {
        cityPromise = null;
        throw e;
      });
  }
  return cityPromise;
}

export function setCities(rows: CityRow[]) {
  cityRows = rows;
  cityIndex = new Map(rows.map((r) => [r[0], r]));
}

// Towns that are not in the bundled list (found through the online town search, or brought over
// from the first version). They are kept with the visit that uses them, and registered here so
// the rest of the app can treat them like any other city. Their id is made from the coordinates.
const towns = new Map<string, CityRow>();
/** Towns that are on a map (search finds these offline), as opposed to ones only seen in search results. */
const savedTowns = new Set<string>();
export type TownData = [name: string, country: string, region: string, lat: number, lng: number];
export const isTownId = (id: string) => id[0] === 'g';
export const townId = (lat: number, lng: number) => `g${Math.round(lat * 1000)}_${Math.round(lng * 1000)}`;

/** Checks and registers a town; returns its id, or null if the data is not usable. */
export function registerTown(d: unknown, saved = false): string | null {
  if (!Array.isArray(d) || d.length < 5) return null;
  const [name, country, region, lat, lng] = d;
  if (typeof name !== 'string' || !name.trim() || name.length > 80) return null;
  if (typeof country !== 'string' || !COUNTRIES[country]) return null;
  if (typeof lat !== 'number' || typeof lng !== 'number' || !(Math.abs(lat) <= 90) || !(Math.abs(lng) <= 180)) return null;
  const id = townId(lat, lng);
  if (saved) savedTowns.add(id);
  towns.set(id, [id, name.trim(), country, typeof region === 'string' ? region.slice(0, 80) : '', lat, lng, 0, 0]);
  return id;
}
export const townData = (id: string): TownData | undefined => {
  const r = towns.get(id);
  return r && [r[1], r[2], r[3], r[4], r[5]];
};

export const getCity = (id: string): CityRow | undefined => cityIndex?.get(id) ?? towns.get(id);
export const citiesLoaded = () => cityRows !== null;
export const allCities = () => cityRows ?? [];

export interface PlaceInfo {
  key: PlaceKey;
  kind: Kind;
  id: string;
  name: string;
  /** Country id the place belongs to (itself for countries). */
  country: string;
  /** "Country · Europe", "State · United States", ... */
  subtitle: string;
  lat?: number;
  lng?: number;
}

export function placeInfo(key: string): PlaceInfo | null {
  const kind = kindOf(key);
  const id = idOf(key);
  if (kind === 'c') {
    const c = COUNTRIES[id];
    if (!c) return null;
    return { key: key as PlaceKey, kind, id, name: c.n, country: id, subtitle: c.s ? c.k : `Territory · ${c.k}` };
  }
  if (kind === 's') {
    const s = STATES[id];
    if (!s) return null;
    return { key: key as PlaceKey, kind, id, name: s.n, country: s.c, subtitle: `${s.t} · ${COUNTRIES[s.c]?.n ?? s.c}` };
  }
  if (kind === 't') {
    const r = getCity(id);
    if (!r) return null;
    const region = r[3] && r[3] !== r[1] ? `${r[3]}, ` : '';
    return {
      key: key as PlaceKey, kind, id, name: r[1], country: r[2],
      subtitle: `${r[7] ? 'Capital' : isTownId(id) ? 'Town' : 'City'} · ${region}${COUNTRIES[r[2]]?.n ?? r[2]}`,
      lat: r[4], lng: r[5],
    };
  }
  return null;
}

/** Strip accents and case for search. */
export const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

interface SearchEntry { key: PlaceKey; text: string; alt: string[]; weight: number }
let staticEntries: SearchEntry[] | null = null;
function entries(): SearchEntry[] {
  if (!staticEntries) {
    staticEntries = [
      ...Object.entries(COUNTRIES).map(([id, c]) => ({ key: keyOf('c', id), text: fold(c.n), alt: c.alt.map(fold), weight: 3e9 })),
      ...Object.entries(STATES).map(([id, s]) => ({ key: keyOf('s', id), text: fold(s.n), alt: [], weight: 2e9 })),
    ];
  }
  const cities = [...allCities(), ...[...savedTowns].map((id) => towns.get(id)!)].map((r) => ({ key: keyOf('t', r[0]), text: fold(r[1]), alt: [], weight: r[6] + (r[7] ? 1e8 : 0) }));
  return staticEntries.concat(cities);
}

export function search(query: string, limit = 12, country?: string): PlaceInfo[] {
  const q = fold(query);
  if (!q) return [];
  const scored: { key: PlaceKey; score: number }[] = [];
  for (const e of entries()) {
    let rank = -1;
    if (e.text === q) rank = 3;
    else if (e.text.startsWith(q)) rank = 2;
    else if (e.text.includes(' ' + q) || e.text.includes('-' + q)) rank = 1;
    else if (e.alt.some((a) => a.startsWith(q))) rank = 1;
    else if (q.length >= 3 && e.text.includes(q)) rank = 0;
    if (rank < 0) continue;
    if (country) {
      const info = placeInfo(e.key);
      if (!info || info.country !== country || info.kind === 'c') continue;
    }
    scored.push({ key: e.key, score: rank * 1e10 + e.weight });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((s) => placeInfo(s.key)).filter((x): x is PlaceInfo => !!x);
}

/** Flag emoji from ISO alpha-2. Rendered as text; Windows shows letters instead, which is fine. */
export const flagOf = (a2: string) =>
  a2 && /^[A-Z]{2}$/.test(a2) ? String.fromCodePoint(...[...a2].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65)) : '';
