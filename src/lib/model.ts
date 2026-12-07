// Core data types. A place key is "<kind>:<id>":
//   c:FRA       a country (ISO alpha-3, see scripts/build-data.mjs)
//   s:US-CA     a state or province (ISO 3166-2)
//   t:1159151299 a city (Natural Earth ne_id)
//   t:g47535_13599 a town outside the bundled list (id from its coordinates; see places.ts)
export type Kind = 'c' | 's' | 't';
export type PlaceKey = `${Kind}:${string}`;

export const kindOf = (key: string): Kind => key[0] as Kind;
export const idOf = (key: string): string => key.slice(2);
export const keyOf = (kind: Kind, id: string): PlaceKey => `${kind}:${id}` as PlaceKey;

export interface Visit {
  key: PlaceKey;
  addedAt: number;
  /** Free-form date of the visit, "YYYY-MM" or "YYYY-MM-DD". Optional. */
  date?: string;
  note?: string;
  /** Photo ids, stored separately in IndexedDB. */
  photos?: string[];
  /** Only for towns outside the bundled list: [name, country id, region, lat, lng]. */
  place?: [string, string, string, number, number];
}

export interface MapDoc {
  v: 2;
  visits: Record<string, Visit>;
  updatedAt: number;
  lastBackupAt?: number;
}

export type Foil = 'gold' | 'silver' | 'rose' | 'copper';

export interface Profile {
  id: string;
  name: string;
  foil: Foil;
  createdAt: number;
  /** SHA-256 of salt + PIN, hex. Absent when the profile has no PIN. */
  pinHash?: string;
  salt?: string;
}

export const emptyDoc = (): MapDoc => ({ v: 2, visits: {}, updatedAt: Date.now() });

export const uid = (): string =>
  (globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`).replace(/-/g, '').slice(0, 16);
