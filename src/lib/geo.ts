import { geoNaturalEarth1, geoPath, geoGraticule10, GeoProjection } from 'd3-geo';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import type { Feature, Geometry } from 'geojson';

export const MAP_W = 1000;
const TOP_LAT = 84;
const BOTTOM_LAT = -57;
const PAD = 6;

// Natural Earth projection, rotated so the seam falls in the Bering Strait, cropped to
// the inhabited world (Antarctica's coast just peeks in at the bottom).
const projection: GeoProjection = geoNaturalEarth1().rotate([-11, 0]).fitWidth(MAP_W - PAD * 2, { type: 'Sphere' });
{
  const [tx, ty] = projection.translate();
  const top = projection([0, TOP_LAT])![1];
  projection.translate([tx + PAD, ty - top + PAD]);
}
export const MAP_H = Math.round(projection([0, BOTTOM_LAT])![1] + PAD);

export interface Shape {
  id: string;
  d: string;
  /** Bounding box in map units: [[x0, y0], [x1, y1]] */
  bounds: [[number, number], [number, number]];
  /** Area in map units, used to keep tiny countries tappable. */
  area: number;
  centroid: [number, number];
  /** Bounds of the largest polygon, for zooming to mainland France rather than France plus Guiana. */
  main: [[number, number], [number, number]];
}

export const getProjection = () => projection;

export const project = (lng: number, lat: number): [number, number] | null => getProjection()([lng, lat]);

function mainBounds(g: Geometry, path: ReturnType<typeof geoPath>): Shape['main'] {
  if (g.type !== 'MultiPolygon') return path.bounds(g) as Shape['main'];
  let best: Shape['main'] | null = null;
  let bestArea = -1;
  for (const coordinates of g.coordinates) {
    const poly = { type: 'Polygon' as const, coordinates };
    const a = path.area(poly);
    if (a > bestArea) {
      bestArea = a;
      best = path.bounds(poly) as Shape['main'];
    }
  }
  return best ?? (path.bounds(g) as Shape['main']);
}

function toShapes(topo: Topology, name: string): Shape[] {
  const path = geoPath(getProjection());
  const fc = feature(topo, topo.objects[name] as GeometryCollection) as unknown as { features: Feature<Geometry, { id: string }>[] };
  const shapes: Shape[] = [];
  for (const f of fc.features) {
    const d = path(f);
    if (!d || !f.properties?.id) continue;
    shapes.push({
      id: f.properties.id,
      d,
      bounds: path.bounds(f) as Shape['bounds'],
      area: path.area(f),
      centroid: path.centroid(f) as [number, number],
      main: mainBounds(f.geometry, path),
    });
  }
  return shapes;
}

async function fetchTopo(file: string): Promise<Topology> {
  const r = await fetch(`${import.meta.env.BASE_URL}data/${file}`);
  if (!r.ok) throw new Error(`Could not load ${file} (${r.status})`);
  return r.json();
}

let countriesP: Promise<Shape[]> | null = null;
let statesP: Promise<Shape[]> | null = null;
export const loadCountries = () => (countriesP ??= fetchTopo('world.topo.json').then((t) => toShapes(t, 'countries')).catch((e) => { countriesP = null; throw e; }));
export const loadStates = () => (statesP ??= fetchTopo('states.topo.json').then((t) => toShapes(t, 'states')).catch((e) => { statesP = null; throw e; }));

let graticule: string | null = null;
export const graticulePath = () => (graticule ??= geoPath(getProjection())(geoGraticule10()) || '');
export const spherePath = () => geoPath(getProjection())({ type: 'Sphere' }) || '';
