import { useEffect, useMemo, useState } from 'react';
import { Shape, loadCountries, loadStates } from '../lib/geo';
import { loadCities } from '../lib/places';

/** Loads map shapes and the city list. Countries first; states and cities follow. */
export function useGeo() {
  const [countries, setCountries] = useState<Shape[] | null>(null);
  const [states, setStates] = useState<Shape[] | null>(null);
  const [citiesReady, setCitiesReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    setError(null);
    loadCountries().then((c) => alive && setCountries(c)).catch((e) => alive && setError(e.message));
    loadStates().then((s) => alive && setStates(s)).catch(() => undefined);
    loadCities().then(() => alive && setCitiesReady(true)).catch((e) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [attempt]);

  const shapes = useMemo(() => {
    const m = new Map<string, Shape>();
    for (const s of countries ?? []) m.set('c:' + s.id, s);
    for (const s of states ?? []) m.set('s:' + s.id, s);
    return m;
  }, [countries, states]);

  return { countries, states, citiesReady, shapes, error, retry: () => setAttempt((a) => a + 1) };
}
