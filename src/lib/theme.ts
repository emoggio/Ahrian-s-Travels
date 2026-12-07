import { Foil } from './model';

// The covering is matte, not shiny: three close tones give it a soft brushed look
// without the banded sheen of a metallic gradient. Each has a light and a dark set.
interface FoilDef { label: string; light: string[]; dark: string[] }

export const FOILS: Record<Foil, FoilDef> = {
  gold: { label: 'Sand', light: ['#d6c7a1', '#e0d3b1', '#d0c097'], dark: ['#6b665a', '#757063', '#635e52'] },
  silver: { label: 'Stone', light: ['#c9ccca', '#d6d8d6', '#c2c5c3'], dark: ['#5f6367', '#696d71', '#575b5f'] },
  rose: { label: 'Blush', light: ['#dfc5bc', '#e8d2ca', '#d9bcb2'], dark: ['#75635e', '#7f6d68', '#6c5a56'] },
  copper: { label: 'Clay', light: ['#d3b097', '#ddbea8', '#cca78d'], dark: ['#745f51', '#7e695b', '#6b5649'] },
};

export const foilStops = (foil: Foil, dark: boolean) => FOILS[foil][dark ? 'dark' : 'light'];
/** A CSS background for swatches and avatars. */
export const foilSwatch = (foil: Foil, dark = false) => {
  const [a, b, c] = foilStops(foil, dark);
  return `linear-gradient(135deg, ${b}, ${a} 55%, ${c})`;
};

// Colours revealed under the covering: a muted atlas set, indexed by Natural Earth
// MAPCOLOR7 (1-7) so neighbours differ. They are decoration, not a data encoding;
// each is clearly deeper and more colourful than any covering so "been there" reads at a glance.
const REVEAL = ['#5f89b3', '#cf8660', '#6f9f84', '#8f7fb5', '#cc8f9f', '#4f989b', '#c46f66'];
const REVEAL_DARK = ['#6f9cc9', '#d68f68', '#78ad90', '#a092cf', '#d795a8', '#58a8ab', '#d47a70'];

export const revealColor = (col: number, dark: boolean) => (dark ? REVEAL_DARK : REVEAL)[(col - 1 + 7) % 7];

/** A deeper shade for visited states inside a visited country. */
export function deepen(hex: string, amount = 0.2): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) => Math.round(c * (1 - amount));
  const r = f(n >> 16), g = f((n >> 8) & 255), b = f(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}
