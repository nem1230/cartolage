# Implementation Plan: skeleton-core

## Overview

Build `@cartolage/skeleton` (folder `skeleton/`) bottom-up in TypeScript (strict). Pure modules come first (`area`, `adapters`, `scoring`, `collection`, tokens, `layers`, `config`), each with its shared fast-check generators and its property tests next to the code. React and MapLibre code (`map`, `ui`) comes after, as a thin layer on the pure modules. The last step replaces the Sunblock Vite template screen with a smoke screen that renders `MapShell` using only `@cartolage/skeleton`.

Conventions that apply to every task (from steering and the design):
- Run `pnpm typecheck` and `pnpm test` (Vitest single run, never watch) from the repo root before marking a task done.
- No dependencies beyond the stack: `maplibre-gl`, `@turf/distance`, `zustand`, `react`, `fast-check`, `vitest`. `@types/geojson` and `@types/react` are type-only additions needed so the `GeoJSON` namespace and React types resolve.
- No app-specific vocabulary or `apps/` imports inside `skeleton/`. Public API goes through `skeleton/src/index.ts`.
- Each module owns its own `index.ts` barrel; `skeleton/src/index.ts` only re-exports the module barrels, so tasks in the same wave never edit the same file.
- Coordinates are `LngLat` `[lng, lat]`. Distances carry an explicit unit.
- The Sunblock app compiles skeleton source with `erasableSyntaxOnly` and `verbatimModuleSyntax`. Skeleton code therefore uses no constructor parameter properties and no enums (declare error fields explicitly and assign them in the constructor), and uses `import type` for type-only imports.
- Property tests carry the tag comment `// Feature: skeleton-core, Property N: <title>` and use `numRuns: 100` at minimum (200 for RP1 to RP6). A failing property is investigated, never deleted or weakened.
- Mock data in tests is invented sample data only.

## Tasks

- [x] 1. Package setup and workspace wiring
  - [x] 1.1 Configure the skeleton package
    - Update `skeleton/package.json`: keep `name`, `type: module`; add `exports` (`"."` → `./src/index.ts`), keep `main`/`types` pointing at `src/index.ts`; add `dependencies` `maplibre-gl`, `@turf/distance`, `zustand`; `peerDependencies` `react`; `devDependencies` `react`, `@types/react`, `@types/geojson`. Run `pnpm install` from the repo root. `fast-check` and `vitest` stay root devDependencies.
    - Add `skeleton/tsconfig.json` with `strict: true`, the same compiler flags as `apps/sunblock/tsconfig.app.json` (bundler resolution, `verbatimModuleSyntax`, `erasableSyntaxOnly`, `jsx: react-jsx`, `lib: ES2023 + DOM`, `noEmit`), and `include: ["src"]`.
    - Create the module folders `map/`, `area/`, `adapters/`, `layers/`, `scoring/`, `collection/`, `ui/`, `config/`, `testing/` under `skeleton/src/`. Give each runtime module an `index.ts` containing `export {};` as a placeholder. Do not create a `testing/index.ts` barrel and do not re-export `testing/` from the runtime entry.
    - Make `skeleton/src/index.ts` re-export every module barrel (`export * from './area/index'`, and so on for the eight runtime modules).
    - Add `skeleton/src/map/css.d.ts` with `declare module '*.css';` so the MapLibre stylesheet import typechecks inside the skeleton.
    - _Requirements: 8.7, 10.5, 10.6_

  - [x] 1.2 Verify root `pnpm typecheck` and `pnpm test` cover the skeleton and Sunblock
    - Confirm `pnpm typecheck` (`pnpm -r exec tsc --noEmit`) actually type-checks `skeleton/` and `apps/sunblock`. If `apps/sunblock/tsconfig.json` is a references-only file with `files: []`, `tsc --noEmit` checks nothing; fix this minimally so the app sources are type-checked (for example, have `apps/sunblock/tsconfig.json` include `src` directly or extend `tsconfig.app.json`) without changing `pnpm build`.
    - Confirm `apps/sunblock/package.json` keeps `"@cartolage/skeleton": "workspace:*"` and that `import { type LngLat } from '@cartolage/skeleton'` resolves from `apps/sunblock/src`.
    - Confirm root `vitest run` discovers `skeleton/**/*.test.ts` and `apps/**/*.test.ts` and ignores `node_modules`. Add a minimal root `vitest.config.ts` only if discovery needs it (node environment, no watch). Vitest exits non-zero when no test files exist, so `pnpm test` is expected to pass only once task 2 adds the first test.
    - _Requirements: 10.5, 10.6, 10.7_

- [x] 2. Area utilities
  - [x] 2.1 Implement `skeleton/src/area/`
    - Create `types.ts` with `LngLat`, `DistanceUnit`, `BBox`, `AreaQuery` (kinds `bbox`, `radius`, `polygon`, `adminUnits`; `radius` carries center, radius, and unit), and `InvalidCoordinateError` (`code`, `component`, `value`).
    - Create `distance.ts` with `assertLngLat` (rejects non-finite values and out-of-range lng/lat, accepts ±180 and ±90), `distanceBetween` (validates both points, then uses `@turf/distance` with `miles` or `kilometers`), and `convertDistance` between `mi` and `km`.
    - Create `filters.ts` with `filterByRadius` (include when `d <= radius`, per the design's tolerance note) and `filterByBBox` (edges inclusive).
    - Export everything from `area/index.ts`.
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8_

  - [x] 2.2 Create the area generators in `skeleton/src/testing/area.ts`
    - Export `arbLngLat` (in range, includes edge values ±180, ±90, 0), `arbInvalidLngLat`, `arbUnit`, `arbRadiusQuery` (radius in (0, 20000] of the unit), `arbBBox`, `arbPointFeature`, and `arbPointFeatures` (features with `properties: { id: string }`).
    - _Requirements: 10.8_

  - [x] 2.3 Write property test for radius filter correctness (required)
    - File: `skeleton/src/area/radius-filter.property.test.ts`, `numRuns: 200`.
    - **Property 1: Radius filter correctness (RP1)**
    - Every returned feature has `distanceBetween(center, point, unit) <= radius + 1e-6`. Every excluded feature has distance `> radius - 1e-6`.
    - **Validates: Requirements 1.3, 1.4**

  - [x] 2.4 Write property test for bbox filter correctness
    - File: `skeleton/src/area/bbox-filter.property.test.ts`
    - **Property 2: Bbox filter correctness**
    - **Validates: Requirements 1.5**

  - [x] 2.5 Write property test for the distance unit round trip
    - File: `skeleton/src/area/convert-distance.property.test.ts`
    - **Property 3: Distance unit round trip**
    - **Validates: Requirements 1.6**

  - [x] 2.6 Write property test for invalid coordinates
    - File: `skeleton/src/area/coordinates.property.test.ts`
    - **Property 4: Invalid coordinates are rejected**
    - **Validates: Requirements 1.7, 1.8**

  - [x] 2.7 Write unit tests for the area module
    - File: `skeleton/src/area/area.test.ts`
    - Phoenix `[-112.0740, 33.4484]` to a known point in `mi` and `km`; invalid `LngLat` error names the component.
    - _Requirements: 1.3, 1.7_

- [x] 3. Adapter contract, validator, registry, and contract test kit
  - [x] 3.1 Implement adapter types, errors, and the validator
    - Create `skeleton/src/adapters/types.ts` with `DataMode`, `FallbackSource`, `DataAdapter` (optional `fetch`, optional `fixture`, optional `fallback`, optional `dataMode` defaulting to `'demo'`, `timeoutMs` default 8000), and `LoadResult`.
    - Create `errors.ts` with `AdapterValidationError` (`adapterId`, `featureIndex: number | null`, `reason`) and `AdapterFailureError` (`adapterId`, `primary`, `fallback`).
    - Create `validate.ts` with `validateFeatureCollection(adapterId, fc)`: checks `type === 'FeatureCollection'`, `features` is an array, every feature has a non-null `geometry`, and every coordinate in Point, MultiPoint, LineString, MultiLineString, Polygon, and MultiPolygon is a finite in-range `[lng, lat]` pair (reuse `assertLngLat`). Report the first failing feature index (`null` for structure-level failures).
    - Export from `adapters/index.ts`.
    - _Requirements: 2.1, 2.2, 2.3, 2.4_

  - [x] 3.2 Implement `createAdapterRegistry` in `skeleton/src/adapters/registry.ts`
    - `attributions()` returns the attribution strings of all registered adapters.
    - `load(adapterId, area, { signal })` follows the design algorithm: if `fetch` exists, race it against `timeoutMs` and the caller's signal; a valid result returns `{ source: 'live', dataMode: 'live' }`. If the signal is aborted, reject with an `AbortError` and do not use the fallback. On rejection, timeout, or validation failure, load the `fallback` and return it with `fallback.dataMode ?? 'demo'` and `source: 'fallback'`; if there is no fallback but a `fixture`, use the fixture with `adapter.dataMode ?? 'demo'`. If the fallback also fails, throw `AdapterFailureError` with both reasons. A fixture-only adapter returns the validated fixture with `adapter.dataMode ?? 'demo'` and `source: 'fixture'`.
    - Unknown adapter ids throw a typed error. Never log adapter payloads.
    - Export from `adapters/index.ts`.
    - _Requirements: 2.5, 2.6, 2.7, 2.8, 2.9, 2.10_

  - [x] 3.3 Create the adapter generators and the contract test kit
    - `skeleton/src/testing/adapters.ts`: `arbFeatureCollection` (valid, using `arbLngLat`) and a helper that replaces the feature at a chosen index with a defective one (null geometry or an out-of-range coordinate).
    - `skeleton/src/testing/adapter-contract.ts`: `runAdapterContract(adapter, area)` asserts that `fetch`/`fixture` output passes `validateFeatureCollection` and that `attribution` is non-empty. It throws plain `Error`s so it does not depend on the test runner.
    - _Requirements: 2.11, 10.8_

  - [x] 3.4 Write property test for registry result and data mode (required)
    - File: `skeleton/src/adapters/registry.property.test.ts`, `numRuns: 200`.
    - Generate adapter behaviors (live fetch, fallback, fixture) as valid data, rejection, timeout (fake timers or a short `timeoutMs`), or invalid data, plus an aborted signal. Network is mocked; sample data is invented.
    - **Property 6: Registry result and data mode (RP6)**
    - **Validates: Requirements 2.5, 2.6, 2.7, 2.8, 2.10**

  - [x] 3.5 Write property test for the validator
    - File: `skeleton/src/adapters/validate.property.test.ts`
    - **Property 5: Validator accepts valid collections and pinpoints defects**
    - **Validates: Requirements 2.3, 2.4**

  - [x] 3.6 Write unit tests for adapters
    - File: `skeleton/src/adapters/adapters.test.ts`
    - A fixture-only adapter returns `demo` by default and `live` when declared; a fallback path returns the fallback's mode; `runAdapterContract` passes for a sample adapter and fails for one with an empty attribution.
    - _Requirements: 2.2, 2.7, 2.9, 2.11_

- [x] 4. Scoring engine
  - [x] 4.1 Implement `skeleton/src/scoring/`
    - Create `types.ts` with `ScoringFactor`, `ScoringModel`, `Contribution`, `ScoredItem`, and `ZeroWeightsError`.
    - Create `engine.ts` with `defaultWeights` and `scoreItems(items, model, weights, getId)` following the design algorithm: validate weights (finite, ≥ 0, sum > 0, else `ZeroWeightsError`); per-factor min and max over present values; `minmax` normalization with `0.5` for constant columns; `none` clamped to [0, 1]; `lower-is-better` inversion; per-item effective weights over present factors (`exclude-factor`); `points = 100 * effectiveWeight * normalized`; `score = Σ points`; sort by score descending then id ascending; ranks `1..n`. Every item gets exactly one `Contribution` per factor, with missing ones marked `missing: true`.
    - The engine is immutable and pure. Export from `scoring/index.ts`.
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.6, 5.7, 5.8, 5.9, 5.10_

  - [x] 4.2 Create the scoring generators in `skeleton/src/testing/scoring.ts`
    - Export `ScoreInput` (`{ id: string; values: Record<string, number | null> }`) and `arbScoringCase` (1–3 factors with random direction and `minmax`/`none` normalization, 1–30 items with unique ids, weights ≥ 0 with a positive sum, about 15% missing values, `none` values in [0, 1], `minmax` values bounded to ±1e6, deliberate equal-value columns).
    - _Requirements: 10.8_

- [x] 5. Scoring properties
  - [x] 5.1 Write property test for scores within [0, 100] (required)
    - File: `skeleton/src/scoring/score-bounds.property.test.ts`, `numRuns: 200`.
    - **Property 7: Scores are within [0, 100] (RP2)**
    - **Validates: Requirements 5.3**

  - [x] 5.2 Write property test for contributions summing to the score (required)
    - File: `skeleton/src/scoring/contributions-sum.property.test.ts`, `numRuns: 200`. Also asserts one contribution per factor.
    - **Property 8: Contributions sum to the score (RP3)**
    - **Validates: Requirements 5.2, 5.4**

  - [x] 5.3 Write property test for monotonicity (required)
    - File: `skeleton/src/scoring/monotonicity.property.test.ts`, `numRuns: 200`. Pick a `higher-is-better` factor and an item with a present value, increase the raw value, and compare that item's score before and after.
    - **Property 9: Monotonicity of a higher-is-better factor (RP4)**
    - **Validates: Requirements 5.5**

  - [x] 5.4 Write property test for constant factors
    - File: `skeleton/src/scoring/constant-factor.property.test.ts`
    - **Property 10: Constant factor normalizes to 0.5**
    - **Validates: Requirements 5.6**

  - [x] 5.5 Write property test for missing values
    - File: `skeleton/src/scoring/missing-values.property.test.ts`
    - **Property 11: Missing values use exclude-factor**
    - **Validates: Requirements 5.7**

  - [x] 5.6 Write property test for zero weights
    - File: `skeleton/src/scoring/zero-weights.property.test.ts`
    - **Property 12: Zero weights are an error**
    - **Validates: Requirements 5.8**

  - [x] 5.7 Write property test for weight scaling
    - File: `skeleton/src/scoring/weight-scaling.property.test.ts`. Scale by powers of two only, as documented in the design.
    - **Property 13: Ranking invariant under weight scaling**
    - **Validates: Requirements 5.9**

  - [x] 5.8 Write property test for deterministic ranking and id tie-break
    - File: `skeleton/src/scoring/rank-order.property.test.ts`
    - **Property 14: Rank order is deterministic and tie-broken by id**
    - **Validates: Requirements 5.2, 5.10**

  - [x] 5.9 Write unit tests for the scoring engine
    - File: `skeleton/src/scoring/engine.test.ts`
    - A worked 3-item example with exact contribution numbers; a `lower-is-better` inversion example.
    - _Requirements: 5.2, 5.4, 5.7_

- [x] 6. Collection
  - [x] 6.1 Implement collection operations in `skeleton/src/collection/`
    - Create `types.ts` with `Bucket`, `Collection<T>`, `CollectionError`, and `Result`.
    - Create `collection.ts` with `createCollection`, `addItem` (append; reject duplicates), `removeItem`, and `moveItem` (`toIndex` is the final index in the destination bucket after removal from the source, valid range `0..len`; same-bucket reorder uses the same function). All operations are immutable and return a `Result`; errors leave the input untouched.
    - Export from `collection/index.ts`.
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.7_

  - [x] 6.2 Implement collection exports in `skeleton/src/collection/export.ts` and `csv.ts`
    - `exportJson(c, { attributions })` returns `{ attributions, buckets: [{ id, label, items: [{ id, ...item }] }] }` with buckets and items in order.
    - `exportCsv(c, { attributions }, columns)` writes a header row (`bucket`, `position`, `id`, then app columns), one row per item with a 1-based position, RFC 4180 quoting (quote fields containing comma, quote, CR, or LF, and double quotes), CRLF line endings, and a final `# Attribution: a; b` comment row as a single field.
    - `parseCsv(text)` is a small RFC 4180 reader that handles quoted fields, used for the round-trip test and by apps.
    - Export from `collection/index.ts`.
    - _Requirements: 6.8, 6.9_

  - [x] 6.3 Create the collection generators in `skeleton/src/testing/collection.ts`
    - Export the `CollectionOp` type and `arbCollectionOps` (add / remove / move, ids drawn from a small pool such as `a`..`e` and a small bucket pool so duplicates, unknown ids, unknown buckets, and out-of-range indexes occur often). Also export an arbitrary for a populated collection with item values containing commas, quotes, and newlines for the export test.
    - _Requirements: 10.8_

  - [x] 6.4 Write property test for item-set preservation (required)
    - File: `skeleton/src/collection/operations.property.test.ts`, `numRuns: 200`. Interpret the sequence against a simple reference model; assert the id multiset equals added minus removed, every id appears once across buckets, errors leave the collection deeply equal to its prior value, and a successful `moveItem` lands at exactly the requested index.
    - **Property 15: Collection operations preserve the item set (RP5)**
    - **Validates: Requirements 6.2, 6.3, 6.4, 6.5, 6.6, 6.7**

  - [x] 6.5 Write property test for export order and attribution
    - File: `skeleton/src/collection/export.property.test.ts`
    - **Property 16: Exports preserve order and attribution**
    - **Validates: Requirements 6.8, 6.9**

  - [x] 6.6 Write unit tests for CSV and JSON export
    - File: `skeleton/src/collection/export.test.ts`
    - A CSV golden string with a field containing a comma and a quote, CRLF endings, and the trailing attribution row.
    - _Requirements: 6.8, 6.9_

- [x] 7. Checkpoint - Pure modules
  - Run `pnpm typecheck` and `pnpm test` from the repo root. Ensure all tests pass, ask the user if questions arise.

- [x] 8. Design tokens and themes
  - [x] 8.1 Implement `skeleton/src/ui/tokens.ts`
    - Define `DeepPartial<T>`, `ColorRole`, `PaletteName`, and `DesignTokens` (color roles including `noData`, spacing, type scale, radii, sequential `palettes`, and `basemap: { lightStyleUrl, nightStyleUrl }`).
    - Export `lightTokens` and `nightMapTokens`. Both set `basemap` to `lightStyleUrl: 'https://tiles.openfreemap.org/styles/positron'` and `nightStyleUrl: 'https://tiles.openfreemap.org/styles/dark'`. Include at least one color-blind-safe sequential palette (viridis-like).
    - Export `mergeTokens(base, override?)` (pure deep merge) and `applyTokens(el, tokens)` (writes `--cl-*` CSS custom properties on the element).
    - Export the tokens API from `ui/index.ts` (the placeholder created in task 1.1).
    - _Requirements: 9.1, 9.2, 9.3, 9.5, 3.7_

  - [x] 8.2 Write property test for token merge
    - File: `skeleton/src/ui/tokens.property.test.ts`
    - **Property 19: Token merge**
    - **Validates: Requirements 9.5**

  - [x] 8.3 Write unit tests for the token sets
    - File: `skeleton/src/ui/tokens.test.ts`
    - Both themes define every color role, spacing, type, and radius key; both carry the positron and dark basemap URLs; `applyTokens` sets `--cl-*` properties on a stub element.
    - _Requirements: 9.1, 9.2, 3.7_

- [x] 9. Layer registry and legends
  - [x] 9.1 Implement layer types and legend generation in `skeleton/src/layers/`
    - Create `types.ts` with `LayerType` (`choropleth` | `points`), `LayerDef`, `LegendClass`, `Legend`, and `DuplicateLayerError`.
    - Create `legend.ts` with one shared break-computation function and `buildLegend(def, values, palette)`: equal-interval classes over finite values (a single class when min equals max), a text label for every class (`"{format(min)} to {format(max)}"`), colors taken only from the supplied palette by index, and a `"No data"` class added if and only if any value is missing. Map styling and legend must both use the shared break function.
    - Export from `layers/index.ts`.
    - _Requirements: 4.1, 4.5, 4.6, 4.7, 4.8_

  - [x] 9.2 Implement `createLayerRegistry` in `skeleton/src/layers/registry.ts`
    - `register` rejects duplicate ids with `DuplicateLayerError`; `list`, `interactiveLayerIds`, and `legend(layerId, data)` are pure bookkeeping.
    - `mount(map, sourceId, data)` adds a GeoJSON source and either a `fill` layer (choropleth, `step` expression on the property using the shared breaks, `no data` color via `case`/`has`) or a `circle` layer (points), with colors from the token palettes. Use `import type` for the `maplibre-gl` Map type so the module stays testable with a stub map.
    - `setVisible(map, layerId, visible)` calls `setLayoutProperty(layerId, 'visibility', …)`.
    - Export from `layers/index.ts`.
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.6, 4.7_

  - [x] 9.3 Write property test for legends
    - File: `skeleton/src/layers/legend.property.test.ts`
    - **Property 17: Legend covers every value and labels every class**
    - **Validates: Requirements 4.5, 4.6, 4.7, 4.8**

  - [x] 9.4 Write property test for duplicate layer ids
    - File: `skeleton/src/layers/registry.property.test.ts`
    - **Property 20: Duplicate layer ids are rejected**
    - **Validates: Requirements 4.2**

  - [x] 9.5 Write unit tests for layers
    - File: `skeleton/src/layers/layers.test.ts`
    - A legend example with a missing value shows `"No data"`; `mount` against a stub map calls `addSource`, `addLayer`, and `setLayoutProperty` as expected.
    - _Requirements: 4.3, 4.4, 4.7_

- [x] 10. App config and `defineApp()`
  - [x] 10.1 Implement `skeleton/src/config/`
    - Create `types.ts` with `AppConfig<F>` (id, title, `initialArea`, `initialCenter`, optional `initialZoom` default 10, `adapters`, `layers`, `scoring`, `getItemId`, `toItem`, `collection: { bucketLabels }`, `demoBannerText`, optional `theme: DeepPartial<DesignTokens>`, optional `panels`), `PanelProps<F>` (`{ selected: ScoredItem<F> | null; items: ScoredItem<F>[] }`), and `ConfigError` (`issues: string[]`).
    - Create `define-app.ts` with `validateConfig` and `defineApp`. `validateConfig` collects every issue before throwing: missing required fields, a `LayerDef.source` matching no adapter id (name both the layer and the source), an invalid `initialCenter` (via `assertLngLat`), and duplicate layer or adapter ids. `defineApp` validates and returns the same object.
    - Export from `config/index.ts`.
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7_

  - [x] 10.2 Write property test for config validation
    - File: `skeleton/src/config/validate-config.property.test.ts`. Build configs from a minimal valid base and inject a generated subset of defects.
    - **Property 18: Config validation reports all issues**
    - **Validates: Requirements 8.1, 8.4, 8.5, 8.6**

  - [x] 10.3 Write unit tests for config validation
    - File: `skeleton/src/config/config.test.ts`
    - One example per error message (missing field, dangling layer source, invalid center) and a valid config returned unchanged.
    - _Requirements: 8.1, 8.4, 8.5, 8.6_

- [x] 11. Map shell and UI shell
  - [x] 11.1 Implement `skeleton/src/map/MapShell.tsx`
    - Export `BASEMAP_ATTRIBUTION` (`['OpenFreeMap', 'OpenMapTiles', 'OpenStreetMap contributors']`) and `MapShell` with the props in the design (`center`, `zoom`, `theme`, `attributions`, `onSelect`, `onHover`, `onReady`, `onStyleError`, `children`), plus an optional `interactiveLayerIds` prop fed from `LayerRegistry.interactiveLayerIds()`.
    - Import `'maplibre-gl/dist/maplibre-gl.css'` inside the map module so apps get the MapLibre styles without importing them.
    - Create the MapLibre `Map` with the style URL from `tokens.basemap` (`light` → `lightStyleUrl` = positron, `night` → `nightStyleUrl` = dark); on theme change call `setStyle` with the matching URL. Use the default `lightTokens`/`nightMapTokens` basemap values.
    - Add an `AttributionControl` with `compact: false` and `customAttribution` set to `BASEMAP_ATTRIBUTION` plus the adapter attributions; the basemap strings are always included.
    - Click and hover use `queryRenderedFeatures(point, { layers: interactiveLayerIds })` and emit the feature id (`feature.id`, falling back to `properties.id`).
    - On a style load `error`, call `onStyleError` and render an inline error banner while keeping the container a sibling of the side panel. Call `onReady(map)` after creation and clean up (`map.remove()`) on unmount.
    - Export from `map/index.ts`.
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8_

  - [x] 11.2 Implement the UI store in `skeleton/src/ui/store.ts`
    - `useShellStore` (Zustand) holds `weights`, `lastValidWeights`, `zeroWeights`, `selectedId`, `hoveredId`, and `theme`, with `setWeight(id, v)`, `resetWeights(defaults)`, `select(id | null)`, `hover(id | null)`, and `setTheme`. When every weight is 0, set `zeroWeights: true` and keep `lastValidWeights` for ranking. Zustand holds UI state only; scoring stays pure.
    - Export from `ui/index.ts`.
    - _Requirements: 7.6, 7.7, 7.14_

  - [x] 11.3 Implement `RankedList.tsx` and `WhyPanel.tsx` in `skeleton/src/ui/`
    - `RankedList`: `role="listbox"` of scored items showing rank, label, and score; arrow-key navigation; Enter and Space select; highlights the selected item; every map action (select, highlight) is available here; empty state when there are no items.
    - `WhyPanel`: a table of factor, raw, normalized, weight, and points, with the total score equal to the sum of points; missing factors show "no data".
    - _Requirements: 7.2, 7.3, 7.4, 7.11, 7.12, 7.13_

  - [x] 11.4 Implement `WeightSliders.tsx`, `DataModeBanner.tsx`, and `ThemeToggle.tsx` in `skeleton/src/ui/`
    - `WeightSliders`: one `<input type="range">` per factor initialized to the default weight, a "Reset to defaults" button, and a message asking for at least one weight above 0 when all weights are 0 (previous ranking stays visible).
    - `DataModeBanner`: shows "Live data" for `live` and the config's `demoBannerText` for `demo`.
    - `ThemeToggle`: switches `light`/`night` tokens and the basemap style together.
    - All controls are operable by keyboard alone and have accessible labels.
    - _Requirements: 7.5, 7.6, 7.7, 7.8, 7.12, 7.14, 9.6_

  - [x] 11.5 Implement `SidePanel.tsx`, `AppShell.tsx`, and shell styles in `skeleton/src/ui/`
    - `SidePanel` hosts `DataModeBanner`, `ThemeToggle`, `WeightSliders`, `RankedList`, `WhyPanel`, and the app's panel slots.
    - `AppShell` takes a validated `AppConfig`, builds the adapter and layer registries, loads data with an `AbortController` (aborts are ignored), maps features with `toItem`, scores with the last valid weights (catching `ZeroWeightsError`), mounts layers on map `style.load`, applies merged tokens (`mergeTokens` of the theme tokens and `config.theme`) with `applyTokens`, wires map select and hover to the store, and renders loading, error (with a retry control), and empty states beside the map in a two-column layout.
    - Add `shell.css` with the layout and an `@media (prefers-reduced-motion: reduce)` rule that disables transitions and animations.
    - Export every UI component, the store, and the tokens API from `ui/index.ts`.
    - _Requirements: 7.1, 7.2, 7.3, 7.6, 7.8, 7.9, 7.10, 7.11, 7.14, 9.5, 9.6, 9.7_

  - [x] 11.6 Write unit tests for the UI store
    - File: `skeleton/src/ui/store.test.ts`
    - `setWeight` updates weights; `resetWeights` restores defaults; setting all weights to 0 sets `zeroWeights` and keeps `lastValidWeights`.
    - _Requirements: 7.6, 7.7, 7.14_

- [x] 12. Sunblock smoke screen and boundary check
  - [x] 12.1 Replace the Sunblock template screen with the smoke screen
    - Rewrite `apps/sunblock/src/App.tsx` to render `MapShell` centered on Phoenix: `import { MapShell, type LngLat } from '@cartolage/skeleton';`, `const PHOENIX_CENTER: LngLat = [-112.0740, 33.4484];`, `<MapShell center={PHOENIX_CENTER} zoom={10} theme="light" attributions={[]} />`.
    - Import skeleton code only from `@cartolage/skeleton`. No scoring, data, layers, or recommendation code, no `defineApp()`, and no `App.css` or template asset imports.
    - Make the map fill the viewport: adjust only what is needed in `apps/sunblock/src/index.css` (zero body margin, full-height `#root`) so the template's centering styles do not collapse `MapShell`. Leave the other template files in place unless they break `pnpm typecheck`.
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5_

  - [x] 12.2 Write a file-content smoke test for the Sunblock screen
    - File: `apps/sunblock/src/App.test.ts`
    - Read `App.tsx` and assert that every import is from `@cartolage/skeleton` (plus `react` if used), that it contains the Phoenix `LngLat` `[-112.0740, 33.4484]`, and that it contains no scoring, layer, or data imports.
    - _Requirements: 10.1, 10.2, 10.4_

  - [x] 12.3 Write the skeleton boundary test
    - File: `skeleton/src/boundary.test.ts`
    - Read every file under `skeleton/src` and fail on any import path containing `apps/` or the package names `@cartolage/sunblock` or `@cartolage/detours`, and on a banned-vocabulary list of domain words from the structure steering (for example tracts, canopy, solar, restaurants, reviews, itineraries, and the third-party data provider names). Skip `skeleton/src/testing/` fixtures and this test file itself.
    - _Requirements: 8.8_

- [x] 13. Final checkpoint - Ensure all tests pass
  - Run `pnpm typecheck` and `pnpm test` from the repo root and confirm all six required properties (RP1 to RP6) run in the single test run. Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP. The six required property tests (RP1 to RP6: tasks 2.3, 3.4, 5.1, 5.2, 5.3, 6.4) are real tasks and are not optional.
- Requirements 10.7 still says "all five Required properties (RP1 to RP5)", but requirements.md now defines six (RP1 to RP6). This plan implements all six as required.
- Each task references specific requirements for traceability. Checkpoints run `pnpm typecheck` and `pnpm test`.
- Property tests validate universal correctness properties. Unit tests validate specific examples and edge cases.
- Contrast and color-blind checks (Requirements 9.3, 9.4), keyboard and rendering behavior of the UI, and the 5,000-item re-ranking goal (Requirement 5.11) are manual checks in the polish phase and have no automated tasks.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "2.1", "4.1", "6.1", "8.1"] },
    { "id": 2, "tasks": ["2.2", "3.1", "4.2", "6.2", "6.3", "8.2", "8.3", "9.1"] },
    { "id": 3, "tasks": ["2.3", "2.4", "2.5", "2.6", "2.7", "3.2", "3.3", "5.1", "5.2", "5.3", "5.4", "5.5", "5.6", "5.7", "5.8", "5.9", "6.4", "6.5", "6.6", "9.2", "10.1", "11.1", "11.2"] },
    { "id": 4, "tasks": ["3.4", "3.5", "3.6", "9.3", "9.4", "9.5", "10.2", "10.3", "11.3", "11.4", "11.6"] },
    { "id": 5, "tasks": ["11.5", "12.1"] },
    { "id": 6, "tasks": ["12.2", "12.3"] }
  ]
}
```
