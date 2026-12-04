# Cartolage: one map skeleton, two apps

Cartolage (`@cartolage/skeleton`) is a TypeScript template for map apps that pick an area, fetch data for it, score each item with an explainable weighted model, show the ranking on a map, and let people act on it. Two apps are built on it. **Sunblock** ranks Phoenix census tracts for tree planting or rooftop solar. **Detours** ranks places around downtown Phoenix and builds a 1–3 day itinerary.

## Live links

- Sunblock: https://cartolage-sunblock.netlify.app/
- Detours: https://cartolage-detours.netlify.app/
- Demo video: ____

No login and no keys are needed to use either app.

## Screenshots

____

## Quick start

You need Node.js and pnpm. Commands run from the repo root.

```sh
pnpm install

pnpm --filter sunblock dev     # Sunblock at the URL Vite prints
pnpm --filter detours dev      # Detours (demo data: the live function isn't running)

pnpm typecheck                 # tsc --noEmit in every package
pnpm test                      # Vitest + fast-check, single run
pnpm exec playwright install chromium   # once, before the first e2e or demo run
pnpm test:e2e                  # Playwright, against local preview builds
```

**Detours with live Tripadvisor data locally:** run it through Netlify so the `/api/places` function is available. The Tripadvisor variables below must be set for the function.

```sh
pnpm dlx netlify-cli dev --cwd apps/detours
```

**Recording the demo video:**

```sh
pnpm demo:record    # local preview builds, demo data
DEMO_SUNBLOCK_URL=https://… DEMO_DETOURS_URL=https://… pnpm demo:record   # deployed sites
./video/convert.sh  # video/raw/*.webm → video/mp4/*.mp4
```

The demo scripts live in `video/demo/`. Recording against the deployed Detours site makes live Tripadvisor requests (one per Detours scene).

## Environment variables

Copy `.env.example` to `.env` for local use. Never commit `.env`.

| Name | Used by | Notes |
|---|---|---|
| `TRIPADVISOR_API_KEY` | Detours `places` Netlify Function | Required for live mode. Sent as the `X-API-Key` header. |
| `TRIPADVISOR_REFERER` | Detours `places` Netlify Function | Optional. Sent as the `Referer` header only when set (for a domain-restricted key). |
| `NREL_API_KEY` | Sunblock data pipeline | Optional. Falls back to NREL's `DEMO_KEY`. |

These keys are **server-side only**:
- Never give them a `VITE_` prefix. Vite exposes anything prefixed `VITE_` to the browser.
- On Netlify, set the Tripadvisor variables on the Detours site and scope them to Functions.

Without a key, Detours falls back to demo data and says so in a banner.

## Data pipelines

Both apps ship prebuilt data in `apps/<app>/public/data/`, so nothing runs at build time. To rebuild:

```sh
node data/pipelines/sunblock/build.mjs   # → apps/sunblock/public/data/tracts.geojson + manifest.json
node data/pipelines/detours/build.mjs    # → apps/detours/public/data/places.geojson
```

- **Sunblock:** fetches the City of Phoenix Shade Study layers 1, 2, 4 and 5 (ArcGIS REST) and makes one PVWatts v8 call. It joins each tract to the source layers by geometry and records how often the source IDs agree.
- **Detours:** runs one OpenStreetMap Overpass query and adds seeded, deterministic synthetic ratings and review dates. Every place is marked `demo_data: true`.

Please run the pipelines sparingly; they call public services. Tests never call them: they test the exported functions with mocked fetches.

## Repo layout

```
skeleton/   @cartolage/skeleton: map shell, area utils, adapters, scoring, layers, collection, UI, defineApp()
apps/
  sunblock/ tract scoring, recommendations, shortlist
  detours/  place ranking, itinerary scheduler, Tripadvisor Netlify Function (netlify/functions/places/)
data/       pipelines/ (build scripts), fixtures/, SOURCES.md (every data source and its terms)
e2e/        Playwright end-to-end tests
video/      demo-video scenes (video/demo/), title cards, convert.sh
.kiro/      Kiro specs, steering, hooks, and agents
docs/       write-up, kickoff brief, Kiro journal and ADRs
```

Apps import only from `@cartolage/skeleton`, and the skeleton never imports from an app. A test (`skeleton/src/boundary.test.ts`) fails if app-specific names or imports leak into `skeleton/`.

## How it was built

Everything in the repo was built with Kiro, apart from a few hand fixes listed in the write-up.

- [docs/WRITEUP.md](docs/WRITEUP.md): how I used Kiro, the challenges, and the known limitations.
- [.kiro/specs/](.kiro/specs/): the requirements, design and tasks for each spec, including two Bugfix specs.
- [.kiro/steering/](.kiro/steering/): the rules Kiro followed.
- [docs/kiro-journal/](docs/kiro-journal/): the session log (`KIRO_LOG.md`), ADRs (`decisions/`), and the property-test catches.

## Credits & templates

- **Starter template:** both apps started from the stock Vite `react-ts` template. The workspace scaffold (`package.json`, `pnpm-workspace.yaml`, `skeleton/package.json`) was set up by hand.
- **Open-source libraries:** React, MapLibre GL JS, Zustand, dnd-kit, Turf.js, Vite, TypeScript, Vitest, fast-check, Playwright, ESLint, Prettier, and ffmpeg-static (video conversion only). Versions are in each `package.json`.
- **Data and attribution** (details and terms in [data/SOURCES.md](data/SOURCES.md)):
  - Map tiles: OpenFreeMap © OpenMapTiles, data © OpenStreetMap contributors.
  - Sunblock: © City Manager's Office, Office of Heat Response and Mitigation, City of Phoenix (Shade Study layers). These layers carry no explicit open license; they are used with attribution as public city data.
  - Solar: NREL (now NLR) PVWatts v8.
  - Detours live data: Tripadvisor (attribution, bubble rating images, and listing links shown in the app).
  - Detours demo data: © OpenStreetMap contributors (ODbL), with synthetic ratings labeled "Demo ratings".

## License

MIT License. Copyright (c) 2026 nem1230. See [LICENSE](LICENSE).
