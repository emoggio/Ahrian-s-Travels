import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MapDoc, PlaceKey, Profile, Visit, keyOf, uid } from '../lib/model';
import { STATES, getCity, isTownId, registerTown, townData } from '../lib/places';
import { deletePhoto, flushWrites, listPhotoIds, loadDoc, putPhoto, saveDoc } from '../lib/storage';
import { computeStats } from '../lib/stats';

/** Country a state or city belongs to; undefined for countries. */
export function parentCountry(key: string): string | undefined {
  if (key.startsWith('s:')) return STATES[key.slice(2)]?.c;
  if (key.startsWith('t:')) return getCity(key.slice(2))?.[2];
  return undefined;
}

/** Makes the towns saved with a map known to the rest of the app. */
export function registerTowns(doc: MapDoc) {
  for (const v of Object.values(doc.visits)) if (v.place) registerTown(v.place, true);
}

export interface ChangeResult {
  /** Snapshot to restore with undo(). */
  before: MapDoc;
  added: PlaceKey[];
  removed: PlaceKey[];
}

export function useTravel(profile: Profile | null) {
  const [doc, setDoc] = useState<MapDoc | null>(null);
  const docRef = useRef<MapDoc | null>(null);
  const profileId = profile?.id ?? null;

  useEffect(() => {
    let alive = true;
    setDoc(null);
    docRef.current = null;
    if (!profileId) return;
    loadDoc(profileId).then(async (d) => {
      if (!alive) return;
      registerTowns(d);
      docRef.current = d;
      setDoc(d);
      // Remove photos no visit refers to any more (left behind by removed places).
      const used = new Set(Object.values(d.visits).flatMap((v) => v.photos ?? []));
      for (const id of await listPhotoIds(profileId)) if (!used.has(id)) await deletePhoto(profileId, id);
    });
    return () => {
      alive = false;
    };
  }, [profileId]);

  useEffect(() => {
    const flush = () => void flushWrites();
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', flush);
    };
  }, []);

  const commit = useCallback(
    (next: MapDoc) => {
      if (!profileId) return;
      next.updatedAt = Date.now();
      registerTowns(next);
      docRef.current = next;
      setDoc(next);
      void saveDoc(profileId, next);
    },
    [profileId],
  );

  /** Marks a place visited. A state or city also marks its country. */
  const scratch = useCallback(
    (key: PlaceKey): ChangeResult | null => {
      const cur = docRef.current;
      if (!cur || cur.visits[key]) return null;
      const visits = { ...cur.visits };
      const added: PlaceKey[] = [];
      const now = Date.now();
      visits[key] = { key, addedAt: now };
      if (isTownId(key.slice(2))) {
        const place = townData(key.slice(2));
        if (!place) return null;
        visits[key].place = place;
      }
      added.push(key);
      const parent = parentCountry(key);
      if (parent && !visits[`c:${parent}`]) {
        const ck = keyOf('c', parent);
        visits[ck] = { key: ck, addedAt: now };
        added.push(ck);
      }
      commit({ ...cur, visits });
      return { before: cur, added, removed: [] };
    },
    [commit],
  );

  /** Removes a place. Removing a country also removes its states and cities. */
  const unscratch = useCallback(
    (key: PlaceKey): ChangeResult | null => {
      const cur = docRef.current;
      if (!cur || !cur.visits[key]) return null;
      const visits = { ...cur.visits };
      const removed: PlaceKey[] = [key];
      delete visits[key];
      if (key.startsWith('c:')) {
        const country = key.slice(2);
        for (const k of Object.keys(visits)) {
          if (parentCountry(k) === country) {
            delete visits[k];
            removed.push(k as PlaceKey);
          }
        }
      }
      commit({ ...cur, visits });
      return { before: cur, added: [], removed };
    },
    [commit],
  );

  const undo = useCallback((before: MapDoc) => commit({ ...before, visits: { ...before.visits } }), [commit]);

  const updateVisit = useCallback(
    (key: PlaceKey, patch: Partial<Omit<Visit, 'key' | 'addedAt'>>) => {
      const cur = docRef.current;
      const v = cur?.visits[key];
      if (!cur || !v) return;
      const next: Visit = { ...v, ...patch };
      for (const k of Object.keys(next) as (keyof Visit)[]) if (next[k] === '' || next[k] === undefined) delete next[k];
      commit({ ...cur, visits: { ...cur.visits, [key]: next } });
    },
    [commit],
  );

  const addPhoto = useCallback(
    async (key: PlaceKey, blob: Blob) => {
      if (!profileId) return;
      const id = uid();
      await putPhoto(profileId, id, blob);
      const v = docRef.current?.visits[key];
      if (v) updateVisit(key, { photos: [...(v.photos ?? []), id] });
    },
    [profileId, updateVisit],
  );

  const removePhoto = useCallback(
    async (key: PlaceKey, id: string) => {
      const v = docRef.current?.visits[key];
      if (!v || !profileId) return;
      updateVisit(key, { photos: (v.photos ?? []).filter((p) => p !== id) });
      await deletePhoto(profileId, id);
    },
    [profileId, updateVisit],
  );

  const replace = useCallback((next: MapDoc) => commit({ ...next }), [commit]);
  const markBackedUp = useCallback(() => {
    const cur = docRef.current;
    if (cur) commit({ ...cur, lastBackupAt: Date.now() });
  }, [commit]);

  const stats = useMemo(() => (doc ? computeStats(doc) : null), [doc]);

  return { doc, stats, scratch, unscratch, undo, updateVisit, addPhoto, removePhoto, replace, markBackedUp };
}

export type Travel = ReturnType<typeof useTravel>;
