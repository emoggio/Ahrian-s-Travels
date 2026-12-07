// Renders a shareable picture of the map with the headline numbers.
import { MAP_H, MAP_W, Shape, graticulePath, project } from './geo';
import { Foil } from './model';
import { COUNTRIES, STATES, getCity } from './places';
import { deepen, foilStops, revealColor } from './theme';
import { Stats } from './stats';

const W = 2400;

export async function renderPoster(opts: {
  countries: Shape[];
  states: Shape[] | null;
  visited: ReadonlySet<string>;
  foil: Foil;
  name: string;
  stats: Stats;
}): Promise<Blob> {
  const { countries, states, visited, foil, name, stats } = opts;
  await Promise.all([
    document.fonts.load('400 96px "Instrument Serif"'),
    document.fonts.load('400 36px "Inter Variable"'),
  ]).catch(() => undefined);

  const mx = 120, my = 300, mw = W - 240;
  const s = mw / MAP_W;
  const mh = MAP_H * s;
  const H = Math.round(my + mh + 220);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#f6f5f0';
  ctx.fillRect(0, 0, W, H);

  // map area
  ctx.save();
  ctx.translate(mx, my);
  ctx.scale(s, s);
  ctx.beginPath();
  ctx.rect(0, 0, MAP_W, MAP_H);
  ctx.clip();
  ctx.strokeStyle = 'rgba(60,60,50,0.07)';
  ctx.lineWidth = 0.6 / s;
  ctx.stroke(new Path2D(graticulePath()));

  // foil as repeated bands across the map, matching the on-screen sheen
  const stops = foilStops(foil, false);
  const grad = ctx.createLinearGradient(0, 0, MAP_W, MAP_H);
  [stops[0], stops[1], stops[2], stops[1], stops[0]].forEach((col, i) => grad.addColorStop(i / 4, col));

  ctx.lineJoin = 'round';
  for (const sh of countries) {
    const v = visited.has('c:' + sh.id);
    const p = new Path2D(sh.d);
    ctx.fillStyle = v ? revealColor(COUNTRIES[sh.id]?.col ?? 1, false) : grad;
    ctx.fill(p);
    ctx.strokeStyle = '#f6f5f0';
    ctx.lineWidth = 1.5 / s;
    ctx.stroke(p);
  }
  for (const sh of states ?? []) {
    if (!visited.has('s:' + sh.id)) continue;
    const country = STATES[sh.id]?.c;
    const p = new Path2D(sh.d);
    ctx.fillStyle = deepen(revealColor(COUNTRIES[country]?.col ?? 1, false));
    ctx.fill(p);
    ctx.strokeStyle = 'rgba(246,245,240,0.7)';
    ctx.lineWidth = 1 / s;
    ctx.stroke(p);
  }
  for (const key of visited) {
    if (!key.startsWith('t:')) continue;
    const city = getCity(key.slice(2));
    const pt = city && project(city[5], city[4]);
    if (!pt) continue;
    ctx.beginPath();
    ctx.arc(pt[0], pt[1], 5 / s, 0, Math.PI * 2);
    ctx.fillStyle = '#1c1b19';
    ctx.fill();
    ctx.lineWidth = 2.5 / s;
    ctx.strokeStyle = '#fffffc';
    ctx.stroke();
  }
  ctx.restore();

  // text
  ctx.fillStyle = '#1c1b19';
  ctx.textBaseline = 'alphabetic';
  ctx.font = '400 124px "Instrument Serif", Georgia, serif';
  ctx.fillText(`${name}’s world`, mx, 200);

  ctx.font = '400 40px "Inter Variable", system-ui, sans-serif';
  ctx.fillStyle = '#605d57';
  const parts = [
    `${stats.countries} of ${stats.totalCountries} countries`,
    `${stats.percent}% of the world`,
    stats.cities ? `${stats.cities} ${stats.cities === 1 ? 'city' : 'cities'}` : '',
    stats.statesTotal ? `${stats.statesTotal} states and provinces` : '',
  ].filter(Boolean);
  ctx.fillText(parts.join('   ·   '), mx, my + mh + 110);

  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not create the picture.'))), 'image/png'));
}
