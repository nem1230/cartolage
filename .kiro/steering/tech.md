---
inclusion: always
---
# Tech

## Stack
- pnpm workspaces (`pnpm-workspace.yaml`: `skeleton`, `apps/*`). Apps depend on `@cartolage/skeleton` via `workspace:*`.
- TypeScript `strict: true` everywhere. No `any` in skeleton public types; use `unknown` and narrow.
- React + Vite per app. State: Zustand. Drag and drop: dnd-kit (keyboard sensors required).
- Map: MapLibre GL JS. Basemap: OpenFreeMap (no key). Keep OpenFreeMap / OpenMapTiles / OpenStreetMap attribution on.
- Geo math: Turf.js.
- Hosting: Netlify, one site per app. Detours uses Netlify Functions.
- Never use Google Maps/Places, Mapbox, Leaflet, Foursquare, or Yelp.

## Commands (run from repo root)
- `pnpm install`
- `pnpm typecheck` (runs `tsc --noEmit` in every package)
- `pnpm test` (Vitest, single run; never start watch mode)
- `pnpm dev:sunblock`, `pnpm dev:detours` (the user runs these, not the agent)
- `pnpm --filter <app> build`
- Detours with functions: `pnpm dlx netlify-cli dev --cwd apps/detours` (user runs it)

## Data
- **Sunblock: fixture data only, no runtime API calls.** `data/pipelines/sunblock/build.mjs` builds `apps/sunblock/public/data/tracts.geojson` and `manifest.json` from City of Phoenix Shade Study ArcGIS layers 1, 2, 4, 5 plus one PVWatts v8 call (`NREL_API_KEY` or `DEMO_KEY`).
- **Detours live:** browser → `/api/places` Netlify Function → Tripadvisor Terra API (`https://terra.tripadvisor.com/api`). Hard cap 20 upstream calls per request (12 planned: 4 Nearby box searches in a 2 × 1 grid × 2 categories, `size=9`, + top-8 reviews), concurrency ≤ 2, 8 s per call, 7 s overall deadline. Never more than 4 Nearby calls per request (Terra's search limit: 1/s, burst 5, account-wide). Live data only for a radius of 3 mi or less.
- **Detours fallback:** on error, 429, timeout, or missing key, or when the radius is over 3 mi (no function call; banner "Tripadvisor data is only available with radius of 3 miles or fewer…"), load `apps/detours/public/data/places.geojson` (one Overpass query + seeded synthetic ratings, `demo_data: true`) and set mode `"demo"`.
- Tripadvisor content is never written to disk, fixtures, tests, logs, or browser storage. Only `location_id` may be cached.
- Every adapter implements the skeleton `DataAdapter` contract and validates its output.
- Every source has a row in `data/SOURCES.md` before code uses it.

## Geo rules
- Coordinates are always `[lng, lat]` (GeoJSON order). Never `[lat, lng]`. Name tuples `LngLat`.
- Convert human input like "33.4484, -112.0740" (lat, lng) to `[-112.0740, 33.4484]` at the boundary.
- Validate lng ∈ [-180, 180], lat ∈ [-90, 90].
- Every distance or radius carries an explicit unit (`unit: 'mi' | 'km'`, or a suffix like `radiusMi`, `distanceKm`). No bare numbers.
- Distance = haversine (or Turf `distance`). Never Euclidean distance on degrees.
- Antimeridian and polar cases are out of scope but must not crash.

## Testing
- Vitest + fast-check. Property files: `*.property.test.ts`. Example tests: `*.test.ts`.
- Properties for invariants, unit tests for examples. Shared generators live in `skeleton/src/testing/`.
- Required properties are listed in each spec; implement them as real tasks, not optional.
- Network is mocked in tests. Mock responses use invented sample data only, never real Tripadvisor content.
- A failing property is investigated (code, test, or requirement), never deleted or weakened to pass.

## Secrets policy
- Keys live only in `.env` (gitignored) and Netlify environment variables. `.env.example` lists names with empty values.
- Server-only keys (`TRIPADVISOR_API_KEY`, `TRIPADVISOR_REFERER`, `NREL_API_KEY`) never get a `VITE_` prefix and never reach client code.
- Never put keys in source, tests, fixtures, logs, `.kiro/` (including `settings/mcp.json`), commits, or chat output.
- Never read, print, or edit `.env`. Ask the user to change it.
- The function sends `X-API-Key: TRIPADVISOR_API_KEY`, and `Referer: TRIPADVISOR_REFERER` only when it is set (optional; the key may be domain-restricted).

## Agent working rules
- Don't create summary, notes, or report markdown files unless asked.
- Don't create extra scripts or examples beyond the task.
- Don't add dependencies beyond the stack above without saying why.
- Keep changes scoped to the current spec task.
