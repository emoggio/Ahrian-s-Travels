// Backup files, and bringing over maps saved by the first version of the app.
import { Foil, MapDoc, PlaceKey, Visit, emptyDoc, keyOf, uid } from './model';
import { COUNTRIES, STATES, allCities, fold, loadCities } from './places';
import { getPhoto, listPhotoIds, putPhoto } from './storage';

const LEGACY_KEY = 'scratch_map_visited_v1';
const LEGACY_NAME = 'scratch_friend_name';
const LEGACY_DONE = 'scratch-map:legacy-imported';

// Natural Earth codes the first version used -> current ids (mirrors REMAP in scripts/build-data.mjs).
const REMAP: Record<string, string> = {
  SDS: 'SSD', SAH: 'ESH', KOS: 'XKX', PSX: 'PSE', ALD: 'ALA', SOL: 'SOM', CYN: 'CYP', IOA: 'AUS', ATC: 'AUS', KAS: 'IND',
};

interface LegacyEntity {
  type?: string;
  name?: string;
  countryCode?: string;
  countryName?: string;
  lat?: number;
  lng?: number;
  scratchedAt?: number;
  memory?: { dateVisited?: string; notes?: string; favoriteSpot?: string; travelCompanions?: string; photos?: string[] };
}

export interface ImportResult {
  doc: MapDoc;
  photos: Record<string, Blob>;
  name?: string;
  foil?: Foil;
  skipped: string[];
}

const countryByName = () => {
  const m = new Map<string, string>();
  for (const [id, c] of Object.entries(COUNTRIES)) {
    m.set(fold(c.n), id);
    for (const a of c.alt) m.set(fold(a), id);
  }
  return m;
};

function resolveCountry(code: string | undefined, name: string | undefined, byName: Map<string, string>): string | null {
  const c = code ? REMAP[code] ?? code : '';
  if (c && COUNTRIES[c]) return c;
  if (name && byName.has(fold(name))) return byName.get(fold(name))!;
  if (code && byName.has(fold(code))) return byName.get(fold(code))!;
  return null;
}

function resolveCity(e: LegacyEntity, country: string | null): string | null {
  const name = e.name ? fold(e.name) : '';
  let best: { id: string; d: number } | null = null;
  for (const r of allCities()) {
    if (country && r[2] !== country) continue;
    const sameName = fold(r[1]) === name;
    if (e.lat !== undefined && e.lng !== undefined) {
      const d = Math.hypot(r[4] - e.lat, (r[5] - e.lng) * Math.cos((e.lat * Math.PI) / 180));
      const score = d - (sameName ? 1 : 0);
      if (d < 0.5 && (!best || score < best.d)) best = { id: r[0], d: score };
    } else if (sameName) {
      return r[0];
    }
  }
  return best?.id ?? null;
}

export function dataUrlToBlob(url: string): Blob | null {
  const m = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(url);
  if (!m) return null;
  try {
    const bytes = m[2] ? Uint8Array.from(atob(m[3]), (c) => c.charCodeAt(0)) : new TextEncoder().encode(decodeURIComponent(m[3]));
    return new Blob([bytes], { type: m[1] || 'application/octet-stream' });
  } catch {
    return null;
  }
}

const blobToDataUrl = (b: Blob) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(b);
  });

/** Converts the first version's { "country-FRA": {...} } object. */
export async function fromLegacy(data: Record<string, LegacyEntity>): Promise<ImportResult> {
  await loadCities().catch(() => undefined);
  const byName = countryByName();
  const doc = emptyDoc();
  const photos: Record<string, Blob> = {};
  const skipped: string[] = [];

  for (const [rawKey, e] of Object.entries(data)) {
    if (!e || typeof e !== 'object') continue;
    const [prefix, ...rest] = rawKey.split('-');
    const code = rest.join('-');
    let key: PlaceKey | null = null;
    if (prefix === 'country') {
      const id = resolveCountry(code, e.name, byName);
      if (id) key = keyOf('c', id);
    } else if (prefix === 'state') {
      if (STATES[`US-${code}`]) key = keyOf('s', `US-${code}`);
    } else if (prefix === 'city') {
      const country = resolveCountry(e.countryCode, e.countryName, byName);
      const id = resolveCity(e, country);
      if (id) key = keyOf('t', id);
    } else {
      const id = resolveCountry(rawKey, e.name, byName);
      if (id) key = keyOf('c', id);
    }
    if (!key) {
      skipped.push(e.name || rawKey);
      continue;
    }
    const m = e.memory ?? {};
    const lines = [m.notes, m.favoriteSpot && `Favourite spot: ${m.favoriteSpot}`, m.travelCompanions && `With: ${m.travelCompanions}`]
      .map((s) => (s || '').trim())
      .filter(Boolean);
    const visit: Visit = { key, addedAt: typeof e.scratchedAt === 'number' ? e.scratchedAt : Date.now() };
    if (m.dateVisited && /^\d{4}-\d{2}(-\d{2})?$/.test(m.dateVisited)) visit.date = m.dateVisited;
    if (lines.length) visit.note = lines.join('\n');
    for (const p of m.photos ?? []) {
      const blob = typeof p === 'string' ? dataUrlToBlob(p) : null;
      if (blob) {
        const id = uid();
        photos[id] = blob;
        (visit.photos ??= []).push(id);
      }
    }
    doc.visits[key] = visit;
  }
  // A state or city implies its country.
  addImpliedCountries(doc);
  return { doc, photos, skipped };
}

export function addImpliedCountries(doc: MapDoc) {
  for (const key of Object.keys(doc.visits)) {
    let country: string | undefined;
    if (key.startsWith('s:')) country = STATES[key.slice(2)]?.c;
    if (key.startsWith('t:')) country = allCities().find((r) => r[0] === key.slice(2))?.[2];
    if (country && !doc.visits[`c:${country}`]) {
      doc.visits[`c:${country}`] = { key: keyOf('c', country), addedAt: doc.visits[key].addedAt };
    }
  }
}

/** Map saved by the first version in this browser, if any and not yet imported. */
export function readLegacy(): { data: Record<string, LegacyEntity>; name: string } | null {
  try {
    if (localStorage.getItem(LEGACY_DONE)) return null;
    const raw = localStorage.getItem(LEGACY_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object' || Array.isArray(data) || !Object.keys(data).length) return null;
    const saved = localStorage.getItem(LEGACY_NAME);
    return { data, name: saved && saved !== 'Emma' ? saved : 'Ahrian' };
  } catch {
    return null;
  }
}
/** The old data is left in place as a safety copy; we only remember that it was imported. */
export const markLegacyImported = () => {
  try {
    localStorage.setItem(LEGACY_DONE, String(Date.now()));
  } catch {
    /* ignore */
  }
};

export interface BackupFile {
  app: 'scratch-map';
  v: 2;
  exportedAt: string;
  profile: { name: string; foil: Foil };
  doc: MapDoc;
  photos: Record<string, string>;
}

export async function makeBackup(profileId: string, name: string, foil: Foil, doc: MapDoc): Promise<Blob> {
  const used = new Set(Object.values(doc.visits).flatMap((v) => v.photos ?? []));
  const photos: Record<string, string> = {};
  for (const id of await listPhotoIds(profileId)) {
    if (!used.has(id)) continue;
    const b = await getPhoto(profileId, id);
    if (b) photos[id] = await blobToDataUrl(b);
  }
  const file: BackupFile = { app: 'scratch-map', v: 2, exportedAt: new Date().toISOString(), profile: { name, foil }, doc, photos };
  return new Blob([JSON.stringify(file)], { type: 'application/json' });
}

export async function readBackup(text: string): Promise<ImportResult> {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('That file is not a map backup.');
  }
  if (data && typeof data === 'object' && (data as BackupFile).app === 'scratch-map') {
    const b = data as BackupFile;
    if (!b.doc || typeof b.doc.visits !== 'object') throw new Error('That backup looks damaged.');
    const doc: MapDoc = { v: 2, visits: {}, updatedAt: Date.now() };
    const skipped: string[] = [];
    for (const [k, v] of Object.entries(b.doc.visits)) {
      const valid =
        (k.startsWith('c:') && COUNTRIES[k.slice(2)]) || (k.startsWith('s:') && STATES[k.slice(2)]) || /^t:\d+$/.test(k);
      if (valid && v && typeof v === 'object') doc.visits[k] = { ...v, key: k as PlaceKey };
      else skipped.push(k);
    }
    const photos: Record<string, Blob> = {};
    for (const [id, url] of Object.entries(b.photos ?? {})) {
      const blob = dataUrlToBlob(url);
      if (blob) photos[id] = blob;
    }
    return { doc, photos, name: b.profile?.name, foil: b.profile?.foil, skipped };
  }
  if (data && typeof data === 'object' && !Array.isArray(data)) return fromLegacy(data as Record<string, LegacyEntity>);
  throw new Error('That file is not a map backup.');
}

export async function storeImportedPhotos(profileId: string, photos: Record<string, Blob>) {
  for (const [id, blob] of Object.entries(photos)) await putPhoto(profileId, id, blob);
}
