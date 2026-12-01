# Design Document: skeleton-core

## Overview

`@cartolage/skeleton` (folder `skeleton/`) is a typed TypeScript and React package. It lets an app pick an area, fetch GeoJSON through adapters, score the features with an explainable weighted model, show them on a MapLibre map, and curate an ordered collection. The skeleton contains no domain vocabulary. Apps supply that through one `defineApp()` config.

This spec covers nine modules (`map`, `area`, `adapters`, `layers`, `scoring`, `collection`, `ui`, `config`, `testing`) plus one minimal Sunblock smoke screen that renders the map shell using only `@cartolage/skeleton`.

Design decisions:

| Decision | Rationale |
|---|---|
| Pure logic (`area`, `adapters` validator and fallback, `scoring`, `collection`, `layers` legend math) is written as framework-free functions. React and MapLibre code is a thin layer on top. | Pure functions are property-testable. UI and MapLibre need no PBT. |
| Scoring and collection are immutable and return new values. Zustand holds UI state only (weights, selection, theme). | Easy to test, and re-ranking on weight change is a pure call. |
| Typed errors are classes with a `code` string and structured fields, and fallible functions throw them (collection ops return a `Result`). | Requirements ask for typed errors naming ids and indexes. A Result keeps collection ops "unchanged on error" obvious. |
| Normalization is `minmax` or `none` only. Missing policy is `exclude-factor` only. | Matches the sprint-scope and requirements. YAGNI. |
| Turf `distance` is used for haversine, wrapped in our own unit-aware function. | Steering allows it, and avoids a hand-rolled formula. |
| Dependencies are limited to the stack: `maplibre-gl`, `@turf/distance`, `zustand`, `react`, `fast-check`, `vitest`. No polygon filter is built, so no point-in-polygon package is added. | Rule: no dependencies beyond the stack. |

Research notes that informed the design:
- OpenFreeMap serves free vector styles at `https://tiles.openfreemap.org/styles/{liberty|bright|positron}` with no key. The attribution it asks for is OpenFreeMap, OpenMapTiles, and OpenStreetMap. The quick start page documents the style URL pattern `https://tiles.openfreemap.org/styles/<name>` and lists `liberty`, `bright`, and `positron`. It does not list a `dark` style, but one is served at `https://tiles.openfreemap.org/styles/dark` (it returns a valid MapLibre style JSON) and is referenced by third-party projects such as the openfreemap-styles repository. Because `dark` is undocumented on the quick start page, it could change or disappear; both style URLs live in the token module so they can be swapped. The Night map theme uses `dark` and the light theme uses `positron`. Sources: [OpenFreeMap quick start](https://openfreemap.org/quick_start/), [openfreemap-styles on GitHub](https://github.com/hyperknot/openfreemap-styles).
- MapLibre GL JS `Map` takes a `style` URL or object, and an `AttributionControl` accepts `customAttribution` strings. Source: [MapLibre GL JS docs](https://maplibre.org/maplibre-gl-js/docs/).
- Turf `distance(from, to, { units })` returns haversine distance and supports `miles` and `kilometers`. Source: [Turf distance](https://turfjs.org/docs/api/distance).

## Architecture

```mermaid
flowchart LR
  subgraph App["apps/* (config only)"]
    CFG["defineApp(config)"]
  end
  subgraph Skeleton["@cartolage/skeleton"]
    CONFIG[config]
    ADP[adapters]
    AREA[area]
    SCORE[scoring]
    LAYERS[layers]
    COLL[collection]
    MAP[map]
    UI[ui]
    TEST[testing]
  end
  CFG --> CONFIG
  CONFIG --> ADP
  ADP --> AREA
  UI --> MAP
  UI --> SCORE
  UI --> COLL
  UI --> LAYERS
  LAYERS --> MAP
  TEST -.generators.-> AREA & ADP & SCORE & COLL
```

Dependency direction inside the skeleton: `area` and `scoring` and `collection` depend on nothing else in the skeleton except shared types. `adapters` depends on `area`. `layers` depends on `map` and design tokens. `ui` depends on everything. `config` depends on types only. `testing` is imported by tests and by apps' tests, never by runtime code.

Data flow at runtime:

```mermaid
sequenceDiagram
  participant UI as UI_Shell
  participant R as Adapter_Registry
  participant A as Adapter
  participant V as Validator
  participant S as Scoring_Engine
  UI->>R: load(area, signal)
  R->>A: fetch(area, {signal})
  A-->>R: FeatureCollection | error
  R->>V: validate
  alt valid
    R-->>UI: {data, dataMode: adapter.dataMode}
  else error / invalid (not aborted)
    R->>A: fallback source
    R->>V: validate
    R-->>UI: {data, dataMode: fallback.dataMode} or AdapterFailureError
  end
  UI->>S: score(items, model, weights)
  S-->>UI: ScoredItem[] (score, rank, contributions)
```

Layout of `skeleton/src/` follows structure steering: `map/`, `area/`, `adapters/`, `layers/`, `scoring/`, `collection/`, `ui/`, `config/`, `testing/`, `index.ts`. Apps import only from `@cartolage/skeleton`.

## Components and Interfaces

All coordinates are `LngLat = [lng: number, lat: number]`. Distances always carry a unit.

### area/

```ts
export type LngLat = [lng: number, lat: number];
export type DistanceUnit = 'mi' | 'km';
export type BBox = [minLng: number, minLat: number, maxLng: number, maxLat: number];

export type AreaQuery =
  | { kind: 'bbox'; bbox: BBox }
  | { kind: 'radius'; center: LngLat; radius: number; unit: DistanceUnit }
  | { kind: 'polygon'; polygon: GeoJSON.Polygon | GeoJSON.MultiPolygon }
  | { kind: 'adminUnits'; unitType: string; ids: string[] };

export class InvalidCoordinateError extends Error {
  readonly code = 'INVALID_COORDINATE';
  constructor(readonly component: 'lng' | 'lat', readonly value: number) { /* ... */ }
}

export function assertLngLat(p: readonly number[]): asserts p is LngLat;   // throws InvalidCoordinateError
export function distanceBetween(a: LngLat, b: LngLat, unit: DistanceUnit): number;  // haversine via Turf
export function convertDistance(value: number, from: DistanceUnit, to: DistanceUnit): number;
export function filterByRadius<F extends GeoJSON.Feature<GeoJSON.Point>>(
  features: readonly F[], center: LngLat, radius: number, unit: DistanceUnit): F[];
export function filterByBBox<F extends GeoJSON.Feature<GeoJSON.Point>>(features: readonly F[], bbox: BBox): F[];
```

Notes:
- `distanceBetween` validates both points first. At the poles or antimeridian, Turf returns finite values, and `assertLngLat` accepts ±180 and ±90, so these cases do not throw.
- Tolerance for RP1 is 1e-6 in the radius unit: a point is included iff `d <= radius + 1e-6`. The property excludes points with `d > radius + 1e-6` and requires inclusion of points with `d <= radius`. Points in the 1e-6 band may be either, so the property asserts only the two outer conditions.
- Polygon and `adminUnits` are typed in `AreaQuery` but have no filter function in this spec. Adapters interpret them.

### adapters/

```ts
export type DataMode = 'live' | 'demo';

export interface FallbackSource<P> {
  id: string;
  dataMode?: DataMode;                       // default 'demo'
  load(opts?: { signal?: AbortSignal }): Promise<GeoJSON.FeatureCollection<GeoJSON.Geometry, P>>;
}

export interface DataAdapter<P extends Record<string, unknown> = Record<string, unknown>> {
  id: string;
  label: string;
  attribution: string;
  license?: string;
  dataMode?: DataMode;                       // default 'demo'
  fetch?(area: AreaQuery, opts?: { signal?: AbortSignal }): Promise<GeoJSON.FeatureCollection<GeoJSON.Geometry, P>>;
  fixture?(): Promise<GeoJSON.FeatureCollection<GeoJSON.Geometry, P>>;
  fallback?: FallbackSource<P>;
  timeoutMs?: number;                         // default 8000 for fetch
}

export interface LoadResult<P> {
  adapterId: string;
  data: GeoJSON.FeatureCollection<GeoJSON.Geometry, P>;
  dataMode: DataMode;
  source: 'live' | 'fixture' | 'fallback';
}

export class AdapterValidationError extends Error {   // code 'ADAPTER_VALIDATION'
  constructor(readonly adapterId: string, readonly featureIndex: number | null, readonly reason: string) {}
}
export class AdapterFailureError extends Error {       // code 'ADAPTER_FAILURE'
  constructor(readonly adapterId: string, readonly primary: unknown, readonly fallback: unknown) {}
}

export function validateFeatureCollection(adapterId: string, fc: unknown): GeoJSON.FeatureCollection; // throws AdapterValidationError
export function createAdapterRegistry(adapters: readonly DataAdapter[]): AdapterRegistry;

export interface AdapterRegistry {
  attributions(): string[];
  load(adapterId: string, area: AreaQuery, opts?: { signal?: AbortSignal }): Promise<LoadResult<Record<string, unknown>>>;
}
```

Decisions:
- `fetch` is optional so one contract covers both static fixtures (only `fixture`) and async live adapters (`fetch` plus `fallback`). The requirements describe "static GeoJSON fixtures AND async live adapters with a fallback" in one contract.
- `load` algorithm:
  1. If `fetch` is defined: race it against `timeoutMs` and the caller's signal. On success, validate. Valid → `{source:'live', dataMode: 'live'}`. Requirement 2.5 says a resolved live fetch returns `"live"`, so a resolved `fetch` always yields `dataMode: 'live'`, regardless of the adapter's declared `dataMode`. The declared `dataMode` applies only to the `fixture()` path (2.7).
  2. If the caller's signal is aborted at any point, return by rejecting with the signal's `AbortError` and do not use the fallback (2.10).
  3. On `fetch` rejection, timeout, or validation failure, load `fallback` (if present), validate, and return with `fallback.dataMode ?? 'demo'`, `source: 'fallback'`. If there is no `fallback` but a `fixture`, use the fixture with the adapter's `dataMode ?? 'demo'`.
  4. If the fallback also fails, throw `AdapterFailureError` carrying both reasons (2.8).
  5. If only `fixture` exists, validate it and return with `adapter.dataMode ?? 'demo'`, `source: 'fixture'` (2.7).
- `validateFeatureCollection` checks `type === 'FeatureCollection'`, `features` is an array, each feature has non-null `geometry`, and every coordinate in every geometry (Point, MultiPoint, LineString, MultiLineString, Polygon, MultiPolygon) is a finite `[lng, lat]` pair in range. It reports the first failing feature index (`null` for structure-level failures).
- Swapped-coordinate detection is not attempted (lat out of range is detected naturally; in-range swaps are not detectable).
- The contract test kit (`testing/adapter-contract.ts`) exports `runAdapterContract(adapter, area)`, a function that asserts `fetch`/`fixture` output passes `validateFeatureCollection`, and that `attribution` is non-empty.

### map/

```ts
export interface MapShellProps {
  center: LngLat;
  zoom: number;
  theme: 'light' | 'night';
  attributions: string[];                           // adapter attributions
  onSelect?: (featureId: string | number) => void;
  onHover?: (featureId: string | number | null) => void;
  onReady?: (map: maplibregl.Map) => void;
  onStyleError?: (error: Error) => void;
  children?: React.ReactNode;
}
export function MapShell(props: MapShellProps): JSX.Element;
export const BASEMAP_ATTRIBUTION: readonly string[]; // ['OpenFreeMap', 'OpenMapTiles', 'OpenStreetMap contributors']
```

- Creates a MapLibre `Map` with the OpenFreeMap style URL from tokens (`light` → `tokens.basemap.lightStyleUrl`, which is `https://tiles.openfreemap.org/styles/positron`; `night` → `tokens.basemap.nightStyleUrl`, which is `https://tiles.openfreemap.org/styles/dark`). Switching theme calls `setStyle` with the matching URL, and layers re-mount through the Layer_Registry's `style.load` hook.
- `MapShell` imports `'maplibre-gl/dist/maplibre-gl.css'` inside the skeleton's map module, so apps get the MapLibre styles without importing them and the attribution control and canvas render correctly.
- Attribution: an `AttributionControl` with `compact: false` and `customAttribution` set to the union of `BASEMAP_ATTRIBUTION` and the adapter attributions. Basemap strings are always included (not removable by props).
- Selection and hover use `map.queryRenderedFeatures(point, { layers: interactiveLayerIds })` and emit the feature's `id` (feature-state id, falling back to `properties.id`). Interactive layer ids come from the Layer_Registry.
- If the `error` event reports a style load failure, `onStyleError` fires and the shell renders an inline error banner. The shell's container is a sibling of the side panel, so the surrounding UI stays operable.
- MapLibre is not mounted in unit tests (jsdom has no WebGL). The component is isolated so tests can stub it.

### layers/

```ts
export type LayerType = 'choropleth' | 'points';

export interface LayerDef {
  id: string;
  source: string;                  // adapter id
  type: LayerType;
  property?: string;               // styled property
  palette?: PaletteName;           // token palette name (sequential)
  legend: { title: string; format?: (v: number) => string; classes?: number };  // default 5 classes
  visibleByDefault?: boolean;
}

export interface LegendClass { label: string; color: string; min?: number; max?: number; noData?: boolean }
export interface Legend { title: string; classes: LegendClass[] }

export class DuplicateLayerError extends Error { code = 'DUPLICATE_LAYER'; constructor(readonly layerId: string) {} }

export function buildLegend(def: LayerDef, values: readonly (number | null | undefined)[], palette: readonly string[]): Legend;
export function createLayerRegistry(tokens: DesignTokens): LayerRegistry;
export interface LayerRegistry {
  register(def: LayerDef): void;                       // throws DuplicateLayerError
  list(): readonly LayerDef[];
  mount(map: maplibregl.Map, sourceId: string, data: GeoJSON.FeatureCollection): void;
  setVisible(map: maplibregl.Map, layerId: string, visible: boolean): void;
  interactiveLayerIds(): string[];
  legend(layerId: string, data: GeoJSON.FeatureCollection): Legend;
}
```

- `buildLegend` computes equal-interval class breaks over the finite values (minmax; if min equals max, one class), labels each class with text `"{format(min)} to {format(max)}"`, assigns palette colors by index, and always appends a `"No data"` class when any value is missing (4.7, 4.8). Colors come only from the token palette passed in (4.6). Labeling every class with text satisfies 4.8.
- `mount` adds a GeoJSON source and a `fill` layer (choropleth, `step` expression on the property, `no data` color via `case`/`has` expression) or a `circle` layer (points). The `step` thresholds are the same breaks as the legend, built by one shared function so map and legend cannot disagree.
- Toggle is `setLayoutProperty(layerId, 'visibility', …)`.

### scoring/

```ts
export interface ScoringFactor<F> {
  id: string;
  label: string;
  value: (item: F) => number | null;               // null = missing
  direction: 'higher-is-better' | 'lower-is-better';
  normalize: 'minmax' | 'none';
  defaultWeight: number;                            // >= 0
  explain?: (raw: number) => string;
}
export interface ScoringModel<F> { id: string; factors: ScoringFactor<F>[] }   // missing policy fixed: exclude-factor

export interface Contribution {
  factorId: string;
  raw: number | null;
  normalized: number | null;                        // 0..1, null when missing
  weight: number;                                   // user weight as supplied
  effectiveWeight: number;                          // weight / sum of weights of factors present for this item (0 if missing)
  points: number;                                   // 100 * effectiveWeight * normalized
  missing: boolean;
}
export interface ScoredItem<F> {
  item: F; id: string; score: number; rank: number; contributions: Contribution[];
}

export class ZeroWeightsError extends Error { code = 'ZERO_WEIGHTS' }
export function defaultWeights<F>(model: ScoringModel<F>): Record<string, number>;
export function scoreItems<F>(
  items: readonly F[], model: ScoringModel<F>, weights: Record<string, number>, getId: (item: F) => string
): ScoredItem<F>[];                                 // throws ZeroWeightsError
```

Algorithm (pure, O(n·f)):
1. Validate: every weight is finite and ≥ 0; the sum is > 0, else throw `ZeroWeightsError`.
2. For each factor, collect raw values from items that are non-null; compute min and max over them.
3. Normalize per item and factor:
   - `minmax`: `(raw - min) / (max - min)`; if `max === min`, the normalized value is `0.5` for every item (5.6).
   - `none`: the raw value is used as-is and must lie in [0, 1]; values outside are clamped to [0, 1] (keeps the Score in [0, 100]).
   - `lower-is-better` inverts: `normalized = 1 - normalized`.
4. For each item, the effective weights are the user weights of the factors present for that item, divided by their sum. A missing factor gets a `missing: true` contribution with 0 points (5.7). If an item has no present factors with positive weight, its Score is 0 and all contributions are marked accordingly.
5. `points_i = 100 * effectiveWeight_i * normalized_i`, `score = Σ points_i`. Because effective weights sum to 1 and each normalized value is in [0, 1], the Score is in [0, 100] (RP2). The score is the exact sum of the points, so RP3 holds up to floating-point error (the sum is computed from the same terms; the 0.01 tolerance is generous).
6. Rank: sort by score descending, then by id ascending (5.10), assign ranks 1..n.

Weight scaling: effective weights are ratios, so multiplying all weights by a positive constant leaves scores, and therefore the ranking, unchanged (5.9). Scores are rounded to no extra decimals (no rounding in the engine), so ties are exact. Floating-point drift from scaling could in theory reorder near-ties. The property compares rankings only on weights scaled by powers of two (exact in binary floating point), which is a documented property constraint rather than an engine limitation.

Monotonicity (RP4): raising one item's raw value in a `higher-is-better` minmax factor can change the factor's min or max, which renormalizes other items, but the item's own normalized value never decreases, and its effective weights are unchanged because presence does not change. So its Score never decreases. The raised value may also have been the previous max, in which case the new max equals the new value and normalized stays 1.0, which is still non-decreasing. This holds for `none` as well.

### collection/

```ts
export interface Bucket { id: string; label: string; itemIds: string[] }
export interface Collection<T> { buckets: Bucket[]; items: Record<string, T> }

export type CollectionError =
  | { code: 'DUPLICATE_ITEM'; itemId: string }
  | { code: 'UNKNOWN_ITEM'; itemId: string }
  | { code: 'UNKNOWN_BUCKET'; bucketId: string }
  | { code: 'INDEX_OUT_OF_RANGE'; index: number; max: number };
export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

export function createCollection<T>(buckets: { id: string; label: string }[]): Collection<T>;
export function addItem<T>(c: Collection<T>, bucketId: string, id: string, item: T): Result<Collection<T>, CollectionError>;
export function removeItem<T>(c: Collection<T>, id: string): Result<Collection<T>, CollectionError>;
export function moveItem<T>(c: Collection<T>, id: string, toBucketId: string, toIndex: number): Result<Collection<T>, CollectionError>;
// reorder within a bucket is moveItem with toBucketId equal to the current bucket

export interface ExportMeta { attributions: string[] }
export function exportJson<T>(c: Collection<T>, meta: ExportMeta): string;
export function exportCsv<T>(c: Collection<T>, meta: ExportMeta, columns: { header: string; value: (item: T) => string | number }[]): string;
export function parseCsv(text: string): string[][];       // RFC 4180 reader used for round-trip testing and by apps
```

- All operations are immutable and return a new `Collection` or an error leaving the input untouched (6.3, 6.7).
- `moveItem` semantics: `toIndex` is the final index in the destination bucket after removal from the source, valid range `0..len(dest after removal)`. This makes same-bucket reorder unambiguous.
- JSON export: `{ attributions, buckets: [{id, label, items: [{id, ...item}]}] }` with buckets and items in order (6.8).
- CSV export: header row (`bucket`, `position`, `id`, then app columns), one row per item (position is 1-based), RFC 4180 quoting (fields containing comma, quote, CR, or LF are quoted and quotes doubled), and a final comment row `# Attribution: a; b` as a single quoted-if-needed field in the first column (6.9). Line endings are CRLF.
- `parseCsv` exists only to support the round-trip property and app tests. It is small and handles quoted fields.

### ui/

React components, Zustand store for UI state:

| Component | Responsibility |
|---|---|
| `AppShell` | Two-column layout. Takes the validated `AppConfig`, loads data through the registry, scores items, wires everything together. Provides loading, error (with retry), and empty states. |
| `SidePanel` | Hosts `DataModeBanner`, `WeightSliders`, `RankedList`, `WhyPanel`, and app panel slots. |
| `RankedList` | Ordered list (`role="listbox"`, arrow-key navigation, Enter/Space selects). Every map action (select, highlight) is available here (7.13). |
| `WeightSliders` | One `<input type="range">` per factor, plus a "Reset to defaults" button. When all weights are 0, shows a message and the shell keeps the previous ranking (7.14). |
| `WhyPanel` | Table of factor, raw, normalized, weight, points, and the total Score as the sum of points (7.4). Missing factors are labeled "no data". |
| `DataModeBanner` | Shows `Live data` or the config's `demoBannerText` when `dataMode === 'demo'` (7.8). |
| `ThemeToggle` | Switches `light`/`night` tokens and the Basemap style together (9.6). |

Store (`useShellStore`, Zustand): `{ weights, selectedId, hoveredId, theme, resetWeights(), setWeight(id, v), select(id|null) }`. Ranking is derived with `useMemo` from items, model, and the last valid weights. When all weights are 0 the store keeps `lastValidWeights` for ranking and sets `zeroWeights: true` for the message.

Tokens (`ui/tokens.ts`):

```ts
export interface DesignTokens {
  color: Record<ColorRole, string>;          // bg, surface, text, textMuted, accent, border, danger, noData, ...
  spacing: Record<'xs'|'sm'|'md'|'lg'|'xl', string>;
  type: Record<'sm'|'md'|'lg'|'xl', { size: string; lineHeight: string }>;
  radius: Record<'sm'|'md'|'lg', string>;
  palettes: Record<PaletteName, readonly string[]>;   // sequential, color-blind-safe (e.g. viridis-like)
  basemap: { lightStyleUrl: string; nightStyleUrl: string };
}
export const lightTokens: DesignTokens;
export const nightMapTokens: DesignTokens;
export function mergeTokens(base: DesignTokens, override?: DeepPartial<DesignTokens>): DesignTokens;
export function applyTokens(el: HTMLElement, tokens: DesignTokens): void;   // sets CSS custom properties
```

- `lightTokens.basemap` is `{ lightStyleUrl: 'https://tiles.openfreemap.org/styles/positron', nightStyleUrl: 'https://tiles.openfreemap.org/styles/dark' }`, and `nightMapTokens.basemap` holds the same two URLs. `MapShell` picks `lightStyleUrl` for the `light` theme and `nightStyleUrl` for `night`.
- `mergeTokens` is a pure deep merge (9.5). `applyTokens` writes `--cl-*` CSS variables on the shell root.
- Reduced motion is a CSS media query `@media (prefers-reduced-motion: reduce)` that turns off transitions in the shell stylesheet (9.7).
- Contrast and color-blind checks (9.3, 9.4) are manual during polish.

### config/

```ts
export interface AppConfig<F> {
  id: string;
  title: string;
  initialArea: AreaQuery;
  initialCenter: LngLat;
  initialZoom?: number;                                 // default 10
  adapters: DataAdapter[];
  layers: LayerDef[];
  scoring: ScoringModel<F>;
  getItemId: (item: F) => string;
  toItem: (feature: GeoJSON.Feature) => F;              // maps adapter features to scored items
  collection: { bucketLabels: string[] };
  demoBannerText: string;
  theme?: DeepPartial<DesignTokens>;
  panels?: Record<string, React.ComponentType<PanelProps<F>>>;
}
export class ConfigError extends Error { code = 'CONFIG_INVALID'; constructor(readonly issues: string[]) {} }
export function validateConfig<F>(config: AppConfig<F>): void;   // throws ConfigError listing every issue
export function defineApp<F>(config: AppConfig<F>): AppConfig<F>; // validates, returns the same object
```

- `validateConfig` collects all issues before throwing (8.4): missing required fields, a `LayerDef.source` matching no adapter id (names layer and source, 8.5), and an invalid `initialCenter` (8.6, via `assertLngLat`). It also checks layer ids and adapter ids are unique.
- The type is `PanelProps<F>`, a generic bag (`{ selected: ScoredItem<F> | null; items: ScoredItem<F>[] }`), so the skeleton stays domain-neutral.
- The requirement that the skeleton has no domain vocabulary (8.8) is enforced by a repo test (see Testing Strategy).

### testing/

Shared fast-check generators and the adapter contract kit:

```ts
export const arbLngLat: fc.Arbitrary<LngLat>;                 // in-range, includes edge values (±180, ±90, 0) via fc.oneof
export const arbInvalidLngLat: fc.Arbitrary<[number, number]>;
export const arbUnit: fc.Arbitrary<DistanceUnit>;
export const arbRadiusQuery: fc.Arbitrary<Extract<AreaQuery, { kind: 'radius' }>>;  // radius in (0, 20000] of the unit
export const arbBBox: fc.Arbitrary<BBox>;
export const arbPointFeature: fc.Arbitrary<GeoJSON.Feature<GeoJSON.Point, { id: string }>>;
export const arbPointFeatures: fc.Arbitrary<GeoJSON.Feature<GeoJSON.Point, { id: string }>[]>;
export const arbFeatureCollection: fc.Arbitrary<GeoJSON.FeatureCollection>;
export interface ScoreInput { id: string; values: Record<string, number | null> }
export const arbScoringCase: fc.Arbitrary<{ model: ScoringModel<ScoreInput>; items: ScoreInput[]; weights: Record<string, number> }>;
export const arbCollectionOps: fc.Arbitrary<CollectionOp[]>;  // add / remove / move, ids drawn from a small pool so conflicts occur
export function runAdapterContract(adapter: DataAdapter, area: AreaQuery): Promise<void>;
```

- `arbScoringCase` generates 1–3 factors with random directions (`minmax` and `none`), 1–30 items, weights ≥ 0 with a positive sum, and about 15% missing values. Values for `none` factors are in [0, 1]. Raw values for `minmax` factors are finite doubles in a bounded range (±1e6) so min–max arithmetic stays well-conditioned. Equal-value columns are generated deliberately (`fc.constant` branch) to cover 5.6.
- `arbCollectionOps` uses a small id pool (e.g. `a`..`e`) and bucket pool so duplicates, unknown ids, and out-of-range indexes occur frequently. Ops that return an error must leave the collection unchanged; the property interprets the model with a simple reference list.

## Data Models

```ts
type LngLat = [lng: number, lat: number];
type DataMode = 'live' | 'demo';
type FeatureId = string | number;

// Result of loading one adapter
interface LoadResult<P> { adapterId: string; data: FeatureCollection<Geometry, P>; dataMode: DataMode; source: 'live' | 'fixture' | 'fallback' }

// Scoring
interface Contribution { factorId: string; raw: number | null; normalized: number | null; weight: number; effectiveWeight: number; points: number; missing: boolean }
interface ScoredItem<F> { item: F; id: string; score: number; rank: number; contributions: Contribution[] }

// Collection
interface Collection<T> { buckets: { id: string; label: string; itemIds: string[] }[]; items: Record<string, T> }
```

Invariants:
- `Collection`: each id in `items` appears in exactly one bucket exactly once, and each bucket id is in `items`.
- `ScoredItem`: `score = Σ contributions.points`; `0 ≤ score ≤ 100`; ranks are `1..n` unique.
- Every `LngLat` held by the skeleton has been through `assertLngLat`.

### Sunblock smoke screen

`apps/sunblock/src/App.tsx` (replacing the Vite template) renders:

```tsx
import { MapShell, type LngLat } from '@cartolage/skeleton';
const PHOENIX_CENTER: LngLat = [-112.0740, 33.4484];
export default function App() {
  return <MapShell center={PHOENIX_CENTER} zoom={10} theme="light" attributions={[]} />;
}
```

- Imports only from `@cartolage/skeleton` (10.2). `LngLat` is a public type export of the skeleton's entry. No layers, scoring, data, or recommendation code (10.4).
- `apps/sunblock/package.json` lists `"@cartolage/skeleton": "workspace:*"` (10.5) and the skeleton `package.json` exposes `main`/`types`/`exports` pointing at `src/index.ts` so Vite and `tsc` consume source directly with no build step.
- The smoke screen does not use `defineApp()` yet. Full app wiring belongs to the Sunblock spec. The attribution control shows the three basemap credits (10.3).
- The Vite template's demo assets and CSS are removed from `App.tsx` usage only; the files are left in place unless they break `typecheck`.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Prework reflection (redundancy removed):
- 1.3 (haversine behaves) is subsumed by RP1 plus the unit round trip. Haversine symmetry stays out as a separate property.
- 2.5, 2.6, 2.7, 2.8, 2.10 all describe the registry state machine. They merge into one property over generated adapter behaviors (success, reject, invalid result, both fail, abort).
- 2.3 and 2.4 merge into one validator property (valid passes; injected defect at index i fails naming i).
- 5.2 is subsumed by RP2/RP3 and the rank property. 5.9 and 5.10 stay separate (different mechanisms).
- 6.2 to 6.5 and 6.7 are all covered by RP5 (the model-based sequence property, including error ops leaving state unchanged).
- 8.4 to 8.6 merge into one config property.
- Skipped as not property-testable: 1.1, 1.2, 2.1, 3.x, 4.3, 4.4, 4.6, 7.x rendering, 8.7, 9.x, 10.x (types, UI rendering, MapLibre, manual checks, or smoke checks). They get example, snapshot, or smoke tests.

### Property 1: Radius filter correctness

*Required property RP1.* For any center, any positive radius, any unit (`mi` or `km`), and any set of point features, every feature returned by `filterByRadius` has `distanceBetween(center, point, unit) <= radius + 1e-6`, and every feature not returned has `distanceBetween(center, point, unit) > radius - 1e-6`.

**Validates: Requirements 1.4, 1.3**

### Property 2: Bbox filter correctness

For any bbox and any set of point features, `filterByBBox` returns exactly the features whose coordinates satisfy `minLng <= lng <= maxLng` and `minLat <= lat <= maxLat`.

**Validates: Requirements 1.5**

### Property 3: Distance unit round trip

For any non-negative finite distance in miles, converting to kilometers and back returns the original within a relative error of 1e-9.

**Validates: Requirements 1.6**

### Property 4: Invalid coordinates are rejected

For any coordinate pair with lng outside [-180, 180] or lat outside [-90, 90] (including non-finite values), `assertLngLat` throws an `InvalidCoordinateError` whose `component` names an offending component, and for any in-range pair (including ±180 and ±90) it does not throw and `distanceBetween` returns a finite non-negative number.

**Validates: Requirements 1.7, 1.8**

### Property 5: Validator accepts valid collections and pinpoints defects

For any generated valid FeatureCollection, `validateFeatureCollection` returns it unchanged. For any valid collection with one feature at index `i` replaced by a defective feature (null geometry or an out-of-range coordinate), validation throws an `AdapterValidationError` carrying the adapter id and `featureIndex === i` for the first defect.

**Validates: Requirements 2.3, 2.4**

### Property 6: Registry result and data mode

*Required property RP6.* For any adapter whose behaviors (live fetch, fallback, fixture) are each generated as success-with-valid-data, rejection, timeout, or invalid data, `load` returns: live data with `dataMode: 'live'` when the live fetch succeeds validly; otherwise fallback data with the fallback's declared mode (default `'demo'`); for fixture-only adapters, the fixture with the adapter's declared mode (default `'demo'`); an `AdapterFailureError` containing both reasons when both fail; and, when the signal is aborted, a rejection that is an abort error without invoking the fallback.

**Validates: Requirements 2.5, 2.6, 2.7, 2.8, 2.10**

### Property 7: Scores are within [0, 100]

*Required property RP2.* For any item set, scoring model, and non-negative weights with a positive sum (including constant columns and missing values), every item's score is a finite number in [0, 100].

**Validates: Requirements 5.3**

### Property 8: Contributions sum to the score

*Required property RP3.* For any item set, scoring model, and valid weights, for every scored item the sum of its contribution points equals its score within 0.01, and the contribution list has exactly one entry per factor.

**Validates: Requirements 5.2, 5.4**

### Property 9: Monotonicity of a higher-is-better factor

*Required property RP4.* For any item set, scoring model, valid weights, any `higher-is-better` factor, and any item with a non-missing value for that factor, increasing that item's raw value leaves all other inputs unchanged and does not decrease that item's score.

**Validates: Requirements 5.5**

### Property 10: Constant factor normalizes to 0.5

For any item set and any factor whose present values are all equal, every item with that factor present has `normalized === 0.5` before direction inversion (and therefore `0.5` after inversion), and its contribution uses that value.

**Validates: Requirements 5.6**

### Property 11: Missing values use exclude-factor

For any item set with missing values and valid weights, a missing factor's contribution has `missing: true`, `points === 0`, and the item's present factors' effective weights sum to 1, so that the item's score equals the weighted score over its remaining factors; an item with all factors missing scores 0.

**Validates: Requirements 5.7**

### Property 12: Zero weights are an error

For any item set and model, if every supplied weight is 0, `scoreItems` throws `ZeroWeightsError`.

**Validates: Requirements 5.8**

### Property 13: Ranking invariant under weight scaling

For any item set, model, and valid weights, multiplying all weights by a power of two leaves the ranked id order unchanged.

**Validates: Requirements 5.9**

### Property 14: Rank order is deterministic and tie-broken by id

For any item set, valid weights, and any permutation of the input items, the output id order is the same, ranks are `1..n`, scores are non-increasing in rank order, and among equal scores ids are in ascending order.

**Validates: Requirements 5.10, 5.2**

### Property 15: Collection operations preserve the item set

*Required property RP5.* For any initial bucket list and any sequence of add, remove, and move operations (with ids and indexes drawn so that duplicates, unknown ids, and out-of-range indexes occur), the resulting collection's multiset of item ids equals the ids successfully added minus the ids successfully removed, every id appears exactly once across the buckets, and every operation that returns an error leaves the collection deeply equal to its previous value. A successful `moveItem` places the item at exactly the requested index of the destination bucket.

**Validates: Requirements 6.2, 6.3, 6.4, 6.5, 6.6, 6.7**

### Property 16: Exports preserve order and attribution

For any collection, attribution list, and item columns (including values containing commas, quotes, and newlines), parsing the CSV export with `parseCsv` yields one data row per item in bucket order and position order with matching ids and bucket labels, and a trailing attribution comment row containing every attribution string; the JSON export, parsed, has buckets and items in the same order and contains every attribution string.

**Validates: Requirements 6.8, 6.9**

### Property 17: Legend covers every value and labels every class

For any layer definition, palette, and list of values with some missing, `buildLegend` produces classes whose colors are all drawn from the palette (plus the token no-data color), every finite value falls in exactly one numeric class, a "No data" class is present if and only if at least one value is missing, and every class has a non-empty text label.

**Validates: Requirements 4.5, 4.6, 4.7, 4.8**

### Property 18: Config validation reports all issues

For any app config with a generated subset of defects (missing required fields, a layer source that matches no adapter id, an invalid initial center), `validateConfig` throws a `ConfigError` whose issues name every injected defect (and the layer and source ids for dangling sources), and for a config without defects it does not throw and `defineApp` returns the same object.

**Validates: Requirements 8.1, 8.4, 8.5, 8.6**

### Property 19: Token merge

For any base tokens and any partial override, `mergeTokens` returns tokens where every overridden key has the override value and every other key equals the base value.

**Validates: Requirements 9.5**

### Property 20: Duplicate layer ids are rejected

For any layer definition registered twice, the second registration throws `DuplicateLayerError` naming the id, and the registry still holds exactly one layer with that id.

**Validates: Requirements 4.2**

## Error Handling

| Situation | Behavior |
|---|---|
| Coordinate out of range or non-finite | `InvalidCoordinateError` with `component`. |
| Adapter result malformed | `AdapterValidationError(adapterId, featureIndex, reason)`, triggers fallback if one exists. |
| Live fetch rejects, times out (8 s default), or returns invalid data | Registry loads fallback and returns the fallback's `dataMode`. UI shows the data-mode banner. |
| Live and fallback both fail | `AdapterFailureError` with both reasons. UI shows the error state with Retry. |
| Caller aborts | Registry rejects with `AbortError`, no fallback, UI ignores it (no error state). |
| All weights 0 | `ZeroWeightsError` from the engine. UI catches it before scoring, shows the message, and keeps the previous ranking. |
| Missing factor value | Not an error. The contribution is marked `missing`. |
| Collection op on unknown id/bucket or bad index | `Result` error, collection unchanged. UI shows a polite status message. |
| Duplicate layer id | `DuplicateLayerError` at registration. |
| Invalid app config | `ConfigError` listing all issues, thrown at `defineApp()` time (app start). |
| Basemap style fails to load | `onStyleError` fires, the shell shows an inline error. Side panel stays operable. |
| Empty data | Empty state in the ranked list, with no scoring call. |

Error classes extend `Error`, have a stable `code`, and never include secrets. No logging of adapter payloads (steering: no Tripadvisor content in logs).

## Testing Strategy

Property-based testing applies to the pure modules: `area`, `adapters` (validator and registry logic with mock adapters), `scoring`, `collection`, `layers` (legend and registry bookkeeping), `config`, and token merging. It does not apply to MapLibre rendering, React layout, or token contrast, which use example, snapshot, or manual checks.

Tooling: Vitest (single run, never watch) and fast-check, per steering. Property files are `*.property.test.ts`; example tests are `*.test.ts`, both next to the code. Shared generators live in `skeleton/src/testing/`. The network is mocked, and adapter mocks return invented sample data.

Property test configuration:
- Each property is one fast-check test with `numRuns: 100` at minimum (RP1 to RP6 use 200).
- Each test carries a tag comment in this format: `// Feature: skeleton-core, Property N: <title>`.
- A failing property is investigated (code, test, or requirement) and never deleted or weakened.

Required tasks (implemented as real tasks, not optional): RP1 (Property 1), RP2 (Property 7), RP3 (Property 8), RP4 (Property 9), RP5 (Property 15), RP6 (Property 6). The remaining properties are optional test tasks.

Unit and example tests (kept few):
- `area`: Phoenix to a known point example; invalid LngLat message.
- `adapters`: a fixture-only adapter returns `demo` by default and `live` when declared; fallback demo banner path; the contract kit passes for a sample adapter.
- `layers`: a legend example with a missing value shows "No data"; `mount` is tested against a stub map object (calls `addSource`, `addLayer`, `setLayoutProperty`).
- `scoring`: a worked example with 3 items showing exact contribution numbers; a lower-is-better inversion example.
- `collection`: a CSV golden string, including a field with a comma and a quote.
- `ui`: React Testing Library is not added (no dependency beyond the stack). UI behavior is tested via the pure store (`setWeight`, `resetWeights`, zero-weight guard) with Vitest. Keyboard operability and rendering are manual checks in the polish phase.
- `config`: examples for each error message.
- Boundary smoke test (`skeleton/src/boundary.test.ts`): reads all files in `skeleton/src`, fails on any import path containing `apps/` or the package names `@cartolage/sunblock` or `@cartolage/detours`, and on a banned-vocabulary list (domain words listed in structure steering) outside of `testing` fixtures and comments in this test file itself. Covers 8.8.
- Smoke: `pnpm typecheck` and `pnpm test` from the repo root (Requirements 10.6, 10.7). The smoke screen check is a file-content test asserting `apps/sunblock/src/App.tsx` imports only from `@cartolage/skeleton` and contains the Phoenix LngLat (10.1, 10.2, 10.4).

Suggested implementation task grouping (about 12 tasks):
1. Package setup, `index.ts`, types (`LngLat`, errors), Vitest and fast-check wiring.
2. `area/` functions plus generators, with RP1 and the area properties.
3. `adapters/` validator, registry, fallback, contract kit, with RP6 and its other properties.
4. `scoring/` engine plus generators.
5. Scoring properties RP2 to RP4 and the rest.
6. `collection/` operations and exports, with generators.
7. Collection properties RP5 and export round trip.
8. Design tokens, themes, `mergeTokens`.
9. `layers/` registry and legend.
10. `config/` `defineApp` and validator.
11. `map/` MapShell and `ui/` shell, store, panels.
12. Sunblock smoke screen, boundary test, final `pnpm typecheck` and `pnpm test`.
