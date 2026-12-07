import { useId } from 'react';
import { Shape as S } from '../lib/geo';
import { foilStops } from '../lib/theme';
import { Foil } from '../lib/model';

/** A small silhouette of a country or state, drawn from its map outline. */
/** color undefined = still under foil. */
export function Silhouette({ shape, color, foil = 'gold', size = 44 }: { shape?: S; color?: string; foil?: Foil; size?: number }) {
  const id = 'sil' + useId().replace(/[^a-zA-Z0-9]/g, '');
  if (!shape) return <div className="shrink-0 rounded-md bg-sunk" style={{ width: size, height: size }} />;
  const [[x0, y0], [x1, y1]] = shape.main;
  const w = x1 - x0, h = y1 - y0;
  const pad = Math.max(w, h) * 0.08;
  const side = Math.max(w, h) + pad * 2;
  const vb = `${x0 + w / 2 - side / 2} ${y0 + h / 2 - side / 2} ${side} ${side}`;
  return (
    <div className="flex shrink-0 items-center justify-center rounded-md bg-sunk" style={{ width: size, height: size }} aria-hidden>
      <svg viewBox={vb} width={size - 10} height={size - 10}>
        {!color && (
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
              {foilStops(foil, false).map((c, i, a) => <stop key={i} offset={i / (a.length - 1)} stopColor={c} />)}
            </linearGradient>
          </defs>
        )}
        <path d={shape.d} fill={color ?? `url(#${id})`} />
      </svg>
    </div>
  );
}
