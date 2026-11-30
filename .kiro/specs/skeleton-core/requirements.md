# Requirements Document

## Introduction

Cartolage (`@cartolage/skeleton`, folder `skeleton/`) is a typed TypeScript and React template for apps that pick an area, score the features in it, and let people act on the ranking. This spec covers the skeleton only: map shell, area utilities, adapter contract, layer registry, scoring engine, collection, UI shell, `defineApp()`, and design tokens. It also covers one minimal smoke screen in `apps/sunblock` that proves an app can render the map shell by importing only from `@cartolage/skeleton`.

The skeleton contains no app-specific logic or vocabulary. Coordinates are `[lng, lat]`. Every distance or radius carries an explicit unit.

Six property-based tests (fast-check) are required tasks and are marked below as "Required property". All other tests are optional. Criteria marked "design goal" or "manual check" get no automated test task.

| Required property | Requirement |
|---|---|
| RP1 Radius filter correctness | Requirement 1 |
| RP2 Scores always in [0, 100] | Requirement 5 |
| RP3 Contributions sum to the score | Requirement 5 |
| RP4 Monotonicity of a higher-is-better factor | Requirement 5 |
| RP5 Collection reorder and move preserve the item set | Requirement 6 |
| RP6 Registry result and data mode | Requirement 2 |

## Glossary

- **Skeleton**: The `@cartolage/skeleton` package in `skeleton/`, exporting its public API only through `skeleton/src/index.ts`.
- **App**: A package in `apps/*` that depends on the Skeleton through `workspace:*`.
- **LngLat**: A coordinate tuple `[lng, lat]` in GeoJSON order.
- **Area_Utils**: The Skeleton module in `area/` providing bbox, radius, haversine, and unit conversion functions.
- **AreaQuery**: A discriminated union describing an area as a bbox, a radius (center, value, unit), a polygon, or admin units.
- **Haversine_Distance**: The great-circle distance between two LngLat values, computed with the haversine formula or Turf `distance`.
- **Adapter**: An object implementing the `DataAdapter` contract that produces a GeoJSON FeatureCollection for an AreaQuery.
- **Adapter_Registry**: The Skeleton module that registers Adapters and runs them with validation and fallback.
- **Validator**: The Skeleton function that checks an Adapter result for GeoJSON structure and coordinate validity.
- **Data_Mode**: A value of `"live"` or `"demo"` describing the kind of data in use. `"live"` means real data, whether fetched at runtime or saved ahead of time as a static fixture. `"demo"` means synthetic or placeholder data. Each Adapter and Fallback_Source declares its Data_Mode.
- **Fallback_Source**: A static GeoJSON fixture or secondary Adapter used when a live Adapter fails.
- **Map_Shell**: The Skeleton React component wrapping MapLibre GL JS.
- **Basemap**: The OpenFreeMap vector tile style displayed by the Map_Shell.
- **Layer_Registry**: The Skeleton module that stores layer definitions and mounts them on the Map_Shell.
- **LayerDef**: A layer definition with an id, source, type (`choropleth` or `points`), styled property, palette, and legend settings.
- **Legend**: The generated key describing the value-to-color mapping of a layer.
- **Scoring_Engine**: The Skeleton module that computes weighted, normalized, explainable scores.
- **ScoringFactor**: A definition of one scored input with value extractor, direction, normalization method (`minmax` or `none`), and default weight.
- **Contribution**: A per-factor record of raw value, normalized value, weight, and points for one scored item.
- **Score**: A number in [0, 100] computed by the Scoring_Engine for one item.
- **Collection**: An ordered set of items arranged in named buckets.
- **Collection_Module**: The Skeleton module that mutates and exports a Collection.
- **UI_Shell**: The Skeleton React layout containing the Map_Shell, side panel, ranked list, weight sliders, why-ranked panel, and data-mode banner.
- **Why_Panel**: The UI_Shell component that shows the Contributions for the selected item.
- **Data_Mode_Banner**: The UI_Shell component that displays the current Data_Mode.
- **App_Config**: The configuration object accepted by `defineApp()`.
- **Config_Validator**: The Skeleton function that checks an App_Config for required fields and consistency.
- **Design_Tokens**: The Skeleton set of named color, spacing, type, and radius values, with a light theme and a dark "night map" theme.
- **Smoke_Screen**: The minimal Sunblock screen that renders the Map_Shell centered on Phoenix.
- **Phoenix_Center**: The LngLat `[-112.0740, 33.4484]`.

## Requirements

### Requirement 1: Area utilities

**User Story:** As an app developer, I want area queries with explicit units and correct distance math, so that radius and bbox filtering returns the right features.

#### Acceptance Criteria

1. THE Area_Utils SHALL define an AreaQuery type with the kinds `bbox`, `radius`, `polygon`, and `adminUnits`.
2. THE Area_Utils SHALL require every `radius` AreaQuery to carry a center LngLat, a radius value, and a unit of `mi` or `km`.
3. THE Area_Utils SHALL compute Haversine_Distance between two LngLat values in a caller-specified unit of `mi` or `km`.
4. WHEN a radius AreaQuery and a set of point features are supplied, THE Area_Utils SHALL return exactly the features whose Haversine_Distance from the center is less than or equal to the radius, within a tolerance of 1e-6 in the radius unit (Required property RP1: for all centers, positive radii, units, and point sets, every returned point is within the radius and every excluded point is beyond it).
5. WHEN a bbox AreaQuery and a set of point features are supplied, THE Area_Utils SHALL return exactly the features whose coordinates lie inside the bbox, inclusive of its edges.
6. FOR ALL distances in miles, converting to kilometers and back to miles SHALL return the original value within a relative error of 1e-9.
7. IF a LngLat has a lng outside [-180, 180] or a lat outside [-90, 90], THEN THE Area_Utils SHALL throw a typed error naming the invalid component.
8. WHEN an input lies on the antimeridian or at a pole, THE Area_Utils SHALL return a finite result without throwing. (No dedicated test task.)

### Requirement 2: Adapter contract, validation, data mode, and fallback

**User Story:** As an app developer, I want one adapter contract for static fixtures and async live sources with automatic fallback, so that an app always has data and the UI can say which kind it is showing.

#### Acceptance Criteria

1. THE Skeleton SHALL define a `DataAdapter` contract with an id, label, attribution string, an async `fetch(area, options)` returning a GeoJSON FeatureCollection, an optional `fixture()` returning a FeatureCollection, and an optional `dataMode` of `"live"` or `"demo"` that defaults to `"demo"`.
2. THE Skeleton SHALL define an optional fallback on the `DataAdapter` contract that names a Fallback_Source, and each Fallback_Source SHALL declare a Data_Mode that defaults to `"demo"`.
3. WHEN an Adapter result is received, THE Validator SHALL confirm that the result is a FeatureCollection, that every coordinate is a LngLat within valid ranges, and that every feature has a geometry.
4. IF the Validator rejects an Adapter result, THEN THE Adapter_Registry SHALL raise a typed error that names the Adapter id and the first failing feature index.
5. WHEN a live Adapter resolves with a valid result, THE Adapter_Registry SHALL return the result with Data_Mode `"live"` (Required property RP6).
6. IF a live Adapter rejects, times out, or returns a result rejected by the Validator, THEN THE Adapter_Registry SHALL load the Adapter's Fallback_Source, validate it, and return it with the Fallback_Source's declared Data_Mode (Required property RP6).
7. WHEN an Adapter provides only a static fixture, THE Adapter_Registry SHALL return the validated fixture with the Data_Mode the Adapter declares (`"live"` for real data saved ahead of time, `"demo"` by default) (Required property RP6).
8. IF both the live Adapter and the Fallback_Source fail, THEN THE Adapter_Registry SHALL return a typed error containing both failure reasons (Required property RP6).
9. THE Adapter_Registry SHALL expose the attribution strings of all registered Adapters.
10. WHEN the caller aborts the supplied AbortSignal, THE Adapter_Registry SHALL cancel the pending Adapter call and return without falling back (Required property RP6).
11. THE Skeleton SHALL provide an Adapter contract test kit in `skeleton/src/testing/` that checks any Adapter against the Validator.

### Requirement 3: Map shell

**User Story:** As a user, I want a base map with correct attribution, so that I can see data in geographic context and know where the map data comes from.

#### Acceptance Criteria

1. THE Map_Shell SHALL render a MapLibre GL JS map using the OpenFreeMap vector style as the Basemap without an API key.
2. THE Map_Shell SHALL display attribution for OpenFreeMap, OpenMapTiles, and OpenStreetMap at all times.
3. THE Map_Shell SHALL accept an initial center as a LngLat and an initial zoom level.
4. THE Map_Shell SHALL display the attribution strings of all registered Adapters alongside the Basemap attribution.
5. WHEN the user clicks a rendered feature, THE Map_Shell SHALL emit a selection event containing the feature id.
6. WHEN the pointer moves over a rendered feature, THE Map_Shell SHALL emit a hover event containing the feature id.
7. WHERE the dark "night map" theme is active, THE Map_Shell SHALL display a dark Basemap style.
8. IF the Basemap style fails to load, THEN THE Map_Shell SHALL display an error message and keep the surrounding UI_Shell operable.

### Requirement 4: Layer registry and legends

**User Story:** As an app developer, I want to declare choropleth and point layers with legends, so that the same data is readable on the map and in a key.

#### Acceptance Criteria

1. THE Layer_Registry SHALL accept LayerDef entries of type `choropleth` and `points`.
2. IF a LayerDef has a duplicate id, THEN THE Layer_Registry SHALL reject the registration with a typed error naming the id.
3. WHEN a layer is mounted, THE Layer_Registry SHALL add a MapLibre source and layer styled by the LayerDef property and palette.
4. WHEN a layer is toggled, THE Layer_Registry SHALL show or hide the layer on the Map_Shell.
5. THE Layer_Registry SHALL generate a Legend for each choropleth layer containing a title, class breaks, and one color per class.
6. THE Layer_Registry SHALL source all layer colors from Design_Tokens palettes.
7. WHEN a choropleth property value is missing on a feature, THE Layer_Registry SHALL render that feature in a distinct "no data" color and include the "no data" class in the Legend.
8. THE Legend SHALL label each class with text, so that no class is distinguished by color alone.

### Requirement 5: Explainable scoring engine

**User Story:** As an analyst or traveler, I want adjustable, explainable scores, so that I can see why each item ranks where it does and change the priorities.

#### Acceptance Criteria

1. THE Scoring_Engine SHALL accept a model of ScoringFactors, each with a value extractor, a direction of `higher-is-better` or `lower-is-better`, a normalization of `minmax` or `none`, and a default weight greater than or equal to 0.
2. WHEN items and weights are supplied, THE Scoring_Engine SHALL return for each item a Score, a rank, and one Contribution per factor.
3. FOR ALL item sets and non-negative weights with a sum greater than 0, THE Scoring_Engine SHALL produce a Score in [0, 100] for every item (Required property RP2).
4. FOR ALL scored items, the sum of Contribution points SHALL equal the item's Score within 0.01 (Required property RP3).
5. FOR ALL item sets, WHEN the raw value of a `higher-is-better` factor increases for one item and all other inputs stay unchanged, THE Scoring_Engine SHALL return a Score for that item that is greater than or equal to its previous Score (Required property RP4).
6. WHEN every item has the same raw value for a factor, THE Scoring_Engine SHALL assign that factor a normalized value of 0.5 for every item.
7. WHEN a factor value is missing for an item, THE Scoring_Engine SHALL apply the `exclude-factor` missing-data policy (score the item on its remaining factors, re-normalizing their weights) and mark the Contribution as `missing`.
8. IF all supplied weights equal 0, THEN THE Scoring_Engine SHALL return a typed error.
9. THE Scoring_Engine SHALL produce the same ranking when all weights are multiplied by the same positive constant.
10. WHEN two items have equal Scores, THE Scoring_Engine SHALL order them by ascending item id.
11. Design goal (no automated test): re-ranking 5,000 items after a weight change completes within about 100 ms on the development machine.

### Requirement 6: Collection

**User Story:** As a user, I want to curate an ordered, bucketed collection and export it, so that I can act on the ranking.

#### Acceptance Criteria

1. THE Collection_Module SHALL represent a Collection as an ordered list of buckets, each with an id, a label, and an ordered list of item ids, plus a map from item id to item.
2. WHEN an item is added to a bucket, THE Collection_Module SHALL append the item id to that bucket.
3. IF an item id already exists in the Collection, THEN THE Collection_Module SHALL reject the addition and leave the Collection unchanged.
4. WHEN an item is removed, THE Collection_Module SHALL remove its id from its bucket and from the item map.
5. WHEN an item is reordered within a bucket or moved to another bucket at a given index, THE Collection_Module SHALL place the item at that index.
6. FOR ALL sequences of add, reorder, and move operations, THE Collection_Module SHALL keep the multiset of item ids equal to the ids added minus the ids removed, with no loss and no duplication (Required property RP5).
7. IF a reorder or move targets an unknown item id, bucket id, or an out-of-range index, THEN THE Collection_Module SHALL return a typed error and leave the Collection unchanged.
8. WHEN the user exports a Collection as JSON, THE Collection_Module SHALL include buckets in order, items in order, and the attribution strings of all Adapters used.
9. WHEN the user exports a Collection as CSV, THE Collection_Module SHALL write one row per item with its bucket label and position, escape fields per RFC 4180, and append the attribution strings as a trailing comment row.

### Requirement 7: UI shell

**User Story:** As a user, I want a map with a side panel containing a ranked list, weight controls, and a score explanation, so that I can explore, re-weight, and understand rankings in one screen.

#### Acceptance Criteria

1. THE UI_Shell SHALL render the Map_Shell and a side panel side by side.
2. THE UI_Shell SHALL render a ranked list of scored items in rank order, showing each item's rank, label, and Score.
3. WHEN the user selects an item in the ranked list or on the map, THE UI_Shell SHALL highlight the item in both places and show its Why_Panel.
4. THE Why_Panel SHALL show for each factor the raw value, normalized value, weight, and points, and SHALL show the Score as the sum of the points.
5. THE UI_Shell SHALL render one weight slider per ScoringFactor, initialized to the factor's default weight.
6. WHEN the user moves a weight slider, THE UI_Shell SHALL re-rank the list and update the displayed Scores.
7. WHEN the user activates the "Reset to defaults" control, THE UI_Shell SHALL restore all weights to their default values.
8. THE Data_Mode_Banner SHALL display the current Data_Mode and, WHILE Data_Mode is `"demo"`, SHALL display the banner text supplied by the App_Config.
9. WHILE data is loading, THE UI_Shell SHALL display a loading state.
10. IF the data request returns an error, THEN THE UI_Shell SHALL display an error state with a retry control.
11. WHILE the ranked list contains no items, THE UI_Shell SHALL display an empty state.
12. THE UI_Shell SHALL make every interactive control operable by keyboard alone, including list selection, sliders, and reset.
13. THE UI_Shell SHALL provide every action available on the map through the ranked list.
14. IF the user sets all weights to 0, THEN THE UI_Shell SHALL show a message asking the user to set at least one weight above 0 and keep the previous ranking visible.

### Requirement 8: App definition and config validation

**User Story:** As an app developer, I want to declare an app as one validated config object, so that a new app is mostly configuration.

#### Acceptance Criteria

1. THE Skeleton SHALL export a `defineApp()` function that accepts an App_Config and returns it typed and unchanged when valid.
2. THE App_Config SHALL contain an id, a title, an initial AreaQuery, an initial map center as a LngLat, an Adapter list, a LayerDef list, a scoring model, collection bucket labels, a demo-mode banner text, and an optional theme override.
3. THE App_Config SHALL accept optional named panel slots that render app-supplied React components inside the UI_Shell.
4. IF an App_Config omits a required field, THEN THE Config_Validator SHALL throw a typed error listing every missing field.
5. IF a LayerDef references a source id that matches no Adapter id, THEN THE Config_Validator SHALL throw a typed error naming the layer and the source.
6. IF the initial map center is not a valid LngLat, THEN THE Config_Validator SHALL throw a typed error.
7. THE Skeleton SHALL export all public types and functions through `skeleton/src/index.ts`.
8. THE Skeleton SHALL contain no imports from `apps/` and no app-specific names for domain concepts such as tracts, canopy, restaurants, itineraries, or a named data provider.

### Requirement 9: Design tokens and night-map theme

**User Story:** As a user, I want consistent, readable styling with a dark option, so that the apps are legible in different conditions and share one visual system.

#### Acceptance Criteria

1. THE Design_Tokens SHALL define named values for color roles, spacing, type scale, and radii.
2. THE Design_Tokens SHALL provide a light theme and a dark "night map" theme.
3. THE Design_Tokens SHALL provide at least one sequential palette that stays distinguishable under protanopia, deuteranopia, and tritanopia. (Manual check during the polish phase; no automated test.)
4. THE Design_Tokens SHALL give every text and background pair used by the UI_Shell a contrast ratio of at least 4.5:1 in both themes. (Manual check during the polish phase; no automated test.)
5. WHEN an App supplies a theme override, THE UI_Shell SHALL merge the override over the default tokens and apply the merged tokens.
6. WHEN the user toggles the night-map option, THE UI_Shell SHALL switch the UI_Shell tokens and the Basemap style together.
7. WHILE the operating system reports `prefers-reduced-motion: reduce`, THE UI_Shell SHALL disable non-essential animation.

### Requirement 10: Sunblock smoke screen and workspace integration

**User Story:** As a maintainer, I want one minimal app screen consuming the skeleton, so that I can confirm the package boundary and map shell work end to end.

#### Acceptance Criteria

1. THE Smoke_Screen SHALL render the Map_Shell centered on Phoenix_Center, supplied as the LngLat `[-112.0740, 33.4484]`.
2. THE Smoke_Screen SHALL import Skeleton code only from `@cartolage/skeleton`.
3. THE Smoke_Screen SHALL display the Basemap attribution required by Requirement 3.
4. THE Smoke_Screen SHALL contain no scoring, data, layers, or recommendation features.
5. THE Skeleton package SHALL be consumable from `apps/sunblock` through the `workspace:*` dependency.
6. WHEN `pnpm typecheck` runs from the repository root, THE Skeleton and the Sunblock app SHALL compile with TypeScript `strict: true` and no `any` in Skeleton public types.
7. WHEN `pnpm test` runs from the repository root, THE Skeleton SHALL run all five Required properties (RP1 to RP5) as part of a single run with no watch mode.
8. THE Skeleton SHALL keep shared fast-check generators for LngLat, radius queries, feature sets, scoring inputs, and collection operations in `skeleton/src/testing/`.
