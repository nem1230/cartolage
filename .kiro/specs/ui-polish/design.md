# Design Document

## Overview

This spec adds visual polish and a playful per-Theme character to Cartolage (the `@cartolage/skeleton` package), Sunblock, and Detours. It fixes the UI review findings (data hiding labels, no legend, unpainted hover, no camera move, low-visibility markers, basemap ignoring theme overrides, one crowded scroll column, Vite starter CSS, drag-only reorder, no contrast test) and layers two theme characters on the Desert Modern tokens: **Boneyard** (night) and **Bloom** (light).

The work is almost entirely additive to the skeleton: new optional token fields, a generic Ornament registry, a `getItemTooltip` callback, point icon/label/cluster options, a `mapOverlay` extension point, basemap override application, and a below-label layer-insertion helper. Every skeleton addition is generic and optional, so an app that omits it renders as it does today (Req 22.4, 22.5). App code consumes these to produce the themed look.

Design priorities, in order: keep all existing tests passing (Req 23); keep the skeleton free of app vocabulary (Req 22); hit WCAG 2.2 AA contrast, keyboard, target-size, and reduced-motion rules (Req 3, 12, 13); stay within ~900 credits / ~12 tasks by marking trim-first items.

### Core vs trim-first

| Group | Core (build) | Trim first if over budget |
|---|---|---|
| Layout | Floating Cards, Bottom_Sheet, Legend_Card, Skeleton_Loader | — |
| Map | Below-label insertion, basemap overrides, tooltip, selection+camera, point icons/labels/clustering | — |
| Ornaments (chrome) | OrnamentSet infra, divider, legendSegment, loader, noDataHatch, themeToggleIcon, clusterMarker, connectorPattern | fog vignette (24.12), theme-toggle **morph** animation (24.13), pattern **growth** animation (24.13) |
| Sunblock | Recommendation badges, phase icons, Score_Receipt bar shapes, City_Summary content | City_Summary themed **frames** (25.7), Score_Receipt assemble/grow **animation** (25.10) |
| Detours | Category icons, Stop_Pins, Route_Lines, travel/day/conflict icons, Pin_Drop reveal | Pin **rattle/bloom** per-pin animation (26.10) |

Trimming an animation means shipping its end state immediately (the Reduced_Motion path already required), not removing the element. Trimming the City_Summary frame means plain token borders.

## Architecture

```mermaid
flowchart TD
  subgraph skeleton["@cartolage/skeleton"]
    tokens["tokens.ts<br/>+fonts,elevation,motion,categorical,notice,basemapOverrides"]
    ornament["ui/ornament/*<br/>OrnamentSet, Ornament, defaults (generic)"]
    shell["ui/AppShell + Card + BottomSheet + LegendCard + Tooltip + Loader"]
    mapshell["map/MapShell + label-order + basemap-overrides + mapOverlay + addImage"]
    registry["layers/registry.ts<br/>+icons/labels/clustering"]
    selection["layers/selection.ts<br/>+halo + camera helper"]
    config["config/types.ts + validate<br/>+getItemTooltip, points opts, mapOverlay, ornaments"]
  end
  subgraph sunblock["apps/sunblock"]
    sbcfg["config.ts (accent, palettes, ornament overrides)"]
    sbrec["Recommendation badges + phase icons + Score_Receipt + City_Summary"]
  end
  subgraph detours["apps/detours"]
    dtcfg["config.ts (accent, categorical, ornament overrides)"]
    dtmap["mapOverlay: Stop_Pins + Route_Lines + Pin_Drop"]
    dtlist["itinerary list: travel chips, up/down + move-to-day"]
  end
  tokens --> ornament --> shell
  tokens --> mapshell
  shell --> registry
  shell --> selection
  config --> shell
  sbcfg --> config
  dtcfg --> config
  dtmap --> mapshell
  sbrec --> ornament
```

```mermaid
sequenceDiagram
  participant App
  participant MapShell
  participant Canvas as SVG→canvas raster
  participant Map as MapLibre
  App->>MapShell: config (ornaments, mapOverlay, basemapOverrides via tokens)
  Map-->>MapShell: style.load
  MapShell->>MapShell: applyBasemapOverrides (skip missing, never throw)
  MapShell->>Canvas: rasterize connectorPattern/clusterMarker/noDataHatch @2x
  Canvas-->>MapShell: ImageData per role (or fail → plain fallback)
  MapShell->>Map: addImage(id) before layers reference it
  MapShell->>Map: mount Data_Layers below first symbol layer
  MapShell->>Map: mount mapOverlay sources+layers below labels
  Map-->>MapShell: next style.load (theme switch)
  MapShell->>Map: remove old-theme images, re-register new-theme images, re-mount
```

## Components and Interfaces

All new skeleton exports flow through `skeleton/src/index.ts` (Req 22.4). Every option is optional (Req 22.5).

### Token fields (`skeleton/src/ui/tokens.ts`)

```ts
export type ColorRole =
  | 'bg' | 'surface' | 'text' | 'textMuted' | 'accent' | 'border' | 'danger'
  | 'noData' | 'notice' | 'noticeText';            // notice pair, Req 2.1 / 3.5

export interface FontTokens { display: string; ui: string; } // each ends in a system sans fallback
export interface ElevationTokens { card: string; raised: string; }
export interface MotionTokens { fast: '150ms'; base: '250ms'; slow: '600ms'; } // Req 2.1, 12.1
export type CategoricalPalette = readonly [string, string, string, string, string, string, string, string];

/** basemap layer id -> paint property -> value. Applied with setPaintProperty on style.load. */
export type BasemapOverrides = Readonly<Record<string, Readonly<Record<string, unknown>>>>;

export interface DesignTokens {
  color: Record<ColorRole, string>;
  spacing: Record<'xs'|'sm'|'md'|'lg'|'xl'|'2xl', string>;   // +2xl 32px, Req 2.2
  type: Record<'sm'|'md'|'lg'|'xl'|'display', { size: string; lineHeight: string }>; // +display 32/38
  radius: Record<'sm'|'md'|'lg', string>;                    // lg -> 16px, Req 2.2
  palettes: Record<PaletteName, readonly string[]>;
  categorical: CategoricalPalette;                           // Okabe-Ito, 8 colors
  font: FontTokens;
  elevation: ElevationTokens;
  blur: string;                                              // e.g. '12px'
  motion: MotionTokens;
  basemap: { lightStyleUrl: string; nightStyleUrl: string };
  basemapOverrides: { light: BasemapOverrides; night: BasemapOverrides };
}

export type PaletteName = 'viridis'|'magma'|'blues'|'cividis'|'oranges'|'warmSand'|'greens';
// warmSand = YlOrBr-like light sand→deep terracotta (Req 14.2); greens = light→dark green (Req 14.3)
```

`applyTokens` additions (Req 2.5): writes `--cl-font-display`, `--cl-font-ui`, `--cl-elevation-card`, `--cl-elevation-raised`, `--cl-blur`, `--cl-motion-fast|base|slow`, `--cl-color-notice`, `--cl-color-noticeText`, and `--cl-categorical-0..7`. It writes **no** property for `basemap` URLs or `basemapOverrides`.

### Ornaments (`skeleton/src/ui/ornament/`)

```ts
export type OrnamentRole =
  | 'brandMark' | 'themeToggleIcon' | 'divider' | 'loader' | 'emptyState'
  | 'errorState' | 'legendSegment' | 'connectorPattern' | 'clusterMarker'
  | 'tooltipCap' | 'noDataHatch';

/** Inline SVG markup string (no <script>), plus optional map-raster hints. */
export interface OrnamentAsset {
  /** Full <svg …>…</svg> markup. currentColor fill; at most one accent via var(--cl-ornament-accent). */
  svg: string;
  /** For Map_Ornaments: intended CSS px size; rasterized at devicePixelRatio≥2. */
  mapSize?: { width: number; height: number };
}

export type OrnamentSet = Partial<Record<OrnamentRole, OrnamentAsset>>;
export interface OrnamentSets { light: OrnamentSet; night: OrnamentSet; }

export const defaultOrnaments: OrnamentSets;         // Boneyard + Bloom, generic words only (Req 24.2)
export function resolveOrnaments(theme: ShellTheme, override?: Partial<OrnamentSets>): Required<OrnamentSet>;
//   per role: app override ?? default; every role resolves to a non-empty asset (Req 24.3, 24.10)

export interface OrnamentProps { role: OrnamentRole; className?: string; title?: string; }
/** aria-hidden inline SVG; never in tab order; carries no accessible name (Req 24.4). */
export function Ornament(props: OrnamentProps): ReactElement;
```

Config gains `ornaments?: Partial<OrnamentSets>` on `AppConfig`.

Map-ornament rasterization:

```ts
export interface RasterOrnament { id: string; data: ImageData; pixelRatio: number; }
/** SVG string -> Image(dataURL) -> canvas -> ImageData at pixelRatio. Rejects on load/draw failure. */
export function rasterizeOrnament(svg: string, size: {width:number;height:number}, pixelRatio: number): Promise<ImageData>;

export interface MapOrnamentRegistrar {
  /** Registers each asset via map.addImage(id,{pixelRatio}); on failure the caller uses plain fallback. */
  ensure(map: MapLibreMap, items: readonly { id: string; svg: string; size: {width:number;height:number} }[]): Promise<void>;
  /** image ids registered for the previous theme, so a switch can remove them (Req 24.7). */
  release(map: MapLibreMap): void;
}
```

### Tooltip (`skeleton/src/ui/Tooltip.tsx` + config)

```ts
// AppConfig addition:
getItemTooltip?: (item: F) => string;   // Req 7.1, 7.6

export interface TooltipController {
  showAtPoint(text: string, screen: { x: number; y: number }): void; // pointer hover, clamp into viewport
  showAtLngLat(text: string, lngLat: LngLat): void;                   // list focus; polygon→interior point
  hide(): void;                                                       // Req 7.3
}
```

Behavior: empty/throwing callback → no tooltip (Req 7.7); at most one tooltip (Req 7.9); hoverable (Req 7.5); Esc hides until item changes (Req 7.4); represented as a `.cl-tooltip` div with `raised` elevation and `tooltipCap` ornament.

### Points icons / labels / clustering (`skeleton/src/layers/types.ts`, `registry.ts`)

```ts
export interface PointsIconOption {
  /** feature property whose value selects an image. */
  property: string;
  /** value -> inline SVG asset (registered once via map.addImage before the layer is added). */
  images: Readonly<Record<string, OrnamentAsset>>;
}
export interface PointsLabelOption { property: string; }          // empty/missing → no label, no error (Req 11.3)
export interface PointsClusterOption {
  maxZoom: number;      // 0..24 inclusive (Req 11.4/11.5)
  radiusPx: number;     // 1..200 inclusive
}
export interface LayerDef {
  // …existing…
  icon?: PointsIconOption;        // points only (Req 11.1)
  label?: PointsLabelOption;      // points only (Req 11.3)
  cluster?: PointsClusterOption;  // points only (Req 11.4)
}
```

Registry rules: unmapped/failed icon value falls back to the circle color, other features keep drawing (Req 11.2); omitting all three draws the identical circle layer as today (Req 11.9); hover/select feature-state keyed by the same integer ids for unclustered points (Req 11.8); after a theme switch re-register missing images, skip present ones without a duplicate-image error (Req 11.10). Config validation rejects out-of-range cluster settings naming layer + setting (Req 11.5).

### Map overlay (`skeleton/src/map/overlay.ts` + config)

```ts
export interface MapOverlaySpec {
  sources: Readonly<Record<string, GeoJSON.FeatureCollection>>;
  /** MapLibre layer specs; mounted below the first label layer, re-mounted on every style.load. */
  layers: readonly maplibregl.LayerSpecification[];
  /** Images (ornament SVGs) to register before the layers render. */
  images?: readonly { id: string; svg: string; size: {width:number;height:number} }[];
}
// AppConfig addition: mapOverlay?: (ctx: { theme: ShellTheme; items: ScoredItem<F>[] }) => MapOverlaySpec;
```

The overlay module contains **no** itinerary/stop/day vocabulary (Req 18.8); Detours supplies Stop_Pins and Route_Lines through it.

### Basemap overrides + label order (`skeleton/src/map/`)

```ts
/** First style layer of type 'symbol'; undefined when the style has none. */
export function firstLabelLayerId(map: MapLibreMap): string | undefined;         // Req 5.3/5.4

/** map.addLayer(spec, beforeId) with beforeId = firstLabelLayerId(map) (top of stack if none). */
export function addBelowLabels(map: MapLibreMap, spec: maplibregl.LayerSpecification): void;

/** Applies each entry with setPaintProperty; skips missing layer/property; never throws (Req 2.6/2.7, 5.1/5.2). */
export function applyBasemapOverrides(map: MapLibreMap, overrides: BasemapOverrides): void;
```

### Camera + contrast helpers

```ts
/** Padding = screen area covered by open Cards / the sheet at its height (Req 8.4). */
export interface CameraPadding { top: number; right: number; bottom: number; left: number; }
export function cameraPaddingForLayout(layout: LayoutState): CameraPadding;

/** fitBounds (polygon/line) or easeTo (point). Duration 0 when reducedMotion (Req 8.6/8.7/8.8). */
export function moveCameraToFeature(map: MapLibreMap, feature: GeoJSON.Feature,
  opts: { padding: CameraPadding; reducedMotion: boolean }): void;

/** WCAG 2.2 relative-luminance contrast ratio of two sRGB hex colors. Shared by Req 3 and pin text. */
export function contrastRatio(a: string, b: string): number;                     // Req 3, 26.2
/** Picks the text color (from candidates) with the highest contrast against bg. */
export function readableTextColor(bg: string, candidates: readonly string[]): string;
```

### Layout state + store additions (`skeleton/src/ui/store.ts`)

```ts
export type SheetHeight = 'peek' | 'half' | 'full';
export interface LayoutState { mode: 'cards' | 'sheet'; sheetHeight: SheetHeight; reducedMotion: boolean; }
// store adds: cardCollapsed: Record<string,boolean>; toggleCard(id); sheetHeight; cycleSheet(); reducedMotion
```

`reducedMotion` is seeded from `matchMedia('(prefers-reduced-motion: reduce)')` and updated on change (Req 12.5).

## Data Models

| Model | Shape | Notes |
|---|---|---|
| Merged_Tokens | `DesignTokens` | `mergeTokens(default[theme], config.theme)`; arrays replace whole (Req 2.9) |
| Resolved OrnamentSet | `Required<OrnamentSet>` | per theme; app override per role else default (Req 24.3) |
| Legend model | `Legend { title; classes: LegendClass[] }` | unchanged; Legend_Card renders classes in order, noData last (Req 9.1/9.2) |
| Day_Color | Okabe-Ito index per day (0,1,2) | Detours; drives pin fill + route color |
| Stop_Pin feature | `{ geometry: Point; properties: { day; n; color } }` | mapOverlay source |
| Route_Line feature | `{ geometry: LineString; properties: { day; color; miles } }` | vertices = stop coords in order (Req 18.5) |
| City_Summary | `{ count; medianCanopyPct; belowTargetPct; excludedCount }` | Sunblock; nulls excluded (Req 15.4/15.5) |
| Score_Receipt segment | `{ factorId; label; points; widthFraction }` | widths sum to score (Req 16.4) |

### Contrast decisions (computed, WCAG 2.2)

All pairs below meet their thresholds against both `bg` and `surface` in their Theme:

| Token | Light (bg / surface) | Night (bg / surface) | Threshold |
|---|---|---|---|
| skeleton default accent | `#8a4b14` 5.95 / 6.53 | `#e0b070` 9.09 / 8.29 | ≥4.5 |
| Sunblock accent | `#0f6c73` 5.40 / 5.92 | `#5fd0cf` 9.77 / 8.92 | ≥4.5 |
| Detours accent | `#a83506` 5.80 / 6.36 | `#ff9466` 8.29 / 7.56 | ≥4.5 |
| textMuted | 5.77 / 6.33 | 8.31 / 7.58 | ≥4.5 |
| notice text/bg | 10.03 | 10.37 | ≥4.5 |
| border (meaningful) | `#8c7a6b` 3.60 vs surface | `#8a7893` 4.44 vs surface | ≥3 |

**Resolved:** the Detours light accent was darkened from `#c2410c` (4.54 vs bg) to `#a83506` (same orange-red hue family; 5.80 vs bg, 6.36 vs surface), giving at least 5.5:1 margin. The Req 3 property test is the gate; if a token regresses the fix changes the token, not the test (Req 3.6).

**Okabe-Ito markers (Req 17.4, 26.3):** several categorical colors fall below 3:1 against `bg` (yellow `#F0E442` is 1.16 vs light bg), so every marker/pin needs an outline. Outline color is chosen per Theme to reach ≥3:1 against the basemap background, and pin **number** text color is chosen per Day_Color by `readableTextColor` to reach ≥4.5:1 (Req 26.2): dark text on light colors (yellow, sky), light text on dark (blue, vermillion).

## Correctness Properties

*A property is a characteristic that holds across all valid executions — a formal, machine-checkable statement of what the system should do.* Each property below is implementable as a fast-check test in a `*.property.test.ts`, tagged `Feature: ui-polish, Property N: …`, ≥100 runs.

### Prework summary

The requirements contain many UI/visual criteria that are examples or not testable (Card collapse animation feel, icon silhouettes, fonts loading). Those are covered by example/integration tests in the Testing Strategy. The criteria below are universally quantified over generated inputs and became properties. Redundant candidates were merged (e.g. the three per-move invariants in Req 19.7 and the one in Req 18.6 collapse into "itinerary moves preserve the stop multiset"; the 36-pair contrast checks in Req 3.1/3.2 are one property).

### Property 1: Token merge is a pure deep merge
*For all* base tokens and partial overrides, `mergeTokens(base, override)` returns a value where every override leaf equals the override, every override array replaces the base array whole, every absent/`undefined` key equals base, and neither input is mutated.
**Validates: Requirements 2.9**

### Property 2: Contrast holds for every Theme × token-set × fg × bg
*For all* combinations of {light, night} × {skeleton default, Sunblock merged, Detours merged} × {text, textMuted, accent} × {surface, bg}, `contrastRatio(fg, bg) ≥ 4.5`; and for accent as focus color against surface and bg, `≥ 3.0`; and the notice text/background pair `≥ 4.5`. A failure reports Theme, token set, both names, and the ratio.
**Validates: Requirements 3.1, 3.2, 3.5, 3.6**

### Property 3: Card contrast survives with or without backdrop-filter
*For all* Themes, the Card text contrast computed against the Card surface composited over both pure black and pure white is `≥ 4.5`, and the Card surface alpha is `≥ 0.92`.
**Validates: Requirements 3.4**

### Property 4: Data layers stay below labels, once, in registration order

> **Refined after review.** The layer-order rule (Req 5) now applies to fill layers only. Point markers, icons, clusters, the area outline, Map_Overlay layers (paths, patterns, pins) and the hover and selection highlights draw on top of every basemap layer, roads and labels included: fills below the first label; then basemap labels; then data-top (points family, area outline) in creation order; then overlay layers in spec order; then hover, then selection. The sentences below describe the original fills-below-labels rule; read them as applying to fill layers. The property test (`skeleton/src/map/layer-order.property.test.ts`) asserts the tiered rule.
*For all* styles (with and without a label layer) and registered layer sets, after mounting and any number of `style.load` re-mounts, every Data_Layer index is below the Label_Layer index, no Data_Layer id repeats, Selection_Outline layers sit above other Data_Layers, and Data_Layer relative order equals registration order. (Mocked map.)
**Validates: Requirements 5.3, 5.4, 5.5, 5.6, 18.7**

### Property 5: Basemap overrides never throw on missing targets
*For all* override maps and styles, `applyBasemapOverrides` applies every entry whose layer+property exist, skips the rest, throws nothing, and leaves the map rendering. (Mocked map.)
**Validates: Requirements 2.7, 5.1, 5.2**

### Property 6: Tooltip text equals the callback result
*For all* items with a `getItemTooltip` returning a non-empty string, the shown tooltip text equals the callback result; for an empty string or a throwing callback, no tooltip shows and hover/focus/selection are unchanged.
**Validates: Requirements 7.7, 7.8**

### Property 7: At most one feature is selected
*For all* selection sequences (map or list), after each step at most one feature has feature-state `selected`, and clearing removes it.
**Validates: Requirements 8.3**

### Property 8: Reduced-motion camera duration is zero
*For all* ranked-list selections while Reduced_Motion is active, the camera move duration is 0. (Mocked map.)
**Validates: Requirements 8.7, 8.8**

### Property 9: Layer_Chip ids equal registered layer ids in order
*For all* registered layer sets of 1–10 layers, the Layer_Chip ids equal the registered layer ids in registration order, and exactly one chip is active.
**Validates: Requirements 9.7, 9.8**

### Property 10: Stepped-bar segments equal the legend model
*For all* layers and input data, each stepped-bar segment's label, color, min, and max equal the matching `registry.legend()` class for the same input, with the noData class rendered last; the equal-interval break logic is unchanged.
**Validates: Requirements 9.1, 9.2, 9.9**

### Property 11: Clustering partitions the points exactly
*For all* point sets, every input point appears exactly once — in exactly one Cluster or as one unclustered point — so the sum of Cluster counts plus unclustered points equals the input count. (Clustering model / mocked source.)
**Validates: Requirements 11.7**

### Property 12: City_Summary below-target math
*For all* tract sets with ≥1 non-null `canopy_pct`, the below-target percentage is in [0,100] and equals 100 × (count < 25) ÷ (count non-null), the median lies within [min, max] of non-null values, and null-canopy tracts are excluded from both.
**Validates: Requirements 15.4, 15.6**

### Property 13: Score_Receipt segments sum to the score
*For all* scored tracts, the sum of stacked-bar segment points equals the tract score within 0.01, and each segment width fraction equals points ÷ score within 0.001; a zero/missing factor draws no segment.
**Validates: Requirements 16.4, 16.5**

### Property 14: Itinerary moves preserve the stop multiset
*For all* itineraries of 1–3 days and every reorder, up/down, or move-to-day operation, the set of stop ids, the total count, and the membership of untouched days are unchanged, and each stop appears in exactly one day.
**Validates: Requirements 18.6, 19.7**

### Property 15: Route_Line vertices equal stop coordinates in order
*For all* itineraries of 1–3 days, each day's Route_Line vertex sequence equals that day's stop `[lng, lat]` coordinates in itinerary order.
**Validates: Requirements 18.5**

### Property 16: Every ornament role resolves to a non-empty asset
*For all* Ornament_Roles and both Themes, the default Ornament_Set defines a non-empty `svg`, and `resolveOrnaments` returns the app override for overridden roles and the default for the rest.
**Validates: Requirements 24.3, 24.10**

### Property 17: Skeleton default ornaments use no banned words
*For all* default ornament assets (both Themes), the identifiers, filenames, and SVG content contain none of the banned app/domain words (same list as the boundary test).
**Validates: Requirements 22.1, 24.2**

### Property 18: Pin-number contrast for every Day_Color × Theme
*For all* Day_Colors (0–2) in both Themes, `contrastRatio(readableTextColor(dayColor,…), dayColor) ≥ 4.5`, and the Stop_Pin outline contrast against the basemap background is `≥ 3.0`.
**Validates: Requirements 26.2, 26.3**

### Property 19: Exactly one route pattern image per Day_Color per Theme
*For all* Themes, Detours generates exactly one route-pattern Map_Ornament per Day_Color (3), six in total, and every Route_Line references an id present in that set.
**Validates: Requirements 26.5**

### Property 20: Theme switch leaves no stale image ids referenced
*For all* theme switches, after the switch no layer references a Map_Ornament image id from the previous Theme. (Mocked map.)
**Validates: Requirements 24.7, 26.12**

### Property 21: Legend ornament preserves colors, order, labels
*For all* layers and data, the ornamented Legend_Card's segment colors, count, order, and labels equal the un-ornamented legend model; only segment shape differs.
**Validates: Requirements 24.5**

## Error Handling

| Situation | Behavior | Req |
|---|---|---|
| Basemap override names a missing layer/property | skip entry, apply rest, no throw, no error banner | 2.7, 5.2 |
| Style URL fails to load | existing style-error banner, colored from Merged_Tokens danger/surface/text | 2.8 |
| Google Fonts link blocked | system sans fallback, no layout error, no console error from Shell | 4.4 |
| Icon value unmapped or `addImage` fails | draw that feature as plain circle, keep others, no throw | 11.2 |
| Map_Ornament rasterize/register fails | affected layer uses plain style (solid line, plain circle, flat fill), features stay clickable, no user error | 24.8, 26.6 |
| Tooltip callback throws / returns '' | no tooltip for that item, behavior unchanged | 7.7 |
| Itinerary move cannot apply | itinerary unchanged, live-region announces "could not move" | 19.11 |
| City_Summary: all canopy null | show count + "no canopy data", never NaN/Infinity/0% | 15.5 |
| `recommendation_type` null | badge shows "Not enough data", card still renders | 16.2 |
| buildAutoPlan returns no stops | no Pin_Drop, show itinerary empty state | 20.7 |
| Pin_Drop interrupted by user action | end stagger at once, show full plan + pins, then apply action | 20.5 |

## Testing Strategy

- **Framework:** Vitest single run + fast-check 4 (already in the workspace; Req 23.5 forbids new deps). Property files `*.property.test.ts`, ≥100 runs, tagged `Feature: ui-polish, Property N`.
- **Property tests:** the 21 properties above. Map-touching properties (4, 5, 8, 20) use `skeleton/src/testing/fake-map.ts`. Clustering (11) tests a pure clustering model, not MapLibre's renderer.
- **Example/integration tests** for criteria that are not universal: Card collapse toggles `aria-expanded` and keeps focus (6.3); Bottom_Sheet cycles peek→half→full→peek and announces (6.6); viewport crossing 768px preserves weights/selection (6.7); Skeleton_Loader row count 3–8 and `role="status"` (10.1); keyboard move keeps focus and announces (19.4, 19.10); dnd-kit keyboard sensor move/drop/cancel (13.6); Pin_Drop 80ms stagger and interrupt (20.1, 20.5).
- **Reduced-motion:** jsdom tests assert computed animation/transition durations resolve to 0 and camera uses duration 0 (12.2, 12.3, 10.4).
- **Respect-rule scan (Req 25.8):** a test scans Sunblock tract/recommendation/demographic copy for themed words (`dead`, `haunted`, `dying`, `cursed`, `graveyard`) and asserts demographic layer legends/tooltips carry no ornament beyond the generic no-data hatch.
- **Boundary test (Req 22.1–22.3):** the existing `skeleton/src/boundary.test.ts` already enforces no app vocabulary/imports; new skeleton files must pass it. Property 17 additionally scans the default ornament SVGs.
- **Regression (Req 23):** no existing test is deleted, skipped, `.only`/`.todo`, or weakened; copy/markup assertions are updated only to the text a requirement specifies, keeping assertion count.

## Theme characters: Boneyard (night) and Bloom (light)

### A. Concept and art direction

**Boneyard (night).** A Sonoran night boneyard. The anchor image is the **saguaro skeleton** — the woody internal ribs a dead saguaro leaves behind — which ties the "bones" motif to Phoenix and to the brand pun (**Cartolage** = cartography + cartilage; the package is "the skeleton," bones joined by cartilage). Supporting motifs: moons (crescent → half → full as a progression device), cobwebs, low edge fog, lantern-light ghosts, bats, friendly haunted trees. Tone is **playful-spooky, never gory**: no blood, no gore, and deliberately **no sugar skulls or Día de los Muertos imagery** (cultural-appropriation risk), and **no skull or bone near any demographic value** (Req 25.8, steering Respect rule).

**Bloom (light).** A Sonoran spring bloom. Botanical greens and desert wildflowers: **saguaro blossom** (Arizona state flower), **palo verde** (green bark, yellow flowers), brittlebush, desert marigold, Mexican gold poppy, ocotillo tips, prickly pear. Motion/structure motifs: vines, stems, leaves, seeds sprouting.

**SVG drawing rules (both sets):**
- UI icons on a single **24×24** grid, **2px** stroke, round caps/joins.
- `currentColor` for single-color icons, plus at most **one** accent fill via `var(--cl-ornament-accent)` (derived from token accent); no other hardcoded colors.
- Map images drawn at **2× pixelRatio** (rasterized larger, registered with `{ pixelRatio: 2 }`).
- Consistent silhouette weight across a set so icons read as a family and survive grayscale (distinct silhouettes per role, Req 24/25/26).
- Each set ships a named inventory (below) so the boundary/respect tests can enumerate it.

### B. Ornament inventory

Skeleton defaults (generic words only — bone, cartilage, vertebra, moon, cobweb, fog, leaf, vine, stem, seed, flower, petal; Req 24.2):

| Element | Role | Boneyard (night) | Bloom (light) | Appears | Req | Tier |
|---|---|---|---|---|---|---|
| Brand mark | `brandMark` | vertebra-shaped map pin | sprouting-seed pin | app header | 24.1 | core |
| Theme toggle | `themeToggleIcon` | moon | sun + flower | header toggle | 24.1 | core (morph trim) |
| Card divider | `divider` | bone | vine | between card sections | 24.1 | core |
| Card header flourish | `divider` (reused) | small bone cap | leaf cap | card title row | 24.1 | trim |
| Collapse chevron | (icon) | bone chevron | leaf chevron | card collapse button | 6.3 | core |
| Legend stepped bar | `legendSegment` | vertebrae joined by cartilage discs | leaves on a stem | Legend_Card | 24.1, 24.5 | core |
| Layer_Chip active mark | (icon) | filled vertebra dot | filled leaf dot | legend chips | 9.7 | core |
| No-data hatch | `noDataHatch` | cobweb | seed dots | legend + no-data fills | 24.1 | core |
| Loader | `loader` | rattling bones | sprouting seed | loading state | 10.1, 24.1 | core (animation trim) |
| Empty state | `emptyState` | bare bone branch | empty planter | empty state (copy unchanged) | 10.6, 24.1 | core |
| Error state | `errorState` | cracked bone | wilted bloom | error state (copy unchanged) | 10.5, 24.1 | core |
| Tooltip cap | `tooltipCap` | bone cap | petal cap | tooltip pill | 7.1 | trim |
| Selection halo | (paint) | spectral glow (blurred accent line) | petal ring for points | selected feature | 8.1, 8.2 | core |
| Cluster marker | `clusterMarker` | bone pile, count centered | flower head, count centered | clustered points | 11.4, 24.1 | core |
| Area radius outline | `connectorPattern` | dashed bone-and-cartilage chain | vine | radius area outline | 24.1 | trim |
| Fog vignette | (overlay div) | outer-10% fog, `pointer-events:none` | none | night map edge | 24.12 | **trim first** |

App overrides (live in `apps/`, supplied through `ornaments`/components; app-specific words allowed there):

**Sunblock**

| Element | Night | Light | Req | Tier |
|---|---|---|---|---|
| Rec: Plant trees | friendly haunted tree | blooming palo verde | 25.1/25.2 | core |
| Rec: Rooftop solar | moonlit panel with bat | sunflower panel | 25.1/25.2 | core |
| Rec: Both | haunted tree + panel | palo verde + panel | 25.1/25.2 | core |
| Rec: Built shade | cobwebbed ramada | vine-covered ramada | 25.1/25.2 | core |
| Rec: Protect canopy | tree guarded by lantern ghost | palo verde ringed with wildflowers | 25.1/25.2 | core |
| Rec: Not enough data | ghost question mark | seed packet | 25.1/25.2 | core |
| Phase 1–3 headers | crescent/half/full moon | seed/sprout/bloom | 25.5 | core |
| Score_Receipt bar | bones joined by cartilage | stem segments with leaves | 25.6 | core (animation trim) |
| City_Summary frame | lantern frame | planter frame | 25.7 | **trim first** |
| About drawer header | small moon | small leaf | 25.x | trim |

**Detours**

| Element | Night | Light | Req | Tier |
|---|---|---|---|---|
| Food icon | cauldron | prickly-pear plate | 26.1 | core |
| Attractions icon | lantern ghost | saguaro blossom | 26.1 | core |
| Stop pins | bone tags | flowers with Day_Color petals | 26.2 | core |
| Route lines | Day_Color bone segments + cartilage disc per stop | Day_Color vine with leaves | 26.4 | core |
| Travel chips | small bone | leaf | 26.7 | core |
| Day 1–3 headers | crescent/half/full moon | morning/midday/evening blooms | 26.8 | core |
| Conflict flag | cobwebbed hourglass | wilting flower | 26.9 | core |
| Demo banner icon | crystal ball | seed packet (icon only; text unchanged) | 21.4 | trim |
| Auto-plan button icon | summoning bones | watering can (name unchanged) | 26.13 | trim |
| Pin-drop | pin rises + ≤10° rattle | pin blooms open | 26.10 | **trim first (animation)** |

Every themed icon keeps its existing visible text label beside it and is `aria-hidden="true"`, so the icon is never the sole carrier of meaning (Req 24.4, 25.3, 26.13).

### C. Technical approach

1. **DOM ornaments.** `<Ornament role=…>` renders the resolved asset's inline SVG with `aria-hidden="true"`, `focusable="false"`, outside tab order. Colors come from `currentColor` + `--cl-ornament-accent` (set from the token accent), so ornaments restyle on theme switch without JS. `resolveOrnaments(theme, config.ornaments)` merges app overrides over defaults per role.

2. **Map ornaments.** On each `style.load`: `release()` previous-theme image ids, then rasterize the current Theme's `connectorPattern`, `clusterMarker`, `noDataHatch` (and Detours' per-day route patterns + stop pins) SVG→dataURL→canvas→`ImageData` at pixelRatio 2, `await` them, then `map.addImage(id,{pixelRatio:2})` **before** mounting layers that reference them. Images are cached per Theme. On any rasterize/register failure the layer mounts its plain fallback (solid line / plain circle / flat fill) and no error surfaces (Req 24.8, 26.6).

3. **Line patterns.** MapLibre `line-pattern` cannot be tinted, so Detours pre-generates one image **per Day_Color per Theme** — 3 × 2 = **6** (Req 26.5). A solid Day_Color line is drawn beneath the pattern both for contrast and as the fallback. Cartilage discs at stops are a separate circle layer in the overlay.

4. **Pin numbers.** Text color per Day_Color chosen by `readableTextColor(dayColor, [tokens.text, tokens.surface])` to reach ≥4.5:1 (dark text on Okabe-Ito yellow/sky; Req 26.2). Pin outline color per Theme reaches ≥3:1 against the basemap background (Req 26.3).

5. **Motion.** Requirements conflict: Req 12.1 restricts CSS durations to the 150/250/600ms tokens, while Req 24.13/26.10 give upper **bounds** (500ms toggle morph, 1000ms pattern growth, 400ms per pin). Resolution: map per-pin animation and toggle morph to `base` (250ms), pattern growth and Score_Receipt assembly/grow to `slow` (600ms) — all within their bounds and all token-valued. The 80ms Pin_Drop stagger is a **delay between reveals**, not a transition duration, so it is exempt from Req 12.1. The night rattle is a CSS keyframe rotating ≤10°. Under Reduced_Motion every ornament shows its end state with zero duration (Req 24.9, 25.11, 26.11).

6. **Respect-rule enforcement.** A Sunblock test scans tract/recommendation/demographic copy for themed words and asserts no skull/bone ornament sits inside or next to income or %-people-of-color values; demographic layers use only the generic no-data hatch (Req 25.8).

7. **Performance.** SVGs are small; each Theme rasterizes once and caches; no per-frame JS. The fog vignette is a CSS radial/edge gradient on a `pointer-events:none` overlay div confined to the outer 10% of each edge (Req 24.12), not a map layer.

### D. Ornament correctness properties

Covered above as Properties 16 (non-empty assets + override merge), 17 (no banned words in defaults), 18 (pin-number ≥4.5:1 and outline ≥3:1 per Day_Color × Theme), 19 (exactly one route pattern per Day_Color per Theme), 20 (no stale image ids after switch), and 21 (legend ornament preserves colors/order/labels). Reduced-motion → zero durations is Property 8 (camera) plus the reduced-motion example tests. `aria-hidden` and tab-order exclusion are asserted in the Ornament component example test.

## Skeleton change list

Final report checks this table against `git diff --stat -- skeleton/` (Req 22.6). "New" = added file.

| File | Change |
|---|---|
| `skeleton/src/ui/tokens.ts` | Add font, elevation, blur, motion, categorical, notice roles, 2xl/display/lg additions, `basemapOverrides`, `warmSand`/`greens` palettes; extend `applyTokens` |
| `skeleton/src/ui/ornament/types.ts` | New: `OrnamentRole`, `OrnamentAsset`, `OrnamentSet(s)` |
| `skeleton/src/ui/ornament/defaults.ts` | New: Boneyard + Bloom default SVG sets (generic words) |
| `skeleton/src/ui/ornament/Ornament.tsx` | New: aria-hidden inline-SVG component + `resolveOrnaments` |
| `skeleton/src/ui/ornament/raster.ts` | New: `rasterizeOrnament`, `MapOrnamentRegistrar` |
| `skeleton/src/ui/Card.tsx` | New: collapsible floating Card (aria-expanded) |
| `skeleton/src/ui/BottomSheet.tsx` | New: peek/half/full sheet, CSS-only |
| `skeleton/src/ui/LegendCard.tsx` | New: stepped bar + Layer_Chips |
| `skeleton/src/ui/SkeletonLoader.tsx` | New: shimmer loader |
| `skeleton/src/ui/Tooltip.tsx` | New: tooltip controller + pill |
| `skeleton/src/ui/AppShell.tsx` | Full-bleed layout, Card/Sheet switch, loader, legend, tooltip, camera move, reduced-motion wiring |
| `skeleton/src/ui/SidePanel.tsx` | Move panels into Cards; Layer_Chips replace rendered LayerPicker |
| `skeleton/src/ui/store.ts` | Add layout, card-collapsed, sheetHeight, reducedMotion |
| `skeleton/src/ui/shell.css` | Cards, sheet, loader, tooltip, focus rings, tabular-nums, fonts |
| `skeleton/src/ui/contrast.ts` | New: `contrastRatio`, `readableTextColor` |
| `skeleton/src/ui/index.ts` | Export all new UI/ornament/contrast symbols |
| `skeleton/src/map/MapShell.tsx` | Apply basemap overrides + map ornaments on style.load; token-colored error banner; mapOverlay + fog hooks |
| `skeleton/src/map/label-order.ts` | New: `firstLabelLayerId`, `addBelowLabels` |
| `skeleton/src/map/basemap-overrides.ts` | New: `applyBasemapOverrides` |
| `skeleton/src/map/overlay.ts` | New: `MapOverlaySpec` mount/re-mount below labels |
| `skeleton/src/map/camera.ts` | New: `cameraPaddingForLayout`, `moveCameraToFeature` |
| `skeleton/src/map/index.ts` | Export new map symbols |
| `skeleton/src/layers/registry.ts` | Points icons/labels/clustering; below-label insertion; keep circle fallback |
| `skeleton/src/layers/selection.ts` | Halo line + point ring via feature-state |
| `skeleton/src/layers/types.ts` | Add `icon`/`label`/`cluster` to `LayerDef` |
| `skeleton/src/config/types.ts` | Add `getItemTooltip`, `mapOverlay`, `ornaments` |
| `skeleton/src/config/define-app.ts` | Validate cluster ranges; naming errors |
| `skeleton/src/index.ts` | (via sub-indexes) export new options |
| `skeleton/src/*.property.test.ts` (new) | Properties 1–5, 8–11, 16, 17, 20, 21 that live in skeleton |

## Open items

- **`data/SOURCES.md` 25% canopy target (Req 15.3):** the Tree and Shade Master Plan row is flagged license/URL **unverified**. The user must verify the URL and terms before Sunblock code uses the constant; this design does not resolve it.
- **Clustering tests (Req 11.7):** verified against a pure clustering model / mocked source, not MapLibre's live renderer.
- **Canopy target gate:** no code uses the 25% value until the user verifies the URL and terms. The City_Summary omits the below-target share when no target is configured.
