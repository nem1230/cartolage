# Design Document: sunblock

## Overview

Sunblock is the first real app on `@cartolage/skeleton`. It replaces the Vite smoke screen in `apps/sunblock` with a configured `AppConfig`, adds a one-time data-build script that turns four City of Phoenix Shade Study ArcGIS layers plus one NREL PVWatts call into a committed GeoJSON fixture, and adds Sunblock-only logic (a recommendation engine and three panels) on top of the Skeleton's existing adapter, scoring, layer, and collection primitives.

The four Shade Study layers are treated as tract-level aggregates, not individual parcels. Layer 1 supplies the Tract polygons (the City of Phoenix's tract areas, with no Census tract numbers). No field is shared across the four layers, so layers 2, 4, and 5 are joined to the layer 1 polygons by a single point-in-polygon join in one direction only: the script computes one point on each Tract polygon and takes the value from the feature of each layer whose polygon contains that point. A Tract with no containing feature, or whose source value is null or non-numeric, carries `null` for that field. The app shows `null` as "No data", leaves it out of scoring, and recommends "Not enough data" for a Tract with missing canopy or solar data. Layer 2 supplies `sfr_share_pct`, a percentage (the single-family-residential share, read from `NEW_SFABVE`). The solar figure is a relative 0-100 index, `sfr_share_pct × (1 − 0.5 × canopy_fraction)`, not an energy estimate. The single PVWatts call supplies only a citywide `kWh_per_kW` figure shown for context. The energy-based formula in ADR-004 (`docs/kiro-journal/decisions/ADR-004-solar-approach.md`, usable roof area × kWh_per_kW × panel density × (1 − shade)) is superseded by this relative index; ADR-004's "report estimated annual MWh" consequence does not apply to this spec.

The requirements enumerate the Skeleton changes this spec makes (Introduction, 12.7, 12.9), all with generic names: the **Runtime_Value_Layer** and the pure function **`scoreToLegendClass`** in `skeleton/src/layers/`, the generic **Throttled_Push_Hook** in `AppShell`, two added sequential palettes (`cividis`, `oranges`) in `skeleton/src/ui/tokens.ts`, the optional `getItemLabel` config callback, and the Layer_Picker with the Active_Layer store field (Requirement 14). Everything else the requirements ask for (panels rendered alongside the Why panel, a Collection-backed shortlist, CSV export, choropleth layers, the scoring engine) already exists in the Skeleton and is used through config. Reading the real code found two further true gaps in the Skeleton's generic extension points. The first: the ranked list and Why panel label items with `getItemId`, which is now an integer string. It is covered by a small optional `getItemLabel` config callback, justified under "Conflicts and gaps" below. The second: no way to show one map layer at a time, covered by the Layer_Picker in section 7.

### Decisions made while grounding this design in the real code

| Decision | Rationale |
|---|---|
| The panel-slot mechanism already exists (`AppConfig.panels`, rendered by `SidePanel.tsx` after `WhyPanel`, unconditionally, all at once). | No Skeleton change needed for Requirements 9, 10, or 11's "panel slot" language, confirmed by reading `SidePanel.tsx`. |
| The Runtime_Value_Layer pushes its Score_Map from inside `AppShell` itself (the Throttled_Push_Hook, a generic throttled effect keyed off any `LayerDef` with `type: 'runtime-value'`), not from Sunblock app code. | The push-and-throttle behavior is identical for any app and any such layer; keeping it in the Skeleton keeps Sunblock "mostly config" and avoids exposing `map`/`layerRegistry` internals to apps. |
| The Build_Script assigns every Tract a top-level GeoJSON `Feature.id` that is a sequential positive integer from 1, in ascending numeric order of the layer 1 `OBJECTID`, and keeps that `OBJECTID` as the string property `tract_id`. No `promoteId` is configured and the adapter never overwrites `feature.id` (Requirements 4.7–4.9, 5.8). | MapLibre feature-state is keyed by feature id and only works for numeric (integer) ids on a GeoJSON source unless `promoteId` is used. Integer ids make `setFeatureState` work with no `promoteId` plumbing. `MapShell` already reads `feature.id` for click/hover. One id space then serves selection, ranking, the Score_Map, and feature-state. |
| `TractItem.id = String(feature.id)` and `getItemId` returns it. Display labels ("Tract area 17") come from `tract_id` through a new optional `getItemLabel` config callback (Requirements 5.9, 5.10). | Ranking ids, Score_Map keys (`String(id)`), selected ids (`MapShell` → `AppShell.handleSelect` → `String(id)`), and the integer passed to `setFeatureState` are the same value in different types. The label never doubles as the id. |
| First paint of the Live_Priority_Layer uses `AppShell`'s first ranking, computed by the Scoring_Engine under default weights. It does not read `feature.properties.priority_score` back at paint time (Requirements 6.2, 13.10). | Same `ScoringModel`, same default weights, same data as the adapter's attached `priority_score`, so the values are equivalent. `priority_score` stays attached per Requirement 5.4 but is not on the paint path. |
| Two added generic palettes (`cividis`, `oranges`) join `viridis`, `magma`, and `blues` in the Skeleton tokens (Introduction, 12.7). | Requirement 6.3 asks for five distinct palettes and the Skeleton defines three. |
| `computeBreaks([min, max], classCount)` (already exported) is reused, unchanged, to build the fixed Priority_Legend_Breaks. No new "fixed breaks" type is needed. | `computeBreaks` already accepts any value array; feeding it exactly `[0, 100]` yields fixed, data-independent, equal-interval breaks for free. |

### Conflicts and gaps found against the real code

1. **`apps/sunblock/src/App.test.ts` enforces the smoke-screen contract.** The existing test asserts `App.tsx` imports only `@cartolage/skeleton`/`react`, contains the Phoenix `LngLat`, and uses **no** `defineApp`, scoring, layers, or adapter/data vocabulary. Requirement 12.2 requires `App.tsx` to render `AppShell` with a real `AppConfig`, which necessarily uses all of those. This test is superseded, not satisfiable alongside the new `App.tsx`, and must be replaced (not amended) as part of implementing Requirement 12.
2. **Item labels (gap, Requirement 5.10).** `SidePanel.tsx` builds `getLabel = (item) => config.getItemId(item)` and passes it to `RankedList` and `WhyPanel`. With `getItemId` now returning `String(feature.id)`, the ranked list and Why panel would read the bare Feature_Id (for example "3") instead of "Tract area 17". Resolution: add an optional `getItemLabel?: (item: F) => string` to `AppConfig` (generic name, defaults to `getItemId`, so every existing app is unchanged) and have `SidePanel` use `config.getItemLabel ?? config.getItemId`. This is the fifth Skeleton change (the sixth is the Layer_Picker, section 7) and is listed separately in the Skeleton Changes Summary and the final report.
3. **Selection id types (verified, no fix needed).** `MapShell.featureIdOf` returns the raw `feature.id` (a `number` for a numeric-id GeoJSON feature) and calls `onSelect(string | number)`. `AppShell.handleSelect` / `handleHover` convert with `String(id)`, and `SidePanel` and `RankedList` compare `it.id === selectedId` as strings. Selected and hovered ids are therefore `String(feature.id)`, identical to the ranking ids. `featureIdOf` falls back to `properties.id` only when `feature.id` is missing, which never happens for Sunblock tracts.

## Architecture

```mermaid
flowchart TB
  subgraph Pipeline["data/pipelines/sunblock/build.mjs (human-run, never in CI/agent tests)"]
    DISC[discover fields f=pjson] --> VALID[validate FIELD_MAP]
    VALID --> QUERY[query features f=geojson]
    QUERY --> JOIN[per tract: one point-on-feature point, first containing feature in layers 2/4/5, else null; joinObjectIdAgreement per layer]
    JOIN --> PV[PVWatts call: kWh_per_kW context only]
    PV --> SOLAR[computeSolarOpportunity per tract: relative 0-100 index, null if canopy or sfr is null]
    SOLAR --> CLAMP[clamp non-null 0..100, missingCounts, validate NaN / null ids / dupe tract ids]
    CLAMP --> IDS[validate OBJECTIDs numeric, assignFeatureIds 1..N by numeric OBJECTID, validateFeatureIds]
    IDS --> WRITE[write tracts.geojson + manifest.json]
  end

  WRITE --> FILE[(apps/sunblock/public/data/tracts.geojson + manifest.json)]

  subgraph Skeleton["@cartolage/skeleton (additive changes only)"]
    LAYERS[layers: Runtime_Value_Layer + scoreToLegendClass]
    TOKENS[ui/tokens: + cividis, oranges palettes]
    SHELL[ui/AppShell: Throttled_Push_Hook]
    LABEL[config + SidePanel: optional getItemLabel]
  end

  subgraph Sunblock["apps/sunblock/src"]
    CFG[config.ts: defineApp]
    ADP[adapters/sunblock-adapter.ts]
    SCORE[scoring model: 4 factors incl. canopyGapOf]
    REC[recommendation/: classifyTract, reasonFor, canopyGapOf]
    ITEM[toTractItem: id = String feature.id, label from tract_id]
    PANELS[panels/: RecommendationPanel, ShortlistPanel, AboutDrawer]
  end

  FILE --> ADP
  ADP --> CFG
  ITEM --> ADP
  ITEM --> CFG
  LABEL -. generic option .-> CFG
  SCORE --> CFG
  REC --> ADP
  REC --> PANELS
  CFG --> SHELL
  CFG -. registers .-> LAYERS
  PANELS -. config.panels .-> CFG
```

```mermaid
sequenceDiagram
  participant User
  participant Sliders as WeightSliders (Skeleton)
  participant Shell as AppShell (Skeleton)
  participant Engine as scoreItems (Skeleton)
  participant Reg as LayerRegistry (Skeleton)
  participant Map as MapLibre

  User->>Sliders: drag weight
  Sliders->>Shell: setWeight(id, value)
  Shell->>Engine: scoreItems(items, model, lastValidWeights)
  Engine-->>Shell: ranking (ScoredItem[])
  Shell->>Shell: throttle(leading+trailing, 100ms)
  Shell->>Reg: setRuntimeValues(map, layerId, values keyed by String(id))
  Reg->>Map: setFeatureState({source, id: integer}, {class}) per tract, no add/remove
  Shell-->>User: RankedList, WhyPanel, RecommendationPanel update immediately (untouched by throttle)
```

### File layout

```
data/pipelines/sunblock/
  build.mjs                  # pure functions exported + CLI main() guarded, never run by tests/agents

apps/sunblock/src/
  config.ts                  # defineApp(); Priority_Legend_Breaks range constant
  adapters/
    sunblock-adapter.ts       # DataAdapter<TractProperties>, fixture-only; leaves feature.id untouched
    tract-item.ts             # TractItem, toTractItem(feature), tractLabel(item)
  recommendation/
    canopy-gap.ts             # canopyGapOf(canopyPct) — shared with the scoring factor
    recommend.ts              # median(), classifyTract(), reasonFor(), recommendFor()
  panels/
    RecommendationPanel.tsx
    ShortlistPanel.tsx
    AboutDrawer.tsx
  App.tsx                     # renders AppShell with the config (replaces smoke screen)
  App.test.ts                 # replaced: asserts the real config/shell usage

skeleton/src/layers/
  types.ts                    # + 'runtime-value' LayerType, LayerDef.range
  legend.ts                   # + scoreToLegendClass, LegendClassIndex
  registry.ts                 # + setRuntimeValues, runtime-value mount/legend branches
  index.ts                    # + exports
skeleton/src/ui/
  tokens.ts                   # + 'cividis' | 'oranges' palettes
  AppShell.tsx                 # + Throttled_Push_Hook (generic throttled Score_Map push effect)
  SidePanel.tsx                # label = config.getItemLabel ?? config.getItemId
skeleton/src/config/
  types.ts                    # + optional AppConfig.getItemLabel
```

## Components and Interfaces

### 1. Build script (`data/pipelines/sunblock/build.mjs`)

Plain ESM JavaScript (`.mjs`), outside every `tsconfig.json`'s `include`, so `pnpm typecheck` (`pnpm -r exec tsc --noEmit`, scoped to workspace packages `skeleton` and `apps/*`) never type-checks it. `pnpm test` (`vitest run`, no config file, default discovery from the repo root) does pick up a sibling `*.test.ts`/`*.property.test.ts` file that imports named exports from `build.mjs` directly. Every function that makes a network call takes an injectable `fetchImpl = fetch` parameter so tests can substitute a mock with zero network access (Requirement 1.4); `main()` is the only thing that uses the real network and real filesystem, and is guarded so importing the module for tests never runs it:

```js
// data/pipelines/sunblock/build.mjs — signatures only

import { pointOnFeature } from '@turf/point-on-feature';
import { booleanPointInPolygon } from '@turf/boolean-point-in-polygon';

export const TARGET_CANOPY_PERCENTAGE = 25; // Phoenix Tree and Shade Master Plan citywide goal
export const ASSUMPTIONS = {
  canopyShadeFactor: 0.5, // the only solar assumption; no roof-area or panel-density value exists
};
export const MISSING_VALUE_RULE =
  'A Tract with no containing feature in a layer, or with a null or non-numeric source value, carries null for that field.'; // recorded in the Manifest as missingValueRule (2.4, 2.6, 4.6)
// Every field name the script expects, by layer, holding the real Shade Study field names. If the
// city renames a field, the human operator edits this one constant (Requirements 1.7). tractId is
// null for every layer: no field is shared across the layers, so the join is by geometry (Requirement 2).
// Layer 1 `OBJECTID` (the Tract's tract_id) is the ArcGIS-standard field and is read directly, not via FIELD_MAP.
export const FIELD_MAP = {
  1: { canopyPct: 'TREE_PCT_N', tractId: null },
  2: { sfrSharePct: 'NEW_SFABVE', tractId: null },   // single-family-residential share, a percentage
  4: { bipocPct: 'QMINORITY', tractId: null },       // city "minority" field, used as % people of color
  5: { incomePerCapita: 'PERCAP', tractId: null },
};

export function buildFieldsUrl(baseUrl, layerId) {}       // -> `${baseUrl}/${layerId}?f=pjson`
export function buildQueryUrl(baseUrl, layerId) {}          // -> `.../query?where=1%3D1&outFields=*&outSR=4326&f=geojson`

export async function discoverLayerFields(baseUrl, layerId, fetchImpl = fetch) {} // -> { layerId, fields: string[] }
export function validateFieldMap(layerId, discoveredFields, requiredFieldNames) {} // throws MissingFieldError
export async function queryLayerFeatures(baseUrl, layerId, fetchImpl = fetch) {}   // throws ExceededTransferLimitError

// The single join, tract -> layer feature (Requirements 2.2 to 2.4, 2.8). There is no feature -> tract direction:
// no point is computed for any layer 2/4/5 feature, and a feature is never assigned to a Tract by any other test.
//   1. tractPoints = layer1Features.map(pointOnFeature)   // ONE Point per Tract polygon, computed once and reused for layers 2, 4, 5
//   2. for each Tract i and each layer L in {2, 4, 5}: the match is the FIRST feature of layer L, in that layer's
//      response order, for which booleanPointInPolygon(tractPoints[i], feature) is true (boundary counts as inside,
//      the library default); features with null/missing geometry are skipped;
//   3. no containing feature -> no match; the Tract's field from layer L becomes null (2.4).
// booleanPointInPolygon accepts Polygon and MultiPolygon, honors holes, and returns true if the point is inside any member
// polygon of a MultiPolygon, so layer features are passed as-is. Each Tract has at most one match per layer. Two Tracts whose
// points fall in the same layer feature each receive that feature's value (each match depends only on its own point); a
// feature is never used for a Tract whose point it does not contain. If several features of one layer contain the same
// point (overlapping polygons), the first in response order wins (a design tie-break, not a requirement).
export function computeTractPoints(layer1Features) {}
  // -> LngLat-order GeoJSON Point[] aligned with layer1Features (pointOnFeature on each Tract polygon)
export function joinTractsToLayer(layer1Features, tractPoints, layerFeatures) {}
  // -> { matches: (Feature | null)[], objectIdAgreement: number }
  // matches[i] is the matched feature of this layer for Tract i, or null (no containing polygon).
  // objectIdAgreement counts Tracts i with a match where match.properties.OBJECTID === layer1Features[i].properties.OBJECTID (2.8).
  // It is a diagnostic only: a disagreement never stops the build.
  // joinByPointInPolygon, the excludedCount return value, and every feature -> tract code path are removed.

export function computeSolarOpportunity({ sfrSharePct, canopyFraction, canopyShadeFactor }) {}
  // sfrSharePct * (1 - canopyShadeFactor * canopyFraction)  -- a relative 0-100 index, not an energy estimate.
  // Inputs: sfrSharePct in [0, 100] (already clamped) or null, canopyFraction in [0, 1] or null, canopyShadeFactor = 0.5.
  // Returns null when sfrSharePct or canopyFraction is null (3.8); never NaN, never 0 for a missing input.
  // Worked example: sfrSharePct 60, canopyFraction 0.2 -> 60 * (1 - 0.5 * 0.2) = 54.
  // RP-SB1 / RP-SB2 target this function directly.

export function clampPercent(value) {}                       // -> null for null/undefined; clamp to [0, 100] for finite numbers; NaN passes through so validateNoNaN can report it
export function toNullableNumber(value) {}                   // -> value if a finite number, else null (null, undefined, '', strings, NaN, Infinity); used for every source value (2.6)
export function buildTracts({ layer1Features, tractPoints, matchesByLayer, fieldMap, canopyShadeFactor }) {}
  // -> { tracts, joinObjectIdAgreement: { layer2: n, layer4: n, layer5: n }, missingCounts }
  // Per layer 1 polygon i: tract_id = String(properties.OBJECTID); canopy_pct = toNullableNumber(layer 1 field);
  // sfr_share_pct / bipoc_pct / income_per_capita = toNullableNumber(field of matchesByLayer[L][i]) or null when matches[i] is null;
  // clampPercent on canopy, bipoc, sfr_share_pct (4.3), THEN computeSolarOpportunity (so it sees clamped inputs);
  // solar_opportunity is null when canopy_pct or sfr_share_pct is null (3.8). No field is ever defaulted to 0.
  // missingCounts = { canopy_pct, income_per_capita, bipoc_pct, sfr_share_pct, solar_opportunity } counts of null values (2.7).
export function validateNoNaN(tracts) {}                     // throws NaNFieldError(tractId, field) for NaN in any numeric field, and for a null tract_id (or null Feature.id once assigned); a null in any other field is allowed (4.4)
export function validateNoDuplicateIds(tracts) {}             // throws DuplicateTractIdError(tractId)
export function assignFeatureIds(tracts) {}
  // 1. every tract_id must be a canonical base-10 integer string: Number.isSafeInteger(Number(tract_id)) and
  //    String(Number(tract_id)) === tract_id (rejects '', 'abc', '1.5', '07', 'undefined'); otherwise throws
  //    InvalidObjectIdError(tract_id). Canonical form also makes string-uniqueness equal numeric-uniqueness.
  // 2. sorts a copy by Number(tract_id) ascending (numeric, never a string or locale comparison); returns tracts with id = 1..N
export function validateFeatureIds(tracts) {}                 // throws InvalidFeatureIdError(id) unless every id is a unique positive integer
export function buildManifest({ sources, canopyShadeFactor, targetCanopyPercentage, kWhPerKw, tractCount, joinObjectIdAgreement, missingCounts }) {}
  // joinObjectIdAgreement is { layer2, layer4, layer5 }; also writes missingValueRule: MISSING_VALUE_RULE; no excluded-feature count
export async function fetchPvwatts({ apiKey, fetchImpl = fetch }) {} // -> { kWhPerKw }; throws PvwattsCallError

export async function main() {} // orchestrates everything above, writes tracts.geojson + manifest.json

const invokedDirectly = /* process.argv[1] resolves to this file's path */;
if (invokedDirectly) {
  main().catch((err) => { console.error(err); process.exitCode = 1; });
}
```

Orchestration order inside `main()`, matching the acceptance criteria exactly:

1. Discover fields for layers 1, 2, 4, 5 (Requirement 1.1). Discovery failures (network/non-2xx/invalid JSON) stop immediately and name the layer, request type, and reason (1.5).
2. Validate every FIELD_MAP-named field against each layer's discovered fields. If **any** field is missing, print all four layers' ids and full discovered-field lists (1.7), report the specific missing layer/category (1.3), and stop — **no feature-data query runs for any layer** in this case, since the join would fail regardless. This single gate also covers 2.5's "stop, do not set any value" case: a schema-level missing `sfrSharePct` field (`NEW_SFABVE`) on layer 2 is caught here, before any join runs. A *tract* with no containing layer-2 *feature*, or with a null source value (schema is fine, this one tract has no usable value), is a separate, expected per-tract case handled later in `buildTracts`, which sets `sfr_share_pct` to `null` (2.4, 2.6) and records the rule in the Manifest as `missingValueRule`. FIELD_MAP holds the real field names, so no operator confirmation step precedes a run; the all-fields printout exists only to help edit FIELD_MAP after a failure.
3. Query feature data for all four layers (1.2); any `exceededTransferLimit: true` response stops and names the layer (1.6).
4. `computeTractPoints(layer1Features)` computes one `pointOnFeature` Point per Tract (2.2). For each of layers 2, 4, 5: call `joinTractsToLayer(layer1Features, tractPoints, layerFeatures)` (2.2 to 2.4). It returns, per Tract, the first containing feature or `null`, plus that layer's `objectIdAgreement` count (2.8). There is no feature -> tract matching, no excluded-feature count, no shared-id detection, and no ambiguity stop, because no id field is used.
5. Call PVWatts once (3.1) and keep `kWhPerKw` for the Manifest only; on failure, halt without writing anything (3.2).
6. `buildTracts` assembles one record per layer-1 polygon: `tract_id = String(OBJECTID)`; `canopy_pct`, `sfr_share_pct`, `bipoc_pct`, and `income_per_capita` read with `toNullableNumber` from layer 1 and from each layer's matched feature (`null` when there is no match or the source value is null or non-numeric, 2.4, 2.6); non-null canopy, BIPOC, and `sfr_share_pct` clamped with `clampPercent` (4.3); then `computeSolarOpportunity` (3.4) on the clamped values, which is `null` when `canopy_pct` or `sfr_share_pct` is `null` (3.8). It returns the per-layer `joinObjectIdAgreement` and the per-field `missingCounts` (2.7, 2.8). No field defaults to 0 or `undefined`. `main()` prints `joinObjectIdAgreement` and `missingCounts` (2.7, 2.8).
7. `validateNoNaN` (4.4) fails on `NaN` in any numeric field and on a `null` `tract_id`; a `null` in any other field passes. `validateNoDuplicateIds` (4.5) runs next. Any failure halts without writing `tracts.geojson` or `manifest.json`.
8. `assignFeatureIds` (4.7) runs after the duplicate check. It first requires every `tract_id` to be a canonical integer string, throwing `InvalidObjectIdError` naming the offending value otherwise (for example a missing, empty, non-numeric, or fractional `OBJECTID`). It then sorts by `Number(tract_id)` ascending, so `"9"` precedes `"10"` and `"100"`, and assigns ids 1..N. Because duplicates were rejected and canonical strings map one-to-one to numbers, the sort key is unique and ids are deterministic across runs. `validateFeatureIds` (4.8) then confirms every `Feature.id` is a unique positive integer. It is a guard against a future change to the assignment step. On failure it throws `InvalidFeatureIdError` naming the offending id. Either error makes the script exit non-zero without writing either file.
9. Write `apps/sunblock/public/data/tracts.geojson` (one Feature per tract, top-level `id: number` from step 8, `properties.tract_id: string` holding the layer 1 `OBJECTID`, nullable numeric properties serialized as JSON `null`, geometry already in `[lng, lat]` order from the `outSR=4326&f=geojson` query — Requirements 4.1/4.2 are satisfied by not transforming coordinates at all) and `manifest.json` (`buildManifest`, including `kWhPerKw` with its unit, per-layer `joinObjectIdAgreement`, `missingCounts`, and `missingValueRule`; Requirement 4.6/3.7/11's source material). `validateNoNaN` also fails on a `null` `Feature.id`, checked after step 8.

**Turf dependencies (verified against the repo, `pnpm-workspace.yaml`, and the npm registry).** `@turf/distance` is declared only in `skeleton/package.json` (`^7.2.0`) and is installed at `skeleton/node_modules/@turf/distance`, a symlink into `node_modules/.pnpm/@turf+distance@7.4.0`. The repository root has no `node_modules/@turf` directory, so `build.mjs` (which lives outside every workspace package) cannot import that copy. `@turf/point-on-feature` and `@turf/boolean-point-in-polygon` are **not installed yet**; Task 1.1 adds both to the root `package.json` `devDependencies` (suggested range `^7.4.0`, matching the installed `@turf/distance` 7.4.0). What was confirmed without an installed copy: the npm registry lists `@turf/point-on-feature@7.4.0` (ESM, types at `dist/esm/index.d.ts`, depending on `@turf/boolean-point-in-polygon@7.4.0`), and Turf's `master` source exports `pointOnFeature(geojson: AllGeoJSON): Feature<Point>` and `booleanPointInPolygon(point: Coord, polygon: Feature<Polygon | MultiPolygon> | Polygon | MultiPolygon, options?: { ignoreBoundary?: boolean }): boolean`, both as named and default exports. The 7.4.0 `.d.ts` files were not inspected, so the named-import form above should be re-checked with `pnpm typecheck`/a test import once Task 1.1 installs the packages.

### 2. Skeleton extension: Runtime_Value_Layer + `scoreToLegendClass`

**`skeleton/src/layers/types.ts`** (additive):

```ts
export type LayerType = 'choropleth' | 'points' | 'runtime-value';

export interface LayerDef {
  // ...unchanged fields...
  /** Required when type is 'runtime-value'; ignored otherwise. Fixes the legend/paint scale
   *  independent of any loaded data, so it cannot shift as data or weights change. */
  range?: { min: number; max: number };
}
```

**`skeleton/src/layers/legend.ts`** (additive):

```ts
export type LegendClassIndex = number | 'no-data';

/**
 * Classifies one score against fixed breaks: the lowest class for a finite score below the
 * first break, the highest class for a finite score above the last break, the matching class
 * otherwise, and 'no-data' for a non-finite score (NaN, +/-Infinity). Both the Runtime_Value_Layer's
 * paint logic and legend rendering call this, so they cannot disagree (RP-SB4).
 */
export function scoreToLegendClass(score: number, breaks: Breaks): LegendClassIndex {
  if (!Number.isFinite(score)) return 'no-data';
  if (score <= breaks.min) return 0;
  if (score >= breaks.max) return breaks.classCount - 1;
  for (let i = 0; i < breaks.classCount; i++) {
    if (score < (breaks.edges[i + 1] as number)) return i;
  }
  return breaks.classCount - 1;
}
```

**`skeleton/src/layers/registry.ts`** (additive): three internal caches captured by the closure already used for `defs`:

- `breaksByLayerId: Map<string, Breaks>`, computed once at `register()` from `def.range` + `def.legend.classes ?? DEFAULT_LEGEND_CLASSES`, for `type === 'runtime-value'` only. `register()` throws `RangeError` if a `runtime-value` def has no `range`.
- `mountedIdsBySource: Map<string, number[]>`, captured at every `mount()` from `data.features`. Only features whose top-level `id` is a finite integer (`typeof id === 'number' && Number.isInteger(id)`) are kept; features with a missing, string, or fractional id are ignored by `setRuntimeValues` and render in the "No data" color. Rationale: MapLibre feature-state on a GeoJSON source is addressed by feature id and requires a numeric id unless `promoteId` is configured. Because the Build_Script writes integer `Feature.id`s (Requirement 4.7), Sunblock needs no `promoteId`. The skip rule is generic and silent: the registry never throws on a bad id, so a mis-built fixture degrades to "No data" instead of crashing the map.
- `lastValuesByLayerId: Map<string, Readonly<Record<string, number | null | undefined>>>`, written by every `setRuntimeValues` call. `mount()` re-applies the stored values to a runtime-value layer right after adding it. This covers two cases the push hook alone would miss: the ranking effect can run before the first `mount()` (nothing is mounted yet, so nothing would be painted), and a theme switch calls `map.setStyle`, which discards all feature-state, while `style.load` re-mounts the layers without any change to `ranking`.

`mount()` gains a branch: for a `runtime-value` layer, instead of `colorExpression` (which reads `['get', property]`), build a **static** color expression once, keyed on feature-state, never rebuilt by later updates:

```ts
// base (index < 0, i.e. unset or 'no-data') is the no-data color; stops at 0, 1, 2, ... per class.
const expr: ExpressionSpecification = ['step', ['coalesce', ['feature-state', 'class'], -1], noDataColor];
for (let i = 0; i < breaks.classCount; i++) expr.push(i, paletteColorAt(i));
```

New method on `LayerRegistry`:

```ts
setRuntimeValues(
  map: MapLibreMap,
  layerId: string,
  values: Readonly<Record<string, number | null | undefined>>,
): void
```

`values` is keyed by `String(id)` (the same string the app's `getItemId` returns). For every integer `id` in `mountedIdsBySource.get(def.source) ?? []`: compute `cls = scoreToLegendClass(typeof values[String(id)] === 'number' ? (values[String(id)] as number) : NaN, breaksByLayerId.get(layerId)!)`, then `map.setFeatureState({ source: def.source, id }, { class: cls === 'no-data' ? -1 : cls })`, passing the integer id captured at mount. No call to `addSource`, `removeSource`, `addLayer`, or `removeLayer` — satisfies 13.2. Features absent from `values` or carrying a non-finite value land in class `-1`, which the static expression's base case renders as the no-data color — satisfies 13.9. Finite values below `breaks.min` or above `breaks.max` land in class `0` or `classCount - 1` respectively, never `-1` — satisfies 13.11.

`legend(layerId, data)` gains a branch: for a `runtime-value` layer, build the `Legend` from the cached `Breaks` (ignoring `data` and `def.property`, which do not apply to this type) plus one always-present "No data" class — the breaks and therefore the legend never change as `data` or weights change, satisfying 6.6/13.8.

**`skeleton/src/layers/index.ts`**: export `scoreToLegendClass` and `LegendClassIndex` alongside the existing `layers` exports.

**`skeleton/src/ui/AppShell.tsx`** (additive effect, generic over any app):

```ts
const runtimeLayers = useMemo(() => config.layers.filter((d) => d.type === 'runtime-value'), [config.layers]);
const throttleRefs = useRef(new Map<string, ReturnType<typeof createLeadingTrailingThrottle>>());

useEffect(() => {
  if (map === null) return;
  for (const def of runtimeLayers) {
    const values: Record<string, number> = {};
    for (const s of ranking) values[s.id] = s.score;
    const throttled = throttleRefs.current.get(def.id) ?? createLeadingTrailingThrottle(
      (v: Record<string, number>) => layerRegistry.setRuntimeValues(map, def.id, v),
      100,
    );
    throttleRefs.current.set(def.id, throttled);
    throttled(values);
  }
}, [map, ranking, runtimeLayers, layerRegistry]);
```

`createLeadingTrailingThrottle(fn, ms)` is a small private helper (not exported) living next to `AppShell.tsx`: calls `fn` immediately if idle, otherwise schedules exactly one trailing call carrying the *latest* arguments no later than `ms` after the last leading call — satisfying 13.6 (no two applied calls under 100 ms apart) and 13.7 (the final value in a burst always lands within 100 ms). Because this effect depends on `ranking` (already recomputed per Requirement 5-equivalent scoring logic the Skeleton already had) and iterates only over `runtime-value` layers, the four Raw_Data_Layers (type `choropleth`) are never touched — satisfying 13.5 by construction. The existing `ZeroWeightsError` fallback in the `ranking` `useMemo` (reuse `lastRanking.current`) means a failed recompute leaves `ranking` — and therefore the pushed values — unchanged, satisfying 13.12's "keep the last successfully applied colors" half; the "place every tract in No data" half holds trivially before the first successful load, since `ranking` starts empty and `setRuntimeValues` then sets every mounted id to class `-1`.

**`skeleton/src/ui/tokens.ts`** (additive, sanctioned by the Introduction and 12.7): `PaletteName` gains `'cividis' | 'oranges'`; `SHARED.palettes` gains two five-step, color-blind-safe sequential ramps under those names. No other token changes.

**`skeleton/src/config/types.ts` and `skeleton/src/ui/SidePanel.tsx`** (additive, the fifth Skeleton change; see Conflicts and gaps item 2): `AppConfig<F>` gains `getItemLabel?: (item: F) => string`, documented as "human-readable label for an item; defaults to `getItemId`". `SidePanel` computes `const getLabel = config.getItemLabel ?? config.getItemId` and passes it to `RankedList` and `WhyPanel`. `defineApp()` validation is unchanged, since the field is optional. A small Skeleton test covers both the default and the override.

### 3. Sunblock adapter (`apps/sunblock/src/adapters/sunblock-adapter.ts`)

```ts
// tract-item.ts
export interface TractItem extends TractProperties {
  /** String(feature.id): the single id for ranking, Score_Map keys, selection, and CSV `id`. */
  id: string;
}
export function toTractItem(feature: GeoJSON.Feature): TractItem {
  const p = feature.properties as TractProperties;
  return { ...p, id: String(feature.id) };
}
export const tractLabel = (t: TractItem): string => `Tract area ${t.tract_id}`; // display label, never the id

// sunblock-adapter.ts
export interface TractProperties {
  tract_id: string; // layer 1 OBJECTID as a string, e.g. "17", display only (not a Census tract number)
  // The five numeric fields are nullable (null = no data; Requirements 2.4, 2.6, 5.11, 5.12). tract_id is never null.
  canopy_pct: number | null;
  income_per_capita: number | null;
  bipoc_pct: number | null; // from the city 'minority' field (QMINORITY); name unchanged
  sfr_share_pct: number | null; // single-family-residential share, clamped to [0, 100]
  solar_opportunity: number | null; // relative 0-100 index, not an energy estimate; null when canopy_pct or sfr_share_pct is null
  priority_score?: number;
  recommendation_type?: RecommendationResult; // five RecommendationTypes for complete tracts, or 'Not enough data'
  recommendation_reason?: string;
}

export const SUNBLOCK_ATTRIBUTION =
  'City of Phoenix Office of Heat Response and Mitigation; NREL PVWatts';

export function createSunblockAdapter(model: ScoringModel<TractItem>): DataAdapter<TractProperties> {
  return {
    id: 'sunblock-tracts',
    label: 'Phoenix census tracts',
    attribution: SUNBLOCK_ATTRIBUTION,
    dataMode: 'live',
    async fixture() {
      const res = await fetch('/data/tracts.geojson');
      const fc = (await res.json()) as GeoJSON.FeatureCollection<GeoJSON.Geometry, TractProperties>;
      const defaults = defaultWeights(model);
      const items = fc.features.map(toTractItem); // item.id = String(feature.id)
      const ranked = scoreItems(items, model, defaults, (t) => t.id);
      const scoreById = new Map(ranked.map((r) => [r.id, r.score]));
      const recs = recommendFor(items); // Map<String(feature.id), { type: RecommendationResult, reason }>; null fields pass through unchanged
      for (const feature of fc.features) {
        // feature.id is NOT read-modify-written here: the Build_Script's integer id is left untouched (5.8).
        const id = String(feature.id);
        feature.properties.priority_score = scoreById.get(id);
        const rec = recs.get(id)!;
        feature.properties.recommendation_type = rec.type;
        feature.properties.recommendation_reason = rec.reason;
      }
      return fc;
    },
  };
}
```

`fetch`/`.json()` failures and malformed data propagate unhandled (no `try`/`catch` that swallows them), so `fixture()` rejects rather than returning a partial collection (5.7); `createAdapterRegistry.load()` already surfaces that rejection as the existing load-error UI with Retry. No `fetch` field is declared, so the adapter is fixture-only by the contract's own rule (5.1).

**Id and label flow (5.8–5.10).** The adapter never assigns or reassigns `feature.id`. The shell later calls `config.toItem(feature)` (= `toTractItem`) on the same features, so the adapter's own scoring pass and the shell's ranking use identical item ids. `config.getItemId` returns `item.id`, `ScoringModel`/`scoreItems` use `item.id`, and `config.getItemLabel` returns `tractLabel(item)`, so the ranked list, Why panel, and every Sunblock panel show "Tract area {tract_id}". Panels receive `ScoredItem<TractItem>`, so each carries both `id` and `tract_id`.

### 4. Scoring model and live Score_Map flow

`apps/sunblock/src/config.ts` declares the `ScoringModel<TractItem>` with four factors, each `defaultWeight: 1` (equal default weighting — the design takes no stance on which equity dimension matters most and leaves that judgment to the user via sliders, consistent with the product steering's "respectful, asset-based" and "no causal claims" rules):

| Factor id | label | value() | direction | normalize |
|---|---|---|---|---|
| `income` | Per-capita income | `t.income_per_capita` (null stays null) | `lower-is-better` | `minmax` |
| `bipoc` | % people of color (city 'minority' field) | `t.bipoc_pct` (null stays null) | `higher-is-better` | `minmax` |
| `canopyGap` | Canopy gap | `t.canopy_pct == null ? null : canopyGapOf(t.canopy_pct)` | `higher-is-better` | `minmax` |
| `solarOpportunity` | Solar opportunity (relative 0-100 index) | `t.solar_opportunity` (null stays null) | `higher-is-better` | `minmax` |

A null value is returned as `null`, which the Skeleton Scoring_Engine's fixed exclude-factor policy removes from that Tract's Priority_Score; the remaining factors are re-weighted and the Why panel shows the factor as missing (Requirement 7.6). The engine already treats `null` and non-finite values as missing, so no Skeleton change is needed. Known limit: a Tract with all four factors `null` scores 0 under the engine's rules. The factor labels feed the Skeleton's Why panel breakdown and the About_Drawer's default-weight list (7.5), so "% people of color (city 'minority' field)" appears wherever the BIPOC factor is named. The property name `bipoc_pct` is unchanged; only the user-facing label changes.

The `defineApp<TractItem>` config wires the id and label contract: `toItem: toTractItem`, `getItemId: (t) => t.id`, `getItemLabel: tractLabel` (the Skeleton option added above), and the ScoringModel/`scoreItems` calls use `item.id` (via `getItemId`), so every id in the app is `String(feature.id)`.

`canopyGapOf(canopyPct) = Math.max(0, TARGET_CANOPY_PERCENTAGE - canopyPct)` lives once in `apps/sunblock/src/recommendation/canopy-gap.ts` and is imported by both the scoring factor above and the recommendation engine (Requirement 7.3), so the two can never compute Canopy_Gap differently.

The Live_Priority_Layer is one `LayerDef`:

```ts
export const PRIORITY_RANGE = { min: 0, max: 100 }; // Priority_Legend_Breaks, Requirement 6.6

const livePriorityLayer: LayerDef = {
  id: 'priority-score',
  source: 'sunblock-tracts',
  type: 'runtime-value',
  range: PRIORITY_RANGE,
  palette: 'viridis',
  legend: { title: 'Priority score', classes: 5 },
};
```

The four Raw_Data_Layers are static-property `choropleth` `LayerDef`s, each with a different Tract property and its own palette (no palette shared with any of the other four layers or the priority layer; the five palettes are `viridis`, `magma`, `blues`, `cividis`, and `oranges`):

| Layer id | Styled by property | Legend title |
|---|---|---|
| `priority-score` (Live_Priority_Layer) | Score_Map, not a property | Priority score |
| `tree-canopy` | `canopy_pct` | Tree canopy percentage |
| `income` | `income_per_capita` | Per-capita income |
| `bipoc` | `bipoc_pct` | % people of color (city 'minority' field) |
| `solar-opportunity` | `solar_opportunity` | Solar opportunity (relative 0-100 index) |

Flow on weight change (Requirement 13.3): `WeightSliders` (Skeleton) → `useShellStore.setWeight` → `AppShell`'s existing `ranking` `useMemo` recomputes via `scoreItems` → the Throttled_Push_Hook above pushes `{ [String(feature.id)]: score }` into `setRuntimeValues` (each `ScoredItem.id` is already `String(feature.id)`, so the effect needs no mapping). `AppShell`'s very first `ranking` computation (right after load, before any slider touch) uses `defaultWeights(config.scoring)`, the same model and weights the adapter used to compute `priority_score`. The first paint therefore matches the ranked list under default weights, computed by the Scoring_Engine and not read back from `priority_score` (6.2, 13.10). If that first push runs before the layers are mounted, the registry stores it and applies it at `mount()` (see the `lastValuesByLayerId` cache above). On adapter-load failure, `items`/`ranking` are empty and every mounted tract renders "No data" (13.12's second half); a mid-session `ZeroWeightsError` reuses the last ranking, so the layer keeps its last colors (13.12's first half).

### 5. Recommendation engine (`apps/sunblock/src/recommendation/recommend.ts`)

Pure functions only, no Skeleton import beyond types. The type union separates the five types, which only a Complete_Tract can receive, from the result type that adds "Not enough data":

```ts
export type RecommendationType = 'Plant trees' | 'Rooftop solar' | 'Both' | 'Built shade' | 'Protect canopy';
export type RecommendationResult = RecommendationType | 'Not enough data';

export function median(values: readonly number[]): number {}

export function classifyTract(
  tract: { canopyGap: number; solarOpportunity: number }, // a Complete_Tract: both non-null
  medians: { canopyGap: number; solarOpportunity: number },
): RecommendationType {
  if (tract.canopyGap === 0) return 'Protect canopy';
  const gapHigh = tract.canopyGap >= medians.canopyGap;
  const solarHigh = tract.solarOpportunity >= medians.solarOpportunity;
  if (gapHigh && solarHigh) return 'Both';
  if (gapHigh) return 'Plant trees';
  if (solarHigh) return 'Rooftop solar';
  return 'Built shade';
}

export function reasonFor(
  tract: { canopyGap: number; solarOpportunity: number },
  medians: { canopyGap: number; solarOpportunity: number },
): string {} // <=200 chars, no \r or \n, names both raw values and each one's at/above-or-below-median comparison

export function reasonForMissing(tract: { canopyGap: number | null; solarOpportunity: number | null }): string {}
  // <=200 chars, no \r or \n, names each missing field (8.9)

export function recommendFor(
  tracts: readonly { id: string; canopyGap: number | null; solarOpportunity: number | null }[],
): Map<string, { type: RecommendationResult; reason: string }> {}
  // 1. complete = tracts where canopyGap !== null and solarOpportunity !== null
  // 2. medians are computed once over `complete` only; a tract with a null input never affects either median (8.2)
  // 3. complete tract -> classifyTract + reasonFor; any other tract -> { type: 'Not enough data', reason: reasonForMissing }
  // 4. returns exactly one entry per input tract (8.10). If `complete` is empty, no median is needed and every tract is 'Not enough data'.
```

`canopyGap` is `canopyGapOf(canopy_pct)` when `canopy_pct` is non-null, otherwise `null`. `classifyTract`'s five branches are mutually exclusive and exhaustive by construction (`canopyGap === 0` is checked first; the remaining four combinations of two booleans cover every other case), and `recommendFor` routes every non-complete tract to "Not enough data". RP-SB3 therefore targets Complete_Tracts, and the "Not enough data" route is covered by example tests.

### 6. Panels and the panel-slot mechanism

`AppConfig.panels?: Record<string, ComponentType<PanelProps<F>>>` already exists and is already rendered unconditionally, together with `WhyPanel`, by `SidePanel.tsx` — **no Skeleton change is needed** for Requirements 9.1, 10.1, or 11.1. Each panel is a plain component receiving only `{ selected, items }` (both already carry everything needed, since `F` = `TractItem` includes every Tract property, both `id` and `tract_id`, and `items` is the live `ScoredItem<TractItem>[]` ranking under the *current* weight vector). Panels show `tractLabel(item)` ("Tract area 17"), never the integer id:

- **`RecommendationPanel`**: `selected === null` → placeholder text (9.3); otherwise `selected.item.recommendation_type` (a `RecommendationResult`, so "Not enough data" for a tract that is not complete) + `.recommendation_reason` (9.2).
- **`ShortlistPanel`**: owns its own `useState` `Collection<TractItem>` seeded via `createCollection([{id:'phase-1',label:'Phase 1'}, {id:'phase-2',label:'Phase 2'}, {id:'phase-3',label:'Phase 3'}])`. "Add" calls `addItem`; a `{ ok: false, error: { code: 'DUPLICATE_ITEM' } }` result (10.3) renders an inline error and leaves state untouched (the Skeleton's `addItem` already leaves the collection unchanged on any error — no new behavior to build here, just to call). "Remove" calls `removeItem`. Drag reorder/move is a `@dnd-kit/core` `DndContext` with `KeyboardSensor` registered alongside `PointerSensor` (10.5/10.6); `onDragEnd` resolves the destination bucket + index and calls `moveItem`. Collection item ids are `item.id` (`String(feature.id)`), and rows display `tractLabel(item)`. CSV export reads `rank`/`score` for each shortlisted id from `props.items` (the live `ScoredItem[]`, not the adapter's stale `priority_score`) via a `Map<id, ScoredItem>` built once per render, satisfying 10.7's "current weight vector at export time" exactly; `meta.attributions = [SUNBLOCK_ATTRIBUTION]`. The Skeleton's `exportCsv` already emits leading `bucket`, `position`, and `id` columns (the `id` column is the Feature_Id string) and a trailing attribution row, so the panel passes extra `CsvColumn`s in this order: `tract_id`, `label` (`"Tract area {tract_id}"`), `priority_score`, `rank`, `recommendation_type`, `phase`. Any `null` or `undefined` cell value is written as an empty field, never as the text "null", "undefined", or "NaN" (10.8); a "Not enough data" result is written as that text. A column's `value(item)` cannot see the bucket, so `phase` looks up the item's bucket label in a `Map<id, phaseLabel>` built from the collection at export time. No Skeleton change is needed for the CSV.
- **`AboutDrawer`**: owns a `useState` open/closed toggle and fetches `/data/manifest.json` once (on mount or first open); renders each manifest-sourced fact defensively (`value ?? 'unavailable'`, 11.4) alongside seven hardcoded disclosure paragraphs (11.5–11.11) that do not depend on the manifest at all. The three added disclosures are: `NEW_SFABVE` is interpreted as the single-family-residential share and the City of Phoenix does not document the field (11.9); the areas are the City's tract polygons without Census tract numbers (11.10); the solar figure is a relative 0-100 index, not an energy estimate (11.11). The manifest-sourced facts (11.2–11.3) are the source URL and retrieval date per layer and for PVWatts, the canopy-shading-factor (0.5, a dimensionless fraction), the assumed target canopy (25%, with its source), and the citywide-context line built from `assumptions.kWhPerKw` as "each kW of rooftop panels produces about N kWh per year in Phoenix" (N rounded for display). The drawer has no roof-area or panel-density row, because the Manifest holds no such values. A missing `kWhPerKw` shows "unavailable" for that line only (11.4). The drawer also lists `missingCounts` (the number of tracts with no data for each of the five nullable fields) read from the manifest, with a short note that such tracts show as "No data", are left out of that factor in scoring, and get the recommendation "Not enough data" when canopy or solar is missing (11.12); an absent `missingCounts` or an absent single field shows "unavailable" for that count only, via the same `about-facts.ts` helper.

`@dnd-kit/core`, `@dnd-kit/sortable`, and `@dnd-kit/utilities` are added to `apps/sunblock/package.json` (already named in `tech.md`'s approved stack, so this is not a new-dependency decision needing justification beyond "first use").

### 7. Skeleton extension: Layer_Picker and single visible layer (Requirement 14)

**Root cause of "live recoloring does not work when changing slider values."** The live recoloring works, but the Live_Priority_Layer is hidden. `mount()` treats a missing `visibleByDefault` as visible, and the four Raw_Data_Layers omit it, so all five fill layers (opacity 0.75 each) are visible; MapLibre draws the four later-registered layers on top of `priority-score`, letting about 0.25^4 ≈ 0.4% of it through. Nothing in the Skeleton UI calls `LayerRegistry.setVisible`, so the user cannot switch layers. This is a gap in the Skeleton's generic extension points (the Introduction's rule for further Skeleton changes), fixed with generic names only.

**Shell store** (`skeleton/src/ui/store.ts`, additive): `activeLayerId: string | null` (initial `null`) and `setActiveLayer(id: string | null)`. It is UI state, like `selectedId` and `theme`.

**Pure helpers** (new `skeleton/src/layers/active-layer.ts`, exported through `skeleton/src/layers/index.ts`):

```ts
/** First def with visibleByDefault === true, else the first def, else null (14.3). */
export function initialActiveLayerId(defs: readonly LayerDef[]): string | null;
/** storedId when it names a registered def, otherwise initialActiveLayerId(defs) (14.6). */
export function resolveActiveLayerId(defs: readonly LayerDef[], storedId: string | null): string | null;
/** For every def in registry.list() whose layer exists on the map (map.getLayer(def.id)),
 *  calls registry.setVisible(map, def.id, def.id === activeId) (14.2, 14.4). */
export function applyActiveLayer(map: MapLibreMap, registry: LayerRegistry, activeId: string | null): void;
```

`LayerRegistry` and `mount()` stay unchanged. `mount()` still adds each layer with `visibleByDefault`, and the shell corrects visibility right after. This keeps the registry interface and its existing tests as they are.

**`AppShell.tsx`** (additive):
- An effect on `config.layers`, declared before the mount effect, sets the store's `activeLayerId` to `resolveActiveLayerId(config.layers, current)` when that differs from the stored value (14.3, 14.6).
- `mountAll` (the existing `style.load` handler) calls `applyActiveLayer(map, registry, resolveActiveLayerId(registry.list(), useShellStore.getState().activeLayerId))` right after its mount loop. It reads the store at call time, so the handler is never stale. The call runs in the same synchronous handler as the re-added layers, so no frame renders with the `visibleByDefault` visibility. A theme switch recreates the registry (it depends on `tokens`) and reloads the style; `mountAll` then re-applies the stored Active_Layer (14.5).
- An effect on `[map, activeLayerId, layerRegistry]` calls `applyActiveLayer` when `map.isStyleLoaded()`; otherwise the next `mountAll` applies it (14.4).
- Neither effect depends on `ranking`, so a weight change makes no layout call on any layer and Requirement 13.5 still holds. The Throttled_Push_Hook is unchanged and keeps pushing to the runtime-value layer whether it is visible or hidden (14.9, 14.10). `interactiveLayerIds` is unchanged; MapLibre does not return features from hidden layers, so clicks select through the Active_Layer.

**`LayerPicker.tsx`** (new `skeleton/src/ui/LayerPicker.tsx`, exported through `skeleton/src/ui/index.ts`):

```ts
export interface LayerPickerProps {
  layers: readonly { id: string; label: string }[];
  activeId: string | null;
  onChange: (id: string) => void;
}
```

It renders `<fieldset className="cl-layer-picker"><legend>Map layer</legend>` with one `<label><input type="radio" name="cl-layer-picker" value={id} checked={id === activeId} onChange={() => onChange(id)} /> {label}</label>` per layer, and renders nothing for an empty list. Native radios in one named group give Tab into and out of the group and arrow-key selection with no added dependency (14.7). A small `.cl-layer-picker` rule may be added to `shell.css` using existing CSS variables; no new tokens.

**`SidePanel.tsx`** (additive): reads `activeLayerId` and `setActiveLayer` from the store and renders `<LayerPicker layers={config.layers.map((d) => ({ id: d.id, label: d.legend.title }))} activeId={resolveActiveLayerId(config.layers, activeLayerId)} onChange={setActiveLayer} />` between `DataModeBanner` and `WeightSliders` (14.1).

**Legend display is out of scope.** No Skeleton UI component renders `LayerRegistry.legend()` today, so this fix adds none (Requirement 14 scope note).

**Sunblock config** (`apps/sunblock/src/config.ts`): set `visibleByDefault: false` on `tree-canopy`, `per-capita-income`, `people-of-color`, and `solar-opportunity`; keep `visibleByDefault: true` on `priority-score` (14.8). With the helpers above, `priority-score` would be the Active_Layer even without this change (it is the first def with `true`), but the explicit `false` values also make `mount()`'s own default visibility correct.

## Data Models

**Tract GeoJSON feature** (`apps/sunblock/public/data/tracts.geojson`, written by the build script, read by the adapter):

```ts
interface TractFeature extends GeoJSON.Feature<GeoJSON.Polygon, TractProperties> {
  id: number; // top-level, unique positive integer, 1..N in ascending numeric order of OBJECTID (4.7, 4.8); never promoteId
}
// properties.tract_id: string holds the layer 1 OBJECTID (e.g. "17"); Feature.id 1 belongs to the smallest OBJECTID
```

`TractItem` (see section 3) is `TractProperties & { id: string }` with `id = String(feature.id)`. The shell builds it with `toTractItem`, and `getItemId`, ranking, selection, `Score_Map` keys, and the CSV `id` column all use that string, while `setFeatureState` receives the original integer.

**Manifest** (`apps/sunblock/public/data/manifest.json`):

```ts
interface Manifest {
  sources: {
    layer1: { url: string; retrievedAt: string };
    layer2: { url: string; retrievedAt: string };
    layer4: { url: string; retrievedAt: string };
    layer5: { url: string; retrievedAt: string };
    pvwatts: { url: string; retrievedAt: string };
  };
  assumptions: {
    canopyShadeFactor: number; // 0.5, dimensionless; the only input to Solar_Opportunity besides sfr_share_pct and canopy
    targetCanopyPercentage: { value: number; source: string };
    kWhPerKw: { value: number; unit: string }; // PVWatts annual AC output per kW, unit 'kWh/kW/year'; citywide context only
  };
  tractCount: number;
  // No excluded-feature count: matching runs tract -> feature only, so no feature is ever "excluded".
  joinObjectIdAgreement: { layer2: number; layer4: number; layer5: number }; // per layer: Tracts whose matched feature OBJECTID equals the Tract OBJECTID (2.8); diagnostic only
  missingCounts: {
    canopy_pct: number;
    income_per_capita: number;
    bipoc_pct: number;
    sfr_share_pct: number;
    solar_opportunity: number;
  }; // per field: Tracts whose value is null (2.7); shown in the About_Drawer (11.12)
  missingValueRule: string; // 'A Tract with no containing feature in a layer, or with a null or non-numeric source value, carries null for that field.' (2.4, 2.6)
}
```

**`TractItem`** (the `F` type used by `defineApp<TractItem>`, produced by `toItem(feature)`): flattens `TractProperties` plus `id = String(feature.id)`, used directly by the `ScoringModel`, `getItemId`, the recommendation engine's inputs, and every panel's `props.item`. Its `tract_id` supplies the display label.

## Error Handling

| Situation | Behavior |
|---|---|
| Build script: discovery/query network error, non-2xx, invalid JSON | Stop, name layer id + request type + reason (1.5); nothing written. |
| Build script: `exceededTransferLimit` | Stop, name the layer id (1.6); nothing written. |
| Build script: FIELD_MAP field missing from a layer's schema | Stop, print all four layers' fields (1.7), name the failing layer/category (1.3); no feature query runs; nothing written. |
| Build script: no layer 2/4/5 polygon contains a Tract's Tract_Point, or a matched feature's source value is null or non-numeric | Not an error. The Tract's field is `null` (never `NaN`, never 0), counted in `missingCounts`, and solar_opportunity is `null` if canopy or sfr is null (2.4, 2.6, 2.7, 3.8). |
| Build script: joined `OBJECTID` differs from the matched layer 1 `OBJECTID` | Not an error. Only `joinObjectIdAgreement` is lower; the build continues (2.5). |
| Build script: PVWatts failure | Halt before writing anything (3.2). |
| Build script: NaN after clamping, a null `tract_id` or `Feature.id`, or a duplicate tract id | Nonzero exit, name the tract+field or the id (4.4/4.5); nothing written. A null in any other field is not an error. |
| Build script: a layer 1 `OBJECTID` is missing, empty, non-numeric, fractional, or not a canonical integer string | `assignFeatureIds` throws `InvalidObjectIdError` naming the offending `tract_id` value; nonzero exit; neither file written. No acceptance criterion names this case; it protects the numeric ordering required by 4.7. |
| Build script: a `Feature.id` is not a unique positive integer | `validateFeatureIds` throws `InvalidFeatureIdError` naming the offending id; nonzero exit; neither file written (4.8). |
| Runtime_Value_Layer: a mounted feature has a missing, string, or non-integer `id` | `setRuntimeValues` ignores it (never throws); the feature stays in the "No data" color. Generic Skeleton behavior; cannot happen for a correctly built Tracts_File. |
| Sunblock adapter: `fetch`/JSON parse failure | `fixture()` rejects; `AppShell`'s existing load-error state with Retry is shown; no partial data (5.7). |
| Shortlist: add a duplicate / remove unknown / move out of range | Skeleton's existing `Result` error from `addItem`/`removeItem`/`moveItem`; panel shows an inline message, collection unchanged (already Skeleton-tested behavior, reused as-is). |
| About_Drawer: manifest fetch fails or a field is absent | Per-field "unavailable" text; the rest of the drawer still renders (11.4). |
| Runtime_Value_Layer: id missing from the current Score_Map, or a non-finite value | `scoreToLegendClass` returns `'no-data'`; the tract renders in the "No data" class/color — no Sunblock-specific handling (13.9). |
| Layer_Picker: stored Active_Layer id matches no registered `LayerDef`, or a def's layer is not on the map yet | `resolveActiveLayerId` falls back to the initial Active_Layer (14.6); `applyActiveLayer` skips ids for which `map.getLayer` returns nothing, and the next `mountAll` applies visibility once they exist. |
| Runtime_Value_Layer: adapter load fails at first mount, or a later recompute throws `ZeroWeightsError` | Existing `AppShell` error/fallback paths apply; the layer keeps its last successfully applied colors, or shows "No data" everywhere if none has ever been applied (13.12). |

## Testing Strategy

Pure logic (`build.mjs`'s field/join/formula/validation functions, `scoreToLegendClass`, `canopyGapOf`, the recommendation engine, CSV column derivation) is property-testable and framework-free. MapLibre rendering, React layout, and dnd-kit keyboard interaction are covered by a handful of unit/example tests and otherwise checked manually, matching the precedent already set by `skeleton-core`'s own testing strategy (no new testing dependency such as jsdom or React Testing Library is added, consistent with the approved stack).

**Required** (must pass in a single `pnpm test` run, no network, mocked HTTP, small invented tract samples):

- **RP-SB1** — Solar opportunity stays between 0 and 100 inclusive for non-null inputs and is null when an input is null. Targets `computeSolarOpportunity` directly.
- **RP-SB2** — Solar opportunity never increases when canopy increases (fixed `sfr_share_pct`, non-null inputs) and is null when an input is null. Targets `computeSolarOpportunity` directly.
- **RP-SB3** — Every complete tract gets exactly one of the five recommendation types. Targets `classifyTract`/`recommendFor` directly.
- **RP-SB4** — The class used to paint a score equals the class used by the legend for that same score, for finite in-range, finite out-of-range, and non-finite scores, because both call `scoreToLegendClass`. Targets `scoreToLegendClass` directly; no MapLibre, no map rendering.

**Optional automated tests, required behavior** (per the requirements document's own framing — implement only if the ~12-task budget allows; the behavior ships regardless):

- 13.2 — a mocked-`Map` test asserting zero `addSource`/`removeSource`/`addLayer`/`removeLayer` calls across a sequence of `setRuntimeValues` calls.
- 13.5 — a mocked-`Map` test asserting zero update calls touch the four Raw_Data_Layers' ids on a weight change.
- 13.6 / 13.7 — fake-timer tests on `createLeadingTrailingThrottle` asserting the ≥100 ms spacing and the final-value-within-100 ms guarantee.

**Other candidate properties identified in prework, implemented as unit/example tests instead of new PBT tasks** (keeps the task count near the ~12 budget; the spec's own required-property table scopes formal PBT to exactly RP-SB1–4):

- Build script: one worked numeric example for the exact solar formula (3.4): `sfrSharePct` 60, `canopyFraction` 0.2, `canopyShadeFactor` 0.5 gives 54, and `sfrSharePct` 100 with `canopyFraction` 1 gives 50; one example per stop-and-report path (1.3/1.5/1.6/3.2/4.4/4.5) using mocked `fetchImpl`; one clamp example at each boundary (4.3), including that an out-of-range `sfr_share_pct` (for example 140) is clamped to 100 before the index is computed; a field-discovery example asserting that a `?f=pjson` response missing `NEW_SFABVE` on layer 2 stops the build, requests no feature data, and prints all four layers' field names (1.3, 1.7, 2.3).
- Join (2.1–2.8, 3.8, 4.6), with tiny invented square polygons, calling `computeTractPoints`, `joinTractsToLayer`, and `buildTracts` directly with no network: **required offset-layers test** (`data/pipelines/sunblock/build-join.test.ts`): two invented layers (for example layers 2 and 5) whose polygons are slightly offset from the Tract polygons, each Tract's `pointOnFeature` point still falling inside exactly one layer polygon, with distinct values per polygon, proving every Tract gets its own value (no value lost, none shared between Tracts); a Tract whose point lies in no layer polygon gets `null`; a Tract point on the shared edge of two layer polygons resolves to the earlier one in response order; a MultiPolygon layer feature matches a point in either member; a point inside a hole is not matched; a layer feature with null geometry is skipped; `objectIdAgreement` counts per layer the Tracts whose matched `OBJECTID` equals the Tract `OBJECTID` and does not stop the build when some differ; a null or non-numeric source value (`null`, `"n/a"`, `NaN`) becomes `null`, never `NaN` or 0; `solar_opportunity` is `null` when `canopy_pct` or `sfr_share_pct` is `null`; `missingCounts` counts the nulls per field; `validateNoNaN` still throws on `NaN` and on a null `tract_id` or `Feature.id` but accepts a null in another field.
- Feature ids (4.7–4.9): `assignFeatureIds` on an invented list in shuffled order yields ids 1..N in ascending numeric order of `tract_id`, including a case where numeric order differs from string order (`"9"`, `"10"`, `"100"` get ids 1, 2, 3); `assignFeatureIds` throws `InvalidObjectIdError` naming the value for `"abc"`, `""`, `"1.5"`, `"07"`, and `"undefined"`; `validateFeatureIds` throws `InvalidFeatureIdError` naming the id for a duplicate, zero, negative, fractional, and non-numeric id; the fixture config declares no `promoteId`.
- Adapter: `runAdapterContract` conformance (5.6); one example asserting every returned feature carries a finite `priority_score` and exactly one `recommendation_type`/`reason` (5.4/5.5); one example asserting `feature.id` values are unchanged by `fixture()` (5.8), `toTractItem(feature).id === String(feature.id)` with `getItemId` returning it (5.9), and `tractLabel` returns "Tract area {tract_id}" (5.10). Null handling: a tract with null fields loads with those fields still `null` (5.12), has a finite `priority_score` from the remaining factors, and a null `canopy_pct` or `solar_opportunity` yields `recommendation_type` "Not enough data"; the scoring model returns `null` for a null income, % people of color, solar, or canopy-gap value (7.4, 7.6).
- Skeleton generic changes: one example that `setRuntimeValues` calls `setFeatureState` with the integer id and skips a feature with a string or missing id, one that values stored before `mount()` are applied at `mount()` and again after a re-mount, and one that `SidePanel` uses `getItemLabel` when present and `getItemId` otherwise.
- Recommendation: one worked example per branch (8.1–8.5) including the `canopyGap === 0` boundary; one example checking the reason string's length/newline/content rules (8.7). Null handling: a tract with null `canopy_pct` or null `solar_opportunity` gets "Not enough data" with a reason naming the missing field (8.9, 8.10); medians are computed without incomplete tracts (a list whose only extreme values belong to incomplete tracts gives the same medians as the list without them); a list with no complete tract gives "Not enough data" for every tract.
- Shortlist: one CSV golden-string example including the `id` (Feature_Id) and `tract_id` columns, the tract label, and a shortlisted tract's current-weight-vector score/rank, phase label, and attribution row (10.7); one duplicate-add example (10.3). The CSV example includes a tract whose recommendation is "Not enough data" and a null cell, which becomes an empty field (10.8).
- About_Drawer: one example with a manifest missing a field, asserting only that field shows "unavailable" (11.4). Another example checks that `missingCounts` rows render, and that an absent `missingCounts` gives "unavailable" per count (11.12).
- `apps/sunblock/src/App.test.ts`: rewritten to assert `App.tsx` renders `AppShell` with the real config (replaces the smoke-screen assertions it currently makes — see Conflicts and gaps item 1).
- Layer_Picker (Requirement 14), example tests only, with a recording stub map like `skeleton/src/layers/runtime-value.test.ts` (records added layers and their visibility; `getLayer` returns a recorded layer; `setLayoutProperty` updates it). With five generic defs shaped like Sunblock's (one `runtime-value` def with `visibleByDefault: true`, four `choropleth` defs with `false`): after `mount()` and `applyActiveLayer`, exactly one layer is `visible`; after `setActiveLayer` to another id and `applyActiveLayer`, exactly that layer is `visible`; after a second `mount()` on a fresh stub map with a fresh registry (a theme switch), the stored Active_Layer is still the only visible one. `initialActiveLayerId` and `resolveActiveLayerId` cover the no-`visibleByDefault` fallback, the empty list, and an unknown stored id. Regression guard for the original report: with the runtime-value layer active, a weight change pushed through `pushRuntimeValues` still calls `setFeatureState` with the new classes and makes no `setLayoutProperty` call. The repo has no DOM test harness, so `LayerPicker.tsx` gets a static source check (`fieldset`, `legend`, `type="radio"`) like `App.test.ts`; keyboard operation is a manual check. A Sunblock config test asserts exactly one layer has `visibleByDefault: true` and it is `priority-score`. No new property: the behavior does not vary with input in a way 100 runs would explore better than these examples.
- `skeleton/src/boundary.test.ts` (unchanged, reused as-is): already fails the build if any new Skeleton source file contains "canopy", "solar", "tracts", etc., so it doubles as the check for Requirement 13.1's "generic names only."

Property test configuration matches `skeleton-core`'s precedent: `fc.assert(..., { numRuns: 100 })` minimum (200 for the four required properties), one `// Feature: sunblock, Property N: <title>` tag comment per test referencing this document, `*.property.test.ts` naming, shared generators added to `skeleton/src/testing/` only if a generator is genuinely reusable beyond Sunblock (none of RP-SB1–4's inputs are — Sunblock-specific generators for tract-shaped records live beside the Sunblock test files instead, not in `skeleton/src/testing/`, since that directory is Skeleton-only and scanned by the boundary test).

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Solar opportunity stays between 0 and 100 inclusive, and is null for null inputs (RP-SB1)

For any `sfrSharePct` in `[0, 100]` and any `canopyFraction` in `[0, 1]`, with `canopyShadeFactor` 0.5, `computeSolarOpportunity` returns a value greater than or equal to 0 and less than or equal to 100. For any input pair in which `sfrSharePct` is `null` or `canopyFraction` is `null` (the other being `null` or any in-range value), `computeSolarOpportunity` returns `null`, never `NaN` and never a number.

**Validates: Requirements 3.5, 3.8**

### Property 2: Solar opportunity is non-increasing in canopy, and is null for null inputs (RP-SB2)

For any two canopy fractions `a <= b` in `[0, 1]` and any fixed `sfrSharePct` in `[0, 100]` (with `canopyShadeFactor` 0.5), `computeSolarOpportunity` evaluated at `b` is less than or equal to `computeSolarOpportunity` evaluated at `a`. For any `canopyFraction` and any `sfrSharePct` where either input is `null`, the result is `null` for both evaluations, so null propagation does not depend on the other input.

**Validates: Requirements 3.6, 3.8**

### Property 3: Every complete tract gets exactly one recommendation (RP-SB3)

For any non-empty list of invented Complete_Tracts, each with a non-negative Canopy_Gap and a finite Solar_Opportunity, `recommendFor` assigns every tract exactly one of the five `RecommendationType` values, and that value is one of `'Protect canopy'`, `'Both'`, `'Plant trees'`, `'Rooftop solar'`, `'Built shade'` determined solely by the tract's own Canopy_Gap/Solar_Opportunity and the citywide medians computed from the same list. The property applies to Complete_Tracts only; incomplete tracts receive "Not enough data" under Requirement 8.9, covered by example tests, and are excluded from the medians.

**Validates: Requirements 8.1, 8.2, 8.3, 8.4, 8.5, 8.6**

### Property 4: Paint class and legend class always agree (RP-SB4)

For all finite scores below, within, and above a fixed `Breaks` range, and for every non-finite score (`NaN`, `+Infinity`, `-Infinity`), `scoreToLegendClass(score, breaks)` returns a class index in `[0, breaks.classCount)` for every finite score (the lowest class below the range, the highest class above it, the matching class inside it) and `'no-data'` for every non-finite score — the single function both the Runtime_Value_Layer's paint-class selection and the legend's class selection call, so the two can never disagree, with no MapLibre instance involved in the test.

**Validates: Requirements 13.1, 13.4, 13.9, 13.11**

**Reflection on redundancy:** 13.9 (missing/non-finite → "No data") and 13.11 (out-of-range finite → lowest/highest class, never "No data") are sub-cases of `scoreToLegendClass`'s one contract and are folded into Property 4 rather than written as separate properties. 6.6 and 13.8 (fixed breaks regardless of data or weights) are a single invariant about `computeBreaks([min, max], classCount)` being a pure function of its two fixed arguments — already covered by `skeleton-core`'s existing property on `computeBreaks`/`buildLegend` and by `computeBreaks`'s own implementation never reading external state; no new property is written for it here, only a unit example confirming the Live_Priority_Layer's declared `range` does not change.

## Requirements Coverage

| Requirement | Covered by |
|---|---|
| 1. Field discovery and query | Build script: `discoverLayerFields`, `validateFieldMap`, `buildFieldsUrl`/`buildQueryUrl`, main() orchestration order |
| 2.1 Tract polygons and `tract_id` | `buildTracts` (layer 1 polygon + `String(OBJECTID)`) |
| 2.2, 2.3 Tract_Point and tract -> feature join | `computeTractPoints`, `joinTractsToLayer` (`@turf/point-on-feature`, `@turf/boolean-point-in-polygon`); no feature -> tract path |
| 2.4, 2.6 No match or null source value gives `null` | `joinTractsToLayer` (null match), `toNullableNumber`, `buildTracts` |
| 2.5 `sfr_share_pct` source and schema gate | `buildTracts` (read, clamp, null), `validateFieldMap` (schema gate) |
| 2.7 `missingCounts` | `buildTracts` return value, `buildManifest`, `main()` printout |
| 2.8 `joinObjectIdAgreement` per layer | `joinTractsToLayer` `objectIdAgreement`, `buildManifest`, `main()` printout |
| 3. PVWatts and solar formula | `fetchPvwatts` (`kWhPerKw` into the Manifest only), `computeSolarOpportunity` with null propagation (RP-SB1, RP-SB2; 3.8) |
| 4.1–4.6 Outputs, retrieval record, validation | `clampPercent` (null-safe), `validateNoNaN` (NaN, null ids), `validateNoDuplicateIds`, `buildManifest` (`missingCounts`, per-layer `joinObjectIdAgreement`, `missingValueRule`), `main()`'s write step |
| 4.7–4.8 Feature ids | `assignFeatureIds`, `validateFeatureIds`, `InvalidFeatureIdError`, `InvalidObjectIdError`, orchestration step 8 |
| 4.9 No `promoteId` | Skeleton `mount()` adds the source with no `promoteId`; `setRuntimeValues` uses the integer `Feature.id` captured at mount |
| 5.1–5.7 Sunblock adapter | `createSunblockAdapter` / `sunblock-adapter.ts` |
| 5.11, 5.12 Nullable types and null pass-through | `TractProperties`, `TractItem` in `tract-item.ts`; adapter leaves nulls unchanged |
| 5.8 Adapter leaves `feature.id` alone | `fixture()` reads but never assigns `feature.id` |
| 5.9 Item id | `tract-item.ts` `toTractItem` (`id = String(feature.id)`), `config.getItemId` |
| 5.10 "Tract area {tract_id}" labels | `tractLabel`, `AppConfig.getItemLabel` (Skeleton), panels, CSV `label` column |
| 6.5 Null shows as "No data" | Existing Skeleton choropleth expression (numeric-type test falls back to the no-data color) and `scoreToLegendClass`; no Skeleton change |
| 6. Choropleth layers and legends | `config.ts`'s five `LayerDef`s; the two sanctioned Skeleton palettes (`cividis`, `oranges`) give five distinct palettes |
| 7. Priority scoring model | `config.ts`'s `ScoringModel`, `canopy-gap.ts` |
| 7.4, 7.6 Null factor values excluded from scoring | `scoring-model.ts` extractors return `null`; Skeleton exclude-factor policy |
| 8. Recommendation assignment | `recommendation/recommend.ts` (RP-SB3 for Complete_Tracts) |
| 8.9, 8.10 "Not enough data" and the type union | `RecommendationResult`, `reasonForMissing`, `recommendFor` (medians over Complete_Tracts only) |
| 9. Why-this-tract panel | `RecommendationPanel.tsx` via existing `config.panels` slot |
| 10. Shortlist and CSV export | `ShortlistPanel.tsx` via existing `config.panels` slot, Skeleton `collection` module as-is |
| 11. About the data drawer | `AboutDrawer.tsx` via existing `config.panels` slot |
| 10.8 CSV null handling | `shortlist-csv.ts` (empty field for null/undefined) |
| 11.12 `missingCounts` in the drawer | `about-facts.ts`, `AboutDrawer.tsx` |
| 12. App definition and workspace integration | `config.ts`, `App.tsx`, root `package.json` devDependencies `@turf/boolean-point-in-polygon` and `@turf/point-on-feature` (12.6; `@turf/distance` stays in `skeleton/package.json`), replaced `App.test.ts`; Skeleton changes listed below (12.7, 12.9) |
| 13. Live priority re-coloring | Skeleton `layers/` Runtime_Value_Layer + `scoreToLegendClass` (RP-SB4), `AppShell`'s Throttled_Push_Hook |
| 6.8, 14. Layer picker and single visible layer | Skeleton `store.ts` (`activeLayerId`, `setActiveLayer`), `layers/active-layer.ts` (`initialActiveLayerId`, `resolveActiveLayerId`, `applyActiveLayer`), `ui/LayerPicker.tsx`, `SidePanel.tsx`, `AppShell.tsx` effects; Sunblock `config.ts` `visibleByDefault` values (section 7) |

## Skeleton Changes Summary

For the final implementation report, these additive, generic changes (no Sunblock-specific name) touch the Skeleton. Items 1–6 are the enumerated changes in the requirements (Introduction, 12.7, 12.9); items 5 and 6 are also justified as gaps in this design.

1. **Runtime_Value_Layer**: `skeleton/src/layers/types.ts` (`'runtime-value'` `LayerType`, `LayerDef.range`), `skeleton/src/layers/registry.ts` (`setRuntimeValues` using the integer `feature.id` captured at mount, with the stored-values re-apply at `mount()`; runtime-value mount and legend branches), `skeleton/src/layers/index.ts` (exports).
2. **`scoreToLegendClass`** (and `LegendClassIndex`): `skeleton/src/layers/legend.ts`, exported through `skeleton/src/layers/index.ts` and `skeleton/src/index.ts`.
3. **Throttled_Push_Hook**: `skeleton/src/ui/AppShell.tsx` (generic throttled push effect and private `createLeadingTrailingThrottle` helper).
4. **Two palettes, `cividis` and `oranges`**: `skeleton/src/ui/tokens.ts` (`PaletteName`, `SHARED.palettes`), plus a token test update.
5. **Optional `AppConfig.getItemLabel`** (justified gap, Conflicts and gaps item 2): `skeleton/src/config/types.ts`, `skeleton/src/ui/SidePanel.tsx`.
6. **Layer_Picker and single visible layer** (justified gap, section 7, Requirement 14): `skeleton/src/ui/store.ts`, `skeleton/src/layers/active-layer.ts` (new), `skeleton/src/layers/index.ts`, `skeleton/src/ui/LayerPicker.tsx` (new), `skeleton/src/ui/index.ts`, `skeleton/src/ui/SidePanel.tsx`, `skeleton/src/ui/AppShell.tsx`, optionally `skeleton/src/ui/shell.css`.

Each change comes with Skeleton tests. `skeleton/src/boundary.test.ts` already scans every Skeleton source file for banned words and banned import paths, so it confirms the changes carry no domain vocabulary. The report lists all six and includes the output of `git diff --stat -- skeleton/` run after implementation, expected to show only the files above plus their test files.
