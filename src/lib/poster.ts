// Renders shareable pictures of the map: a wide one, and a tall 9:16 one for Instagram and
// TikTok stories that fills the height with numbers instead of empty paper.
import { MAP_H, MAP_W, Shape, graticulePath, project } from './geo';
import { Foil } from './model';
import { COUNTRIES, STATES, getCity } from './places';
import { deepen, foilStops, revealColor } from './theme';
import { Stats } from './stats';


export type PosterFormat = 'story' | 'wide';

interface Opts {
  countries: Shape[];
  states: Shape[] | null;
  visited: ReadonlySet<string>;
  foil: Foil;
  name: string;
  stats: Stats;
  format?: PosterFormat;
}

const PAPER = '#f6f5f0';
const INK = '#1c1b19';
const INK2 = '#605d57';
const INK3 = '#94908a';
const SERIF = '"Instrument Serif", Georgia, serif';
const SANS = '"Inter Variable", system-ui, sans-serif';

/** Draws the map with its top-left corner at (mx, my), mw wide. Returns its height. */
function drawMap(ctx: CanvasRenderingContext2D, mx: number, my: number, mw: number, { countries, states, visited, foil }: Opts): number {
  const s = mw / MAP_W;
  const mh = MAP_H * s;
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

  return mh;
}

const toBlob = (c: HTMLCanvasElement) =>
  new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not create the picture.'))), 'image/png'));

export async function renderPoster(opts: Opts): Promise<Blob> {
  await Promise.all([document.fonts.load(`400 96px ${SERIF}`), document.fonts.load(`400 36px ${SANS}`), document.fonts.load(`600 36px ${SANS}`)]).catch(() => undefined);
  return opts.format === 'wide' ? renderWide(opts) : renderStory(opts);
}

function renderWide(opts: Opts): Promise<Blob> {
  const { name, stats } = opts;
  const W = 2400;
  const mx = 120, my = 300, mw = W - 240;
  const mh = (MAP_H * mw) / MAP_W;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = Math.round(my + mh + 220);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, c.width, c.height);
  drawMap(ctx, mx, my, mw, opts);

  ctx.fillStyle = INK;
  ctx.textBaseline = 'alphabetic';
  ctx.font = `400 124px ${SERIF}`;
  ctx.fillText(`${name}’s world`, mx, 200);
  ctx.font = `400 40px ${SANS}`;
  ctx.fillStyle = INK2;
  const parts = [
    `${stats.countries} of ${stats.totalCountries} countries`,
    `${stats.percent}% of the world`,
    stats.cities ? `${stats.cities} ${stats.cities === 1 ? 'city' : 'cities'}` : '',
    stats.statesTotal ? `${stats.statesTotal} states and provinces` : '',
  ].filter(Boolean);
  ctx.fillText(parts.join('   ·   '), mx, my + mh + 110);
  return toBlob(c);
}

/** Flags of the visited countries, if the browser lets a canvas with them be saved. */
async function loadFlags(ids: string[]): Promise<Map<string, HTMLImageElement>> {
  const out = new Map<string, HTMLImageElement>();
  await Promise.all(
    ids.map(
      (id) =>
        new Promise<void>((done) => {
          const img = new Image();
          img.onload = () => {
            if (img.naturalWidth > 0) out.set(id, img);
            done();
          };
          img.onerror = () => done();
          img.src = `${import.meta.env.BASE_URL}flags/${id}.svg`;
        }),
    ),
  );
  try {
    const t = document.createElement('canvas');
    t.width = t.height = 4;
    const tc = t.getContext('2d')!;
    for (const img of out.values()) tc.drawImage(img, 0, 0, 4, 4);
    tc.getImageData(0, 0, 1, 1);
  } catch {
    return new Map();
  }
  return out;
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, size: number, font: (px: number) => string): number {
  let px = size;
  ctx.font = font(px);
  while (px > 40 && ctx.measureText(text).width > maxWidth) ctx.font = font((px -= 4));
  return px;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * 1080 x 1920. Instagram and TikTok cover the top and bottom of a story with their own
 * buttons, so everything that matters sits between y = 230 and y = 1740.
 */
async function renderStory(opts: Opts): Promise<Blob> {
  const { name, stats, visited } = opts;
  const W = 1080, H = 1920, X = 84, R = W - X;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = 'alphabetic';

  const label = (text: string, x: number, y: number, align: CanvasTextAlign = 'left') => {
    ctx.font = `600 24px ${SANS}`;
    ctx.fillStyle = INK3;
    ctx.textAlign = align;
    try {
      (ctx as unknown as { letterSpacing: string }).letterSpacing = '3px';
    } catch {
      /* older browsers */
    }
    ctx.fillText(text.toUpperCase(), x, y);
    try {
      (ctx as unknown as { letterSpacing: string }).letterSpacing = '0px';
    } catch {
      /* ignore */
    }
    ctx.textAlign = 'left';
  };

  // title
  label('Scratch map', X, 262);
  const title = `${name}’s world`;
  fitText(ctx, title, R - X, 124, (px) => `400 ${px}px ${SERIF}`);
  ctx.fillStyle = INK;
  ctx.fillText(title, X, 384);

  // headline number, with the smaller numbers beside it
  ctx.font = `400 280px ${SERIF}`;
  const big = String(stats.countries);
  ctx.fillText(big, X - 8, 640);
  const bx = X + ctx.measureText(big).width + 28;
  ctx.font = `400 44px ${SANS}`;
  ctx.fillStyle = INK;
  ctx.fillText(stats.countries === 1 ? 'country' : 'countries', bx, 516);
  ctx.fillStyle = INK2;
  ctx.font = `400 32px ${SANS}`;
  ctx.fillText(`of ${stats.totalCountries} · ${stats.percent}% of the world`, bx, 568);
  const small = [
    stats.cities ? `${stats.cities} ${stats.cities === 1 ? 'city' : 'cities'}` : '',
    stats.statesTotal ? `${stats.statesTotal} ${stats.statesTotal === 1 ? 'state' : 'states'}` : '',
    stats.territories ? `${stats.territories} ${stats.territories === 1 ? 'territory' : 'territories'}` : '',
  ].filter(Boolean);
  while (small.length && ctx.measureText(small.join(' · ')).width > R - bx) small.pop();
  if (small.length) ctx.fillText(small.join(' · '), bx, 616);

  // map, edge to edge
  const mh = drawMap(ctx, 30, 690, W - 60, opts);
  let y = 690 + mh + 72;

  // continents, two columns of bars
  label('Continents', X, y);
  label(`${stats.continentsVisited} of ${stats.continents.length}`, R, y, 'right');
  y += 24;
  const conts = stats.continents;
  const colW = (R - X - 56) / 2;
  const rows = Math.ceil(conts.length / 2);
  conts.forEach((k, i) => {
    const cx = X + (i % 2) * (colW + 56);
    const cy = y + Math.floor(i / 2) * 78;
    ctx.font = `400 30px ${SANS}`;
    ctx.fillStyle = k.visited ? INK : INK3;
    ctx.fillText(k.name, cx, cy + 40);
    ctx.textAlign = 'right';
    ctx.fillStyle = k.visited ? INK2 : INK3;
    ctx.fillText(`${k.visited}/${k.total}`, cx + colW, cy + 40);
    ctx.textAlign = 'left';
    roundRect(ctx, cx, cy + 56, colW, 8, 4);
    ctx.fillStyle = 'rgba(28,27,25,0.08)';
    ctx.fill();
    if (k.visited) {
      roundRect(ctx, cx, cy + 56, Math.max(8, (colW * k.visited) / k.total), 8, 4);
      ctx.fillStyle = INK;
      ctx.fill();
    }
  });
  y += rows * 78 + 56;

  // flags of the countries, all of them
  const ids = [...visited].filter((k) => k.startsWith('c:')).map((k) => k.slice(2)).sort((a, b) => (COUNTRIES[a]?.n ?? a).localeCompare(COUNTRIES[b]?.n ?? b));
  const bottom = 1740;
  if (ids.length) {
    const flags = await loadFlags(ids);
    const have = ids.filter((id) => flags.has(id));
    const widthOf = (id: string, fh: number) => {
      const img = flags.get(id)!;
      return Math.round(fh * Math.min(2, Math.max(1, img.naturalWidth / img.naturalHeight)));
    };
    // Every flag is shown. They start large and shrink until all of them fit above the bottom buttons.
    const rowsAt = (fh: number, gap: number) => {
      let rows = 1, fx = X;
      for (const id of have) {
        const fw = widthOf(id, fh);
        if (fx + fw > R && fx > X) {
          rows++;
          fx = X;
        }
        fx += fw + gap;
      }
      return rows;
    };
    let fh = 56;
    const gapOf = (h: number) => Math.max(5, Math.round(h * 0.26));
    while (fh > 16 && rowsAt(fh, gapOf(fh)) * (fh + gapOf(fh)) - gapOf(fh) > bottom - y) fh -= 2;
    const gap = gapOf(fh);
    let fx = X, fy = y, drawn = 0;
    for (const id of have) {
      const img = flags.get(id)!;
      const fw = widthOf(id, fh);
      if (fx + fw > R && fx > X) {
        fx = X;
        fy += fh + gap;
      }
      // Only with a huge number of countries: stop at the bottom and say how many are left.
      if (fy + fh > bottom) {
        ctx.font = `400 26px ${SANS}`;
        ctx.fillStyle = INK2;
        ctx.fillText(`+${have.length - drawn}`, R - 70, fy - gap - 4);
        break;
      }
      const r = Math.max(2, Math.round(fh / 8));
      ctx.save();
      roundRect(ctx, fx, fy, fw, fh, r);
      ctx.clip();
      ctx.drawImage(img, fx, fy, fw, fh);
      ctx.restore();
      roundRect(ctx, fx, fy, fw, fh, r);
      ctx.strokeStyle = 'rgba(28,27,25,0.12)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      fx += fw + gap;
      drawn++;
    }
    if (!drawn) {
      // No flags (blocked or offline): the names instead.
      ctx.font = `400 30px ${SANS}`;
      ctx.fillStyle = INK2;
      const names = ids.map((id) => COUNTRIES[id]?.n ?? id);
      let text = '', ty = y + 30, n = 0;
      for (const nm of names) {
        const next = text ? `${text} · ${nm}` : nm;
        if (ctx.measureText(next).width > R - X) {
          ctx.fillText(text, X, ty);
          ty += 46;
          text = nm;
          if (ty > bottom) break;
        } else text = next;
        n++;
      }
      if (ty <= bottom && text) ctx.fillText(text, X, ty);
      void n;
    }
  }
  return toBlob(c);
}
