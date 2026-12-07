import { MapDoc } from './model';
import { CONTINENTS, CONTINENT_TOTALS, COUNTRIES, SOVEREIGN_TOTAL, STATES, STATE_TOTALS, getCity } from './places';

export interface Stats {
  countries: number; // sovereign countries visited
  territories: number;
  totalCountries: number;
  percent: number; // of sovereign countries, 0-100 rounded
  continents: { name: string; visited: number; total: number }[];
  continentsVisited: number;
  states: { country: string; visited: number; total: number }[];
  statesTotal: number;
  cities: number;
  byYear: { year: string; count: number }[];
  places: number;
}

export function computeStats(doc: MapDoc): Stats {
  let countries = 0;
  let territories = 0;
  let cities = 0;
  const cont: Record<string, number> = {};
  const st: Record<string, number> = {};
  const years: Record<string, Set<string>> = {};

  for (const v of Object.values(doc.visits)) {
    const id = v.key.slice(2);
    let country: string | undefined;
    if (v.key.startsWith('c:')) {
      const c = COUNTRIES[id];
      if (!c) continue;
      country = id;
      if (c.s) {
        countries++;
        cont[c.k] = (cont[c.k] || 0) + 1;
      } else territories++;
    } else if (v.key.startsWith('s:')) {
      const s = STATES[id];
      if (!s) continue;
      country = s.c;
      st[s.c] = (st[s.c] || 0) + 1;
    } else if (v.key.startsWith('t:')) {
      cities++;
      country = getCity(id)?.[2];
    }
    const y = v.date?.slice(0, 4);
    if (y && country) (years[y] ??= new Set()).add(country);
  }

  const continents = CONTINENTS.filter((k) => CONTINENT_TOTALS[k]).map((name) => ({
    name,
    visited: cont[name] || 0,
    total: CONTINENT_TOTALS[name],
  }));

  return {
    countries,
    territories,
    totalCountries: SOVEREIGN_TOTAL,
    percent: Math.round((countries / SOVEREIGN_TOTAL) * 100),
    continents,
    continentsVisited: continents.filter((c) => c.visited > 0).length,
    states: Object.entries(st)
      .map(([country, visited]) => ({ country, visited, total: STATE_TOTALS[country] }))
      .sort((a, b) => b.visited - a.visited),
    statesTotal: Object.values(st).reduce((a, b) => a + b, 0),
    cities,
    byYear: Object.entries(years)
      .map(([year, set]) => ({ year, count: set.size }))
      .sort((a, b) => a.year.localeCompare(b.year)),
    places: Object.keys(doc.visits).length,
  };
}
