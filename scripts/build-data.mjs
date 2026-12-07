// Builds the map data in public/data and src/data from Natural Earth (public domain)
// and the world-countries package. Run with: npm run build:data
// Raw downloads are cached in data-src/ (git-ignored).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const src = path.join(root, 'data-src');
const out = path.join(root, 'public', 'data');
fs.mkdirSync(src, { recursive: true });
fs.mkdirSync(out, { recursive: true });

const NE = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/';
const files = ['ne_50m_admin_0_countries', 'ne_50m_admin_1_states_provinces', 'ne_10m_populated_places_simple'];
for (const f of files) {
  const p = path.join(src, f + '.geojson');
  if (!fs.existsSync(p)) {
    console.log('downloading', f);
    const res = await fetch(NE + f + '.geojson');
    if (!res.ok) throw new Error(`download failed ${f}: ${res.status}`);
    fs.writeFileSync(p, Buffer.from(await res.arrayBuffer()));
  }
}

// Natural Earth ADM0_A3 -> the id used by the app (ISO 3166 alpha-3 where one exists).
// Tiny or breakaway units are folded into the country most maps show them as part of.
export const REMAP = {
  SDS: 'SSD', SAH: 'ESH', KOS: 'XKX', PSX: 'PSE', ALD: 'ALA',
  SOL: 'SOM', CYN: 'CYP', IOA: 'AUS', ATC: 'AUS', KAS: 'IND',
};
const toId = (a3) => REMAP[a3] || a3;

const read = (f) => JSON.parse(fs.readFileSync(path.join(src, f + '.geojson'), 'utf8'));
const tmp = fs.mkdtempSync(path.join(src, 'tmp-'));

// ---- countries ----
const countries = read('ne_50m_admin_0_countries');
const colorOf = {};
const popOf = {};
for (const f of countries.features) {
  const p = f.properties;
  const id = toId(p.ADM0_A3);
  if (!colorOf[id] || p.ADM0_A3 === id) colorOf[id] = p.MAPCOLOR7;
  if (!popOf[id] || p.ADM0_A3 === id) popOf[id] = Math.round(p.POP_EST || 0);
  f.properties = { id };
}
fs.writeFileSync(path.join(tmp, 'countries.json'), JSON.stringify(countries));

// ---- states / provinces (Natural Earth 50m covers 9 large countries) ----
const admin1 = read('ne_50m_admin_1_states_provinces');
const stateMeta = {};
for (const f of admin1.features) {
  const p = f.properties;
  const country = toId(p.adm0_a3);
  const id = p.iso_3166_2 && !p.iso_3166_2.endsWith('~') ? p.iso_3166_2 : `${p.iso_a2}-${p.postal || p.adm1_code}`;
  if (stateMeta[id]) throw new Error('duplicate state id ' + id);
  stateMeta[id] = { n: p.name_en || p.name, c: country, t: p.type_en || 'State' };
  f.properties = { id };
}
fs.writeFileSync(path.join(tmp, 'states.json'), JSON.stringify(admin1));

const mapshaper = path.join(root, 'node_modules', '.bin', 'mapshaper');
execFileSync(mapshaper, [
  '-i', path.join(tmp, 'countries.json'), 'name=countries',
  '-dissolve', 'id',
  '-simplify', '12%', 'keep-shapes',
  '-o', path.join(out, 'world.topo.json'), 'format=topojson', 'quantization=50000',
], { stdio: 'inherit' });
execFileSync(mapshaper, [
  '-i', path.join(tmp, 'states.json'), 'name=states',
  '-simplify', '10%', 'keep-shapes',
  '-o', path.join(out, 'states.topo.json'), 'format=topojson', 'quantization=50000',
], { stdio: 'inherit' });

// ---- country metadata ----
const wc = require('world-countries');
const wcId = (id) => (id === 'XKX' ? 'UNK' : id);
const ids = [...new Set(countries.features.map((f) => f.properties.id))];
const continentOf = (c) => {
  if (!c) return 'Other';
  if (c.region === 'Americas') return ['South America'].includes(c.subregion) ? 'South America' : 'North America';
  if (c.region === 'Antarctic') return 'Antarctica';
  return c.region;
};
const countryMeta = {};
for (const id of ids) {
  const c = wc.find((x) => x.cca3 === wcId(id));
  const neName = countries.features.find((f) => f.properties.id === id);
  if (!c) console.warn('no metadata for', id, neName && '');
  countryMeta[id] = {
    n: c ? c.name.common : id,
    a2: c ? c.cca2 : '',
    k: continentOf(c),
    cap: c?.capital?.[0] || '',
    cur: c ? Object.values(c.currencies || {}).map((x) => x.name).join(', ') : '',
    lang: c ? Object.values(c.languages || {}).slice(0, 3).join(', ') : '',
    s: c ? Boolean(c.unMember || ['VAT', 'PSE'].includes(c.cca3)) : false,
    col: colorOf[id] || 1,
    pop: popOf[id] || 0,
    area: c && c.area > 0 ? Math.round(c.area) : 0,
    dial: c?.idd?.root ? c.idd.root + (c.idd.suffixes?.length === 1 ? c.idd.suffixes[0] : '') : '',
    left: c?.car?.side === 'left',
    bord: c ? (c.borders || []).map((b) => (b === 'UNK' ? 'XKX' : b)).filter((b) => ids.includes(b)) : [],
    alt: c ? [c.name.official, ...(c.altSpellings || [])].filter((s) => s.length > 3).slice(0, 4) : [],
  };
}
fs.writeFileSync(path.join(root, 'src', 'data', 'countries.json'), JSON.stringify(countryMeta));

// ---- flags (from world-countries), one small file per country, fetched only when a place is opened ----
const flagDir = path.join(root, 'public', 'flags');
fs.rmSync(flagDir, { recursive: true, force: true });
fs.mkdirSync(flagDir, { recursive: true });
const wcData = path.join(path.dirname(require.resolve('world-countries/package.json')), 'data');
let flagCount = 0;
for (const id of ids) {
  const from = path.join(wcData, wcId(id).toLowerCase() + '.svg');
  if (fs.existsSync(from)) {
    fs.copyFileSync(from, path.join(flagDir, id + '.svg'));
    flagCount++;
  }
}
console.log('flags', flagCount);
fs.writeFileSync(path.join(root, 'src', 'data', 'states.json'), JSON.stringify(stateMeta));

// ---- cities ----
const places = read('ne_10m_populated_places_simple');
const cities = places.features
  .map((f) => f.properties)
  .filter((p) => p.pop_max >= 50000 || p.adm0cap === 1 || p.worldcity === 1)
  .map((p) => [
    String(p.ne_id),
    p.name,
    toId(p.adm0_a3),
    p.adm1name || '',
    Math.round(p.latitude * 1000) / 1000,
    Math.round(p.longitude * 1000) / 1000,
    p.pop_max,
    p.adm0cap === 1 ? 1 : 0,
  ])
  .filter((c) => countryMeta[c[2]])
  .sort((a, b) => b[6] - a[6]);
fs.writeFileSync(path.join(out, 'cities.json'), JSON.stringify(cities));

fs.rmSync(tmp, { recursive: true });
const size = (f) => (fs.statSync(path.join(out, f)).size / 1024).toFixed(0) + ' KB';
console.log(`countries ${ids.length}, sovereign ${Object.values(countryMeta).filter((c) => c.s).length}, states ${Object.keys(stateMeta).length}, cities ${cities.length}`);
console.log('world', size('world.topo.json'), '| states', size('states.topo.json'), '| cities.json', size('cities.json'));
