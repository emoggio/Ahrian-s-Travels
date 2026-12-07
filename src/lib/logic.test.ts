import 'fake-indexeddb/auto';
import { beforeAll, describe, expect, it } from 'vitest';
import { decodeShare, encodeShare, readShareCode } from './share';
import { fromLegacy, readBackup } from './backup';
import { computeStats } from './stats';
import { CityRow, SOVEREIGN_TOTAL, search, setCities } from './places';
import { MapDoc, emptyDoc } from './model';
import { initStorage, loadDoc, saveDoc, flushWrites } from './storage';
import { hashPin, newSalt } from './pin';
import { townsFromPhoton } from './towns';
import { placeInfo, registerTown } from './places';

// A small invented city list (the real one is fetched at runtime).
const CITIES: CityRow[] = [
  ['1', 'Paris', 'FRA', 'Île-de-France', 48.86, 2.35, 11000000, 1],
  ['2', 'Tokyo', 'JPN', 'Tokyo', 35.69, 139.75, 35000000, 1],
  ['3', 'Austin', 'USA', 'Texas', 30.27, -97.74, 1500000, 0],
  ['4', 'Parintins', 'BRA', 'Amazonas', -2.63, -56.73, 100000, 0],
];
beforeAll(() => setCities(CITIES));

const doc = (keys: string[], extra: Partial<MapDoc['visits'][string]> = {}): MapDoc => {
  const d = emptyDoc();
  for (const k of keys) d.visits[k] = { key: k as never, addedAt: 1, ...extra };
  return d;
};

describe('share links', () => {
  it('round-trips name, foil and places but never notes', async () => {
    const d = doc(['c:FRA', 'c:USA', 's:US-TX', 't:3'], { note: 'secret', date: '2024-05' });
    const code = await encodeShare('Ahrian', 'rose', d);
    expect(code).toMatch(/^[zj][A-Za-z0-9_-]+$/);
    const back = await decodeShare(code);
    expect(back?.name).toBe('Ahrian');
    expect(back?.foil).toBe('rose');
    expect(back?.keys.sort()).toEqual(['c:FRA', 'c:USA', 's:US-TX', 't:3']);
    expect(code).not.toContain('secret');
  });
  it('rejects damaged links', async () => {
    expect(await decodeShare('zgarbage!!')).toBeNull();
    expect(await decodeShare('qabc')).toBeNull();
  });
  it('reads the code from the hash', () => {
    expect(readShareCode('#/m/zAbc_-1')).toBe('zAbc_-1');
    expect(readShareCode('#/x')).toBeNull();
  });
});

describe('earlier version data', () => {
  it('maps countries, states and cities, keeps notes and photos, skips unknowns', async () => {
    const r = await fromLegacy({
      'country-FRA': { name: 'France', scratchedAt: 5, memory: { dateVisited: '2023-05-12', notes: 'Croissants', favoriteSpot: 'Montmartre', photos: ['data:image/png;base64,iVBORw0KGgo='] } },
      'country-KOS': { name: 'Kosovo' },
      'country-SDS': { name: 'S. Sudan' },
      'state-CA': { name: 'California' },
      'city-tokyo': { name: 'Tokyo', countryCode: 'JPN', lat: 35.6762, lng: 139.6503 },
      'country-Narnia': { name: 'Narnia' },
    });
    const keys = Object.keys(r.doc.visits).sort();
    expect(keys).toEqual(['c:FRA', 'c:JPN', 'c:SSD', 'c:USA', 'c:XKX', 's:US-CA', 't:2']);
    expect(r.doc.visits['c:FRA'].date).toBe('2023-05-12');
    expect(r.doc.visits['c:FRA'].note).toContain('Montmartre');
    expect(r.doc.visits['c:FRA'].photos).toHaveLength(1);
    expect(Object.keys(r.photos)).toHaveLength(1);
    expect(r.skipped).toEqual(['Narnia']);
  });
});

describe('backups', () => {
  it('reads a current backup and drops unknown places', async () => {
    const file = {
      app: 'scratch-map', v: 2, exportedAt: '', profile: { name: 'Sam', foil: 'gold' },
      doc: { v: 2, updatedAt: 1, visits: { 'c:ITA': { key: 'c:ITA', addedAt: 1 }, 'c:XXX': { key: 'c:XXX', addedAt: 1 } } },
      photos: {},
    };
    const r = await readBackup(JSON.stringify(file));
    expect(Object.keys(r.doc.visits)).toEqual(['c:ITA']);
    expect(r.skipped).toEqual(['c:XXX']);
    expect(r.name).toBe('Sam');
  });
  it('refuses files that are not backups', async () => {
    await expect(readBackup('not json')).rejects.toThrow();
    await expect(readBackup('[1,2]')).rejects.toThrow();
  });
});

describe('stats', () => {
  it('counts sovereign countries, territories, states, cities and years', () => {
    const d = doc(['c:FRA', 'c:USA', 'c:GRL', 's:US-TX', 's:US-CA', 't:2', 'c:JPN']);
    d.visits['c:FRA'].date = '2023-05';
    d.visits['c:JPN'].date = '2023';
    d.visits['c:USA'].date = '2019-01-02';
    const s = computeStats(d);
    expect(SOVEREIGN_TOTAL).toBe(195);
    expect(s.countries).toBe(3);
    expect(s.territories).toBe(1); // Greenland
    expect(s.statesTotal).toBe(2);
    expect(s.cities).toBe(1);
    expect(s.byYear).toEqual([{ year: '2019', count: 1 }, { year: '2023', count: 2 }]);
    expect(s.continents.find((c) => c.name === 'Europe')?.visited).toBe(1);
  });
});

describe('storage', () => {
  it('keeps the last of several quick writes', async () => {
    expect(await initStorage()).toBe('idb');
    for (let i = 0; i < 20; i++) void saveDoc('p1', doc(Array.from({ length: i + 1 }, (_, j) => `t:${j}`)));
    await flushWrites();
    expect(Object.keys((await loadDoc('p1')).visits)).toHaveLength(20);
  });
  it('keeps each profile separate', async () => {
    await saveDoc('a', doc(['c:FRA']));
    await saveDoc('b', doc(['c:JPN']));
    expect(Object.keys((await loadDoc('a')).visits)).toEqual(['c:FRA']);
    expect(Object.keys((await loadDoc('b')).visits)).toEqual(['c:JPN']);
    expect(Object.keys((await loadDoc('nobody')).visits)).toEqual([]);
  });
});

describe('search', () => {
  it('finds countries by name and alternative names, ignoring accents', () => {
    expect(search('france')[0].key).toBe('c:FRA');
    expect(search('ile-de')).toEqual([]);
    expect(search('paris')[0].key).toBe('t:1');
    expect(search('texas')[0].key).toBe('s:US-TX');
    expect(search('Côte')[0]?.key).toBe('c:CIV'); // via its official name, Côte d'Ivoire
  });
  it('can limit to places inside a country', () => {
    const r = search('a', 10, 'USA');
    expect(r.every((p) => p.country === 'USA' && p.kind !== 'c')).toBe(true);
  });
});

describe('pin', () => {
  it('hashes with a salt', async () => {
    const s1 = newSalt(), s2 = newSalt();
    expect(await hashPin('1234', s1)).toBe(await hashPin('1234', s1));
    expect(await hashPin('1234', s1)).not.toBe(await hashPin('1234', s2));
  });
});

describe('towns outside the bundled list', () => {
  const reply = {
    features: [
      { properties: { name: 'Hallstatt', countrycode: 'AT', state: 'Upper Austria' }, geometry: { coordinates: [13.5988875, 47.5347939] } },
      { properties: { name: 'Paris', countrycode: 'FR' }, geometry: { coordinates: [2.32, 48.86] } },
      { properties: { name: 'Lutetia', countrycode: 'FR' }, geometry: { coordinates: [2.35, 48.861] } },
      { properties: { name: 'Nowhere', countrycode: 'ZZ' }, geometry: { coordinates: [0, 0] } },
      { properties: { name: 'Broken', countrycode: 'FR' } },
    ],
  };
  it('reads an online search reply, pointing at bundled cities where they exist', () => {
    expect(townsFromPhoton(reply)).toEqual(['t:g47535_13599', 't:1']);
    expect(placeInfo('t:g47535_13599')).toMatchObject({ name: 'Hallstatt', country: 'AUT', subtitle: 'Town · Upper Austria, Austria' });
    expect(townsFromPhoton(reply, 'FRA')).toEqual(['t:1']);
    // Only towns that are on a map show up in the offline search.
    expect(search('hallst')).toEqual([]);
    registerTown(['Hallstatt', 'AUT', 'Upper Austria', 47.535, 13.599], true);
    expect(search('hallst')[0]?.key).toBe('t:g47535_13599');
  });
  it('rejects bad town data', () => {
    expect(registerTown(['x', 'ZZZ', '', 1, 2])).toBeNull();
    expect(registerTown(['x', 'FRA', '', 100, 2])).toBeNull();
    expect(registerTown('nope')).toBeNull();
  });
  it('travels in share links and backups', async () => {
    const d = doc(['c:AUT']);
    d.visits['t:g47535_13599'] = { key: 't:g47535_13599', addedAt: 1, place: ['Hallstatt', 'AUT', 'Upper Austria', 47.535, 13.599] };
    const back = await decodeShare(await encodeShare('Sam', 'gold', d));
    expect(back?.keys.sort()).toEqual(['c:AUT', 't:g47535_13599']);

    const file = { app: 'scratch-map', v: 2, exportedAt: '', profile: { name: 'Sam', foil: 'gold' }, doc: d, photos: {} };
    const r = await readBackup(JSON.stringify(file));
    expect(Object.keys(r.doc.visits).sort()).toEqual(['c:AUT', 't:g47535_13599']);
    // A town key without usable data is dropped.
    const bad = { ...file, doc: { ...d, visits: { 't:g1_1': { key: 't:g1_1', addedAt: 1 } } } };
    expect((await readBackup(JSON.stringify(bad))).skipped).toEqual(['t:g1_1']);
  });
  it('keeps small towns from the earlier version instead of dropping them', async () => {
    const r = await fromLegacy({
      'city-custom-city-hallstatt-at': { name: 'Hallstatt', countryCode: 'AT', countryName: 'Austria', lat: 47.5622, lng: 13.6493, memory: { notes: 'Lake' } },
      'city-custom-city-versailles-fr': { name: 'Versailles', countryCode: 'FR', countryName: 'France', lat: 48.8, lng: 2.13 },
    });
    const keys = Object.keys(r.doc.visits).sort();
    expect(keys).toEqual(['c:AUT', 'c:FRA', 't:g47562_13649', 't:g48800_2130']);
    expect(r.doc.visits['t:g47562_13649'].place?.[0]).toBe('Hallstatt');
    expect(r.doc.visits['t:g47562_13649'].note).toBe('Lake');
    expect(r.skipped).toEqual([]);
  });
});
