# Scratch map

A scratch-off map of the places you've been, made as a present. The countries start covered in a matte sand-coloured foil; rub one with your finger (or mouse) and its colour shows through. States and provinces of the nine largest countries, about 4,200 cities, and any smaller town you search for can be scratched too.

Live at https://emoggio.github.io/Ahrian-s-Travels/

## What it does

- **Scratch or tap.** *Scratch* mode: rub a country to reveal it, two fingers to move and zoom. *Explore* mode: drag to move, tap a place to open it.
- **A page for every place.** Its flag, how to say hello, facts and what it is known for. Scratch it off, add when you went, notes and photos. Countries list the states and cities you've marked inside them.
- **Stats.** Countries out of 195, share of the world, continents, states per country, countries per year.
- **Share.** A link that shows your map read-only (places only; notes, dates and photos never leave the device), a tall picture sized for Instagram and TikTok stories with your numbers and flags, and a wide one to send or print.
- **Several travellers per device.** Each has their own map, foil colour and optional 4-digit PIN.
- **Backups.** Save a backup file and restore it on another phone or computer.
- Light and dark, four foil colours (sand, stone, blush, clay), and it can be added to the home screen.

## Where the data lives

Everything is stored in the browser (IndexedDB) on the device that made it. Your map is never uploaded. The one thing that leaves the device is the text typed into the search box: to find towns that are not in the built-in list, it is sent to [Photon](https://photon.komoot.io), a public search over OpenStreetMap. Offline, search still finds the built-in places. That means:

- Another person visiting the site sees their own, empty map, never yours.
- A map does not sync between devices by itself. Use **Share → Save backup**, then **Restore** on the other device.
- Browsers can clear storage for sites you haven't opened in a long time (Safari is strict about this). Adding the site to the iPhone home screen and keeping a backup avoids losing anything.
- The PIN keeps other people using the same device out. It is not encryption.

Maps saved by the first version of this site are found automatically and brought over the first time it opens.

## Development

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests (share links, backups, migration, stats, storage, search)
npm run build      # typecheck and build into dist/
npm run build:data # rebuild public/data and src/data from Natural Earth
```

Pushing to `main` deploys to GitHub Pages through `.github/workflows/deploy.yml`.

Map data: [Natural Earth](https://www.naturalearthdata.com/) (public domain); country facts and flags from [world-countries](https://github.com/mledoze/countries) (ODbL); town search by [Photon](https://photon.komoot.io) over © OpenStreetMap contributors.
