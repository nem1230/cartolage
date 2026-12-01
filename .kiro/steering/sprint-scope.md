---
inclusion: always
---
# Sprint scope (Nov 29 – Dec 3, 2026). This overrides PROJECT_CONTEXT.md wherever they differ.

Deadline: Fri Dec 4, 2:00 PM PT. Credit budget: 4,000 total. Build the MVP below and nothing else.

## Build
- **skeleton/** (`@cartolage/skeleton`): MapLibre map shell with OpenFreeMap tiles and attribution; area utils (radius in mi/km, bbox, haversine); adapter contract (static GeoJSON fixtures AND async live adapters with a fallback); layer registry (choropleth, points); explainable weighted scoring engine; collection (ordered buckets: add, remove, reorder, move, export CSV/JSON); UI shell (map + side panel, ranked list, weight sliders, "why ranked" breakdown, data-mode banner); `defineApp()`; design tokens with a dark "night map" option.
- **apps/sunblock/**: Phoenix census tracts. Choropleth layers: priority score, tree canopy %, per capita income, % BIPOC, solar opportunity. Click a tract to see the "why" breakdown. Weight sliders re-rank live. Recommendation per tract: Plant trees / Rooftop solar / Both / Built shade / Protect canopy. Shortlist grouped into phases with CSV export. "About the data" drawer with sources, assumptions, and limitations.
- **apps/detours/**: Phoenix plus a radius slider (5–60 mi), 1–3 days, interest weights (food, attractions). **Live Tripadvisor ratings and recent reviews**, with automatic fallback to demo data. Ranked places with a "why this pick" breakdown. Auto-build an itinerary. Drag and drop within and between days (dnd-kit, keyboard accessible). Flag conflicts (overlap, past end of day). Export JSON.

## Data
- **Sunblock (offline fixture, no runtime keys):** `data/pipelines/sunblock/build.mjs` fetches City of Phoenix Shade Study layers (ArcGIS REST, `outSR=4326`, `f=geojson`) and one PVWatts v8 value (`NREL_API_KEY`, or `DEMO_KEY`). It writes `apps/sunblock/public/data/tracts.geojson` and `manifest.json`.
- **Detours live mode:** Netlify Function `apps/detours/netlify/functions/places.ts` calls the Tripadvisor Terra API (`https://terra.tripadvisor.com/api`; the legacy Content API was retired 2026-08-31) server-side with the header `X-API-Key: TRIPADVISOR_API_KEY`, plus `Referer: TRIPADVISOR_REFERER` only when that variable is set (optional; the key may be domain-restricted).
  - Two Nearby calls (`GET /locations/nearby` with `radius`, `unit=MI`, `sort=rating`, `size=20`), one each for categories `restaurants` and `attractions`. The response carries coordinates, rating, rating count, `icon_url` (rating image), and the listing URL, so there is no Details phase and no ring of search points. Apply a haversine radius filter and dedupe by `id`.
  - Then reviews (`GET /locations/{id}/reviews?size=5`, ≤ 5 most recent, with published dates) for the top 10 places by Bayesian rating only.
  - Hard limits per plan request: **≤ 20 Tripadvisor calls (12 planned), concurrency ≤ 2, 8 s per call, 7 s overall deadline.** At the deadline the function returns partial results with `X-Partial: true` (unfinished reviews get no dates). Terra 429 → respond 429; Terra 401/403 → respond 502. The adapter then falls back to demo data.
  - **Caching: only `location_id` may be stored. Never write Tripadvisor content (names, ratings, reviews, coordinates) to disk, fixtures, tests, logs, or localStorage.**
  - Display: Tripadvisor attribution and the `rating_image_url` bubble image wherever its data appears, a link to each listing's `web_url`, and `<meta name="robots" content="noindex">` on the Detours page.
- **Detours fallback (demo mode):** `data/pipelines/detours/build.mjs` runs ONE OpenStreetMap Overpass query and adds **seeded, deterministic synthetic** ratings and review dates. It writes `apps/detours/public/data/places.geojson`. Use it when the function errors, returns 429 (daily limit), or has no key. The UI shows a banner: "Demo data: live Tripadvisor ratings unavailable."
- Show attribution everywhere data appears (Tripadvisor, OpenStreetMap, OpenFreeMap, City of Phoenix, NREL).

## Do NOT build (cut)
Foursquare, Yelp, Google anything, geocoding or typed destinations, hotels category, Tripadvisor photos, .ics export, scenario mode, heat layer, shareable URLs, Kiro Crew, a third example app, user accounts.

## Rules
- skeleton/ never imports from apps/. App-specific logic stays in apps/.
- GeoJSON coordinates are [lng, lat]. Radius always carries an explicit unit.
- API keys are server-side only (Netlify Functions). Never prefix a key with `VITE_`.
- TypeScript strict. Vitest + fast-check. Tests use mocked responses with invented sample data, never real Tripadvisor content. Run `pnpm typecheck` and `pnpm test` before marking a task done.
- Don't create summary, notes, or report markdown files unless asked. Don't add extra scripts, examples, or dependencies beyond the task.
- Never read, write, or print `.env` values. Never run `git push`. Never call the live Tripadvisor API yourself; the human tests live mode at STOP points.
- When a spec's tasks are finished, stop and report: what was built, how to run it, and anything incomplete.
