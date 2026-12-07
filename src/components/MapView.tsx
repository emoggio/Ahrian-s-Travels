import { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { select } from 'd3-selection';
import { zoom as d3zoom, zoomIdentity, ZoomBehavior, ZoomTransform } from 'd3-zoom';
import 'd3-transition';
import { MAP_H, MAP_W, Shape, graticulePath, project } from '../lib/geo';
import { Foil, PlaceKey, kindOf } from '../lib/model';
import { COUNTRIES, COUNTRIES_WITH_STATES, CityRow, STATES, allCities, getCity } from '../lib/places';
import { deepen, foilStops, revealColor } from '../lib/theme';
import { Flakes } from '../lib/flakes';
import { scrape } from '../lib/sound';

export type Mode = 'explore' | 'scratch';
export interface Insets { top: number; right: number; bottom: number; left: number }

export interface MapHandle {
  flyTo: (key: string, insets?: Partial<Insets>) => void;
  reset: () => void;
  zoomBy: (factor: number) => void;
  /** Plays the scratch-away animation from the middle of a place (used by buttons). */
  reveal: (key: string) => void;
}

interface Props {
  countries: Shape[];
  states: Shape[] | null;
  visited: ReadonlySet<string>;
  foil: Foil;
  dark: boolean;
  mode: Mode;
  readOnly?: boolean;
  selected: string | null;
  onSelect: (key: PlaceKey | null) => void;
  /** Rubbed through: return true if the place was newly marked. */
  onScratch?: (key: PlaceKey) => boolean;
  /** Fired once after the first user gesture, to unlock audio. */
  onGesture?: () => void;
}

const TAP_SLOP = 8; // px
const RUB_NEEDED = 26; // px of rubbing over one place before it reveals
const STATES_AT = 2.2; // relative zoom at which states become the thing you tap
const REVEAL_MS = 650;

// City dots shown at each relative zoom (always plus visited cities).
const cityMinPop = (r: number) => (r >= 24 ? 100_000 : r >= 12 ? 400_000 : r >= 6 ? 1_000_000 : r >= 3 ? 3_000_000 : Infinity);

interface Reveal { key: string; d: string; cx: number; cy: number; r: number; id: number }

export const MapView = memo(forwardRef<MapHandle, Props>(function MapView(
  { countries, states, visited, foil, dark, mode, readOnly, selected, onSelect, onScratch, onGesture },
  ref,
) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const gRef = useRef<SVGGElement>(null);
  const citiesRef = useRef<SVGGElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const flakesRef = useRef<Flakes | null>(null);
  const zoomRef = useRef<ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const tRef = useRef<ZoomTransform>(zoomIdentity);
  const fitRef = useRef(1); // scale at which the whole map width fits
  const sizeRef = useRef({ w: 0, h: 0 });
  const touchedRef = useRef(false); // user has moved the map; don't reset on resize
  const [rel, setRel] = useState(1); // tiered relative zoom, only updated when crossing a tier
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [hover, setHover] = useState<string | null>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const [reveals, setReveals] = useState<Reveal[]>([]);

  const modeRef = useRef(mode);
  modeRef.current = mode;
  const visitedRef = useRef(visited);
  visitedRef.current = visited;
  const relRef = useRef(rel);
  relRef.current = rel;
  const cb = useRef({ onSelect, onScratch, onGesture });
  cb.current = { onSelect, onScratch, onGesture };

  const shapeIndex = useMemo(() => {
    const m = new Map<string, Shape>();
    for (const s of countries) m.set('c:' + s.id, s);
    for (const s of states ?? []) m.set('s:' + s.id, s);
    return m;
  }, [countries, states]);
  // Tiny countries (Malta, Singapore...) get a tap radius so they can be hit with a finger.
  const smallCountries = useMemo(() => countries.filter((s) => s.area < 6), [countries]);

  const tierOf = (k: number) => {
    const r = k / fitRef.current;
    return r >= 24 ? 24 : r >= 12 ? 12 : r >= 6 ? 6 : r >= 3 ? 3 : r >= STATES_AT ? STATES_AT : 1;
  };

  const sizeCityDots = useCallback(() => {
    const g = citiesRef.current;
    if (!g) return;
    const k = tRef.current.k;
    for (const c of g.children as unknown as SVGCircleElement[]) {
      const px = c.classList.contains('visited') ? 4.5 : c.classList.contains('faint') ? 2.2 : 3.2;
      c.setAttribute('r', String(px / k));
    }
  }, []);

  const applyTransform = useCallback((t: ZoomTransform) => {
    tRef.current = t;
    gRef.current?.setAttribute('transform', t.toString());
    sizeCityDots();
    const tier = tierOf(t.k);
    if (tier !== relRef.current) setRel(tier);
  }, [sizeCityDots]);

  // ---- zoom behaviour (layout effect so it exists before the first resize callback) ----
  useLayoutEffect(() => {
    const svg = svgRef.current!;
    const z = d3zoom<SVGSVGElement, unknown>()
      .filter((e: Event & { button?: number; ctrlKey?: boolean; touches?: TouchList }) => {
        if (e.type === 'wheel') return true;
        // Fingers are handled by the pointer code below (one map of live fingers, so a
        // second finger landing mid-rub cannot make the map jump). d3 keeps wheel and mouse.
        if (e.type.startsWith('touch')) return false;
        if (modeRef.current === 'scratch') return false; // mouse drag scratches
        return !e.button && !e.ctrlKey;
      })
      .on('start', (e) => {
        if (e.sourceEvent) touchedRef.current = true;
      })
      .on('zoom', (e) => applyTransform(e.transform));
    zoomRef.current = z;
    select(svg).call(z);
    // Keep the page itself from scrolling or pinch-zooming under the map (older iOS ignores touch-action).
    const wrap = wrapRef.current!;
    const block = (e: Event) => {
      if (e.cancelable) e.preventDefault();
    };
    wrap.addEventListener('touchmove', block, { passive: false });
    wrap.addEventListener('gesturestart', block);
    wrap.addEventListener('gesturechange', block);
    return () => {
      select(svg).on('.zoom', null);
      wrap.removeEventListener('touchmove', block);
      wrap.removeEventListener('gesturestart', block);
      wrap.removeEventListener('gesturechange', block);
    };
  }, [applyTransform]);

  // Double-tap/double-click zoom only when exploring (quick rubs would trigger it otherwise).
  useEffect(() => {
    const z = zoomRef.current;
    if (!z || !svgRef.current) return;
    const sel = select(svgRef.current);
    if (mode === 'explore') sel.call(z);
    else sel.on('dblclick.zoom', null);
  }, [mode]);

  // ---- size ----
  const fitInitial = useCallback((w: number, h: number) => {
    const z = zoomRef.current;
    if (!z || !svgRef.current || !w || !h) return;
    const fit = w / MAP_W;
    fitRef.current = fit;
    // On a phone in portrait the whole world is a thin strip: start larger, centred on 15°E.
    const k = Math.max(fit, Math.min((h * 0.5) / MAP_H, fit * 3));
    z.scaleExtent([Math.min(fit, h / MAP_H) * 0.9, fit * 60]);
    z.translateExtent([[-MAP_W * 0.15, -MAP_H * 0.25], [MAP_W * 1.15, MAP_H * 1.25]]);
    const centre = project(15, 22)!;
    const t = zoomIdentity.translate(w / 2 - centre[0] * k, h / 2 - centre[1] * k).scale(k);
    select(svgRef.current).call(z.transform, t);
  }, []);

  useLayoutEffect(() => {
    const el = wrapRef.current!;
    const ro = new ResizeObserver(([entry]) => {
      const { width: w, height: h } = entry.contentRect;
      if (Math.abs(w - sizeRef.current.w) < 1 && Math.abs(h - sizeRef.current.h) < 1) return;
      const first = sizeRef.current.w === 0;
      sizeRef.current = { w, h };
      setSize({ w, h });
      if (canvasRef.current) {
        flakesRef.current ??= new Flakes(canvasRef.current);
        flakesRef.current.resize(w, h);
      }
      if (first || !touchedRef.current) fitInitial(w, h);
      else {
        fitRef.current = w / MAP_W;
        zoomRef.current?.scaleExtent([Math.min(w / MAP_W, h / MAP_H) * 0.9, (w / MAP_W) * 60]);
      }
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      flakesRef.current?.destroy();
    };
  }, [fitInitial]);

  // ---- imperative API ----
  useImperativeHandle(ref, () => ({
    flyTo(key, insets) {
      const z = zoomRef.current;
      const svg = svgRef.current;
      if (!z || !svg) return;
      const { w, h } = sizeRef.current;
      const ins = { top: 72, right: 16, bottom: 16, left: 16, ...insets };
      const vw = Math.max(80, w - ins.left - ins.right);
      const vh = Math.max(80, h - ins.top - ins.bottom);
      let cx: number, cy: number, k: number;
      const shape = shapeIndex.get(key);
      if (shape) {
        const [[x0, y0], [x1, y1]] = shape.main;
        cx = (x0 + x1) / 2;
        cy = (y0 + y1) / 2;
        k = 0.8 / Math.max((x1 - x0) / vw, (y1 - y0) / vh, 1e-6);
        k = Math.min(k, fitRef.current * 30);
        if (kindOf(key) === 's') k = Math.max(k, fitRef.current * STATES_AT * 1.05);
      } else {
        const city = getCity(key.slice(2));
        const p = city && project(city[5], city[4]);
        if (!p) return;
        [cx, cy] = p;
        k = Math.max(tRef.current.k, fitRef.current * 7);
      }
      const [kmin, kmax] = z.scaleExtent();
      k = Math.max(kmin, Math.min(kmax, k));
      touchedRef.current = true;
      const t = zoomIdentity.translate(ins.left + vw / 2 - cx * k, ins.top + vh / 2 - cy * k).scale(k);
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
      select(svg).transition().duration(reduced ? 0 : 700).call(z.transform, t);
    },
    reset() {
      touchedRef.current = false;
      fitInitial(sizeRef.current.w, sizeRef.current.h);
    },
    reveal(key) {
      const shape = shapeIndex.get(key);
      if (!shape) return;
      const t = tRef.current;
      const x = t.applyX(shape.centroid[0]), y = t.applyY(shape.centroid[1]);
      revealRef.current(key, x, y);
      flakesRef.current?.emit(x, y, foilStops(foilRef.current, darkRef.current), 16);
    },
    zoomBy(f) {
      const z = zoomRef.current;
      if (z && svgRef.current) select(svgRef.current).transition().duration(250).call(z.scaleBy, f);
    },
  }), [shapeIndex, fitInitial]);

  // ---- hit testing ----
  const toMap = (x: number, y: number) => tRef.current.invert([x, y]);

  const shownCities = useMemo(() => {
    const min = cityMinPop(rel);
    const out: CityRow[] = [];
    const seen = new Set<string>();
    for (const key of visited) {
      if (key.startsWith('t:')) {
        const c = getCity(key.slice(2));
        if (c) {
          out.push(c);
          seen.add(c[0]);
        }
      }
    }
    if (min !== Infinity) for (const c of allCities()) if ((c[6] >= min || (rel >= 3 && c[7])) && !seen.has(c[0])) out.push(c);
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rel, visited, countries]);

  const cityAt = (x: number, y: number, radius = 16): string | null => {
    let best: string | null = null;
    let bestD = radius;
    const t = tRef.current;
    for (const c of shownCities) {
      const p = project(c[5], c[4]);
      if (!p) continue;
      const d = Math.hypot(t.applyX(p[0]) - x, t.applyY(p[1]) - y);
      if (d < bestD) {
        bestD = d;
        best = 't:' + c[0];
      }
    }
    return best;
  };

  const shapeAt = (clientX: number, clientY: number): string | null => {
    const el = document.elementFromPoint(clientX, clientY) as Element | null;
    const key = el?.getAttribute?.('data-key');
    if (key) return key;
    // Missed everything: try tiny countries near the point.
    const rect = svgRef.current!.getBoundingClientRect();
    const x = clientX - rect.left, y = clientY - rect.top;
    let best: string | null = null;
    let bestD = 14;
    for (const s of smallCountries) {
      const d = Math.hypot(tRef.current.applyX(s.centroid[0]) - x, tRef.current.applyY(s.centroid[1]) - y);
      if (d < bestD) {
        bestD = d;
        best = 'c:' + s.id;
      }
    }
    return best;
  };

  const placeAt = (clientX: number, clientY: number, withCities: boolean): string | null => {
    const rect = svgRef.current!.getBoundingClientRect();
    const city = withCities ? cityAt(clientX - rect.left, clientY - rect.top) : null;
    return city ?? shapeAt(clientX, clientY);
  };

  // ---- pointer handling: taps and rubbing ----
  // Bound once: rebinding mid-gesture (every reveal changes the city list) would forget the fingers that are down.
  const placeAtRef = useRef(placeAt);
  placeAtRef.current = placeAt;
  useEffect(() => {
    const svg = svgRef.current!;
    const pointers = new Map<number, { x: number; y: number; touch: boolean }>();

    // ---- finger gestures: one finger pans when exploring, two fingers pan and pinch in either mode ----
    let gesture: { n: number; k0: number; m: [number, number]; d0: number } | null = null;
    const fingers = () => {
      const rect = svg.getBoundingClientRect();
      const pts = [...pointers.values()].filter((q) => q.touch).slice(0, 2);
      const mid: [number, number] = [0, 0];
      for (const q of pts) {
        mid[0] += (q.x - rect.left) / pts.length;
        mid[1] += (q.y - rect.top) / pts.length;
      }
      const d = pts.length === 2 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : 0;
      return { n: pts.length, mid, d };
    };
    /** (Re)anchors the gesture on the fingers down right now; called whenever one lands or lifts. */
    const anchor = () => {
      const f = fingers();
      if (f.n === 0 || (f.n === 1 && modeRef.current === 'scratch')) {
        gesture = null;
        return;
      }
      select(svg).interrupt();
      const t = tRef.current;
      gesture = { n: f.n, k0: t.k, m: t.invert(f.mid), d0: f.d };
    };
    const moveGesture = () => {
      const z = zoomRef.current;
      if (!gesture || !z) return;
      const f = fingers();
      if (f.n !== gesture.n) return anchor();
      const [kmin, kmax] = z.scaleExtent();
      const k = Math.max(kmin, Math.min(kmax, gesture.n === 2 && gesture.d0 > 10 ? (gesture.k0 * f.d) / gesture.d0 : gesture.k0));
      const { w, h } = sizeRef.current;
      const t = z.constrain()(zoomIdentity.translate(f.mid[0] - gesture.m[0] * k, f.mid[1] - gesture.m[1] * k).scale(k), [[0, 0], [w, h]], z.translateExtent());
      touchedRef.current = true;
      select(svg).call(z.transform, t);
    };
    let start: { x: number; y: number; t: number } | null = null;
    let moved = 0;
    let last: { x: number; y: number } | null = null;
    let cancelled = false;
    const rubbed = new Map<string, number>();

    const down = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      cb.current.onGesture?.();
      const touch = e.pointerType !== 'mouse';
      // A primary finger means no other finger is down: drop any that never reported lifting.
      if (touch && e.isPrimary) pointers.clear();
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, touch });
      if (touch) anchor();
      if (pointers.size > 1) {
        cancelled = true; // pinch: neither a tap nor a rub
        return;
      }
      cancelled = false;
      start = { x: e.clientX, y: e.clientY, t: performance.now() };
      last = { x: e.clientX, y: e.clientY };
      moved = 0;
      rubbed.clear();
    };

    const move = (e: PointerEvent) => {
      if (!pointers.has(e.pointerId)) {
        // hover tooltip (mouse only)
        if (e.pointerType === 'mouse' && svg.contains(e.target as Node)) {
          const key = placeAtRef.current(e.clientX, e.clientY, true);
          const rect = svg.getBoundingClientRect();
          setHover(key);
          if (tipRef.current) tipRef.current.style.transform = `translate(${e.clientX - rect.left}px, ${e.clientY - rect.top - 34}px) translateX(-50%)`;
        } else if (e.pointerType === 'mouse') setHover(null);
        return;
      }
      const held = pointers.get(e.pointerId)!;
      held.x = e.clientX;
      held.y = e.clientY;
      if (held.touch) moveGesture();
      if (!start || !last || cancelled || pointers.size > 1) return;
      const prevX = last.x, prevY = last.y;
      const step = Math.hypot(e.clientX - last.x, e.clientY - last.y);
      moved += step;
      last = { x: e.clientX, y: e.clientY };
      if (modeRef.current !== 'scratch' || readOnly) return;
      if (moved < 4) return;
      // Walk the segment so a quick swipe credits every place it crosses.
      const rect = svg.getBoundingClientRect();
      const n = Math.max(1, Math.ceil(step / 6));
      const fromX = prevX, fromY = prevY;
      for (let i = 1; i <= n; i++) {
        const cx = fromX + ((e.clientX - fromX) * i) / n;
        const cy = fromY + ((e.clientY - fromY) * i) / n;
        const key = placeAtRef.current(cx, cy, relRef.current >= 3);
        if (!key || visitedRef.current.has(key)) continue;
        const x = cx - rect.left, y = cy - rect.top;
        if (i === n) flakesRef.current?.emit(x, y, foilStops(foilRef.current, darkRef.current), 3);
        scrape();
        const total = (rubbed.get(key) ?? 0) + step / n;
        rubbed.set(key, total);
        const need = key.startsWith('t:') ? 8 : RUB_NEEDED;
        if (total >= need && cb.current.onScratch?.(key as PlaceKey)) {
          rubbed.set(key, -Infinity);
          revealRef.current(key, x, y);
          flakesRef.current?.emit(x, y, foilStops(foilRef.current, darkRef.current), 14);
        }
      }
    };

    const up = (e: PointerEvent) => {
      const wasTap = start && !cancelled && pointers.size === 1 && moved < TAP_SLOP && performance.now() - start.t < 600;
      pointers.delete(e.pointerId);
      anchor();
      if (pointers.size === 0) {
        if (wasTap) {
          const key = placeAtRef.current(e.clientX, e.clientY, true);
          cb.current.onSelect((key as PlaceKey) ?? null);
        }
        start = null;
        last = null;
      }
    };
    const cancel = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      anchor();
      cancelled = true;
      start = null;
    };
    const leave = () => setHover(null);

    svg.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    svg.addEventListener('pointerleave', leave);
    return () => {
      svg.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      svg.removeEventListener('pointerleave', leave);
    };
  }, [readOnly]);
  const revealRef = useRef<(key: string, x: number, y: number) => void>(() => undefined);

  const foilRef = useRef(foil);
  foilRef.current = foil;
  const darkRef = useRef(dark);
  darkRef.current = dark;

  // ---- reveal animation: a hole grows in a foil copy of the shape ----
  const revealId = useRef(0);
  const startReveal = (key: string, sx: number, sy: number) => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const shape = shapeIndex.get(key);
    if (!shape) return;
    const [cx, cy] = toMap(sx, sy);
    const [[x0, y0], [x1, y1]] = shape.bounds;
    const r = Math.max(Math.hypot(cx - x0, cy - y0), Math.hypot(cx - x1, cy - y1), Math.hypot(cx - x0, cy - y1), Math.hypot(cx - x1, cy - y0));
    const id = ++revealId.current;
    setReveals((list) => [...list, { key, d: shape.d, cx, cy, r, id }]);
  };
  revealRef.current = startReveal;
  useEffect(() => {
    if (!reveals.length) return;
    const t0 = performance.now();
    let raf = 0;
    const frame = (now: number) => {
      const p = Math.max(0, Math.min(1, (now - t0) / REVEAL_MS));
      const e = 1 - Math.pow(1 - p, 3);
      for (const r of reveals) {
        const c = document.getElementById(`reveal-hole-${r.id}`);
        c?.setAttribute('r', String(r.r * e));
      }
      if (p < 1) raf = requestAnimationFrame(frame);
      else setReveals((list) => list.filter((x) => !reveals.includes(x)));
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [reveals]);

  useEffect(() => sizeCityDots(), [shownCities, sizeCityDots]);

  // ---- render ----
  const foilFill = `url(#foil-${foil})`;
  const stateCountryVisited = (c: string) => visited.has('c:' + c);
  const statesActive = rel >= STATES_AT;
  const hoverName = hover ? nameOf(hover) : '';
  const selectedShape = selected ? shapeIndex.get(selected) : undefined;
  const selectedCity = selected?.startsWith('t:') ? getCity(selected.slice(2)) : undefined;

  return (
    <div ref={wrapRef} className="absolute inset-0 overflow-hidden" style={{ background: 'var(--ocean)' }}>
      <svg
        ref={svgRef}
        className={`map-svg absolute inset-0 h-full w-full ${mode === 'scratch' && !readOnly ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'}`}
        width={size.w}
        height={size.h}
        role="img"
        aria-label="World map. Use search to find and mark places."
      >
        <defs>
          <linearGradient id={`foil-${foil}`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2={MAP_W / 2} y2={MAP_H} spreadMethod="reflect">
            {foilStops(foil, dark).map((c, i, a) => (
              <stop key={i} offset={i / (a.length - 1)} stopColor={c} />
            ))}
          </linearGradient>
          <clipPath id="map-clip">
            <rect x={0} y={0} width={MAP_W} height={MAP_H} />
          </clipPath>
          {reveals.map((r) => (
            <mask id={`reveal-mask-${r.id}`} key={r.id} maskUnits="userSpaceOnUse" x={-MAP_W} y={-MAP_H} width={MAP_W * 3} height={MAP_H * 3}>
              <rect x={-MAP_W} y={-MAP_H} width={MAP_W * 3} height={MAP_H * 3} fill="white" />
              <circle id={`reveal-hole-${r.id}`} cx={r.cx} cy={r.cy} r={0} fill="black" />
            </mask>
          ))}
        </defs>
        <g ref={gRef}>
          <g clipPath="url(#map-clip)">
          <path d={graticulePath()} fill="none" stroke="var(--grid)" strokeWidth={0.6} pointerEvents="none" />
          <g>
            {countries.map((s) => {
              const key = 'c:' + s.id;
              const v = visited.has(key);
              const meta = COUNTRIES[s.id];
              return (
                <path
                  key={s.id}
                  d={s.d}
                  data-key={key}
                  className="land"
                  fill={v ? revealColor(meta?.col ?? 1, dark) : foilFill}
                />
              );
            })}
          </g>
          {states && (
            <g style={{ pointerEvents: statesActive ? 'auto' : 'none' }}>
              {states.map((s) => {
                const key = 's:' + s.id;
                const country = STATES[s.id]?.c;
                const v = visited.has(key);
                const base = country ? revealColor(COUNTRIES[country]?.col ?? 1, dark) : '#888';
                return (
                  <path
                    key={s.id}
                    d={s.d}
                    data-key={key}
                    className={`state-line ${v || (country && stateCountryVisited(country)) ? 'revealed' : ''}`}
                    fill={v ? deepen(base) : 'transparent'}
                    style={{ display: statesActive || v ? undefined : 'none' }}
                  />
                );
              })}
            </g>
          )}
          {reveals.map((r) => (
            <path key={r.id} d={r.d} fill={foilFill} className="land" mask={`url(#reveal-mask-${r.id})`} pointerEvents="none" />
          ))}
          </g>
          {selectedShape && (
            <path d={selectedShape.d} fill="none" className="hovered" pointerEvents="none" />
          )}
          <g ref={citiesRef} pointerEvents="none">
            {shownCities.map((c) => {
              const p = project(c[5], c[4]);
              if (!p) return null;
              const v = visited.has('t:' + c[0]);
              const inVisitedCountry = visited.has('c:' + c[2]);
              return <circle key={c[0]} cx={p[0]} cy={p[1]} r={1} className={`city-dot ${v ? 'visited' : inVisitedCountry || rel >= 6 ? '' : 'faint'}`} />;
            })}
          </g>
          {selectedCity && (() => {
            const p = project(selectedCity[5], selectedCity[4]);
            return p ? <circle cx={p[0]} cy={p[1]} r={7 / tRef.current.k} fill="none" stroke="rgb(var(--ink))" strokeWidth={2} pointerEvents="none" /> : null;
          })()}
        </g>
      </svg>
      <canvas ref={canvasRef} className="pointer-events-none absolute inset-0" />
      <div
        ref={tipRef}
        className="pointer-events-none absolute left-0 top-0 z-10 whitespace-nowrap rounded-sm bg-ink px-2 py-1 text-xs font-medium text-paper shadow-float"
        style={{ visibility: hoverName ? 'visible' : 'hidden' }}
      >
        {hoverName}
      </div>
    </div>
  );
}));

function nameOf(key: string): string {
  const id = key.slice(2);
  if (key.startsWith('c:')) return COUNTRIES[id]?.n ?? '';
  if (key.startsWith('s:')) return STATES[id]?.n ?? '';
  return getCity(id)?.[1] ?? '';
}

export { COUNTRIES_WITH_STATES };
