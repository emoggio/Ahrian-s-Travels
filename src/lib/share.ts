// Share links carry the list of places in the URL hash, so nothing is uploaded anywhere.
// Notes, dates and photos are never included.
import { Foil, MapDoc, PlaceKey, idOf, kindOf, keyOf } from './model';
import { isTownId, registerTown } from './places';

export interface SharedMap {
  name: string;
  foil: Foil;
  keys: PlaceKey[];
}

const FOILS: Foil[] = ['gold', 'silver', 'rose', 'copper'];

const toB64url = (bytes: Uint8Array) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64url = (s: string) => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

export async function encodeShare(name: string, foil: Foil, doc: MapDoc): Promise<string> {
  const keys = Object.keys(doc.visits).sort();
  const payload = {
    n: name.slice(0, 40),
    f: FOILS.indexOf(foil),
    c: keys.filter((k) => kindOf(k) === 'c').map(idOf),
    s: keys.filter((k) => kindOf(k) === 's').map(idOf),
    t: keys.filter((k) => kindOf(k) === 't' && !isTownId(idOf(k))).map(idOf),
    // Towns outside the bundled list travel with their name and position.
    x: Object.values(doc.visits).flatMap((v) => (v.place ? [v.place] : [])),
  };
  if (!payload.x.length) delete (payload as { x?: unknown }).x;
  const json = new TextEncoder().encode(JSON.stringify(payload));
  if (typeof CompressionStream !== 'undefined') {
    try {
      return 'z' + toB64url(await pipe(json, new CompressionStream('deflate-raw')));
    } catch {
      /* fall through */
    }
  }
  return 'j' + toB64url(json);
}

export async function decodeShare(code: string): Promise<SharedMap | null> {
  try {
    let bytes = fromB64url(code.slice(1));
    if (code[0] === 'z') bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
    else if (code[0] !== 'j') return null;
    const p = JSON.parse(new TextDecoder().decode(bytes));
    const list = (a: unknown) => (Array.isArray(a) ? a.filter((x): x is string => typeof x === 'string' && x.length < 40) : []);
    const towns = (Array.isArray(p.x) ? p.x.slice(0, 2000) : []).map(registerTown).filter((id: string | null): id is string => !!id);
    return {
      name: typeof p.n === 'string' && p.n.trim() ? p.n.slice(0, 40) : 'A traveller',
      foil: FOILS[p.f] ?? 'gold',
      keys: [...list(p.c).map((id) => keyOf('c', id)), ...list(p.s).map((id) => keyOf('s', id)), ...list(p.t).map((id) => keyOf('t', id)), ...towns.map((id: string) => keyOf('t', id))],
    };
  } catch {
    return null;
  }
}

export const shareUrl = (code: string) => `${location.origin}${location.pathname}#/m/${code}`;
export const readShareCode = (hash = location.hash): string | null => {
  const m = /^#\/m\/([A-Za-z0-9_-]+)$/.exec(hash);
  return m ? m[1] : null;
};
