# Scratch map (Ahrian's Travels)

A scratch-off travel map, built as a personal present for a friend. Static site on GitHub Pages; every user's map is stored only in their own browser. Rebuilt in December 2026 from a buggy first version.

## Run

- Install: `npm install`
- Dev: `npm run dev` (preview config in `.claude/launch.json`, port 5178)
- Test: `npm test` (Vitest, `src/lib/logic.test.ts`)
- Build: `npm run build` (tsc + Vite into `dist/`)
- Map data: `npm run build:data` (downloads Natural Earth into `data-src/`, git-ignored, writes `public/data/*.json` and `src/data/*.json`)
- Deploy: push to `main`; `.github/workflows/deploy.yml` tests, builds and publishes to https://emoggio.github.io/Ahrian-s-Travels/. A push is a live release.

## Stack

React 19, TypeScript, Vite, Tailwind 3 with CSS-variable tokens (`src/index.css`), d3-geo/d3-zoom on SVG, topojson, idb-keyval, motion (sheets), lucide icons, Instrument Serif (headings) + Inter (self-hosted via fontsource).

## Layout

- `src/lib/`: no React. `places.ts` (ids, search), `geo.ts` (projection), `storage.ts` (IndexedDB), `backup.ts` (backup files + import of the first version's data), `share.ts` (link codec), `stats.ts`, `poster.ts`.
- `src/state/useTravel.ts`: the one place that changes a map. `src/components/MapView.tsx`: rendering, zoom, tap and rub hit-testing.
- Place keys: `c:<ISO3>`, `s:<ISO 3166-2>`, `t:<Natural Earth ne_id>`, and `t:g<lat*1000>_<lng*1000>` for a town outside the bundled list. Changing them breaks saved maps and share links.
- `src/lib/towns.ts`: online town search. `src/data/lore.ts`: hand-written greetings, landmarks and facts. `public/flags/`: one SVG per country, written by `build:data`.

## Decisions

- **No server** (owner's choice): device-only storage, backups for moving devices, share links carry the place list in the URL hash. No login beyond local profiles with an optional PIN.
- Small towns come from Photon (OpenStreetMap) at search time, as the first version did; only the typed text is sent. A town outside the bundled list is saved with its visit (`Visit.place`), and travels in backups and share links, so it never needs the network again.
- The place panel shows a flag, a greeting, facts from `countries.json` and hand-written lore. Lore must be well established; when unsure, leave it out (the first version's trivia had errors).
- A state or city marks its country too; removing a country removes its states and cities (with Undo).
- Rubbing never un-scratches; removal only from the place sheet.
- The covering is matte (Sand, Stone, Blush, Clay; stored under the old keys `gold`, `silver`, `rose`, `copper`), not a shiny metallic gradient: the owner found gold leaf tacky. Revealed colours are a muted atlas set indexed by Natural Earth MAPCOLOR7 (`src/lib/theme.ts`); they are decoration, not a data encoding. Borders are drawn in the ocean colour so countries read as tiles.
- Finger gestures are handled in `MapView.tsx` with pointer events (one map of live fingers); d3-zoom only gets wheel and mouse. The pointer listeners are bound once, so nothing they read may come from a closure: use refs.
- Design follows the user's references (Unslop rules: quiet chrome, the foil map is the one rich surface, lucide icons, sentence case, no emoji).

## Watch out

- The origin `emoggio.github.io` is shared with the owner's other Pages sites. Namespace any localStorage key (`scratch-map:`); never call `localStorage.clear()` (the first version did on any crash).
- The first version's data (`scratch_map_visited_v1`) is left in place after import as a safety copy; `scratch-map:legacy-imported` marks it done.
- `REMAP` exists in both `scripts/build-data.mjs` and `src/lib/backup.ts`; keep them in step.
- The repository is public. Test data must be invented.
