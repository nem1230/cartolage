# Implementation Plan: detours

## Overview

Build Detours (`apps/detours`) on `@cartolage/skeleton`. Order: workspace dependencies and config, then the two generic Skeleton extension points (runtime area with `controls` slot, and `areaOutline`), then the demo-data build script and sources (human STOP a), then the pure Detours core (Bayesian rating, place item, scoring model), then the Netlify function (Terra constants and parsers, generic call budget, places core, handler) with RP-D5, a checkpoint with the human's live Terra verification (STOP b), then the adapter (RP-D1), scheduler, itinerary state and export (RP-D2, RP-D3), the panels and radius control, the `config.ts` wiring that replaces the Vite smoke screen, a polish task (STOP c), and a final verification and report.

Conventions that apply to every task:
- Run `pnpm typecheck` and `pnpm test` from the repo root (Vitest single run, never watch) before marking a task done. A top-level task is complete only when both pass.
- The agent never runs `data/pipelines/detours/build.mjs`, never calls the live Tripadvisor (Terra) or Overpass endpoints, never starts `pnpm dev:detours` or `netlify-cli dev`, never reads, prints, or edits `.env` (only `.env.example`), and never runs `git push`. Tests use a mocked `fetch`/`fetchImpl` and invented sample data only. No real Tripadvisor content appears in code, fixtures, tests, logs, or chat.
- Skeleton changes are limited to the two generic extension points in tasks 2.1 to 2.3 (runtime area, area outline). They use generic names only (no place, itinerary, day, Tripadvisor, or Detours vocabulary, including in Skeleton test files). `skeleton/src/boundary.test.ts` must keep passing. Any further Skeleton change needs a design justification and an entry in the final report.
- Detours imports Skeleton code only from `@cartolage/skeleton` (never deep paths such as `skeleton/src/...`) and never from `apps/sunblock`. Because `skeleton/src/testing/` is not part of the public API, Detours property tests define their own small fast-check generators beside the test file (mirroring the Skeleton's pools and edge values, invented data only). Skeleton property tests reuse `skeleton/src/testing/` directly.
- The Netlify function files (`apps/detours/netlify/functions/`) contain no React, no browser APIs, and no import from `apps/detours/src/` except the pure `bayesian.ts`.
- Property tests carry the tag comment `// Feature: detours, Property N: <title>` (N is the design's property number), use `numRuns: 200`, and are named `*.property.test.ts`. A failing property is investigated (code, test, or requirement), never deleted or weakened.
- TypeScript strict. Coordinates are `[lng, lat]` (`LngLat`). Every distance carries a unit in its name (`distanceMi`, `radiusMi`). Skeleton and app code use no enums and no constructor parameter properties, and use `import type` for type-only imports (`erasableSyntaxOnly`, `verbatimModuleSyntax`).
- Do not create summary or report markdown files. The final report is printed in the chat (task 13).
- Do not add dependencies beyond those named in task 1.1.

## Tasks

- [x] 1. Workspace dependencies and project configuration
  - [x] 1.1 Add the dependencies
    - `apps/detours/package.json` `dependencies`: add `@dnd-kit/core` `^6.3.1`, `@dnd-kit/sortable` `^10.0.0`, and `@dnd-kit/utilities` `^3.2.2`. Why: dnd-kit is the required stack item for keyboard-accessible drag and drop (Requirement 11.2). They are not in `apps/detours/package.json` today; `apps/sunblock/package.json` already uses these exact versions, so match them. Add `@turf/distance` `^7.4.0`. Why: the Places_Function does its haversine radius filter with it directly and must not import `@cartolage/skeleton` (its entry also exports React and MapLibre UI), and it matches the installed 7.4.0 used by the Skeleton.
    - `skeleton/package.json` `dependencies`: add `@turf/circle` `^7.4.0`. Why: `areaOutline` (task 2.3) draws the geodesic radius circle; it is the same Turf.js family as `@turf/distance`.
    - Add nothing else (no `@netlify/functions`: the handler uses the standard `Request`/`Response`; `netlify-cli` is run with `pnpm dlx` by the human). Run `pnpm install` from the repo root.
    - _Requirements: 2.4, 5.4, 11.2_

  - [x] 1.2 Make the Detours typecheck cover the app and the function
    - `apps/detours/tsconfig.json` is currently `files: []` plus references, so `pnpm typecheck` checks nothing in `apps/detours`. Change it to the shape of `apps/sunblock/tsconfig.json` (extends `./tsconfig.app.json`, its own `tsBuildInfoFile`, `include` of `src` and `netlify`).
    - `apps/detours/tsconfig.app.json`: set `include` to `["src", "netlify"]` and `types` to `["vite/client", "node"]` (`@types/node` is already a devDependency; the handler reads `process.env`). Keep the strict flags already present.
    - Vitest needs no config file: the repo runs `vitest run` from the root with defaults, which already picks up `apps/detours/**` and `data/pipelines/detours/**` test files in the Node environment. Confirm with the first test added in task 3.3 or 4.2 rather than adding a config.
    - Confirm `pnpm typecheck` runs `tsc --noEmit` against the Detours sources (it must now fail on a deliberate type error in a scratch edit; revert the edit), and that `pnpm --filter detours build` is still `tsc -b && vite build`.
    - _Requirements: 14.9, 2.12_

  - [x] 1.3 Add `apps/detours/netlify.toml`
    - Declare `[build] functions = "netlify/functions"`, `command = "pnpm build"`, `publish = "dist"` (the site base directory is `apps/detours`; the human confirms the Netlify build settings at deploy), and one redirect `from = "/api/*"`, `to = "/.netlify/functions/:splat"`, `status = 200`.
    - _Requirements: 2.11_

  - [x] 1.4 Add the `noindex` meta tag and update `.env.example`
    - `apps/detours/index.html`: add `<meta name="robots" content="noindex">` in `<head>` and set the page title to "Detours".
    - `.env.example` (never `.env`): add `TRIPADVISOR_API_KEY=` (comment: required for live mode, server-side only) and `TRIPADVISOR_REFERER=` (comment: optional, sent as `Referer` only when set, for a domain-restricted key), both with empty values and no `VITE_` prefix. Leave every existing line unchanged.
    - _Requirements: 8.6, 14.7_

- [x] 2. Skeleton extension points: runtime area and area outline
  - [x] 2.1 Add the runtime-area state and the `controls` slot type
    - `skeleton/src/config/types.ts`: add the optional `controls?: ComponentType<{ area: AreaQuery; setArea: (next: AreaQuery) => void }>` to `AppConfig` (documented as a generic control rendered in the side panel with the current runtime area). `defineApp()` validation is unchanged.
    - `skeleton/src/ui/store.ts`: add `area: AreaQuery | null` (initial `null`) and `setArea(area)` to `ShellState` and the store; change nothing else. `AppShell` treats `null` as `config.initialArea`.
    - _Requirements: 5.2, 5.5_

  - [x] 2.2 Reload on area change, keep the previous results, and render the controls
    - Create `skeleton/src/ui/load-state.ts` (not exported from `ui/index.ts`) with two small pure helpers so the logic is testable without a DOM: `visibleResults(load, lastReady)` (the last `ready` results while `status` is `'loading'`, the new results when `'ready'`, `[]` before any success and on `'error'` with no earlier success) and `controlsArea(load, requested, lastLoaded)` (the last successfully loaded area while `status` is `'error'`, otherwise the requested area).
    - `skeleton/src/ui/AppShell.tsx`: read `area` from the store (`area ?? config.initialArea`), key the existing adapter-load effect on `area` instead of `config.initialArea` (the existing per-effect `AbortController` aborts the in-flight load, as a Retry does today), keep a `lastReady` ref and a `lastLoadedArea` ref updated on every successful load, and compute `results` with `visibleResults` so the ranked list, map, and panels keep the previous ranking while a reload is in flight. Pass `area`, `setArea`, and the `controlsArea` result to `SidePanel`.
    - `skeleton/src/ui/SidePanel.tsx`: accept the `area`/`setArea` props and render `config.controls` (when present) between `DataModeBanner` and the layer picker, passing `{ area, setArea }`. On a failed reload the control therefore keeps showing the previous radius while the shell's existing error state and Retry button stay visible.
    - _Requirements: 5.2, 5.3, 5.5, 5.7_

  - [x] 2.3 Add `areaOutline` and draw it on the map
    - Create `skeleton/src/area/outline.ts`: `areaOutline(area: AreaQuery): GeoJSON.Feature<GeoJSON.Polygon> | null`, a geodesic circle (`@turf/circle`, 64 steps, units from `area.unit`) when `area.kind === 'radius'`, otherwise `null`. Export it from `skeleton/src/area/index.ts`.
    - `skeleton/src/ui/AppShell.tsx`: add one effect keyed on the map, the style/theme epoch the shell already tracks, and `area`. It adds or updates a GeoJSON source `cl-area-outline` and a `line` layer painted with the accent color token, and removes the layer or empties the source when `areaOutline` returns `null`. It draws against the `map` ref directly (not `LayerRegistry`) and re-adds the source and layer after a basemap style change, the same way the shell re-mounts registered layers. Do not touch the Throttled_Push_Hook effect.
    - _Requirements: 5.4_

  - [x] 2.4 Write tests for the runtime area and the load-state helpers
    - Extend `skeleton/src/ui/store.test.ts` (add `area: null` to its `beforeEach` reset): `area` starts `null`, `setArea` stores the value, and weights, selection, theme, and `activeLayerId` are unchanged.
    - New `skeleton/src/ui/load-state.test.ts` (generic invented data, no DOM): `visibleResults` returns the previous ready results during `'loading'`, the new results once `'ready'`, and `[]` with no earlier success; `controlsArea` returns the last loaded area on `'error'` and the requested area otherwise. Add an overlap example using `createAdapterRegistry` with a stub adapter that honors `AbortSignal`: start a slow load for area A, abort it, start a fast load for area B, and assert the settled result is B's and A's promise rejected with an abort (the shell effect's abort-per-area behavior).
    - _Requirements: 5.2, 5.3, 5.7_

  - [x] 2.5 Write the `areaOutline` property test
    - File: `skeleton/src/area/outline.property.test.ts`, `numRuns: 200`, generic names only.
    - **Property: areaOutline vertices lie on the requested radius, and only radius areas have an outline**
    - Generators: reuse `arbRadiusQuery` (and `arbBBox`) from `skeleton/src/testing/area.ts`, plus one fixed example each of the polygon and `adminUnits` kinds. For every generated radius query (including centers near the poles and the antimeridian), the result is a closed Polygon ring, and every ring vertex is within a small tolerance (relative 1e-3, absolute 1e-6) of `radius` by `distanceBetween(center, vertex, unit)`. For every non-radius query the result is `null`. Nothing may throw.
    - _Requirements: 5.4_

  - [x] 2.6 Verify the Skeleton boundary and record the diff
    - Run `pnpm typecheck` and `pnpm test`; confirm `skeleton/src/boundary.test.ts` and every pre-existing Skeleton test pass. Run `git diff --stat -- skeleton/` and keep the output for the final report (task 13). Expected files: `config/types.ts`, `ui/store.ts`, `ui/store.test.ts`, `ui/load-state.ts`, `ui/load-state.test.ts`, `ui/AppShell.tsx`, `ui/SidePanel.tsx`, `area/outline.ts`, `area/outline.property.test.ts`, `area/index.ts`, `package.json`. List any file beyond these and why.
    - _Requirements: 14.6, 14.8_

- [x] 3. Demo data build script and sources
  - [x] 3.1 Update `data/SOURCES.md`
    - Replace the Detours row "SPRINT · Tripadvisor Content API (ADR-009)" with a row for the Tripadvisor Terra API: base URL `https://terra.tripadvisor.com/api`, used only server-side through the Places_Function, authenticated with `X-API-Key` (and an optional `Referer`), only `location_id` may be cached, attribution and bubble-image display requirements, the pinned reference `https://github.com/chrischall/tripadvisor-mcp/blob/main/docs/TRIPADVISOR-API.md` (captured 2026-07-05) and `https://docs.terra.tripadvisor.com/docs/overview`, status ⚠, and a note that the Nearby category values and the review date field names are unverified until the human's live check. Add a row for Overpass/OpenStreetMap (ODbL, `https://overpass-api.de/api/interpreter`, one query, attribution "© OpenStreetMap contributors") and a row for the synthetic-rating method (seeded deterministic generator keyed by `osm_id`; demo only, never presented as real). Leave the retrieval dates and the Retrieval log for the human operator. Do not edit steering files or ADRs.
    - _Requirements: 1.7, 1.8_

  - [x] 3.2 Write `data/pipelines/detours/build.mjs`
    - ESM, Node only, outside every tsconfig, never imported by app or skeleton code. Export the pure functions `buildOverpassQuery` (named nodes within 60 mi converted to meters of `[-112.0740, 33.4484]` for `amenity=restaurant`, `amenity=cafe`, `tourism=museum`, `tourism=gallery`, `tourism=attraction`, `tourism=viewpoint`, `leisure=park`), `mapCategory`, `toPlaceFeature` (drops elements with no `name` or invalid `[lng, lat]`), `seededRandom(osmId)` (xmur3 hash seeding mulberry32), and `buildPlacesFile(elements, now)` (at most 100 Places per category in element order, sequential positive integer `Feature.id` from 1, properties `name`, `category`, `rating` (one decimal in [1, 5]), `num_reviews` (integer ≥ 0), `review_dates` (0 to 5 ISO dates within the 2 years before `now`), `osm_id`, `demo_data: true`; no Tripadvisor content).
    - `main(deps)` takes an injectable `fetchImpl`, file writer, and clock. It sends exactly one request to `https://overpass-api.de/api/interpreter` with a descriptive `User-Agent`, writes `apps/detours/public/data/places.geojson`, and prints the count per category. On a network error or non-OK status it prints the status, exits non-zero, and leaves any existing file unchanged. Guard `main()` so importing the module never runs it.
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.8_

  - [x] 3.3 Write example tests for the build script
    - File: `data/pipelines/detours/build-fields.test.ts` (mocked `fetchImpl`, in-memory writer, invented Overpass elements; no network). Cover: exactly one request with the Overpass URL and a `User-Agent`, and the query naming all seven tags and the 60 mi radius in meters; `mapCategory` for each tag; elements with no name or invalid coordinates dropped; a 100-per-category cap; sequential ids from 1; the printed per-category counts; a non-OK status and a network error each exit non-zero, print the status, and write nothing (an existing file is untouched); no Tripadvisor-shaped field in the output.
    - _Requirements: 1.1, 1.2, 1.3, 1.5, 1.6, 1.8_

  - [x] 3.4 Write the seeded-generator property test
    - File: `data/pipelines/detours/build-rng.property.test.ts`, `numRuns: 200`.
    - **Property: the synthetic ratings are deterministic by `osm_id` and always in range**
    - Generators: `fc.integer` and `fc.string` `osm_id`s, generated Overpass element lists (invented names, tags from the seven mapped tags plus unmapped ones, coordinates both valid and invalid). Assert: two runs of `buildPlacesFile` over the same elements and the same `now` are byte-identical; every `rating` is in [1, 5] with one decimal; `num_reviews` is an integer ≥ 0; `review_dates` has 0 to 5 entries, each within the 2 years before `now`; no more than 100 Places per category; `Feature.id`s are unique positive integers.
    - _Requirements: 1.2, 1.3, 1.4_

  - **STOP (human, a):** the agent stops here and reports. The human runs `node data/pipelines/detours/build.mjs` to produce `apps/detours/public/data/places.geojson` and fills in the `data/SOURCES.md` retrieval dates. Until that file exists, demo mode shows the shell's load-error state. The agent does not run the script or call Overpass.

- [x] 4. Bayesian rating, place item, and scoring model
  - [x] 4.1 Implement `apps/detours/src/bayesian.ts`
    - Pure, no imports (shared with the Places_Function): `bayesianRating(r, n, m, c)` = `(c × m + n × r) / (c + n)` and `categoryPriorMean(places, category)` (mean raw rating of the places in that category, `3.5` when there are none). Export the confidence constant `BAYESIAN_CONFIDENCE = 20` for callers.
    - _Requirements: 6.2, 6.8_

  - [x] 4.2 Write property test RP-D4: the Bayesian average lies between the prior mean and the raw rating (required)
    - File: `apps/detours/src/bayesian.property.test.ts`, `numRuns: 200`.
    - **Property 4: The Bayesian average lies between the prior mean and the raw mean (RP-D4)**
    - Generators: `r` in [1, 5], integer `n` ≥ 0 (including 0 and large values), `m` in [1, 5], `c` > 0 (finite, no NaN), all invented. Assert `bayesianRating(r, n, m, c)` lies within `[min(m, r), max(m, r)]` (tolerance 1e-9) and equals `m` when `n = 0`. Add a second assertion for `categoryPriorMean`: `3.5` for an empty category, otherwise within the min and max of that category's ratings.
    - **Validates: Requirements 6.8, 6.2**

  - [x] 4.3 Implement `apps/detours/src/adapters/place-item.ts`
    - Export `Category`, `PlaceProperties` (including the optional derived `category_code?: 0 | 1`, never read from Terra or OSM), `PlaceItem` (shapes from the design's Data Models), `PHOENIX_CENTER` (`[-112.0740, 33.4484]` as `LngLat`), and `toPlaceItem(feature)` (`id = String(feature.id)`; reads `bayesian_rating` and `recency_value` that the adapter attached; `distanceMi` from `distanceBetween(PHOENIX_CENTER, lngLat, 'mi')` imported from `@cartolage/skeleton`, never Euclidean). A feature missing a required property throws a typed error naming the property.
    - Export the Category constants shared by the adapter, the points layer, `CategoryKey`, and `PlacePanel`: `CATEGORY_LABEL: Record<Category, string> = { food: 'Food', attractions: 'Attraction' }`, `CATEGORY_CODE: Record<Category, 0 | 1> = { food: 0, attractions: 1 }`, and `CATEGORY_PALETTE: PaletteName = 'viridis'` (`PaletteName` is a type import from `@cartolage/skeleton`).
    - Export `placeLabel(item)` returning `` `${item.name} · ${CATEGORY_LABEL[item.category]}` `` ("<name> · Food" or "<name> · Attraction"). `PlaceItem.name` stays the bare name (used for the Place_Panel heading and the demo export `name`). This adds no Skeleton change.
    - _Requirements: 6.6, 6.7, 7.1, 8.1_

  - [x] 4.4 Implement `apps/detours/src/scoring-model.ts`
    - Re-export `bayesianRating` and `categoryPriorMean`. Export `recencyValue(reviewDates, now)`: `null` when `reviewDates` is `null`, `0` for an empty list, otherwise the sum of `0.5 ^ (ageDays / 180)` with `ageDays` the whole days from the review date to `now`, never negative. Export `detoursScoringModel` with exactly the five factors and default weights of the design (`quality` 0.40, `recency` 0.25, `distance` 0.10 lower-is-better, `food-interest` 0.125, `attractions-interest` 0.125), all `normalize: 'minmax'`, reading the pre-computed values from `PlaceItem`.
    - The Skeleton `explain` hook only runs for present values and the `WhyPanel` shows "no data" for a missing factor, so this task makes no Skeleton change: the "No recent review data" text of Requirement 6.3 is shown by the `PlacePanel` (task 10.2) next to the Why_Panel.
    - _Requirements: 6.1, 6.2, 6.3, 6.5, 6.6_

  - [x] 4.5 Write example tests for the item and scoring model
    - Files: `apps/detours/src/adapters/place-item.test.ts` and `apps/detours/src/scoring-model.test.ts` (invented data). Cover: `toPlaceItem` id, `distanceMi` (a worked haversine example), and the missing-property error; `placeLabel` returns "<name> · Food" for a `food` item and "<name> · Attraction" for an `attractions` item, and `item.name` stays the bare name (unchanged by labeling); `CATEGORY_LABEL`, `CATEGORY_CODE` (food 0, attractions 1), and `CATEGORY_PALETTE` (`'viridis'`) values; the five factor ids, weights, directions, and `minmax`; a Place with `review_dates: null` has `recencyValue` `null` and its recency contribution is `missing` through the Skeleton scoring engine, while `[]` gives `0`; a Place's contributions sum to its score within 0.01 when `detoursScoringModel` runs through the public scoring engine once.
    - _Requirements: 6.1, 6.3, 6.6, 6.7, 8.1, 8.2_

  - [x] 4.6 Write the recency monotonicity property test
    - File: `apps/detours/src/scoring-model.property.test.ts`, `numRuns: 200`.
    - **Property: shifting review dates later never decreases the Recency_Value, and an empty list is 0**
    - Generators: lists of 0 to 5 invented review dates, a fixed `now`, and a non-negative shift in days (dates are clamped so none is after `now`). Assert `recencyValue(shifted, now) >= recencyValue(original, now)` (tolerance 1e-9), and `recencyValue([], now) === 0`.
    - **Validates: Requirements 6.9**

- [x] 5. Terra constants, parsers, and the generic call budget
  - [x] 5.1 Write `apps/detours/netlify/functions/tripadvisor-constants.ts`
    - The only module defining these values: `NEARBY_CATEGORY_RESTAURANTS = 'RESTAURANT'`, `NEARBY_CATEGORY_ATTRACTIONS = 'ATTRACTION'` (both unverified for Nearby, verified by the human at STOP b), `REVIEW_DATE_FIELDS = ['published_date', 'publishedDate', 'published_at', 'created_at', 'travel_date'] as const`, and `OVERALL_DEADLINE_MS = 7000`.
    - _Requirements: 2.3, 2.15, 3.9_

  - [x] 5.2 Write `apps/detours/netlify/functions/tripadvisor.ts`
    - Pure request and response shapes; no network calls. Export `TERRA_BASE_URL`, the local `Category` (`'food' | 'attractions'`), `NearbyPlace`, `UpstreamOutcome` (design Data Models), `buildUpstreamHeaders(env)` (`X-API-Key` always, `Accept: application/json`, `Referer` only when `TRIPADVISOR_REFERER` is set and non-empty), `buildNearbyUrl({ lat, lng, radiusMi }, category)` (`lat`, `lon`, `radius`, `unit=MI`, `category`, `sort=rating`, `size=20`), `buildReviewsUrl(id)` (`/locations/{id}/reviews?size=5`, id URL-encoded), `parseNearbyResponse(body, category)`, and `parseReviewDates(body)`.
    - `parseNearbyResponse` reads `data`, takes each item's fields from `item.location` when present and otherwise from the item, uses the `names` entry with `primary: true` (else the first), reads coordinates, `traveler_ratings.overall.rating`/`count`/`icon_url`, and `urls.tripadvisor.main`, and skips items missing `id`, name, in-range finite coordinates, or a finite rating (a missing `count` becomes 0). `parseReviewDates` takes, per review, the first `REVIEW_DATE_FIELDS` entry that parses as a date, returns `[]` for zero reviews, `null` when reviews exist but none has a parseable date or the body is malformed, and the list of ISO dates otherwise.
    - _Requirements: 2.3, 2.4, 2.6, 2.7, 2.14, 2.15_

  - [x] 5.3 Write `apps/detours/netlify/functions/call-budget.ts`
    - Generic, no Tripadvisor vocabulary. Export `createCallBudget(max)` (`tryReserve()`, `used`), `Deadline` (`{ atMs, now }`), and `runBudgeted(tasks, { concurrency, timeoutMs, budget, deadline, shouldStop })` returning `{ results, used, stoppedBy, stopResult }` exactly as in the design. Before starting each task, in order: stop already requested gives `Skipped('stopped')`; `deadline.now() >= deadline.atMs` gives `Skipped('deadline')` and `stoppedBy = 'deadline'`; a failed `tryReserve()` gives `Skipped('budget')`. A started task is aborted after `min(timeoutMs, deadline.atMs - deadline.now())`, recorded as `Failed` with cause `'timeout'` or `'deadline'`. A concurrency slot is held until the task's promise settles, not until the abort fires. `shouldStop` is inspected for every settled result, including `Failed`.
    - _Requirements: 3.1, 3.3, 3.4, 3.9_

  - [x] 5.4 Write example tests for the Terra modules
    - File: `apps/detours/netlify/functions/tripadvisor.test.ts` (invented Terra-shaped bodies only). Cover: `parseNearbyResponse` gives the same `NearbyPlace` for a wrapped (`item.location`) and a flat item; picks the `primary: true` name, else the first; skips items missing `id`, name, coordinates (absent, non-finite, out of range), or rating; a missing `count` becomes 0; returns `[]` when `data` is not an array. `parseReviewDates`: first parseable field per review (including a review whose first field is present but unparseable and whose second is valid), `[]` for zero reviews, `null` for reviews with no parseable date or a malformed body. `buildNearbyUrl` and `buildReviewsUrl` exact URL shapes; `buildUpstreamHeaders` with the referer set, empty, and unset; `tripadvisor-constants.ts` is the only module that defines the category values and date field list (static source scan).
    - _Requirements: 2.3, 2.4, 2.6, 2.7, 2.15_

  - [x] 5.5 Write example tests for `runBudgeted`
    - File: `apps/detours/netlify/functions/call-budget.test.ts` (fake timers, mock clock, generic invented tasks). One example per stop reason: `shouldStop` returns true (a later task is `Skipped('stopped')`, `stoppedBy` is `'shouldStop'`, `stopResult` is the settled result), the deadline passes (in-flight tasks are `Failed('deadline')`, later tasks `Skipped('deadline')`), and the budget is exhausted (the skipped tasks are a suffix of the queue, `Skipped('budget')`); a per-call timeout shorter than the deadline gives `Failed('timeout')`; an aborted task keeps its concurrency slot until it settles (peak in flight never exceeds `concurrency`); `used` equals the number of started tasks.
    - _Requirements: 3.1, 3.3, 3.4, 3.9_

- [x] 6. Places function: core, handler, and the call-budget property
  - [x] 6.1 Write `apps/detours/netlify/functions/places-core.ts`
    - Pure over an injected `fetchImpl`. Export `validateParams(query)` (lat in [-90, 90], lng in [-180, 180], radiusMi in [5, 60], an error naming the invalid parameter otherwise), `keepPlaces(restaurants, attractions, center, radiusMi)` (haversine filter with `@turf/distance` in miles, dedupe by `locationId` keeping the first of restaurants then attractions, category by source list), `selectReviewCandidates(places, max = 10)` (rank by `bayesianRating` with the per-category prior mean from `../../src/bayesian`, ties by `locationId` ascending), `assembleResponse(places, reviewDatesById)` (`demo_data: false`, sequential integer `Feature.id`, `review_dates: null` when absent), and `runPlacesRequest(params, { fetchImpl, env, deadline, maxCalls = 20 })`.
    - `runPlacesRequest` follows the design's steps: two Nearby tasks through `runBudgeted` (`concurrency: 2`, `timeoutMs: 8000`, the shared `deadline`, `shouldStop` true for an `http-error` with status 429, 401, or 403); 429 gives `rate-limited`, 401/403 gives `upstream-auth`; no usable Nearby result gives `deadline-exceeded` when the deadline fired and `all-nearby-failed` otherwise; one usable Nearby result continues; no Phase 2 when the deadline already fired; up to 10 reviews tasks in rank order through `runBudgeted` with the same deadline; a `Failed`, `Skipped`, or `http-error` reviews result gives `review_dates: null`; `partial` is true only when the deadline was reached or the budget skipped reviews calls. Return the status, the collection, `upstreamCalls`, and `partial`.
    - The only import from `src/` is `../../src/bayesian`. Never write Tripadvisor content anywhere; no logging.
    - _Requirements: 2.1, 2.2, 2.4, 2.5, 2.7, 2.9, 2.10, 2.13, 2.14, 2.15, 3.1, 3.2, 3.9, 3.10, 3.11, 3.12_

  - [x] 6.2 Write the handler `apps/detours/netlify/functions/places.ts`
    - Thin handler `(req: Request) => Promise<Response>`. First statement: `const startMs = Date.now()`; build `deadline = { atMs: startMs + OVERALL_DEADLINE_MS, now: Date.now }`. Read `TRIPADVISOR_API_KEY` and `TRIPADVISOR_REFERER` from `process.env` only. Validate the query (HTTP 400 with a JSON error naming the parameter, no Upstream_Call); respond 503 with a JSON error when the key is missing or empty (no Upstream_Call); otherwise call `runPlacesRequest` with the real `fetch`. Map `ok` to 200, `rate-limited` to 429, and `upstream-auth`, `all-nearby-failed`, and `deadline-exceeded` to 502. Set `X-Upstream-Calls` on every response (0 for 400 and 503) and `X-Partial` (`true` only for a 200 whose result is partial, otherwise `false`). No React, no browser APIs, no logging of place content.
    - _Requirements: 2.2, 2.6, 2.8, 2.12, 3.5, 3.7, 3.9, 3.10_

  - [x] 6.3 Write property test RP-D5: the call budget and concurrency cap hold (required)
    - File: `apps/detours/netlify/functions/places-core.property.test.ts`, `numRuns: 200`, Vitest fake timers with `deadline.now = () => Date.now()`.
    - **Property 5: The Places_Function never exceeds its call budget or concurrency cap (RP-D5)**
    - Generators (local, invented data only): request parameters in range; two full 20-item Nearby pages (invented ids, names, ratings, coordinates) with random id overlap between the categories and random out-of-radius items; for each upstream call a generated latency (0 to 9000 ms) so the 7 s deadline lands at a random point before, between, and after the two phases; a failure injected at a random call position (a 500 response, a thrown network error, a 429, a 401, or a 403); `maxCalls` of 20 or a smaller generated value. The mock `fetchImpl` increments an in-flight counter when a call starts, decrements it only when the call's promise settles, and rejects when its `signal` aborts.
    - Assert: the observed peak in flight is at most 2 (counting aborted calls until they settle); the total calls are at most 20 and equal `result.upstreamCalls`; no call starts at or after `deadline.atMs`; with no failure, the default `maxCalls`, and the deadline not reached, at most 12 calls are made; `runPlacesRequest` never throws.
    - **Validates: Requirements 3.1, 3.3, 3.6, 3.9**

  - [x] 6.4 Write example tests for the places core flow
    - File: `apps/detours/netlify/functions/places-core.test.ts` (mocked `fetchImpl`, invented data, fake timers). Cover: exactly 2 Nearby calls with `unit=MI`, `sort=rating`, `size=20` and the two category constants, then one reviews call per selected Place (at most 10); `X-API-Key` on every call and `Referer` only when set and non-empty; 429 on a Nearby call and on a reviews call each give `rate-limited` with no further calls; 401 and 403 give `upstream-auth`; one failed Nearby call uses the other category; two failed Nearby calls give `all-nearby-failed`; a failed reviews call gives `review_dates: null` for that Place only and `partial` false; a small `maxCalls` (5) skips exactly the lowest-ranked reviews calls, never a Nearby call, and `partial` is true; the per-call 8 s timeout (deadline constant raised in the test); a complete run has `partial` false. Deadline cases on the mock clock: before any Nearby success gives `deadline-exceeded` with no reviews calls; after one Nearby success gives 200-shaped output with `review_dates: null` everywhere and `partial` true; during Phase 2 keeps dates from reviews calls that finished and nulls the rest; `keepPlaces` radius boundary (just outside dropped, just inside kept), dedupe order, and category mapping; `selectReviewCandidates` caps at 10, breaks ties by `locationId`, and uses 3.5 for a category with no kept Places.
    - _Requirements: 2.1, 2.3, 2.4, 2.5, 2.6, 2.9, 2.10, 2.13, 2.14, 2.15, 3.2, 3.4, 3.9, 3.10, 3.11, 3.12_

  - [x] 6.5 Write handler tests and static policy checks
    - Files: `apps/detours/netlify/functions/places.test.ts` (stub the global `fetch` with `vi.stubGlobal`, invented data) and `apps/detours/netlify/functions/places.static.test.ts`. Handler: 400 naming each invalid or missing parameter with `X-Upstream-Calls: 0`; 503 for a missing or empty `TRIPADVISOR_API_KEY` (and no 503 for a missing referer); `X-Upstream-Calls` and `X-Partial` values on a 200, a partial 200, and non-200 responses; the deadline is `start + 7000 ms` measured before validation (a mock clock advanced during validation shortens the first call's remaining time); a 429 from upstream returns 429 and 401/403 return 502. Static: the three function modules import no React, no browser API names, and nothing from `apps/detours/src/` except `bayesian`; no `console.*`, `writeFile`, or `localStorage` use; the key is read only through `process.env`.
    - _Requirements: 2.2, 2.6, 2.8, 2.12, 3.5, 3.7, 3.8, 3.9, 3.10_

- [~] 7. Checkpoint and STOP (b): live Terra verification
  - Run `pnpm typecheck` and `pnpm test` from the repo root. Ensure all tests pass, ask the user if questions arise.
  - **STOP (human, b):** the agent stops here and reports that the function is ready for live verification. The human puts `TRIPADVISOR_API_KEY` (and optionally `TRIPADVISOR_REFERER`) in `.env` (the agent never reads or edits it), runs `pnpm dlx netlify-cli dev --cwd apps/detours`, and requests `/api/places?lat=33.4484&lng=-112.0740&radiusMi=25`. The human checks and reports:
    - the Nearby category constants `RESTAURANT` and `ATTRACTION` are accepted and return the right category (fix `tripadvisor-constants.ts` if not);
    - which review date field name Terra returns, and that reviews are the elements of `data` with the date directly on each element (update `REVIEW_DATE_FIELDS` if not);
    - the review shape and the Nearby item shape (`names`, `coordinates`, `traveler_ratings.overall`, `urls.tripadvisor.main`) match what `tripadvisor.ts` parses;
    - `sort=rating`, `size=20`, and `unit=MI` are honored (at most 20 items per category, miles);
    - the `X-Upstream-Calls` and `X-Partial` response headers pass through Netlify unchanged;
    - the actual Netlify synchronous function timeout (the 7 s Overall_Deadline assumes about 10 s).
  - The tasks after this one do not depend on the result, so the agent may continue once the human says to, applying any constant or field-name fix the human reports first.

- [x] 8. Detours adapter with automatic fallback
  - [x] 8.1 Implement `apps/detours/src/adapters/detours-adapter.ts`
    - Export `DETOURS_ATTRIBUTION` ("Tripadvisor; OpenStreetMap contributors; OpenFreeMap; OpenMapTiles"), `PlacesRequestError`, `enrichAndFilter(fc, area)`, and `createDetoursAdapter(model)` (`id` `'detours-places'`, `timeoutMs: 8000`). `fetch(area, opts)` records the radius `AreaQuery` in a closure variable before any `await`, converts km to miles, calls `/api/places?lat&lng&radiusMi`, and throws `PlacesRequestError` on a non-OK status. `fallback` is a `FallbackSource` (`id` `'places-demo'`, `dataMode: 'demo'`) that loads `/data/places.geojson` and filters with the recorded area (the Phoenix default when none).
    - `enrichAndFilter` is the shared pure step for both branches: (1) the radius filter with `filterByRadius`/`distanceBetween` from `@cartolage/skeleton` (unit-converted), (2) for demo features set `location_id` from `String(osm_id)` (the build script writes `osm_id`, not `location_id`), (3) compute `categoryPriorMean` per category over the filtered batch and attach `bayesian_rating` and `recency_value` (`null` when `review_dates` is `null`, `0` for `[]`), and attach the derived numeric `category_code` (`CATEGORY_CODE[category]`: 0 for `food`, 1 for `attractions`) on both the live and demo paths, always overwriting any `category_code` already on the incoming feature (it is derived from `category`, never read from Terra or OSM; it is the property the points layer colors by), (4) validate with `validateFeatureCollection` plus the required Detours properties, surfacing `AdapterValidationError` naming `"detours-places"`. The adapter does not read `X-Partial`; a partial 200 stays `live` with `recency_value: null` for Places with `review_dates: null`. It never stores anything in `localStorage`, `sessionStorage`, IndexedDB, or cookies, and reads no `VITE_` variable.
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.7, 4.8, 4.9, 4.10, 7.1, 7.2, 8.1_

  - [x] 8.2 Write property test RP-D1: every suggested place is within the radius (required)
    - File: `apps/detours/src/adapters/radius-filter.property.test.ts`, `numRuns: 200`.
    - **Property 1: Radius filter correctness, shared by live and demo (RP-D1)**
    - Generators (local, invented data): center `LngLat`s across the full valid range including near the poles and the antimeridian, radius in [5, 60], unit `mi` or `km`, and Point feature sets with valid required properties, including points placed exactly on the boundary (set the radius to the exact `distanceBetween` of one generated point when that distance is in [5, 60]). Run the generated features through `enrichAndFilter` with both live-shaped (`demo_data: false`) and demo-shaped (`osm_id`) inputs. Assert every kept Place has a haversine distance from the center at most the radius (+1e-9) in the requested unit, every excluded Place has a distance greater than the radius (−1e-9), and nothing throws.
    - **Validates: Requirements 7.1, 7.4, 4.4**

  - [x] 8.3 Write example tests for the adapter
    - File: `apps/detours/src/adapters/detours-adapter.test.ts` (stub the global `fetch`, invented data, never the network). Cover: the request URL carries `lat`, `lng`, `radiusMi` and a km radius is converted to miles; a 200 response resolves with Data_Mode `live` through `createAdapterRegistry`; each of `fetch` throwing, 429, 502, 503, and the registry timeout falls back to `/data/places.geojson` with `dataMode: 'demo'` and only Places within the requested radius; a 200 with `X-Partial: true` and some `review_dates: null` stays `live` with `recency_value: null` for those Places; a feature missing a required property throws `AdapterValidationError` naming `"detours-places"`; demo features get `location_id` from `osm_id`; `category_code` is 0 for `food` and 1 for `attractions` on both the live path (a mocked `/api/places` response) and the demo path (the fallback file), and an incoming `category_code` that disagrees with `category` (for example 1 on a `food` feature, or a non-numeric value) is overwritten; the attribution string; static scans confirm no `localStorage`, `sessionStorage`, `indexedDB`, or `document.cookie` use and no `VITE_` or key literal in `adapters/`.
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.7, 4.8, 4.9, 4.10, 7.1, 8.1_

- [x] 9. Scheduler, itinerary state, auto-plan, and export
  - [x] 9.1 Implement `apps/detours/src/scheduler/schedule.ts`
    - Pure, not imported by the Skeleton. Export `DAY_WINDOW` (`{ startMin: 540, endMin: 1080 }`), `VISIT_DURATION_MIN` (`food` 60, `attractions` 90), `TRAVEL_SPEED_MPH = 25`, `ScheduleInput`, `ScheduledStop`, and `computeStopTimes(stops)`: the first stop starts at 540, each later stop starts at the previous end plus `round(distanceMi / 25 × 60)` (haversine through `distanceBetween`), `endMin = startMin + duration`, `conflict = endMin > 1080`, and `travelMinFromPrevious` (0 for the first stop).
    - _Requirements: 12.1, 12.2, 12.4, 12.5, 12.6, 12.8_

  - [x] 9.2 Write property test RP-D3: scheduled stops never overlap (required)
    - File: `apps/detours/src/scheduler/schedule.property.test.ts`, `numRuns: 200`.
    - **Property 3: Scheduled stops within a day never overlap (RP-D3)**
    - Generators (local, invented): 0 to 20 stops in any order, category `food` or `attractions`, `LngLat` anywhere in range including polar and antimeridian values. Assert `stop[i].startMin >= stop[i-1].endMin` for every `i > 0`, `endMin - startMin` equals the category's visit duration, every `startMin >= 540`, `conflict === (endMin > 1080)`, and two calls with the same input return equal output.
    - **Validates: Requirements 12.7, 12.1, 12.2, 12.4, 12.5, 12.6**

  - [x] 9.3 Implement `apps/detours/src/scheduler/itinerary-state.ts`
    - Export the `DAY_BUCKETS` (`day-1`, `day-2`, `day-3`, labeled "Day 1" to "Day 3"), `createItinerary()` (Skeleton `createCollection` with those buckets), `addStop`, `removeStop`, and `moveStop` (thin pass-throughs to Skeleton `addItem`, `removeItem`, `moveItem`; an unknown day or out-of-range index returns the error and leaves the collection unchanged), `pruneOutOfRadius(c, inRadiusIds)` (returns the new collection and `removedCount`), `collapseToDays(c, days)` (moves Stops from buckets beyond `days` to the end of the last visible bucket, preserving order), and `scheduleDay(c, bucketId)` (calls `computeStopTimes` on the bucket's items in order).
    - _Requirements: 7.3, 9.2, 9.3, 9.4, 11.1, 11.5, 11.6_

  - [x] 9.4 Write property test RP-D2: itinerary operations never lose or duplicate a place (required)
    - File: `apps/detours/src/scheduler/itinerary-state.property.test.ts`, `numRuns: 200`.
    - **Property 2: Itinerary operations preserve the Place-id multiset (RP-D2)**
    - Generators (local, modeled on the Skeleton's `arbCollectionOps`: small id and bucket pools so duplicates, unknown ids, and unknown buckets occur often; invented `PlaceItem`s): sequences of up to 40 add, remove, move (within a day and between days, indexes from −2 to 7), and `collapseToDays` (days 1 to 3) operations on the three-day itinerary. A reference model tracks the ids implied by the successful operations. Assert after every operation: the multiset of ids across all day buckets equals the model's, no id appears twice anywhere, a failed operation (unknown day, out-of-range index, duplicate, missing id) leaves the collection deep-equal to before, and `collapseToDays` leaves no Stop in a bucket beyond `days`.
    - **Validates: Requirements 11.7, 11.6, 9.2**

  - [x] 9.5 Implement `apps/detours/src/scheduler/auto-plan.ts`
    - Pure. `buildAutoPlan(rankedPlaces, dayCount)`: take Places in rank order, assign each to the day with the earliest current end time whose Day_Window can still contain it (checked with `computeStopTimes`), at most 6 Stops per day, leaving Places with no room unassigned; then reorder each day with `orderByNearestNeighbor` from that day's highest-ranked Stop using haversine distance. It receives only Places within the current radius; the caller filters.
    - _Requirements: 10.1, 10.2, 10.3, 10.5, 10.6_

  - [x] 9.6 Implement `apps/detours/src/scheduler/export.ts`
    - `buildExportFile(c, days, dataMode, attributions): string` built with the Skeleton `exportJson`, one bucket per shown day with the Stops in order, using a fixed field list and never spreading the item. Demo: `{ id, name, category, startTime, endTime, travelMinFromPrevious, conflict, demo_data: true }` plus the OSM attribution. Live: only `{ id (location_id), category, startTime, endTime, travelMinFromPrevious, conflict }`, no names, ratings, reviews, coordinates, or URLs, and the attributions include "Powered by Tripadvisor" and "Data from Tripadvisor (Terra)". Times are `HH:MM` strings from the schedule. Every adapter attribution string is included.
    - _Requirements: 13.1, 13.2, 13.3, 13.4_

  - [x] 9.7 Write example tests for the schedule and auto-plan
    - Files: `apps/detours/src/scheduler/schedule.test.ts` and `apps/detours/src/scheduler/auto-plan.test.ts` (invented places). Schedule: a worked travel-minutes example (`round(distanceMi / 25 × 60)`), the 09:00 start, durations 60 and 90, the conflict flag at exactly 18:00 (not a conflict) and 18:01. Auto-plan: the greedy earliest-end-time assignment with an exact-capacity and an over-capacity ranked list, the 6-Stops-per-day boundary (6 versus 7 candidates), fewer Places than capacity leaves empty days, nearest-neighbor ordering with distinguishable distances, and places outside the Day_Window left unassigned.
    - _Requirements: 10.1, 10.2, 10.3, 10.6, 12.1, 12.2, 12.4, 12.5_

  - [x] 9.8 Write tests for the itinerary state operations
    - Files: `apps/detours/src/scheduler/itinerary-state.test.ts` and `apps/detours/src/scheduler/itinerary-ops.property.test.ts` (`numRuns: 200`; local generators). Examples: `addStop` to a chosen day, a duplicate add and an unknown day return an error, `removeStop`, `moveStop` within and between days with the times of the affected days recomputed through `scheduleDay`, an out-of-range index leaves the itinerary unchanged, raising the days shows the empty new day without changing Stops, and a weight change alone never changes the itinerary. Properties: `pruneOutOfRadius` removes exactly the Stops not in the in-radius set and `removedCount` equals that number (Requirement 7.3); `collapseToDays` moves Stops to the end of the last visible day preserving relative order (Requirement 9.2).
    - _Requirements: 7.3, 9.2, 9.3, 10.7, 11.1, 11.5, 11.6_

  - [x] 9.9 Write example tests for export
    - File: `apps/detours/src/scheduler/export.test.ts` (invented data). One example per mode: demo has the exact key list including `name` and `demo_data: true` and the OSM attribution; live has the exact key list `id, category, startTime, endTime, travelMinFromPrevious, conflict` and no name, rating, review, coordinate, or URL field anywhere in the string, plus both Tripadvisor attribution texts and every adapter attribution; one bucket per shown day (1 to 3 days); an empty itinerary yields empty buckets.
    - _Requirements: 13.1, 13.2, 13.3, 13.4_

  - [x] 9.10 Write the export round-trip property test
    - File: `apps/detours/src/scheduler/export.property.test.ts`, `numRuns: 200`.
    - **Property: parsing the export reproduces the itinerary's day-by-day order**
    - Generators (local, invented): itineraries built from generated add and move operations, days 1 to 3, mode demo or live. Assert parsing `buildExportFile`'s output and reading each bucket's Stop ids in order equals the itinerary's day-by-day order for the shown days.
    - **Validates: Requirements 13.5**

- [x] 10. Radius control and panels
  - [x] 10.1 Implement `apps/detours/src/panels/RadiusControl.tsx` (radius slider only)
    - A component rendered by `DetoursControls` (task 10.7) inside the Skeleton `controls` slot (props `{ area, setArea }`). Native `<input type="range">` with min 5, max 60, step 5, an accessible label, the value shown as "N mi" (and exposed through `aria-valuetext`); arrow keys change the value by one step natively. On change it calls `setArea({ kind: 'radius', center: PHOENIX_CENTER, radius, unit: 'mi' })`. The displayed value comes from the `area` prop (a non-radius area shows 25).
    - `RadiusControl` renders only the radius slider. The days control (1 to 3) is not part of it: it lives in `ItineraryPanel` state (task 10.4), following the design's Decisions table (`days` is local state in `ItineraryPanel`). Where the design's file-layout comment or its App wiring paragraph mentions a days control inside `RadiusControl`, the Decisions table and this task govern.
    - _Requirements: 5.1, 5.2, 5.6_

  - [x] 10.2 Implement `PlacePanel.tsx` and `LiveAttribution.tsx` in `apps/detours/src/panels/`
    - `PlacePanel` (`PanelProps<PlaceItem>`): with no selection a prompt to select a place. For a selected Place (live and demo) the heading is the bare `PlaceItem.name` and the line directly under it is the Category_Label as text (`CATEGORY_LABEL[category]`: "Food" or "Attraction"). Live Place: the `rating_image_url` image with alt text "Rated {rating} of 5", the `web_url` link (`target="_blank"`, `rel="noopener noreferrer"`), `num_reviews`, the dates of the recent reviews or "No recent review data" when `review_dates` is `null` ("No reviews yet" for `[]`), and both attribution texts ("Powered by Tripadvisor" linking to `https://www.tripadvisor.com`, and "Data from Tripadvisor (Terra)"). Demo Place: the rating labeled "Demo ratings", dates labeled "Demo review dates", the "© OpenStreetMap contributors" attribution, and no image or Tripadvisor link. A "Limited reviews" badge when `num_reviews` is below 5. When the recency factor is missing the panel shows "No recent review data" beside the factor, since the Skeleton `WhyPanel` itself shows "no data".
    - `LiveAttribution` (`PanelProps<PlaceItem>`): renders both Tripadvisor attribution texts as the side panel footer only when some Place in `items` has `demoData === false`, otherwise nothing. It is registered last in `config.panels`.
    - _Requirements: 6.3, 6.4, 8.4, 8.5, 8.7, 8.9_

  - [x] 10.3 Implement `apps/detours/src/panels/ItineraryRow.tsx`
    - One draggable Stop row using `@dnd-kit/sortable` (`useSortable`), showing the Place label, the estimated start and end times and the travel minutes from the previous Stop (labeled as estimates), a "Runs past end of day" text label (not color alone) when `conflict`, and a keyboard-operable remove button. Visible focus indicator. Typed props only; no state of its own.
    - _Requirements: 11.2, 11.3, 12.3, 12.4, 14.4_

  - [x] 10.4 Implement `apps/detours/src/panels/ItineraryPanel.tsx`
    - `PanelProps<PlaceItem>`; owns the `Collection<PlaceItem>` state (`createItinerary()`) and `days` (default 2) in component state, as `ShortlistPanel` does. A days control (radio group, 1 to 3, keyboard operable); lowering the days calls `collapseToDays`. For each shown day a `DndContext` with `PointerSensor` and `KeyboardSensor` (`sortableKeyboardCoordinates`) and a `SortableContext` of `ItineraryRow`s; every move (within and between days) goes through `moveStop`, recomputes the times, and updates an `aria-live="polite"` region ("Moved {label} to Day 2, position 3"; also on lift, drop, and cancel). Each ranked Place from `items` has a keyboard-operable "Add" action (choose the day) that is disabled and marked "In itinerary" when already present. "Auto-plan" fills the shown days from the ranked in-radius Places with `buildAutoPlan`; when Stops exist it opens an inline confirm prompt inside the panel (Confirm and Cancel buttons, focus moved into the prompt, Escape cancels), never `window.confirm`. Days with no more Places show "No more places in this radius". A `useEffect` on `items` calls `pruneOutOfRadius` and shows "Removed N places outside the new radius" when the count is above 0. Empty day and empty itinerary show "No stops yet. Add places or press Auto-plan." The export button calls `buildExportFile`, downloads the JSON, is disabled when the itinerary is empty, and is labeled "Export JSON" in demo mode or "Itinerary (Tripadvisor IDs and times)" in live mode with the note "Tripadvisor terms allow storing only location IDs." Weight changes do not change the itinerary.
    - _Requirements: 7.3, 8.3, 9.1, 9.2, 9.3, 9.4, 10.1, 10.4, 10.6, 10.7, 11.1, 11.2, 11.3, 11.4, 11.5, 11.8, 12.3, 12.4, 13.1, 13.6, 13.7, 14.4_

  - [x] 10.5 Write tests for the panels and radius control
    - Files: `apps/detours/src/panels/radius-control.test.ts`, `place-panel.test.ts`, and `itinerary-panel.test.ts`. Use `renderToStaticMarkup` from `react-dom/server` with `createElement` (no DOM harness is added) and invented data. RadiusControl: min 5, max 60, step 5, the label "N mi", the accessible label, a non-radius area shows 25. PlacePanel: live markup has the bubble image with alt text, the link with `target="_blank"` and `rel="noopener noreferrer"`, both attribution texts, and "No recent review data" for `null` dates; demo markup has "Demo ratings", "Demo review dates", the OSM attribution, and no image or Tripadvisor link; for both live and demo, the heading is the bare name and the Category_Label line reads "Food" for a `food` Place and "Attraction" for an `attractions` Place; "Limited reviews" at 4 reviews and not at 5; `LiveAttribution` renders nothing for demo-only items. ItineraryPanel: the empty-state text, "In itinerary" and a disabled add for a Place already added, the "Runs past end of day" label for a conflicting Stop, the export button disabled when empty and labeled per mode with the live note, and a static source check that `ItineraryPanel.tsx` never uses `window.confirm` and imports from `@cartolage/skeleton` only. Keyboard drag and drop is checked manually at STOP c.
    - _Requirements: 5.1, 5.6, 6.3, 6.4, 8.4, 8.5, 8.7, 8.9, 10.4, 11.4, 11.8, 12.4, 13.6, 13.7_

  - [x] 10.6 Implement `apps/detours/src/panels/CategoryKey.tsx`
    - Renders `<ul aria-label="Marker colors">` with two `<li>` items. Each has a swatch `<span aria-hidden="true">` (decoration; `background-color` only, no information a screen reader needs) followed by the text from `CATEGORY_LABEL`: "Food" then "Attraction". The text is the Category cue; the swatch is decoration.
    - The swatch colors must equal the map marker colors in both themes, using only Skeleton public exports: read `theme` with `useShellStore((s) => s.theme)`, compute `tokens = mergeTokens(theme === 'night' ? nightMapTokens : lightTokens, THEME_OVERRIDE)` exactly as `AppShell` does (`THEME_OVERRIDE` is the same constant `config.ts` passes to `defineApp` as `theme`, `undefined` unless Detours sets one; define it in a small module both import, not in `config.ts`, to avoid an import cycle), then use `tokens.palettes[CATEGORY_PALETTE][0]` for Food and `[1]` for Attraction. The layer's `palette` and the key's lookup both use `CATEGORY_PALETTE` and the `category_code` indices 0 and 1 (`CATEGORY_CODE`), so they cannot drift. Do not rely on the shell's `--cl-palette-*` CSS variables. No Skeleton change.
    - _Requirements: 8.1, 8.8_

  - [x] 10.7 Implement `apps/detours/src/panels/DetoursControls.tsx`
    - The component passed as `config.controls` (props `{ area, setArea }`): one wrapper that renders `RadiusControl` (forwarding `{ area, setArea }`) and then `CategoryKey`, so the key sits in the existing `controls` slot and needs no new Skeleton slot.
    - _Requirements: 5.1, 5.5, 8.8_

  - [x] 10.8 Write example tests for `CategoryKey` and `DetoursControls`
    - Files: `apps/detours/src/panels/category-key.test.ts` and `detours-controls.test.ts`. Use `renderToStaticMarkup` with `createElement` (no DOM harness). `CategoryKey`: the list has `aria-label="Marker colors"`, contains the texts "Food" and "Attraction" in that order, and each swatch is a `<span>` with `aria-hidden="true"` whose `background-color` equals `tokens.palettes[CATEGORY_PALETTE][0]` (Food) and `[1]` (Attraction) for the light theme and, after `useShellStore.setState({ theme: 'night' })` (reset in `afterEach`), for the night theme (compare against `lightTokens` and `nightMapTokens` from `@cartolage/skeleton`; assert the two themes differ only if their palettes do). `DetoursControls`: renders the radius slider before the Category key (markup order), and forwards the `area` (a 40 mi radius shows "40 mi").
    - _Requirements: 8.1, 8.8_

- [x] 11. App wiring and removal of the Vite smoke screen
  - [x] 11.1 Write `apps/detours/src/config.ts`
    - `defineApp<PlaceItem>({ id: 'detours', title: 'Detours', initialArea: { kind: 'radius', center: PHOENIX_CENTER, radius: 25, unit: 'mi' }, initialCenter: PHOENIX_CENTER, adapters: [createDetoursAdapter(detoursScoringModel)], layers: [placesLayer], scoring: detoursScoringModel, getItemId: (p) => p.id, getItemLabel: placeLabel, toItem: toPlaceItem, collection: { bucketLabels: ['Day 1', 'Day 2', 'Day 3'] }, demoBannerText: 'Demo data: live Tripadvisor ratings unavailable.', controls: DetoursControls, panels: { place: PlacePanel, itinerary: ItineraryPanel, attribution: LiveAttribution } })`. No geocoding or destination search.
    - The points layer is `placesLayer: LayerDef = { id: 'places', source: <adapter id, 'detours-places'>, type: 'points', property: 'category_code', palette: CATEGORY_PALETTE, legend: { title: 'Places', classes: 2 }, visibleByDefault: true }`. `category_code` is the numeric property attached by `enrichAndFilter` (task 8.1); with `classes: 2` the Skeleton's equal-interval split colors `food` with `palette[0]` and `attractions` with `palette[1]`.
    - No Skeleton change is made for the Category cue. The Skeleton `points` layer stays color-only and the shell draws no legend, so the Category reaches the user as text through `placeLabel` (`getItemLabel`), the `PlacePanel` Category_Label line, and `CategoryKey`. Do not add a third Skeleton change; if something blocks this, stop and report it.
    - _Requirements: 6.5, 6.7, 8.1, 8.8, 9.4, 14.1, 14.2, 14.3_

  - [x] 11.2 Render the app and delete the smoke screen
    - Rewrite `apps/detours/src/App.tsx` to `<AppShell config={config} />` (imports only from `@cartolage/skeleton` and `./config`), check `main.tsx` renders it, delete `apps/detours/src/App.css` and the smoke-screen assets in `apps/detours/src/assets/` that nothing else references, and reduce `apps/detours/src/index.css` to what the full-viewport shell needs (mirror `apps/sunblock/src/index.css`). Confirm the build output has no Vite or React counter content.
    - _Requirements: 14.1, 14.3, 14.6_

  - [x] 11.3 Write config, app, and policy tests
    - Files: `apps/detours/src/config.test.ts`, `apps/detours/src/App.test.ts`, and `apps/detours/src/policy.test.ts`. Config: `defineApp` accepts it; the initial area and map center are Phoenix_Center as `[lng, lat]` with radius 25 mi; the demo banner text; the bucket labels; `controls` is `DetoursControls` and the three panels are present; the places layer has `type: 'points'`, `property: 'category_code'`, `palette: CATEGORY_PALETTE`, and `legend.classes: 2`, and its `source` equals the adapter's `id`; `getItemLabel` is `placeLabel` (for an invented `food` and an `attractions` item it returns "<name> · Food" and "<name> · Attraction"); no geocoding or search field. App (mirror `apps/sunblock/src/App.test.ts`): imports only `@cartolage/skeleton`, `react`, and `./config`, renders `AppShell` with the config, no Skeleton deep-path imports. Policy (static scans; read only `.env.example`, never `.env`): `apps/detours/index.html` contains `<meta name="robots" content="noindex">`; `netlify.toml` has the `/api/*` redirect and the functions directory; `.env.example` lists `TRIPADVISOR_API_KEY` and `TRIPADVISOR_REFERER` with empty values and no `VITE_` prefix; no `VITE_`-prefixed Tripadvisor name and no key literal under `apps/detours/src` or `netlify`; no `localStorage`, `sessionStorage`, `indexedDB`, or `document.cookie` under `apps/detours/src`; no import from `apps/sunblock`; `skeleton/` contains none of the words detours, itinerary, tripadvisor, or place (the existing boundary test covers this, so assert it still passes rather than duplicating it).
    - _Requirements: 4.8, 4.9, 8.1, 8.6, 14.1, 14.2, 14.6, 14.7, 2.11, 2.12_

- [x] 12. Polish and STOP (c): keyboard and contrast checks
  - [x] 12.1 Add visible focus and theme-safe styles
    - In `apps/detours/src/index.css` (and panel inline styles where needed), give every Detours control (radius slider, days radios, Add, Remove, Auto-plan, Confirm, Cancel, export, itinerary rows) a visible focus indicator, use only the Skeleton design tokens (CSS variables) for colors so both the light and night themes apply, and keep the conflict label as text. No new dependency and no Skeleton change.
    - _Requirements: 14.4, 14.5_

  - **STOP (human, c):** the agent stops here and reports. The human runs `pnpm dev:detours` and checks, in both the light and night map themes: keyboard drag and drop in the itinerary (focus a Stop, Space to lift, arrow keys within and between days, Space to drop, Escape to cancel, and the live-region announcements); the radius slider (in `RadiusControl`) and the days control (in `ItineraryPanel`) by keyboard; Add, Auto-plan with the inline confirm (Escape cancels), and export by keyboard; the loading, error with Retry, and empty states; the demo banner and "Demo ratings" labels in demo mode; and WCAG 2.2 AA contrast of all text and controls (a manual check, no automated test). With the Terra key, the human repeats the live checks of STOP b in the browser (bubble image, listing link, both attribution texts, "No recent review data" for Places without dates). The human also checks the Category cue (Requirements 8.1, 8.8, 8.9, 14.5), and the agent reports any failure instead of changing the Skeleton:
    - (a) The `CategoryKey` swatch colors match the map marker colors for Food and Attraction in both the light and the night map theme (toggle the theme and compare).
    - (b) Known limitation, expected behavior: when only one category is loaded (a small radius, or one Nearby call failed in live mode), the Skeleton's class breaks degenerate and every marker takes the first palette color. Confirm that the ranked list labels, map popups, `PlacePanel` Category_Label line, and Itinerary rows still name the right Category ("<name> · Food" or "<name> · Attraction"), so the text, not the color, carries the Category.
    - (c) The two marker colors (`viridis` index 0 `#440154` and index 1 `#3b528b`) are close in lightness. This is acceptable because text carries the Category; the human checks both themes and reports if the contrast is not acceptable (WCAG 2.2 AA contrast of all text and controls stays a manual check, no automated test).

- [x] 13. Final checkpoint and report
  - [x] 13.1 Run the full verification and print the report
    - From the repo root run `pnpm typecheck`, `pnpm test` (single run), and `pnpm --filter detours build`. Confirm RP-D1 to RP-D5 all run and pass in the single test run, `skeleton/src/boundary.test.ts` and every pre-existing Skeleton and Sunblock test pass. Do not run `build.mjs`, `pnpm dev:detours`, or `netlify-cli`, and do not call any live endpoint.
    - Run `git diff --stat -- skeleton/` and keep the output.
    - Print the final report in the chat (no markdown file): what was built; how to run it (`pnpm dev:detours` for demo mode; `pnpm dlx netlify-cli dev --cwd apps/detours` with `TRIPADVISOR_API_KEY` in `.env` for live mode; `node data/pipelines/detours/build.mjs` run by the human to produce `places.geojson`); every Skeleton change, which is exactly the two generic extension points (runtime `area`/`setArea` with `AppConfig.controls`, and `areaOutline` with `@turf/circle`) plus the helper `skeleton/src/ui/load-state.ts` with keep-previous-results, with the output of `git diff --stat -- skeleton/`; state explicitly that no third Skeleton change was made for the Category cue (the `points` layer stays color-only, and the Category is conveyed by `placeLabel`, the `PlacePanel` Category_Label line, and `CategoryKey`, with the derived `category_code` driving marker color); the additions beyond the design's file layout (`LiveAttribution.tsx`, `skeleton/src/ui/load-state.ts`); the manual checks still open (STOP a, b, c results); and anything incomplete.
    - _Requirements: 14.8, 14.9_

## Notes

- Tasks marked with `*` are optional: 4.6 (the recency monotonicity property, Requirement 6.9) and 9.10 (the export round trip, Requirement 13.5). The behaviors they check are required and are implemented in tasks 4.4 and 9.6. Every other task, including the example tests, is required.
- The five required property tests are 8.2 (RP-D1), 9.4 (RP-D2), 9.2 (RP-D3), 4.2 (RP-D4), and 6.3 (RP-D5). Each is a real task, not optional.
- Requirement 14.5 (WCAG 2.2 AA contrast) is a manual check at STOP c, with no automated test.
- Human STOP points: (a) after task 3, the human runs `node data/pipelines/detours/build.mjs`; (b) task 7, the human verifies live Terra behavior with `pnpm dlx netlify-cli dev --cwd apps/detours`; (c) task 12, the human checks keyboard drag and drop and contrast.
- `skeleton/src/testing/` is not exported from `@cartolage/skeleton`, so Detours property tests use local generators; only the Skeleton's own `areaOutline` property test reuses `skeleton/src/testing/area.ts`.
- The design's file-layout comment and App wiring paragraph place a days control in `RadiusControl`, but the `controls` slot only receives `area` and `setArea` and the design's decisions table keeps `days` in `ItineraryPanel` state. This plan follows the decisions table: `RadiusControl` (task 10.1) is the radius slider only, and the days control lives in the `ItineraryPanel` (task 10.4).
- The Category cue adds no Skeleton change. `CATEGORY_LABEL`, `CATEGORY_CODE`, `CATEGORY_PALETTE`, and `placeLabel` (task 4.3), the derived `category_code` (task 8.1), `CategoryKey` and `DetoursControls` (tasks 10.6 and 10.7), the `PlacePanel` Category_Label line (task 10.2), and the places layer (task 11.1) are all Detours code.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2", "1.3", "1.4", "2.1", "3.1"] },
    { "id": 1, "tasks": ["2.2", "3.2", "4.1", "4.3", "5.1", "5.3"] },
    { "id": 2, "tasks": ["2.3", "2.4", "3.3", "3.4", "4.2", "4.4", "5.2", "5.5", "9.1"] },
    { "id": 3, "tasks": ["2.5", "4.5", "4.6", "5.4", "6.1", "8.1", "9.2", "9.3", "9.5"] },
    { "id": 4, "tasks": ["2.6", "6.2", "6.3", "6.4", "8.2", "8.3", "9.4", "9.6", "9.7", "9.8", "10.1"] },
    { "id": 5, "tasks": ["6.5", "9.9", "9.10", "10.2", "10.3", "10.6"] },
    { "id": 6, "tasks": ["10.4", "10.7"] },
    { "id": 7, "tasks": ["10.5", "10.8", "11.1"] },
    { "id": 8, "tasks": ["11.2"] },
    { "id": 9, "tasks": ["11.3"] },
    { "id": 10, "tasks": ["12.1"] },
    { "id": 11, "tasks": ["13.1"] }
  ]
}
```
