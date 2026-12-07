// Everything is stored in this browser's IndexedDB. Small prefs that must be
// readable synchronously at start-up live in localStorage under a namespaced key
// (the github.io origin is shared with the owner's other sites).
import { createStore, get, set, del, entries, UseStore } from 'idb-keyval';
import { MapDoc, Profile, emptyDoc } from './model';

let kv: UseStore | null = null;
let photos: UseStore | null = null;
const memory = new Map<string, unknown>();
let mode: 'idb' | 'memory' = 'idb';

export const storageMode = () => mode;

/** Opens IndexedDB, falling back to memory (and telling the UI) if the browser refuses. */
export async function initStorage(): Promise<'idb' | 'memory'> {
  try {
    if (typeof indexedDB === 'undefined') throw new Error('no indexedDB');
    kv = createStore('scratch-map', 'kv');
    photos = createStore('scratch-map-photos', 'photos');
    await set('__probe', Date.now(), kv);
    mode = 'idb';
  } catch {
    kv = null;
    photos = null;
    mode = 'memory';
  }
  return mode;
}

async function kvGet<T>(key: string): Promise<T | undefined> {
  if (!kv) return memory.get(key) as T | undefined;
  return get<T>(key, kv);
}
async function kvSet(key: string, value: unknown) {
  if (!kv) {
    memory.set(key, value);
    return;
  }
  await set(key, value, kv);
}
async function kvDel(key: string) {
  if (!kv) {
    memory.delete(key);
    return;
  }
  await del(key, kv);
}

/** Ask the browser not to evict our data. Safari and Chrome may grant this for installed or frequently used sites. */
export async function requestPersist(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

// ---- profiles ----
export const listProfiles = async (): Promise<Profile[]> => (await kvGet<Profile[]>('profiles')) ?? [];
export const saveProfiles = (list: Profile[]) => kvSet('profiles', list);

export async function upsertProfile(p: Profile) {
  const list = await listProfiles();
  const i = list.findIndex((x) => x.id === p.id);
  if (i >= 0) list[i] = p;
  else list.push(p);
  await saveProfiles(list);
}

export async function deleteProfile(id: string) {
  await saveProfiles((await listProfiles()).filter((p) => p.id !== id));
  const doc = await loadDoc(id);
  for (const v of Object.values(doc.visits)) for (const ph of v.photos ?? []) await deletePhoto(id, ph);
  await kvDel(`map:${id}`);
}

// ---- map documents ----
export async function loadDoc(profileId: string): Promise<MapDoc> {
  const doc = await kvGet<MapDoc>(`map:${profileId}`);
  if (doc && doc.v === 2 && doc.visits && typeof doc.visits === 'object') return doc;
  return emptyDoc();
}

// Writes for one profile are chained so a slow write can never land after a newer one.
const chains = new Map<string, Promise<void>>();
export function saveDoc(profileId: string, doc: MapDoc): Promise<void> {
  const prev = chains.get(profileId) ?? Promise.resolve();
  const next = prev.catch(() => undefined).then(() => kvSet(`map:${profileId}`, doc));
  chains.set(profileId, next);
  return next;
}
export const flushWrites = () => Promise.all([...chains.values()].map((p) => p.catch(() => undefined)));

// ---- photos ----
const photoKey = (profileId: string, id: string) => `${profileId}:${id}`;
export async function putPhoto(profileId: string, id: string, blob: Blob) {
  if (!photos) return void memory.set('photo:' + photoKey(profileId, id), blob);
  await set(photoKey(profileId, id), blob, photos);
}
export async function getPhoto(profileId: string, id: string): Promise<Blob | undefined> {
  if (!photos) return memory.get('photo:' + photoKey(profileId, id)) as Blob | undefined;
  return get<Blob>(photoKey(profileId, id), photos);
}
export async function deletePhoto(profileId: string, id: string) {
  if (!photos) return void memory.delete('photo:' + photoKey(profileId, id));
  await del(photoKey(profileId, id), photos);
}
export async function listPhotoIds(profileId: string): Promise<string[]> {
  if (!photos) return [...memory.keys()].filter((k) => k.startsWith(`photo:${profileId}:`)).map((k) => k.split(':')[2]);
  return (await entries<string, Blob>(photos)).map(([k]) => k).filter((k) => k.startsWith(profileId + ':')).map((k) => k.split(':')[1]);
}

// ---- device prefs (sync) ----
export interface Prefs {
  theme: 'system' | 'light' | 'dark';
  sound: boolean;
  lastProfile?: string;
}
const PREFS_KEY = 'scratch-map:prefs';
export function readPrefs(): Prefs {
  const base: Prefs = { theme: 'system', sound: true };
  try {
    return { ...base, ...JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') };
  } catch {
    return base;
  }
}
export function writePrefs(p: Partial<Prefs>) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ ...readPrefs(), ...p }));
  } catch {
    /* private mode: prefs just won't stick */
  }
}

/** Unlocked profile for this tab, so a refresh does not ask for the PIN again. */
export const sessionProfile = {
  get: () => {
    try {
      return sessionStorage.getItem('scratch-map:unlocked');
    } catch {
      return null;
    }
  },
  set: (id: string | null) => {
    try {
      if (id) sessionStorage.setItem('scratch-map:unlocked', id);
      else sessionStorage.removeItem('scratch-map:unlocked');
    } catch {
      /* ignore */
    }
  },
};
