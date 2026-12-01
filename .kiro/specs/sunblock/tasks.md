# Implementation Plan: sunblock

## Overview

Build Sunblock (`apps/sunblock`) on `@cartolage/skeleton`. Order: workspace dependencies and the missing source row, then the additive generic Skeleton changes (palettes, `getItemLabel`, Runtime_Value_Layer with `scoreToLegendClass`, the AppShell Throttled_Push_Hook), then the offline data-build script (`data/pipelines/sunblock/build.mjs`, written but never run against live services), then the Sunblock-only code (recommendation engine, adapter and scoring model, panels), then `config.ts`/`App.tsx` wiring, and last the final verification and report.

Conventions that apply to every task:
- Run `pnpm typecheck` and `pnpm test` from the repo root (Vitest single run, never watch) before marking a task done.
- The agent never runs `build.mjs` against live services and never calls maps.phoenix.gov, developer.nlr.gov, or Tripadvisor. Tests use mocked `fetch` and invented sample data only.
- Skeleton changes are additive and use generic names only (no tract, canopy, solar, income, or recommendation vocabulary, including in Skeleton test files). `skeleton/src/boundary.test.ts` must keep passing.
- Sunblock imports Skeleton code only from `@cartolage/skeleton`. Sunblock-specific generators live beside Sunblock tests, not in `skeleton/src/testing/`.
- Skeleton code uses no enums and no constructor parameter properties, and uses `import type` for type-only imports (`erasableSyntaxOnly`, `verbatimModuleSyntax`).
- Property tests carry the tag comment `// Feature: sunblock, Property N: <title>`, use `numRuns: 200`, and are named `*.property.test.ts`. A failing property is investigated, never deleted or weakened.
- Coordinates are `[lng, lat]`. No dependencies beyond those named in task 1.1.
- Do not create summary or report markdown files. The final report is printed in the chat (tasks 12 and 13.14).

## Tasks

- [x] 1. Workspace dependencies and data sources
  - [x] 1.1 Add the dependencies
    - Add `@turf/boolean-point-in-polygon` and `@turf/point-on-feature` to the root `package.json` `devDependencies` (the build script is a root-level Node script), with the suggested range `^7.4.0`, matching the installed `@turf/distance` 7.4.0. Do not add `@turf/centroid`.
    - Add `@dnd-kit/core`, `@dnd-kit/sortable`, and `@dnd-kit/utilities` to `apps/sunblock/package.json` `dependencies`. Add nothing else.
    - Run `pnpm install` from the repo root (the two Turf packages are not installed yet). Then confirm the named imports `import { pointOnFeature } from '@turf/point-on-feature'` and `import { booleanPointInPolygon } from '@turf/boolean-point-in-polygon'` resolve and compile (for example a throwaway import check, or the first test that imports `build.mjs` in task 6.3); adjust the import form only if it does not resolve.
    - _Requirements: 12.6, 10.5, 2.2_

  - [x] 1.2 Update `data/SOURCES.md`
    - The Shade Study layers (1, 2, 4, 5) and NREL PVWatts v8 already have rows; do not duplicate them.
    - Add a row to the Sunblock table for the Phoenix Tree and Shade Master Plan citywide canopy goal (25%), used as `Target_Canopy_Percentage`: URL of the plan, license/terms stated as unverified if not confirmed, status ⚠️, and the note that it is an assumed citywide target, not a per-tract measurement. Leave the Retrieval log for the human operator.
    - Minimal wording correction to the existing Shade Study row in `data/SOURCES.md` (this task's file, so within scope): it currently says "2 SFR parcels". Change that to the single-family-residential share percentage field `NEW_SFABVE` (interpreted; undocumented by the city), and replace the single "Field: `TREE_PCT_N`" note with the real field names `TREE_PCT_N` (layer 1), `NEW_SFABVE` (layer 2), `QMINORITY` (layer 4), and `PERCAP` (layer 5). Change nothing else in that row.
    - _Requirements: 2.3, 4.6, 7.5, 11.3, 11.9_

- [x] 2. Skeleton: palettes and optional item label
  - [x] 2.1 Add the `cividis` and `oranges` palettes
    - In `skeleton/src/ui/tokens.ts`: extend `PaletteName` with `'cividis' | 'oranges'` and add two five-step, color-blind-safe sequential ramps to the shared palettes. No other token changes.
    - Update `skeleton/src/ui/tokens.test.ts`: all five palettes (`viridis`, `magma`, `blues`, `cividis`, `oranges`) exist in both themes, have equal step counts, and are pairwise distinct.
    - Run `pnpm typecheck` and `pnpm test` before marking done.
    - _Requirements: 6.3, 12.7_

  - [x] 2.2 Add the optional `AppConfig.getItemLabel`
    - In `skeleton/src/config/types.ts` add `getItemLabel?: (item: F) => string` (documented: human-readable label, defaults to `getItemId`). Add a one-line pure helper `resolveItemLabel(config)` in `skeleton/src/config/` that returns `config.getItemLabel ?? config.getItemId`, export it from `config/index.ts`, and use it in `skeleton/src/ui/SidePanel.tsx` for the `getLabel` passed to `RankedList` and `WhyPanel`. `defineApp()` validation is unchanged.
    - Add `skeleton/src/config/item-label.test.ts` (invented items): the override is used when present, `getItemId` otherwise, and `defineApp` accepts configs with and without the option.
    - Run `pnpm typecheck` and `pnpm test` before marking done.
    - _Requirements: 5.10, 12.7_

- [x] 3. Skeleton: Runtime_Value_Layer and `scoreToLegendClass`
  - [x] 3.1 Add the types and `scoreToLegendClass`
    - `skeleton/src/layers/types.ts`: add `'runtime-value'` to `LayerType` and an optional `LayerDef.range?: { min: number; max: number }`.
    - `skeleton/src/layers/legend.ts`: add `LegendClassIndex = number | 'no-data'` and `scoreToLegendClass(score, breaks)`: `'no-data'` for non-finite scores, class `0` for a score at or below `breaks.min`, the last class for a score at or above `breaks.max`, otherwise the matching class. Reuse the existing `computeBreaks`; do not change it.
    - Run `pnpm typecheck` and `pnpm test` before marking done.
    - _Requirements: 13.1, 13.9, 13.11_

  - [x] 3.2 Implement the runtime-value layer in the registry
    - `skeleton/src/layers/registry.ts`: `register()` throws `RangeError` for a `runtime-value` def without `range` and caches `Breaks` per layer id (from `range` and the legend class count, via `computeBreaks([min, max], classCount)`).
    - `mount()` for `runtime-value`: capture the integer top-level feature ids per source (feature ids that are not finite integers are skipped silently); add the source with no `promoteId`; add one layer with a static `step` color expression over `['coalesce', ['feature-state', 'class'], -1]` (base case is the no-data color). After adding the layer, re-apply any stored last values for that layer.
    - Add `setRuntimeValues(map, layerId, values)` to `LayerRegistry`: values keyed by `String(id)`; for every captured integer id compute `scoreToLegendClass` (non-numbers count as `NaN`) and call `map.setFeatureState({ source, id }, { class })` with `-1` for `'no-data'`. Store the values per layer. Make no `addSource`, `removeSource`, `addLayer`, or `removeLayer` call.
    - `legend()` for `runtime-value` builds from the cached breaks, ignores the data argument, and always includes the "No data" class, so it does not change with data or weights.
    - Export `scoreToLegendClass`, `LegendClassIndex`, and the new types from `skeleton/src/layers/index.ts`.
    - Run `pnpm typecheck` and `pnpm test` before marking done.
    - _Requirements: 4.9, 6.2, 6.6, 13.1, 13.2, 13.8, 13.9, 13.10, 13.11_

  - [x] 3.3 Write property test RP-SB4: paint class equals legend class (required)
    - File: `skeleton/src/layers/score-class.property.test.ts`, `numRuns: 200`, generic names only.
    - **Property 4: Paint class and legend class always agree (RP-SB4)**
    - For finite scores below, inside, and above a fixed `Breaks`, and for `NaN`, `+Infinity`, `-Infinity`: `scoreToLegendClass` returns an index in `[0, classCount)` for finite scores (lowest below the range, highest above it) and `'no-data'` otherwise. Also drive the registry's paint path through a recording stub map (no MapLibre, no rendering) and check the `class` written by `setRuntimeValues` equals the index `scoreToLegendClass` returns (`-1` for `'no-data'`), and that the legend's class at that index exists, with the "No data" class used exactly for `'no-data'`.
    - **Validates: Requirements 13.1, 13.4, 13.9, 13.11**

  - [x] 3.4 Write unit tests for the runtime-value layer
    - File: `skeleton/src/layers/runtime-value.test.ts` (stub map, invented generic features).
    - `setRuntimeValues` calls `setFeatureState` with the integer id; features with string, fractional, or missing ids are skipped without throwing; values supplied before `mount()` are applied at `mount()` and again after a second `mount()`; a missing or non-finite value lands in class `-1`; out-of-range finite values land in the lowest or highest class; the legend breaks and class colors are identical for different data arguments; `register()` without `range` throws.
    - Run `pnpm typecheck` and `pnpm test` before marking done.
    - _Requirements: 13.1, 13.8, 13.9, 13.10, 13.11, 4.9_

  - [x] 3.5 Write unit test: no source or layer add/remove during updates
    - File: `skeleton/src/layers/runtime-value-updates.test.ts`. A stub map records calls; after `mount()`, a sequence of `setRuntimeValues` calls produces zero `addSource`, `removeSource`, `addLayer`, and `removeLayer` calls.
    - _Requirements: 13.2_

- [x] 4. Skeleton: AppShell Throttled_Push_Hook
  - [x] 4.1 Implement the throttled push and wire it into `AppShell`
    - Create `skeleton/src/ui/runtime-push.ts` (not exported from `ui/index.ts`) with the private `createLeadingTrailingThrottle(fn, ms)` (leading call when idle, otherwise exactly one trailing call with the latest arguments no later than `ms` after the last applied call) and a small pure helper that, given the layer defs, the ranking, a registry, a map, and a throttle table, pushes `{ [item.id]: score }` to every `runtime-value` layer only.
    - In `skeleton/src/ui/AppShell.tsx` add the effect that calls the helper with a 100 ms throttle whenever `map`, `ranking`, or the layer list changes. Do not touch layers of any other type. The existing `ZeroWeightsError` fallback to the last ranking stays as is, so a failed recompute leaves the last pushed values in place.
    - Run `pnpm typecheck` and `pnpm test` before marking done.
    - _Requirements: 13.3, 13.5, 13.6, 13.7, 13.10, 13.12, 6.2_

  - [x] 4.2 Write fake-timer tests for the throttle
    - File: `skeleton/src/ui/runtime-push.test.ts` (Vitest fake timers). Two applied calls are never less than 100 ms apart, and the final value of a burst is applied no later than 100 ms after the last change.
    - _Requirements: 13.6, 13.7_

  - [x] 4.3 Write unit test: only runtime-value layers are updated
    - File: `skeleton/src/ui/runtime-push-layers.test.ts`. With a mixed list of layer defs and a stub registry, the push helper calls `setRuntimeValues` only for `runtime-value` layer ids and makes zero calls for the others.
    - _Requirements: 13.5_

- [x] 5. Checkpoint - Skeleton changes
  - Run `pnpm typecheck` and `pnpm test` from the repo root. Confirm `skeleton/src/boundary.test.ts` and the pre-existing Skeleton tests pass. Ensure all tests pass, ask the user if questions arise.

- [x] 6. Build script: field discovery, query, and join
  - [x] 6.1 Create `data/pipelines/sunblock/build.mjs` with discovery and query functions
    - ESM, Node only, outside every tsconfig. Export `TARGET_CANOPY_PERCENTAGE = 25` (comment: Phoenix Tree and Shade Master Plan citywide goal), `ASSUMPTIONS` (`canopyShadeFactor: 0.5` only; no roof-area or panel-density value), `MISSING_LAYER2_RULE`, `FIELD_MAP`, and the MapServer base URL.
    - `FIELD_MAP` at the top of the file holds every expected field name by layer, with the real Shade Study values: layer 1 `canopyPct: 'TREE_PCT_N'`; layer 2 `sfrSharePct: 'NEW_SFABVE'`; layer 4 `bipocPct: 'QMINORITY'`; layer 5 `incomePerCapita: 'PERCAP'`; and `tractId: null` for every layer (no shared id field exists). Layer 1 `OBJECTID` is read directly. Validation fails fast with the field listing for every layer whenever a named field is missing.
    - Export `buildFieldsUrl`, `buildQueryUrl`, `discoverLayerFields`, `validateFieldMap`, `queryLayerFeatures` (each network function takes `fetchImpl = fetch`), and error classes (`MissingFieldError`, `ExceededTransferLimitError`, request-failure error naming layer id, request type, and reason).
    - Add a guarded `main()` stub invoked only when the file is run directly, so importing the module never runs it. The agent does not run it.
    - Run `pnpm typecheck` and `pnpm test` before marking done.
    - _Requirements: 1.1, 1.2, 1.3, 1.5, 1.6, 1.7_

  - [x] 6.2 Add the join function
    - In `build.mjs` export one function, `joinByPointInPolygon(layer1Features, joinedFeatures)`, using `pointOnFeature` from `@turf/point-on-feature` and `booleanPointInPolygon` from `@turf/boolean-point-in-polygon`. For each joined feature: a null or missing geometry is counted as unmatched without calling `pointOnFeature`; otherwise the matched Tract is the first layer 1 feature, in layer 1 array order, whose polygon or MultiPolygon contains the representative point (boundary counts as inside); no match is counted as unmatched. If several features of one layer match the same Tract, the first in that layer's response order is used.
    - Return `{ byTractIndex, excludedCount, objectIdAgreement }`, where `objectIdAgreement` counts matches whose joined `OBJECTID` equals the matched layer 1 `OBJECTID` (a diagnostic; a disagreement never stops the build). There is no shared-id detection and no centroid join.
    - Run `pnpm typecheck` and `pnpm test` before marking done.
    - _Requirements: 2.2, 2.4, 2.5_

  - [x] 6.3 Write example tests for discovery, query, and join
    - File: `data/pipelines/sunblock/build-fields.test.ts` with a mocked `fetchImpl` and invented layer responses; no network call.
    - Cover: URL shapes (`?f=pjson`, `query?where=1%3D1&outFields=*&outSR=4326&f=geojson`); a missing FIELD_MAP field stops before any feature query and the error lists every layer's field names (include `NEW_SFABVE` missing on layer 2: nothing is defaulted to 0); network error, non-2xx, and invalid JSON each name layer id and request type; `exceededTransferLimit` names the layer.
    - Cover `joinByPointInPolygon` with tiny invented square polygons: a feature whose representative point is inside a layer 1 polygon matches it; a Polygon and a MultiPolygon layer 1 feature both match (a point in either MultiPolygon member); a point on the shared edge of two layer 1 polygons resolves to the earlier one in layer 1 order (first match wins); a point inside a hole does not match that polygon; a feature outside every polygon is counted once in `excludedCount`; a null-geometry feature is counted as unmatched; `objectIdAgreement` counts only matches with equal `OBJECTID` and does not stop the join when some differ.
    - Run `pnpm typecheck` and `pnpm test` before marking done.
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 2.2, 2.3, 2.4, 2.5_

- [x] 7. Build script: solar formula, validation, ids, outputs
  - [x] 7.1 Implement the formula, validation, id assignment, PVWatts call, and `main()`
    - In `build.mjs` export `computeSolarOpportunity({ sfrSharePct, canopyFraction, canopyShadeFactor })` (= `sfrSharePct × (1 − canopyShadeFactor × canopyFraction)`, a relative 0-100 index; not an energy estimate), `clampPercent`, `buildTracts` (one record per layer-1 polygon with `tract_id = String(OBJECTID)`; `sfr_share_pct` read from the layer-2 join, `0` when a tract has no joined layer-2 feature; canopy, % people of color, and `sfr_share_pct` clamped before the formula runs; sums the excluded-feature and `objectIdAgreement` counts over layers 2, 4, and 5; a tract with no joined layer 4 or 5 feature gets `undefined`, which `validateNoNaN` catches), `validateNoNaN`, `validateNoDuplicateIds`, `assignFeatureIds` (first requires every `tract_id` to be a canonical base-10 integer string, otherwise throws `InvalidObjectIdError` naming the value; then sorts a copy numerically by `Number(tract_id)`, never by string or locale comparison; ids `1..N`; original id kept as `tract_id`), `validateFeatureIds` (throws `InvalidFeatureIdError` unless every id is a unique positive integer), `buildManifest`, and `fetchPvwatts` (one call with the fixed Phoenix parameters; key from `NREL_API_KEY`, else `DEMO_KEY`; returns `kWhPerKw`; any failure throws).
    - `buildManifest` writes the sources (URL and retrieval date for layers 1, 2, 4, 5 and PVWatts), `assumptions.canopyShadeFactor` (0.5), `assumptions.targetCanopyPercentage` (`{ value: 25, source }`), `assumptions.kWhPerKw` (`{ value, unit }`, context only; never used in the Solar_Opportunity formula), `tractCount`, `excludedFeatureCount`, `joinObjectIdAgreement`, and `missingLayer2Rule`. It records no roof-area or panel-density value.
    - Implement `main(deps)` with injectable `fetchImpl`, file writer, env, and clock so tests can run it without network or disk. Follow the design's orchestration order: discover, validate, query, join (`joinByPointInPolygon` for layers 2, 4, 5), PVWatts, formula and clamp, NaN and duplicate checks, assign and validate ids, then write `apps/sunblock/public/data/tracts.geojson` (top-level integer `id`, property `tract_id`, `[lng, lat]` geometry untouched) and `manifest.json` only after every check passes. On any failure exit non-zero and write neither file.
    - Run `pnpm typecheck` and `pnpm test` before marking done.
    - _Requirements: 2.1, 2.3, 2.4, 2.5, 3.1, 3.2, 3.3, 3.4, 3.7, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8_

  - [x] 7.2 Write property test RP-SB1: solar opportunity stays between 0 and 100 (required)
    - File: `data/pipelines/sunblock/solar-bounds.property.test.ts`, `numRuns: 200`.
    - **Property 1: Solar opportunity stays between 0 and 100 inclusive (RP-SB1)**
    - Targets `computeSolarOpportunity` with `sfrSharePct` in `[0, 100]`, `canopyFraction` in `[0, 1]`, and `canopyShadeFactor` 0.5: the result is `>= 0` and `<= 100`.
    - **Validates: Requirements 3.5**

  - [x] 7.3 Write property test RP-SB2: solar opportunity does not increase with canopy (required)
    - File: `data/pipelines/sunblock/solar-canopy.property.test.ts`, `numRuns: 200`.
    - **Property 2: Solar opportunity is non-increasing in canopy (RP-SB2)**
    - For canopy fractions `a <= b` in `[0, 1]` and a fixed `sfrSharePct` in `[0, 100]`, the value at `b` is `<=` the value at `a`.
    - **Validates: Requirements 3.6**

  - [x] 7.4 Write example tests for the formula, validation, ids, and `main()`
    - File: `data/pipelines/sunblock/build-outputs.test.ts` (mocked `fetchImpl`, in-memory writer, invented tracts).
    - Cover: the worked solar-formula number (`sfrSharePct` 60, `canopyFraction` 0.2, `canopyShadeFactor` 0.5 gives 54); `clampPercent` at both boundaries and outside them, and an out-of-range `sfr_share_pct` (for example 140) is clamped to 100 before the formula runs; `buildTracts` gives `sfr_share_pct` 0 for a tract with no layer-2 feature and sums the excluded and `objectIdAgreement` counts; a tract with no layer 4 or 5 data stops the run through `validateNoNaN`; NaN and duplicate tract ids stop the run and name the tract and field or the id; `assignFeatureIds` on shuffled input gives `1..N` in ascending numeric order (for example `"9"`, `"10"`, `"100"` get ids 1, 2, 3, where string order would differ); `assignFeatureIds` throws `InvalidObjectIdError` naming the value for `"abc"`, `""`, `"1.5"`, and `"07"`; `validateFeatureIds` throws for duplicate, zero, negative, fractional, and non-numeric ids; a failed PVWatts call writes nothing; the manifest contains the sources, `assumptions.canopyShadeFactor`, `assumptions.targetCanopyPercentage` with its source, `assumptions.kWhPerKw` with `value` and `unit`, `tractCount`, `excludedFeatureCount`, `joinObjectIdAgreement`, and `missingLayer2Rule`; written coordinates are unchanged `[lng, lat]`.
    - Run `pnpm typecheck` and `pnpm test` before marking done.
    - _Requirements: 2.3, 2.4, 2.5, 3.2, 3.4, 3.7, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8_

- [x] 8. Sunblock: recommendation engine
  - [x] 8.1 Implement `apps/sunblock/src/recommendation/`
    - `canopy-gap.ts`: export `TARGET_CANOPY_PERCENTAGE = 25` (same value as the build script) and `canopyGapOf(canopyPct) = max(0, target − canopyPct)`. This is the only definition; the scoring factor and the engine both import it.
    - `recommend.ts`: export `RecommendationType`, `median` (odd count: middle value; even count: mean of the two middle values), `classifyTract`, `reasonFor` (at most 200 characters, no `\r` or `\n`, names Canopy_Gap, Solar_Opportunity, and at/above or below the median for each), and `recommendFor(tracts)` returning a map keyed by item id with medians computed once over all tracts. No Skeleton imports beyond types.
    - Run `pnpm typecheck` and `pnpm test` before marking done.
    - _Requirements: 7.3, 8.1, 8.2, 8.3, 8.4, 8.5, 8.7, 8.8_

  - [x] 8.2 Write property test RP-SB3: exactly one recommendation per tract (required)
    - File: `apps/sunblock/src/recommendation/recommend.property.test.ts`, `numRuns: 200`; the tract generator lives in this folder (invented data).
    - **Property 3: Every tract gets exactly one recommendation (RP-SB3)**
    - For any non-empty list of tracts, `recommendFor` returns exactly one entry per tract, each one of the five `RecommendationType` values, consistent with that tract's own values and the medians of the same list.
    - **Validates: Requirements 8.1, 8.2, 8.3, 8.4, 8.5, 8.6**

  - [x] 8.3 Write example tests for the recommendation branches
    - File: `apps/sunblock/src/recommendation/recommend.test.ts`. One example per branch including the `canopyGap === 0` boundary and values equal to the median; `median` for odd and even counts; `reasonFor` length, no line breaks, and content.
    - Run `pnpm typecheck` and `pnpm test` before marking done.
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.7_

- [x] 9. Sunblock: tract item, adapter, and scoring model
  - [x] 9.1 Implement the tract item, scoring model, and adapter
    - `apps/sunblock/src/adapters/tract-item.ts`: `TractProperties` (`tract_id`, `canopy_pct`, `income_per_capita`, `bipoc_pct`, `sfr_share_pct`, `solar_opportunity`, plus the optional `priority_score`, `recommendation_type`, `recommendation_reason`; no parcel count), `TractItem` (`id: string`), `toTractItem(feature)` (`id = String(feature.id)`), and `tractLabel(item) = "Tract area {tract_id}"` (for example "Tract area 17").
    - `apps/sunblock/src/scoring-model.ts` (a separate module so the adapter and its tests can import it without pulling in the panels): the four-factor `ScoringModel<TractItem>` (income `lower-is-better`; % people of color with the label "% people of color (city 'minority' field)", reading `bipoc_pct`; Canopy_Gap; and `solar_opportunity` labeled as a relative 0-100 index, all three `higher-is-better`; all `minmax`; default weight 1 each; the Canopy_Gap extractor returns `null` when `canopy_pct` is missing and otherwise uses `canopyGapOf`). `config.ts` (task 11) imports it.
    - `apps/sunblock/src/adapters/sunblock-adapter.ts`: `createSunblockAdapter(model)` returns a fixture-only `DataAdapter` (no `fetch`; `dataMode: 'live'`; attribution naming the City of Phoenix Office of Heat Response and Mitigation and NREL). `fixture()` loads `/data/tracts.geojson`, scores every tract with the Scoring_Engine under default weights, runs `recommendFor`, and attaches `priority_score`, `recommendation_type`, and `recommendation_reason`. It never assigns `feature.id`, does not catch fetch or JSON errors, and returns no partial collection.
    - Run `pnpm typecheck` and `pnpm test` before marking done.
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.7, 5.8, 5.9, 5.10, 7.1, 7.2, 7.3, 7.4_

  - [x] 9.2 Write tests for the adapter, item, and scoring model
    - File: `apps/sunblock/src/adapters/sunblock-adapter.test.ts` (stub global `fetch` with a small invented tract FeatureCollection; no network).
    - Cover: `runAdapterContract` passes; every returned feature has a finite `priority_score` and exactly one `recommendation_type` and `recommendation_reason`; `feature.id` values are unchanged; `toTractItem(f).id === String(f.id)` and `tractLabel` gives "Tract area {tract_id}"; the adapter has no `fetch` field and declares `dataMode: 'live'`; `fixture()` rejects on a failed request and on invalid JSON; the scoring model has exactly four factors with the stated directions, `minmax`, and positive default weights, and the % people of color factor carries the label "% people of color (city 'minority' field)"; a missing `canopy_pct` yields `null` for the Canopy_Gap factor.
    - Run `pnpm typecheck` and `pnpm test` before marking done.
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9, 5.10, 7.1, 7.2, 7.4_

- [x] 10. Sunblock: panels
  - [x] 10.1 Implement `RecommendationPanel`
    - `apps/sunblock/src/panels/RecommendationPanel.tsx`: with no selection, a message asking the user to select a tract; otherwise the selected tract's `recommendation_type` and `recommendation_reason` under its "Tract area {tract_id}" label. Typed as `PanelProps<TractItem>`.
    - Run `pnpm typecheck` and `pnpm test` before marking done.
    - _Requirements: 9.1, 9.2, 9.3, 5.10_

  - [x] 10.2 Implement `ShortlistPanel` and its CSV helper
    - `apps/sunblock/src/panels/shortlist-csv.ts`: a pure `buildShortlistCsv(collection, items, attribution)` that calls the Skeleton `exportCsv` with extra columns in this order: `tract_id`, `label`, `priority_score`, `rank`, `recommendation_type`, `phase`. `priority_score` and `rank` come from the live `ScoredItem[]` passed in (current weights at export time, rank 1 = highest score), never from the adapter's `priority_score`; `phase` looks up the bucket label by item id.
    - `apps/sunblock/src/panels/ShortlistPanel.tsx`: owns a `Collection<TractItem>` built with `createCollection` with buckets "Phase 1", "Phase 2", "Phase 3". Add (selected tract, chosen phase) via `addItem`, shown as an inline error when the tract is already present; remove via `removeItem`; reorder and move via `moveItem` using `@dnd-kit` with `KeyboardSensor` and `PointerSensor`, plus keyboard-operable add, remove, and move controls. "Export CSV" downloads the file from `buildShortlistCsv`. Items show `tractLabel`.
    - Run `pnpm typecheck` and `pnpm test` before marking done.
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7_

  - [x] 10.3 Implement `AboutDrawer` and its manifest helper
    - `apps/sunblock/src/panels/about-facts.ts`: a pure function that turns a manifest (or `null`) into display rows: per-layer URL and retrieval date (layers 1, 2, 4, 5 and PVWatts), the canopy shading factor (`assumptions.canopyShadeFactor`), the assumed target canopy with its source, and the citywide-context line "each kW of rooftop panels produces about N kWh per year in Phoenix" built from `assumptions.kWhPerKw` (N rounded for display). There is no roof-area row and no panel-density row. Any missing value shows `unavailable` for that row only.
    - `apps/sunblock/src/panels/AboutDrawer.tsx`: an open/close toggle; fetches `/data/manifest.json` once; renders the rows (target shown as "assumed target canopy: 25%"), the default weight and label of each of the four scoring factors, and the fixed disclosures: no stated open license on the Shade Study layers, canopy derived from Google Environmental Insights Explorer 2022, no margins of error, all figures are modeled estimates, tree and shade investment can raise property values and contribute to displacement, and the names (only) of at least two anti-displacement concepts (community land trusts, renter protections). Three further disclosures: `NEW_SFABVE` is interpreted as the single-family residential share and the City of Phoenix does not document the field; the areas are the City's tract polygons without Census tract numbers; the solar figure is a relative 0-100 index, not an energy estimate. Language is respectful and asset-based, with no causal claims.
    - Run `pnpm typecheck` and `pnpm test` before marking done.
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5, 11.6, 11.7, 11.8, 11.9, 11.10, 11.11, 7.5_

  - [x] 10.4 Write tests for the shortlist CSV, duplicate add, and About helper
    - Files: `apps/sunblock/src/panels/shortlist-csv.test.ts` and `apps/sunblock/src/panels/about-facts.test.ts` (invented data).
    - Cover: a CSV golden string with the `id`, `tract_id`, label ("Tract area {tract_id}"), current-weight score and rank, recommendation, phase, and the trailing attribution row; changing the passed ranking changes the exported score and rank; adding a duplicate through the Skeleton `addItem` returns an error and leaves the collection unchanged; a complete manifest yields the kWh_per_kW context line, the canopy shading factor, and the assumed target canopy rows, and no roof-area or panel-density row; a manifest missing one value (for example `kWhPerKw`) shows `unavailable` for that row only and the other rows still render; a `null` manifest gives `unavailable` rows without throwing.
    - Run `pnpm typecheck` and `pnpm test` before marking done.
    - _Requirements: 10.3, 10.7, 11.3, 11.4_

- [x] 11. Sunblock: app config and wiring
  - [x] 11.1 Write `apps/sunblock/src/config.ts`
    - Export `PRIORITY_RANGE = { min: 0, max: 100 }` and the app config built with `defineApp<TractItem>`: Phoenix `initialCenter` `[-112.0740, 33.4484]` as `LngLat`; the Sunblock adapter; the scoring model from `scoring-model.ts`; `toItem: toTractItem`, `getItemId: (t) => t.id`, `getItemLabel: tractLabel`; collection bucket labels "Phase 1", "Phase 2", "Phase 3"; `demoBannerText`; `panels` with the three panels; no `promoteId` anywhere.
    - Five layers sourced from the adapter, each with its own palette (`viridis`, `magma`, `blues`, `cividis`, `oranges`) and a legend title naming its metric: "Priority score" as a `runtime-value` layer with `range: PRIORITY_RANGE`; "Tree canopy percentage" (`canopy_pct`), "Per-capita income" (`income_per_capita`), "% people of color (city 'minority' field)" (`bipoc_pct`), and "Solar opportunity (relative 0-100 index)" (`solar_opportunity`) as `choropleth` layers, one distinct property each.
    - Run `pnpm typecheck` and `pnpm test` before marking done.
    - _Requirements: 4.9, 5.9, 5.10, 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 9.1, 10.1, 11.1, 12.1, 12.3, 13.3, 13.10_

  - [x] 11.2 Render the app and replace the smoke test
    - Rewrite `apps/sunblock/src/App.tsx` to render `AppShell` with the config; remove the smoke-screen content. Import Skeleton code only from `@cartolage/skeleton`. Adjust `apps/sunblock/src/index.css` only as needed so the shell fills the viewport.
    - Replace `apps/sunblock/src/App.test.ts` (it asserts the old smoke-screen contract and conflicts with the new `App.tsx`): assert `App.tsx` imports only from `@cartolage/skeleton`, `react`, and the local `./config`, renders `AppShell` with the config, and contains no Skeleton deep-path imports.
    - Run `pnpm typecheck` and `pnpm test` before marking done.
    - _Requirements: 12.2, 12.3, 12.4_

  - [x] 11.3 Write config tests
    - File: `apps/sunblock/src/config.test.ts`. Cover: the config passes `validateConfig` (every layer source matches an adapter id); five layers with distinct palettes and, for the four choropleths, distinct properties; the % people of color legend title is "% people of color (city 'minority' field)" and the solar legend title names a relative 0-100 index; the priority layer is `runtime-value` with `range` `{ min: 0, max: 100 }` and a legend that does not change when data changes; the four choropleths have no dependency on weights; `getItemId` returns `String(feature.id)` and `getItemLabel` returns "Tract area {tract_id}"; the config contains no `promoteId`.
    - Run `pnpm typecheck` and `pnpm test` before marking done.
    - _Requirements: 4.9, 5.9, 5.10, 6.1, 6.2, 6.3, 6.4, 6.6, 6.7, 12.1_

- [x] 12. Final verification and report
  - [x] 12.1 Run the full verification
    - From the repo root run `pnpm typecheck`, `pnpm test` (single run), and `pnpm --filter sunblock build`. Confirm RP-SB1 to RP-SB4 all run and pass in the single test run, `skeleton/src/boundary.test.ts` passes, and the pre-existing Skeleton tests pass. Do not run `build.mjs` and do not start dev servers.
    - Run `git diff --stat -- skeleton/` and keep the output for the report.
    - _Requirements: 12.4, 12.5, 12.8, 12.9_

  - [x] 12.2 Print the final report in the chat
    - Do not create a markdown file. Report: what was built; how to run it (a human runs `NREL_API_KEY=<key> node data/pipelines/sunblock/build.mjs`, then `pnpm dev:sunblock`; if the city changes a field, edit `FIELD_MAP`, because the build prints every layer's fields on a missing field); anything incomplete (`tracts.geojson` and `manifest.json` are not generated by the agent, so the app shows its load-error state until the human runs the build; the manual checks in the Notes); every Skeleton change (Runtime_Value_Layer, `scoreToLegendClass`, `LegendClassIndex`, `runtime-value` type and `range`, `setRuntimeValues`, AppShell Throttled_Push_Hook with `runtime-push.ts`, `cividis` and `oranges` palettes, `getItemLabel` with `resolveItemLabel`); the output of `git diff --stat -- skeleton/`; and the one design deviation (the scoring model lives in `apps/sunblock/src/scoring-model.ts`, imported by `config.ts`).
    - _Requirements: 12.7, 12.9_

- [x] 13. Join fix and missing-value handling
  - [x] 13.1 Reverse the spatial join in `build.mjs`
    - File: `data/pipelines/sunblock/build.mjs`. Remove `joinByPointInPolygon` and the feature -> tract direction entirely, including its `excludedCount` return value (nothing replaces the excluded-feature count; `missingCounts` in task 13.2 covers missing values).
    - Add `computeTractPoints(layer1Features)` (one `pointOnFeature` Point per Tract polygon, computed once and reused for layers 2, 4, and 5) and `joinTractsToLayer(layer1Features, tractPoints, layerFeatures)`, which returns `{ matches, objectIdAgreement }`: `matches[i]` is the first feature, in the layer's response order, whose polygon or MultiPolygon contains Tract i's point (`booleanPointInPolygon`, boundary counts as inside; features with null geometry are skipped), or `null`. `objectIdAgreement` counts the Tracts whose matched `OBJECTID` equals the Tract's `OBJECTID`; a disagreement never stops the build.
    - Call these from `main()` for layers 2, 4, and 5 in place of the old join call. Do not run `build.mjs`.
    - Run `pnpm typecheck` and `pnpm test` before marking done (join tests in `build-fields.test.ts` are updated in task 13.5, so expect them to need that task).
    - _Requirements: 2.2, 2.3, 2.4, 2.8_

  - [x] 13.2 Add missing-value handling to `build.mjs`
    - File: `data/pipelines/sunblock/build.mjs`. Add `toNullableNumber` (finite number or `null`). Update `clampPercent` to return `null` for `null` and clamp finite values to [0, 100] (NaN still passes through). Update `computeSolarOpportunity` to return `null` when `sfrSharePct` or `canopyFraction` is `null` (never NaN, never 0).
    - Update `buildTracts` to take `tractPoints` and `matchesByLayer`: read `canopy_pct`, `sfr_share_pct`, `bipoc_pct`, and `income_per_capita` through `toNullableNumber` (`null` for no match or a null or non-numeric source value), clamp non-null values, compute `solar_opportunity` (null when canopy or sfr is null), and return `{ tracts, joinObjectIdAgreement: { layer2, layer4, layer5 }, missingCounts }`. Remove the "missing layer 2 gives `sfr_share_pct` 0" rule, `MISSING_LAYER2_RULE`, and the `excludedFeatureCount` sum; add `MISSING_VALUE_RULE`.
    - Update `validateNoNaN` to throw on NaN in any numeric field and on a null `tract_id` (and, after `assignFeatureIds`, a null `Feature.id`) while accepting a null in any other field.
    - Keep the schema gate: a layer 2 `?f=pjson` response without `NEW_SFABVE` still stops the build before any query.
    - Run `pnpm typecheck` and `pnpm test` before marking done.
    - _Requirements: 2.4, 2.5, 2.6, 2.7, 3.4, 3.8, 4.1, 4.3, 4.4_

  - [x] 13.3 Update the manifest and the `main()` printout in `build.mjs`
    - File: `data/pipelines/sunblock/build.mjs`. Update `buildManifest` to write `joinObjectIdAgreement` as `{ layer2, layer4, layer5 }`, `missingCounts` per field (`canopy_pct`, `income_per_capita`, `bipoc_pct`, `sfr_share_pct`, `solar_opportunity`), and `missingValueRule`; remove `excludedFeatureCount` and `missingLayer2Rule`.
    - Update `main()` to print `joinObjectIdAgreement` per layer and `missingCounts` per field when the build completes, and to call `validateNoNaN` again after `assignFeatureIds` so a null `Feature.id` stops the run with nothing written. Do not run `build.mjs`.
    - Run `pnpm typecheck` and `pnpm test` before marking done.
    - _Requirements: 2.7, 2.8, 4.4, 4.6_

  - [x] 13.4 Write the required offset-layers join test
    - File (new): `data/pipelines/sunblock/build-join.test.ts` (invented data, no network).
    - Required test: build two invented layers (for example layers 2 and 5) whose polygons are slightly offset from the invented Tract polygons, with a distinct value in each layer polygon, each Tract's `pointOnFeature` point still inside exactly one layer polygon. Assert that every Tract gets its own value from each layer (no value lost, none shared between Tracts), through `computeTractPoints`, `joinTractsToLayer`, and `buildTracts`.
    - Also cover: a Tract whose point lies in no layer polygon gets `null` for that layer's field (no 0 and no NaN); a point on the shared edge of two layer polygons resolves to the earlier one in response order; a MultiPolygon layer feature matches a point in either member; a point inside a hole is not matched; a layer feature with null geometry is skipped; `objectIdAgreement` counts per layer and does not stop the build when some differ; a null, `"n/a"`, or NaN source value becomes `null`; `solar_opportunity` is `null` when `canopy_pct` or `sfr_share_pct` is `null`; `missingCounts` counts the nulls per field.
    - Run `pnpm typecheck` and `pnpm test` before marking done.
    - _Requirements: 2.2, 2.3, 2.4, 2.6, 2.7, 2.8, 3.8_

  - [x] 13.5 Update `build-fields.test.ts` for the reversed join
    - File: `data/pipelines/sunblock/build-fields.test.ts`. Remove the `joinByPointInPolygon` tests (feature-point-in-tract, `excludedCount`, null-geometry-counted-as-unmatched) and replace them with equivalents against `computeTractPoints` and `joinTractsToLayer`. Keep every discovery, query, URL-shape, missing-field, request-failure, and `exceededTransferLimit` test unchanged, including the `NEW_SFABVE`-missing case on layer 2 (nothing is defaulted).
    - Run `pnpm typecheck` and `pnpm test` before marking done.
    - _Requirements: 1.1, 1.2, 1.3, 1.5, 1.6, 1.7, 2.2, 2.3, 2.4, 2.5, 2.8_

  - [x] 13.6 Update `build-outputs.test.ts` for null handling
    - File: `data/pipelines/sunblock/build-outputs.test.ts`. Remove the assertions for "`sfr_share_pct` 0 when no layer-2 feature", "summed excluded and agreement counts", "a tract with no layer 4 or 5 data stops the run through `validateNoNaN`", `excludedFeatureCount`, and `missingLayer2Rule`. Replace them with: a Tract with no layer 2, 4, or 5 match gets `null` fields and the run still writes both files; NaN in a numeric field and a null `tract_id` or `Feature.id` still stop the run and name the tract and field; `clampPercent(null)` is `null` and an out-of-range non-null value is still clamped; the manifest contains per-layer `joinObjectIdAgreement`, `missingCounts` per field, `missingValueRule`, and no `excludedFeatureCount`; written `null` values serialize as JSON `null`, never `NaN` or 0. Keep the worked solar number (54), id-assignment, duplicate-id, PVWatts-failure, and coordinate-order tests.
    - Run `pnpm typecheck` and `pnpm test` before marking done.
    - _Requirements: 2.4, 2.6, 2.7, 2.8, 3.4, 3.8, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8_

  - [x] 13.7 Update the solar property tests (RP-SB1 and RP-SB2)
    - Files: `data/pipelines/sunblock/solar-bounds.property.test.ts` and `data/pipelines/sunblock/solar-canopy.property.test.ts`, `numRuns: 200`, tag comments updated to the new property titles. Do not weaken or delete any existing assertion.
    - **Property 1: Solar opportunity stays between 0 and 100 inclusive, and is null for null inputs (RP-SB1)**: keep the bounds assertion for non-null inputs and add a case where `sfrSharePct` or `canopyFraction` (or both) is `null` and the result is `null`.
    - **Property 2: Solar opportunity is non-increasing in canopy, and is null for null inputs (RP-SB2)**: keep the monotonic assertion for non-null inputs and add a case where `sfrSharePct` is `null` and the result is `null` at both canopy fractions, and one where a canopy fraction is `null`.
    - **Validates: Requirements 3.5, 3.6, 3.8**

  - [x] 13.8 Add "Not enough data" to the recommendation engine
    - Files: `apps/sunblock/src/recommendation/recommend.ts` and `apps/sunblock/src/recommendation/canopy-gap.ts`. Export `RecommendationType` (the five existing types) and `RecommendationResult = RecommendationType | 'Not enough data'`. `canopyGapOf` stays pure and numeric; a null `canopy_pct` is handled by callers as a null gap.
    - `recommendFor` takes `{ id, canopyGap: number | null, solarOpportunity: number | null }[]`: it computes both medians over Complete_Tracts only, classifies Complete_Tracts with `classifyTract` and `reasonFor`, and gives every other tract `'Not enough data'` with a new `reasonForMissing` reason (at most 200 characters, no line breaks, naming each missing field). It returns exactly one entry per input tract and handles a list with no complete tract.
    - Run `pnpm typecheck` and `pnpm test` before marking done.
    - _Requirements: 7.4, 8.1, 8.2, 8.6, 8.7, 8.9, 8.10_

  - [x] 13.9 Update the recommendation tests
    - Files: `apps/sunblock/src/recommendation/recommend.property.test.ts` and `apps/sunblock/src/recommendation/recommend.test.ts`.
    - **Property 3: Every complete tract gets exactly one recommendation (RP-SB3)**: keep the property over complete tracts only (generator produces Complete_Tracts), asserting each result is one of the five `RecommendationType` values consistent with the medians of the same list. Do not weaken it.
    - Add examples: a tract with null canopy gap or null solar gets `'Not enough data'` and a reason naming the missing field; the medians equal the medians of the list without incomplete tracts; a list with no complete tract gives `'Not enough data'` for every tract; one entry per input tract; reason length and line-break rules for both reason kinds. Keep the existing branch, median, and `reasonFor` examples.
    - Run `pnpm typecheck` and `pnpm test` before marking done.
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.9, 8.10_

  - [x] 13.10 Make tract types, scoring model, and adapter null-aware
    - Files: `apps/sunblock/src/adapters/tract-item.ts`, `apps/sunblock/src/scoring-model.ts`, `apps/sunblock/src/adapters/sunblock-adapter.ts`.
    - `TractProperties` and `TractItem`: `canopy_pct`, `income_per_capita`, `bipoc_pct`, `sfr_share_pct`, and `solar_opportunity` become `number | null`; `tract_id` stays a string; `recommendation_type` is typed `RecommendationResult`.
    - `scoring-model.ts`: the income, % people of color, and solar extractors return the nullable value unchanged; the Canopy_Gap extractor returns `null` when `canopy_pct` is `null` or omitted, otherwise `canopyGapOf`. No Skeleton change: the engine's exclude-factor policy removes null factors.
    - `sunblock-adapter.ts`: pass nulls through unchanged (no default 0), map each item to `{ id, canopyGap: canopy_pct === null ? null : canopyGapOf(canopy_pct), solarOpportunity: solar_opportunity }` for `recommendFor`, and attach the `RecommendationResult` as `recommendation_type`.
    - Run `pnpm typecheck` and `pnpm test` before marking done.
    - _Requirements: 5.4, 5.5, 5.11, 5.12, 7.1, 7.2, 7.4, 7.6, 6.5_

  - [x] 13.11 Update the adapter, scoring-model, and config tests
    - Files: `apps/sunblock/src/adapters/sunblock-adapter.test.ts` and `apps/sunblock/src/config.test.ts`; `apps/sunblock/src/App.test.ts` only if its assertions reference the old types.
    - Adapter and scoring: keep every existing assertion; add an invented tract with null `income_per_capita`, null `bipoc_pct`, null `canopy_pct`, and null `solar_opportunity`; assert nulls pass through `fixture()` unchanged, `priority_score` stays finite for a tract with at least one present factor, a null `canopy_pct` or null `solar_opportunity` gives `recommendation_type` `'Not enough data'`, and the scoring model returns `null` for a null income, % people of color, solar, or canopy-gap value.
    - Config: keep every existing assertion; add one that a priority-layer legend and the four choropleth layers need no null-specific `LayerDef` field, and that `recommendation_type` accepts `'Not enough data'` at the type level (a `satisfies` check).
    - Run `pnpm typecheck` and `pnpm test` before marking done.
    - _Requirements: 5.4, 5.5, 5.11, 5.12, 6.5, 7.4, 7.6, 12.1_

  - [x] 13.12 Update the panels for null data
    - Files: `apps/sunblock/src/panels/RecommendationPanel.tsx`, `apps/sunblock/src/panels/shortlist-csv.ts`, `apps/sunblock/src/panels/about-facts.ts`, `apps/sunblock/src/panels/AboutDrawer.tsx`.
    - `RecommendationPanel.tsx`: display the selected tract's `RecommendationResult` and reason; "Not enough data" displays like any other result.
    - `shortlist-csv.ts`: write an empty field for any `null` or `undefined` cell value (never the text "null", "undefined", or "NaN"); "Not enough data" is written as that text in `recommendation_type`.
    - `about-facts.ts`: add `missingCounts` rows (one per field, read from the manifest; an absent `missingCounts` or field gives `unavailable` for that count only) and extend the manifest type with `missingCounts`, per-layer `joinObjectIdAgreement`, and `missingValueRule`.
    - `AboutDrawer.tsx`: render the `missingCounts` rows and the disclosure that a tract with no data shows as "No data", is left out of that factor in scoring, and gets "Not enough data" when canopy or solar is missing.
    - Run `pnpm typecheck` and `pnpm test` before marking done.
    - _Requirements: 9.2, 9.3, 10.7, 10.8, 11.4, 11.12_

  - [x] 13.13 Update the panel tests
    - Files: `apps/sunblock/src/panels/shortlist-csv.test.ts` and `apps/sunblock/src/panels/about-facts.test.ts`.
    - CSV: keep the golden-string and ranking tests; add a case with a "Not enough data" tract and a null cell, asserting the empty field and the text, and that "null", "undefined", and "NaN" never appear.
    - About helper: keep the existing tests; update the complete-manifest fixture to the new shape (per-layer `joinObjectIdAgreement`, `missingCounts`, `missingValueRule`, no `excludedFeatureCount`); assert the `missingCounts` rows render, a manifest without `missingCounts` gives `unavailable` for those counts only, and the other rows still render.
    - Run `pnpm typecheck` and `pnpm test` before marking done.
    - _Requirements: 10.7, 10.8, 11.3, 11.4, 11.12_

  - [x] 13.14 Final verification for the join fix
    - From the repo root run `pnpm typecheck` and `pnpm test` (single run, never watch). Confirm RP-SB1 to RP-SB4 pass, the offset-layers test in `build-join.test.ts` passes, and `skeleton/src/boundary.test.ts` passes. Do not run `build.mjs`, do not call any live endpoint, and do not start dev servers.
    - Run `git diff --stat -- skeleton/` and confirm this group changed nothing under `skeleton/`.
    - In the chat report, state that a human must re-run `NREL_API_KEY=<key> node data/pipelines/sunblock/build.mjs` to regenerate `tracts.geojson` and `manifest.json` (the existing files predate this fix), and read the printed `joinObjectIdAgreement` and `missingCounts`.
    - _Requirements: 12.4, 12.5, 12.8_

- [x] 14. Layer picker and single visible layer
  - [x] 14.1 Add the Active_Layer store field and the pure visibility helpers
    - File: `skeleton/src/ui/store.ts`. Add `activeLayerId: string | null` (initial `null`) and `setActiveLayer(id: string | null)` to `ShellState` and the store. Change nothing else in the store.
    - File (new): `skeleton/src/layers/active-layer.ts`. Export `initialActiveLayerId(defs)` (first def with `visibleByDefault === true`, else the first def, else `null`), `resolveActiveLayerId(defs, storedId)` (`storedId` when it names a registered def, else `initialActiveLayerId(defs)`), and `applyActiveLayer(map, registry, activeId)` (for every def in `registry.list()` whose layer exists per `map.getLayer(def.id)`, call `registry.setVisible(map, def.id, def.id === activeId)`). Use `import type` for type-only imports; generic names only.
    - Export the three helpers from `skeleton/src/layers/index.ts` (re-exported by `skeleton/src/index.ts`). Do not change `LayerRegistry`, `mount()`, or `setVisible`.
    - Run `pnpm typecheck` and `pnpm test` before marking done.
    - _Requirements: 14.2, 14.3, 14.4, 14.6, 14.11_

  - [x] 14.2 Write example tests for the visibility helpers
    - File (new): `skeleton/src/layers/active-layer.test.ts`. Use a recording stub map like `skeleton/src/layers/runtime-value.test.ts`: `addLayer` records the layer with its `layout.visibility`, `getLayer` returns a recorded layer or `undefined`, `setLayoutProperty` updates the recorded visibility, plus `getSource`, `addSource`, and `setFeatureState`. Generic invented defs and features only (no Sunblock vocabulary).
    - Defs shaped like Sunblock's: one `runtime-value` def (with `range`) and `visibleByDefault: true` registered first, then four `choropleth` defs with `visibleByDefault: false`, all on one source.
    - Cover: after `mount()` and `applyActiveLayer(map, registry, resolveActiveLayerId(defs, null))`, exactly one layer has visibility `visible` and it is the `runtime-value` def; `applyActiveLayer` with another def's id makes exactly that layer `visible` and the other four `none`; after a second `mount()` on a fresh stub map with a fresh registry (simulating a theme switch) and `applyActiveLayer` with the stored id, the stored layer is still the only `visible` one, not the `visibleByDefault` one; with defs that omit `visibleByDefault` entirely, only the first def ends up `visible`; `initialActiveLayerId` returns the first `visibleByDefault: true` def, the first def when none sets it, and `null` for an empty list; `resolveActiveLayerId` falls back for an unknown stored id; `applyActiveLayer` skips a def whose layer is not on the map without throwing.
    - Run `pnpm typecheck` and `pnpm test` before marking done.
    - _Requirements: 14.2, 14.3, 14.4, 14.5, 14.6_

  - [x] 14.3 Add the LayerPicker and wire it into SidePanel and AppShell
    - File (new): `skeleton/src/ui/LayerPicker.tsx`. Props `{ layers: readonly { id: string; label: string }[]; activeId: string | null; onChange: (id: string) => void }`. Render `<fieldset className="cl-layer-picker">` with `<legend>Map layer</legend>` and one `<label>` per layer wrapping `<input type="radio" name="cl-layer-picker" value={id} checked={id === activeId} onChange={() => onChange(id)} />` and the label text. Render nothing for an empty list. No new dependency. Export `LayerPicker` and `LayerPickerProps` from `skeleton/src/ui/index.ts`.
    - File: `skeleton/src/ui/SidePanel.tsx`. Read `activeLayerId` and `setActiveLayer` from `useShellStore`; render `<LayerPicker>` between `DataModeBanner` and `WeightSliders` with `layers = config.layers.map((d) => ({ id: d.id, label: d.legend.title }))`, `activeId = resolveActiveLayerId(config.layers, activeLayerId)`, and `onChange = setActiveLayer`.
    - File: `skeleton/src/ui/AppShell.tsx`. (a) An effect on `config.layers`, declared before the mount effect, that sets the store's `activeLayerId` to `resolveActiveLayerId(config.layers, current)` when it differs. (b) In `mountAll`, after the mount loop, call `applyActiveLayer(map, registry, resolveActiveLayerId(registry.list(), useShellStore.getState().activeLayerId))`. (c) An effect on `[map, activeLayerId, layerRegistry]` that calls `applyActiveLayer` when `map.isStyleLoaded()`. None of these effects depends on `ranking`; leave the Throttled_Push_Hook effect unchanged.
    - Optional styling only: a small `.cl-layer-picker` rule in `skeleton/src/ui/shell.css` using existing CSS variables; no new tokens. Do not add a legend component (out of scope).
    - Run `pnpm typecheck` and `pnpm test` before marking done.
    - _Requirements: 14.1, 14.2, 14.3, 14.4, 14.5, 14.7, 14.9, 14.10, 14.11, 13.5_

  - [x] 14.4 Write tests for the store, the picker path, and the live-recoloring regression
    - File: `skeleton/src/ui/store.test.ts`. Add `activeLayerId: null` to the `beforeEach` reset; add a case that `setActiveLayer('x')` stores `'x'` and `setActiveLayer(null)` clears it, leaving weights, selection, and theme unchanged.
    - File (new): `skeleton/src/ui/layer-picker.test.ts`, with the same recording stub map style and generic Sunblock-shaped defs as task 14.2.
    - Picker path: mount, apply the initial Active_Layer, then call `useShellStore.getState().setActiveLayer(<another id>)` (what the picker's `onChange` calls) and `applyActiveLayer(map, registry, resolveActiveLayerId(defs, store.activeLayerId))`; assert exactly that layer is `visible`.
    - Regression guard for the original report: with the `runtime-value` layer active, call `pushRuntimeValues` with ranking A, advance Vitest fake timers by 100 ms, then call it with ranking B; assert `setFeatureState` was called for the integer feature ids with the classes `scoreToLegendClass` gives for ranking B, the `runtime-value` layer is still the only `visible` layer, and the pushes made zero `setLayoutProperty` calls.
    - Static check (the repo has no DOM test harness): read `skeleton/src/ui/LayerPicker.tsx` as text and assert it contains `<fieldset`, `<legend`, and `type="radio"`, and that `SidePanel.tsx` renders `LayerPicker`.
    - Run `pnpm typecheck` and `pnpm test` before marking done.
    - _Requirements: 14.4, 14.7, 14.9, 14.10_

  - [x] 14.5 Set Sunblock layer visibility defaults and test them
    - File: `apps/sunblock/src/config.ts`. Add `visibleByDefault: false` to `tree-canopy`, `per-capita-income`, `people-of-color`, and `solar-opportunity`; keep `visibleByDefault: true` on `priority-score`. Change nothing else.
    - File: `apps/sunblock/src/config.test.ts`. Keep every existing assertion; add one that exactly one layer has `visibleByDefault: true` and its id is `priority-score`, and that `initialActiveLayerId(config.layers)` (imported from `@cartolage/skeleton`) returns `'priority-score'`.
    - Run `pnpm typecheck` and `pnpm test` before marking done.
    - _Requirements: 6.8, 14.8_

  - [x] 14.6 Final verification for the layer picker
    - From the repo root run `pnpm typecheck` and `pnpm test` (single run, never watch). Confirm the new tests, RP-SB1 to RP-SB4, and `skeleton/src/boundary.test.ts` pass. Do not run `build.mjs` and do not start dev servers.
    - Run `git diff --stat -- skeleton/` and count the Skeleton files this group changed (expected: `store.ts`, `store.test.ts`, `active-layer.ts`, `active-layer.test.ts`, `layers/index.ts`, `LayerPicker.tsx`, `layer-picker.test.ts`, `ui/index.ts`, `SidePanel.tsx`, `AppShell.tsx`, and optionally `shell.css`).
    - In the chat report, list the Layer_Picker as a further Skeleton change justified as a generic extension-point gap, with the `git diff --stat -- skeleton/` output and the file count, and ask the human to check manually that the priority map re-colors while dragging a slider and that the picker works by keyboard (Tab, arrow keys).
    - _Requirements: 12.4, 12.8, 14.11, 14.12_

## Notes

- Tasks marked with `*` are optional: 3.5 (Requirement 13.2 test), 4.2 (13.6 and 13.7 tests), and 4.3 (13.5 test). The behaviors they check are required and are implemented in tasks 3.2, 4.1, and 11.1.
- The four required property tests are 3.3 (RP-SB4), 7.2 (RP-SB1), 7.3 (RP-SB2), and 8.2 (RP-SB3). Task group 13 updates RP-SB1 to RP-SB3 for null handling in tasks 13.7 and 13.9 and adds the required offset-layers join test in task 13.4.
- Task group 13 supersedes the join, missing-layer-2, excluded-feature, and recommendation behavior stated in the completed tasks 6.2, 6.3, 7.1, 7.4, 8.1, 8.3, 9.1, 9.2, and 10.1 to 10.4; those tasks stay checked and keep their numbering.
- `build.mjs` is never executed by the agent. Its tests use mocked `fetch` and invented data. `FIELD_MAP` already holds the real Shade Study field names; the human operator runs the build, and edits `FIELD_MAP` only if the city changes a field (the build prints every layer's fields on a missing field).
- Manual checks with no automated task: map rendering and live re-coloring while dragging sliders, keyboard operation of the shortlist drag and drop, keyboard operation of the Layer_Picker, and color contrast of the five palettes.
- Task group 14 fixes the report that live re-coloring did not work: the priority layer re-colored but sat under four visible raw-data layers. All of its sub-tasks are required. It adds a generic Skeleton Layer_Picker (a justified further Skeleton change, design section 7) and adds no legend component.
- The Shade Study and PVWatts rows already exist in `data/SOURCES.md`; task 1.2 adds the Tree and Shade Master Plan target row and corrects the Shade Study row's "2 SFR parcels" wording and field names.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2", "2.1", "2.2", "3.1", "8.1"] },
    { "id": 1, "tasks": ["3.2", "6.1", "8.2", "8.3"] },
    { "id": 2, "tasks": ["3.3", "3.4", "3.5", "4.1", "6.2", "9.1"] },
    { "id": 3, "tasks": ["4.2", "4.3", "6.3", "7.1", "9.2", "10.1", "10.2", "10.3"] },
    { "id": 4, "tasks": ["7.2", "7.3", "7.4", "10.4", "11.1"] },
    { "id": 5, "tasks": ["11.2", "11.3"] },
    { "id": 6, "tasks": ["12.1"] },
    { "id": 7, "tasks": ["12.2"] },
    { "id": 8, "tasks": ["13.1", "13.8"] },
    { "id": 9, "tasks": ["13.2", "13.4", "13.5", "13.9", "13.10"] },
    { "id": 10, "tasks": ["13.3", "13.7", "13.11", "13.12"] },
    { "id": 11, "tasks": ["13.6", "13.13"] },
    { "id": 12, "tasks": ["13.14"] },
    { "id": 13, "tasks": ["14.1"] },
    { "id": 14, "tasks": ["14.2", "14.3", "14.5"] },
    { "id": 15, "tasks": ["14.4"] },
    { "id": 16, "tasks": ["14.6"] }
  ]
}
```
