# Requirements Document

## Introduction

Sunblock (`apps/sunblock`) is the first real app built on `@cartolage/skeleton`. It ranks Phoenix tract areas (the City of Phoenix's tract polygons) for tree-planting and rooftop-solar investment, using the Skeleton's map shell, adapter contract, layer registry, explainable scoring engine, collection, and UI shell. This spec replaces the current Vite smoke-screen content in `apps/sunblock` with the Sunblock app, and adds the offline data-build script that produces its fixture data.

This spec covers: the data-build script `data/pipelines/sunblock/build.mjs` (run only by a human, never by an agent or an automated test against live endpoints); the Sunblock data adapter; five choropleth layers with legends, where the priority-score layer re-colors live when the user changes weights; a four-factor priority scoring model; a Sunblock-specific recommendation engine; a "why this tract" recommendation panel; a shortlist built on the Skeleton's collection abstraction with CSV export; an "About the data" drawer; and `defineApp()` wiring for `apps/sunblock`.

`.kiro/steering/sprint-scope.md` overrides every other steering document and `docs/kickoff/PROJECT_CONTEXT.md` wherever they differ. Features not named in the sprint scope — a heat layer, scenario mode, `.ics` export, user accounts, geocoding, a third factor such as poverty — are out of scope for this spec.

The four Shade Study layers are treated as tract-level aggregates (one polygon or record per tract area), not as individual parcels. The Tract polygons come from layer 1. No field is shared across the four layers, so layers 2, 4, and 5 are joined to the layer 1 polygons by one representative point per Tract: the Build_Script computes that point on the Tract polygon and takes the value from the feature of each of layers 2, 4, and 5 whose polygon contains it. A Tract with no containing feature, or with a null or non-numeric source value, carries `null` for that field (never `NaN` and never a substituted 0); the app shows `null` as "No data", excludes it from scoring, and gives a Tract with missing canopy or solar data the recommendation "Not enough data". Layer 2 is a percentage (the single-family-residential share), and the solar figure is a relative 0-100 index, not an energy estimate; the single PVWatts call supplies only a citywide `kWh_per_kW` figure for context. Every field name the Build_Script expects is declared in one `FIELD_MAP` constant at the top of `build.mjs`, holding the real Shade Study field names, so a human operator can correct a field name in one place when the city changes a layer.

Sunblock-specific logic (the recommendation engine, the Sunblock adapter, and every Sunblock panel) lives in `apps/sunblock/src/`. The permitted changes to the Skeleton (`skeleton/`) are exactly these six, all with generic names only (no tract-, canopy-, solar-, income-, or recommendation-specific name):

1. The Runtime_Value_Layer in `skeleton/src/layers/`: a layer whose per-feature value comes from a runtime value map keyed by feature id and can be replaced without removing or re-adding the map source (Requirement 13).
2. The pure function `scoreToLegendClass(score, breaks)` in `skeleton/src/layers/`, which the layer's paint logic and the legend both use to choose a class.
3. The generic throttled score-map push hook in AppShell (the Throttled_Push_Hook), usable for any runtime-value layer.
4. Two added generic sequential palettes, `cividis` and `oranges`, in `skeleton/src/ui/tokens.ts`, needed because Requirement 6.3 asks for five distinct palettes and the Skeleton defines three.
5. The optional `getItemLabel` item-label function on `AppConfig`, defaulting to `getItemId`, used by the ranked list and Why panel to show a human-readable item label (Requirement 5.10).
6. The generic Layer_Picker and the Active_Layer shell-store field, with the pure helpers `initialActiveLayerId`, `resolveActiveLayerId`, and `applyActiveLayer` (Requirement 14).

Each of these SHALL be exported through `skeleton/src/index.ts` where applicable, SHALL be covered by Skeleton tests, and SHALL be listed in the final implementation report together with the output of `git diff --stat -- skeleton/`. Any further Skeleton change requires a design justification (a true gap in the Skeleton's generic extension points, such as a config option, slot, or callback) and an entry in the final implementation report.

Each Tract carries a Feature_Id, an integer GeoJSON `Feature.id` assigned by the Build_Script, and keeps its layer 1 `OBJECTID` as the property `tract_id` (stored as a string). The Feature_Id is the single id used for ranking, Score_Map keys, map selection, and feature-state; `tract_id` is used for display.

Four property-based tests (fast-check), using small invented tract samples and never the real or live data, are required tasks and are marked below as "Required property." In this spec, the automated tests attached to criteria 13.2, 13.5, 13.6, and 13.7 are optional; the behaviors those criteria state remain required. All four Required properties remain required.

| Required property | Requirement |
|---|---|
| RP-SB1 Solar opportunity stays between 0 and 100 inclusive for non-null inputs, and is null when either input is null | Requirement 3 |
| RP-SB2 Solar opportunity never increases when canopy increases (non-null inputs), and is null when either input is null | Requirement 3 |
| RP-SB3 Every complete tract gets exactly one of the five recommendation types | Requirement 8 |
| RP-SB4 For any score and the fixed Priority_Legend_Breaks, the class used for painting equals the class used by the legend (both from `scoreToLegendClass`, no map rendering) | Requirement 13 |

## Glossary

- **Tract**: A City of Phoenix tract polygon (an area, without a Census tract number), represented as one GeoJSON polygon feature from layer 1 with a unique `tract_id` and a unique integer Feature_Id.
- **Feature_Id**: The positive integer GeoJSON `Feature.id` the Build_Script assigns to every Tract, sequential from 1 in ascending numeric order of `tract_id`. It is the id used for ranking, Score_Map keys (as `String(Feature_Id)`), map selection, and feature-state.
- **tract_id**: The layer 1 `OBJECTID` of the Tract, stored as a string (for example "17") in a feature property and used for display labels (for example "Tract area 17"). No Census tract number exists in the data.
- **Shade_Study_Layer**: One of layers 1 (tree canopy), 2 (single-family-residential, "SFR," share as a percentage, interpreted from the field `NEW_SFABVE`, delivered as tract-level aggregates and not as individual parcels), 4 (% people of color, field `QMINORITY`), or 5 (per-capita income, field `PERCAP`) of the City of Phoenix Shade Study ArcGIS MapServer at `https://maps.phoenix.gov/pub/rest/services/Public/Shade_Study_Data_CMO_OHR/MapServer`. Layer 1 supplies the Tract polygons and the canopy field `TREE_PCT_N`.
- **sfr_share_pct**: A Tract's single-family-residential share, a percentage in [0, 100], read from the layer 2 field `NEW_SFABVE`.
- **FIELD_MAP**: The single constant at the top of `build.mjs` that holds every field name the Build_Script expects from each Shade_Study_Layer (canopyPct = `TREE_PCT_N` on layer 1, sfrSharePct = `NEW_SFABVE` on layer 2, bipocPct = `QMINORITY` on layer 4, incomePerCapita = `PERCAP` on layer 5, and tractId = `null` for every layer because no shared id field exists).
- **Build_Script**: The Node script `data/pipelines/sunblock/build.mjs`, run by a human operator from the command line.
- **PVWatts_Call**: The single NREL PVWatts v8 API request the Build_Script makes for Phoenix.
- **Canopy_Fraction**: A Tract's tree canopy percentage divided by 100.
- **Solar_Opportunity**: A relative index in [0, 100] of a Tract's rooftop-solar opportunity, computed by the formula in Requirement 3. It is not an energy estimate.
- **kWh_per_kW**: The annual AC output per kW of rooftop panels returned by the PVWatts_Call, stored in the Manifest and shown in the About_Drawer as citywide context only. It is not part of the Solar_Opportunity index.
- **Tract_Point**: The single point the Build_Script computes for a Tract by applying `@turf/point-on-feature` to the Tract polygon. It lies on the Tract polygon's surface and is the only point used to join layers 2, 4, and 5 to that Tract.
- **joinObjectIdAgreement**: The Manifest record, per layer (2, 4, and 5), of the count of Tracts whose matched feature's `OBJECTID` equals the Tract's own layer 1 `OBJECTID` (a sanity check, Requirement 2.5).
- **missingCounts**: The Manifest record, per Tract field (`canopy_pct`, `income_per_capita`, `bipoc_pct`, `sfr_share_pct`, `solar_opportunity`), of the count of Tracts whose value is `null` (Requirement 2.7).
- **Complete_Tract**: A Tract whose `canopy_pct` and `solar_opportunity` are both non-null (`solar_opportunity` is non-null only when `canopy_pct` and `sfr_share_pct` are both non-null).
- **Not_Enough_Data**: The recommendation value "Not enough data" that the Recommendation_Engine assigns to a Tract that is not a Complete_Tract.
- **Target_Canopy_Percentage**: The constant 25, declared and documented in the Build_Script as the citywide canopy-percentage goal taken from Phoenix's Tree and Shade Master Plan, used to compute Canopy_Gap. It is an assumed target, not a per-tract measurement.
- **Canopy_Gap**: `max(0, Target_Canopy_Percentage − tract canopy percentage)`.
- **Tracts_File**: `apps/sunblock/public/data/tracts.geojson`, written by the Build_Script.
- **Manifest**: `apps/sunblock/public/data/manifest.json`, written by the Build_Script.
- **Sunblock_Adapter**: The `DataAdapter` implementation in `apps/sunblock/src/adapters/` that loads the Tracts_File as a fixture.
- **Priority_Score**: The Score the Skeleton's Scoring_Engine computes for one Tract from the four ScoringFactors in Requirement 7, using the current Weight_Vector.
- **Weight_Vector**: The set of four ScoringFactor weights currently set by the user through the Skeleton's weight sliders, or the default weights after a reset.
- **Runtime_Value_Map**: A map from feature id to a numeric value, supplied to the Skeleton's Layer_Registry at runtime (after the layer is mounted) and replaceable at any time. This is generic Skeleton behavior and carries no Sunblock-specific meaning.
- **Runtime_Value_Layer**: The generic Skeleton extension point in `skeleton/src/layers/`, a `LayerDef` variant whose per-feature value is read from a Runtime_Value_Map keyed by feature id instead of from a fixed feature property, and whose colors are updated by MapLibre feature-state or a data-driven expression without removing or re-adding the map source or layer.
- **scoreToLegendClass**: A pure function `scoreToLegendClass(score, breaks)` in `skeleton/src/layers/`, exported through `skeleton/src/index.ts`, with a generic name and no Sunblock-specific behavior. It returns the legend class for a score: the lowest class for a finite score below the first break, the highest class for a finite score above the last break, the matching class otherwise, and the "No data" class for a non-finite score. Both the Runtime_Value_Layer's paint logic and the legend rendering call it.
- **Throttled_Push_Hook**: The generic hook in the Skeleton's AppShell that pushes a Runtime_Value_Map to a mounted Runtime_Value_Layer, throttled as stated in Requirement 13.6 and 13.7. It carries no Sunblock-specific meaning.
- **Score_Map**: The Runtime_Value_Map Sunblock supplies to the Live_Priority_Layer, holding the current-Weight_Vector Priority_Score of every scored Tract keyed by `String(Feature_Id)`.
- **Live_Priority_Layer**: The Sunblock priority-score `LayerDef`, built on the Runtime_Value_Layer and fed by the Score_Map.
- **Map_Update**: One application of a Runtime_Value_Map to the mounted map, changing the colors of the Live_Priority_Layer.
- **Raw_Data_Layers**: The four Sunblock choropleth `LayerDef`s that style by a fixed Tract feature property: tree canopy percentage, per-capita income, % people of color, and solar opportunity.
- **UI_Shell**: The Skeleton's `AppShell` and `SidePanel` components (map plus side panel) that render a validated `AppConfig`.
- **Layer_Picker**: The generic Skeleton control in the UI_Shell side panel that lists every registered `LayerDef` by its `legend.title` and lets the user choose the Active_Layer (Requirement 14).
- **Active_Layer**: The one registered layer the UI_Shell shows at MapLibre layout visibility `visible`; every other registered layer is at `none`. Its id is UI state held in the Skeleton's shell store.
- **Priority_Legend_Breaks**: The fixed, config-declared class breaks over the range 0 to 100 used by the Live_Priority_Layer's legend.
- **Recommendation_Type**: Exactly one of "Plant trees," "Rooftop solar," "Both," "Built shade," or "Protect canopy." A Recommendation_Type is assigned to Complete_Tracts only.
- **Recommendation_Result**: The union of the five Recommendation_Types and "Not enough data." Every Tract has exactly one Recommendation_Result; a Complete_Tract has a Recommendation_Type and any other Tract has "Not enough data."
- **Recommendation_Engine**: The app-specific module in `apps/sunblock/src/recommendation/` that assigns a Recommendation_Result and a one-line reason to each Tract.
- **Recommendation_Panel**: The Sunblock panel, registered through an `AppConfig` panel slot, that shows the selected Tract's Recommendation_Result and reason.
- **Shortlist**: A Skeleton Collection of Tracts grouped into phase buckets labeled "Phase 1," "Phase 2," and "Phase 3."
- **Shortlist_Panel**: The Sunblock panel, registered through an `AppConfig` panel slot, that lets a user build, reorder, and export the Shortlist.
- **About_Drawer**: The Sunblock panel, registered through an `AppConfig` panel slot, that shows data sources, assumptions, and limitations read from the Manifest.

## Requirements

### Requirement 1: Shade study field discovery and query

**User Story:** As a data engineer, I want the Build_Script to confirm each Shade Study layer's field names before querying features, so that the pipeline fails fast and clearly when the city changes a field.

#### Acceptance Criteria

1. THE Build_Script SHALL request `?f=pjson` from each Shade_Study_Layer's MapServer endpoint (layer ids 1, 2, 4, and 5) before requesting that layer's feature data, and SHALL retain each layer's returned field names in memory for use by the field-validation check in Criterion 3 and the query in Criterion 2.
2. THE Build_Script SHALL request feature data for each Shade_Study_Layer from `.../MapServer/<id>/query?where=1%3D1&outFields=*&outSR=4326&f=geojson`.
3. IF a Shade_Study_Layer's `?f=pjson` response does not contain a field that FIELD_MAP names for canopy, single-family share, % people of color, or income, THEN THE Build_Script SHALL stop processing that Shade_Study_Layer, SHALL not request that layer's feature data, and SHALL report an error naming the layer id and the missing field category, together with the field listing required by criterion 7.
4. IF an automated test exercises the Build_Script, THEN THE test SHALL call the Build_Script's field-discovery, query-building, join, formula, and validation functions directly against mocked HTTP responses, and SHALL make no network call to `maps.phoenix.gov` or `developer.nlr.gov`.
5. IF a `?f=pjson` request or a feature-data query request to a Shade_Study_Layer's MapServer endpoint fails with a network error, a non-success HTTP status, or a response that is not valid JSON, THEN THE Build_Script SHALL stop and report an error naming the layer id, the request type (field discovery or feature query), and the failure reason.
6. IF a feature-data query response sets `exceededTransferLimit`, THEN THE Build_Script SHALL stop and report an error naming the layer id.
7. THE Build_Script SHALL declare every field name it expects from the Shade_Study_Layers in a single FIELD_MAP constant at the top of `build.mjs`, holding canopyPct = `TREE_PCT_N` (layer 1), sfrSharePct = `NEW_SFABVE` (layer 2), bipocPct = `QMINORITY` (layer 4), incomePerCapita = `PERCAP` (layer 5), and tractId = `null` for every layer; IF any field that FIELD_MAP names is missing from its layer's `?f=pjson` response, THEN THE Build_Script SHALL print, for every Shade_Study_Layer (ids 1, 2, 4, and 5), the layer id and all field names that layer's `?f=pjson` response returned, so that the human operator can edit FIELD_MAP.

Process constraint (not a system behavior; no automated test): a human operator runs the Build_Script against the live ArcGIS and PVWatts endpoints. No task in this spec's implementation plan runs the Build_Script against those live endpoints.

### Requirement 2: Tract join

**User Story:** As a data engineer, I want the four Shade Study layers joined into one Tract record, so that each Tract carries canopy, single-family-share, % people of color, and income data together.

#### Acceptance Criteria

1. THE Build_Script SHALL use the polygon geometry of each Shade_Study_Layer 1 feature as one Tract polygon, and SHALL set that Tract's `tract_id` to the layer 1 feature's `OBJECTID` as a string.
2. THE Build_Script SHALL compute exactly one Tract_Point for each Tract by applying `@turf/point-on-feature` to the Tract polygon, and, for each of Shade_Study_Layers 2, 4, and 5, SHALL select as that Tract's match the first feature, in the layer's response order, whose polygon contains the Tract_Point, testing containment with `@turf/boolean-point-in-polygon` (a Tract_Point on a polygon boundary counts as contained).
3. THE Build_Script SHALL give each Tract at most one matched feature per layer, and SHALL select a layer feature for a Tract only because that feature's polygon contains that Tract's Tract_Point; THE Build_Script SHALL NOT compute a point for any feature of layers 2, 4, or 5 and SHALL NOT assign a feature to a Tract by any other test.
4. IF no feature of a Shade_Study_Layer contains a Tract's Tract_Point, THEN THE Build_Script SHALL set that Tract's field sourced from that layer to `null`, SHALL NOT substitute 0 or any other default, and SHALL continue the build.
5. THE Build_Script SHALL read `sfr_share_pct` from the field that FIELD_MAP names as sfrSharePct (`NEW_SFABVE`) on the layer 2 feature matched to the Tract, and SHALL clamp a non-null value per Requirement 4.3; IF Shade_Study_Layer 2's `?f=pjson` response does not contain the field that FIELD_MAP names as sfrSharePct, THEN THE Build_Script SHALL stop and report Shade_Study_Layer 2's available field names, and SHALL NOT set `sfr_share_pct` to any value for any Tract.
6. IF a matched feature's source value (or a layer 1 Tract's `canopy_pct` source value) is `null`, missing, or not a finite number, THEN THE Build_Script SHALL set the corresponding Tract field to `null` and SHALL NOT write `NaN`.
7. THE Build_Script SHALL count, for each of the fields `canopy_pct`, `income_per_capita`, `bipoc_pct`, `sfr_share_pct`, and `solar_opportunity`, the Tracts whose value is `null` after the join and the formula, SHALL record those counts in the Manifest as `missingCounts`, and SHALL print them when the build completes.
8. THE Build_Script SHALL count, separately for each of Shade_Study_Layers 2, 4, and 5, the Tracts whose matched feature's `OBJECTID` equals the Tract's layer 1 `OBJECTID`, SHALL record those three counts in the Manifest as `joinObjectIdAgreement` (one value per layer), and SHALL print them when the build completes; a difference between a matched feature's `OBJECTID` and the Tract's `OBJECTID` SHALL NOT stop the build.

### Requirement 3: PVWatts call and the solar opportunity formula

**User Story:** As a planning analyst, I want a relative, tract-varying solar opportunity index, so that I can weigh rooftop solar against tree planting per tract.

#### Acceptance Criteria

1. THE Build_Script SHALL make exactly one PVWatts_Call for Phoenix with `lat=33.4484`, `lon=-112.0740`, `system_capacity=1`, `tilt=20`, `azimuth=180`, `losses=14`, `array_type=1`, `module_type=0`, and an API key taken from the `NREL_API_KEY` environment variable or, when that variable is unset, the literal value `DEMO_KEY`.
2. IF the PVWatts_Call fails (network error, a non-success response, or a response that does not contain the expected annual AC output value), THEN THE Build_Script SHALL halt without writing `tracts.geojson` or the Manifest, and SHALL report an error indicating the PVWatts_Call failed.
3. THE Build_Script SHALL read the PVWatts_Call response's annual AC output per kW (`kWh_per_kW`) and SHALL record it in the Manifest as citywide context, without applying it to any Tract's Solar_Opportunity.
4. THE Build_Script SHALL compute every Tract's Solar_Opportunity as `sfr_share_pct × (1 − 0.5 × Canopy_Fraction)`, a relative index in [0, 100], where `sfr_share_pct` is the clamped value read under Requirement 2.5 and `0.5` is the canopy-shading-factor; WHEN `canopy_pct` or `sfr_share_pct` is `null`, THE Build_Script SHALL set that Tract's Solar_Opportunity to `null` (Requirement 3.8).
5. FOR ALL Tracts with non-null `sfr_share_pct` in the range 0 to 100 inclusive and non-null Canopy_Fraction in the range 0 to 1 inclusive, THE Build_Script SHALL compute a Solar_Opportunity greater than or equal to 0 and less than or equal to 100 (Required property RP-SB1, which also covers null propagation under Criterion 8).
6. FOR ALL Tracts with non-null inputs, WHEN Canopy_Fraction increases and `sfr_share_pct` stays the same, THE Build_Script SHALL compute a Solar_Opportunity that is less than or equal to the value computed before the increase (Required property RP-SB2, which also covers null propagation under Criterion 8).
7. THE Build_Script SHALL record, in the Manifest, the canopy-shading-factor value (0.5) from Requirement 3.4 and the `kWh_per_kW` value with its unit, and SHALL record no roof-area or panel-density assumption.
8. FOR ALL Tracts, IF `canopy_pct` is `null` or `sfr_share_pct` is `null`, THEN THE Build_Script SHALL compute a Solar_Opportunity of `null` (never `NaN`, never 0), and the null result SHALL NOT depend on the value of the other input (part of Required properties RP-SB1 and RP-SB2).

### Requirement 4: Pipeline outputs, retrieval record, and validation

**User Story:** As a maintainer, I want validated output files and a complete retrieval record, so that the app never ships NaN values or undocumented assumptions.

#### Acceptance Criteria

1. THE Build_Script SHALL write the Tracts_File as a GeoJSON FeatureCollection with one feature per Tract, each carrying a unique `tract_id` (the layer 1 `OBJECTID` as a string), a tree canopy percentage, a per-capita income value, a % people of color value, `sfr_share_pct` (read under Requirement 2.5), and Solar_Opportunity, where each of those five numeric fields is a finite number or `null`.
2. THE Build_Script SHALL write every Tracts_File coordinate as a LngLat in `[lng, lat]` order.
3. FOR ALL Tracts in the Tracts_File, THE Build_Script SHALL clamp any non-null tree canopy percentage, % people of color value, or `sfr_share_pct` less than 0 to 0, and any such value greater than 100 to 100, before computing Solar_Opportunity and before writing the Tracts_File, and SHALL leave a `null` value `null`.
4. IF, after the clamping in Criterion 3, any numeric field on any Tract is `NaN`, or any Tract's `Feature.id` or `tract_id` is `null`, THEN THE Build_Script SHALL exit with a non-zero exit code, SHALL write neither the Tracts_File nor the Manifest, and SHALL report an error naming the `tract_id` (or the Tract's position when `tract_id` is the null value) and the field. A `null` in any other numeric field SHALL NOT be an error.
5. IF two or more Tracts share the same `tract_id`, THEN THE Build_Script SHALL exit with a non-zero exit code, SHALL write neither the Tracts_File nor the Manifest, and SHALL report an error naming the duplicated identifier.
6. THE Build_Script SHALL write the Manifest containing, for every Shade_Study_Layer and the PVWatts_Call, the source URL and the retrieval date, the canopy-shading-factor (0.5) and `kWh_per_kW` from Requirement 3.7, the Target_Canopy_Percentage value (25) with its source (Phoenix's Tree and Shade Master Plan citywide goal), the count of Tracts written, the `joinObjectIdAgreement` counts per layer from Requirement 2.8, the `missingCounts` per field from Requirement 2.7, and a `missingValueRule` string stating that a Tract with no containing feature, or with a null or non-numeric source value, carries `null` for that field (Requirements 2.4 and 2.6). The Manifest SHALL NOT contain an excluded-feature count, because no feature-to-Tract matching exists.
7. THE Build_Script SHALL assign every Tract a GeoJSON `Feature.id` that is a sequential integer starting at 1, in ascending numeric order of the layer 1 `OBJECTID`, and SHALL keep that `OBJECTID` as the string property `tract_id`.
8. IF any Tract's `Feature.id` is not a unique positive integer, THEN THE Build_Script SHALL exit with a non-zero exit code, SHALL write neither the Tracts_File nor the Manifest, and SHALL report an error naming the offending `Feature.id`.
9. THE Sunblock app SHALL read each Tract's Feature_Id from `Feature.id` and SHALL configure no `promoteId` on the Tracts map source.

### Requirement 5: Sunblock data adapter

**User Story:** As an app developer, I want a Skeleton-contract adapter over the prebuilt tract data, so that Sunblock loads real city data without a runtime network call.

#### Acceptance Criteria

1. THE Sunblock_Adapter SHALL implement the Skeleton's `DataAdapter` contract, declaring non-optional `id` and `label` fields and a `fixture()` function that loads the Tracts_File from `/data/tracts.geojson`, and SHALL NOT declare a `fetch` function, making the adapter fixture-only.
2. THE Sunblock_Adapter SHALL declare `dataMode: "live"`, reflecting that the Tracts_File holds real City of Phoenix and NREL data saved ahead of time rather than synthetic data.
3. THE Sunblock_Adapter SHALL declare an attribution string naming the City of Phoenix Office of Heat Response and Mitigation and NREL.
4. WHEN the Sunblock_Adapter's `fixture()` resolves, THE Sunblock_Adapter SHALL compute every loaded Tract's Priority_Score as a finite number using the Skeleton's Scoring_Engine, with the ScoringFactors and default weights from Requirement 7, and SHALL attach the result to the Tract's feature properties as `priority_score` before returning the FeatureCollection. This attached `priority_score` is the same default-weight value the Scoring_Engine produces for first paint of the Live_Priority_Layer (Requirement 13.10, which uses Scoring_Engine-computed default-weight scores); once the user changes any weight, THE Live_Priority_Layer's displayed value comes from the Score_Map (Requirement 13) and the attached `priority_score` is not updated.
5. WHEN the Sunblock_Adapter's `fixture()` resolves, THE Sunblock_Adapter SHALL compute every loaded Tract's Recommendation_Result and reason per Requirement 8, and SHALL attach them to the Tract's feature properties as `recommendation_type` (holding the Recommendation_Result, including "Not enough data") and `recommendation_reason` before returning the FeatureCollection.
6. THE Sunblock_Adapter SHALL pass the Skeleton's adapter contract test kit, where contract-kit tests use mocked responses built from small invented tract samples and make no live network call.
7. IF the Sunblock_Adapter's `fixture()` request or JSON parsing of the Tracts_File fails, THEN THE Sunblock_Adapter SHALL reject with an error identifying the failed step, and SHALL NOT return a partial FeatureCollection or substitute synthetic tract data.
8. THE Sunblock_Adapter SHALL NOT overwrite or reassign any loaded feature's `feature.id`.
9. THE Sunblock app SHALL set each loaded Tract's item id to `String(feature.id)`, and the app's `getItemId` function SHALL return that value.
10. THE Sunblock app SHALL build each Tract's display label from the `tract_id` property in the form "Tract area {tract_id}" (for example "Tract area 17") in the ranked list, the panels, and the CSV export.
11. THE Sunblock app's `TractProperties` and `TractItem` types SHALL allow `null` for `canopy_pct`, `income_per_capita`, `bipoc_pct`, `sfr_share_pct`, and `solar_opportunity`, and SHALL keep `tract_id` as a non-null string.
12. WHEN a Tract's field value is `null`, THE Sunblock_Adapter SHALL pass it through unchanged and SHALL NOT replace it with 0 or any other default.

### Requirement 6: Choropleth layers and legends

**User Story:** As a planning analyst, I want to see priority, canopy, income, % people of color, and solar opportunity on the map, so that I can compare tracts visually.

#### Acceptance Criteria

1. THE Sunblock app's `AppConfig` SHALL register five `LayerDef` entries of type `choropleth`, sourced from the Sunblock_Adapter: priority score, tree canopy percentage, per-capita income, % people of color (city 'minority' field), and solar opportunity (relative 0-100 index).
2. EACH of the four Raw_Data_Layers SHALL style by one of four distinct Tract feature properties, with no two LayerDefs styled by the same property: the Tract feature property carrying tree canopy percentage for the canopy layer, the Tract feature property carrying per-capita income for the income layer, the Tract feature property carrying the % people of color value (`bipoc_pct`) for the % people of color layer, and `solar_opportunity` for the solar-opportunity layer. THE priority-score LayerDef SHALL be the Live_Priority_Layer, built on the Runtime_Value_Layer, taking its per-Tract value from the Score_Map keyed by `String(Feature_Id)`, where the initial Score_Map is the default-weight Priority_Score computed by the Scoring_Engine (equivalent to the adapter's attached `priority_score`, and not a literal read of that property).
3. THE Sunblock app's `AppConfig` SHALL assign each of the five LayerDefs its own sequential palette from the Skeleton's Design_Tokens, with no two of the five LayerDefs assigned the same palette.
4. EACH of the five LayerDefs' legend title SHALL name the exact metric listed for that layer in Acceptance Criterion 1 (priority score, tree canopy percentage, per-capita income, % people of color (city 'minority' field), or solar opportunity), using that wording or a label a reader would recognize as equivalent to it.
5. WHEN a Tract's value for the property a Raw_Data_Layer styles by is `null` or missing, THE Sunblock app's layers SHALL display that Tract in the Skeleton Layer_Registry's "No data" class and color, with no Sunblock-specific handling; WHILE a Tract has no Priority_Score entry in the Score_Map, the same rule applies to the Live_Priority_Layer under Requirement 13.9.
6. THE Live_Priority_Layer's `LayerDef` SHALL declare Priority_Legend_Breaks that span 0 to 100 as a constant in `apps/sunblock/src/config.ts`, independent of the Tract values currently loaded and of the current Weight_Vector.
7. THE four Raw_Data_Layers SHALL remain static-property choropleth `LayerDef`s with no dependency on the Weight_Vector.
8. THE Sunblock app SHALL show exactly one of the five `LayerDef`s on the map at a time, the Active_Layer chosen through the Layer_Picker, as stated in Requirement 14.

### Requirement 7: Priority scoring model

**User Story:** As a planning analyst, I want an adjustable priority score built from income, demographics, canopy gap, and solar opportunity, so that I can re-rank tracts to match my priorities and see why each tract ranks where it does.

#### Acceptance Criteria

1. THE Sunblock app's `AppConfig` SHALL define a `ScoringModel` with exactly four ScoringFactors, each with a value extractor that reads one of the following Tract feature properties named in Requirement 6: the per-capita-income field with direction `lower-is-better`, the % people of color field with direction `higher-is-better` and the factor label "% people of color (city 'minority' field)", Canopy_Gap (computed per Acceptance Criterion 3) with direction `higher-is-better`, and the `solar_opportunity` field with direction `higher-is-better`.
2. EACH of the four ScoringFactors SHALL use `minmax` normalization and a default weight greater than 0.
3. WHEN the Scoring_Engine evaluates the Canopy_Gap ScoringFactor for a Tract, THE Canopy_Gap ScoringFactor's value extractor SHALL return `max(0, Target_Canopy_Percentage − canopy percentage)`.
4. IF a Tract's `canopy_pct` is `null` or omitted, THEN THE Canopy_Gap ScoringFactor's value extractor SHALL report the Canopy_Gap as missing (`null`) for that Tract instead of computing a numeric value.
5. THE About_Drawer SHALL display the same Target_Canopy_Percentage value used in Acceptance Criterion 3, labeled as the assumed target canopy (for example, "assumed target canopy: 25%") and not as a measured or official per-Tract value, and, for each of the four ScoringFactors, SHALL display its default weight alongside a label identifying that factor.
6. IF a ScoringFactor's value for a Tract is `null`, THEN THE Sunblock app SHALL leave that value `null` so that the Skeleton Scoring_Engine's exclude-factor behavior removes that factor from that Tract's Priority_Score and re-weights the remaining factors, and the Why_Panel SHALL show that factor as missing.

### Requirement 8: Recommendation assignment

**User Story:** As a planning analyst, I want exactly one clear, reasoned recommendation per tract, so that I can act on it without interpreting raw numbers myself.

#### Acceptance Criteria

1. IF a Complete_Tract's Canopy_Gap equals 0, THEN THE Recommendation_Engine SHALL assign the Recommendation_Type "Protect canopy."
2. IF a Complete_Tract's Canopy_Gap is greater than 0, the Tract's Canopy_Gap is at or above the citywide median Canopy_Gap, and the Tract's Solar_Opportunity is at or above the citywide median Solar_Opportunity, THEN THE Recommendation_Engine SHALL assign the Recommendation_Type "Both," where each citywide median (for Canopy_Gap and for Solar_Opportunity) is computed by sorting that value across all loaded Complete_Tracts only (a Tract with a `null` Canopy_Gap or `null` Solar_Opportunity is excluded from both medians) and taking the middle value for an odd count of Tracts or the arithmetic mean of the two middle values for an even count.
3. IF a Complete_Tract's Canopy_Gap is greater than 0, the Tract's Canopy_Gap is at or above the citywide median Canopy_Gap (as defined in Criterion 2), and the Tract's Solar_Opportunity is below the citywide median Solar_Opportunity (as defined in Criterion 2), THEN THE Recommendation_Engine SHALL assign the Recommendation_Type "Plant trees."
4. IF a Complete_Tract's Canopy_Gap is greater than 0, the Tract's Canopy_Gap is below the citywide median Canopy_Gap (as defined in Criterion 2), and the Tract's Solar_Opportunity is at or above the citywide median Solar_Opportunity (as defined in Criterion 2), THEN THE Recommendation_Engine SHALL assign the Recommendation_Type "Rooftop solar."
5. IF a Complete_Tract's Canopy_Gap is greater than 0, the Tract's Canopy_Gap is below the citywide median Canopy_Gap (as defined in Criterion 2), and the Tract's Solar_Opportunity is below the citywide median Solar_Opportunity (as defined in Criterion 2), THEN THE Recommendation_Engine SHALL assign the Recommendation_Type "Built shade."
6. FOR ALL loaded Complete_Tracts, THE Recommendation_Engine SHALL assign exactly one Recommendation_Type, chosen from the five Recommendation_Types (Required property RP-SB3, which applies to Complete_Tracts only).
7. THE Recommendation_Engine SHALL return, with every Recommendation_Type assigned under Criteria 1 to 5, a reason string of at most 200 characters containing no line-break characters, naming the Tract's Canopy_Gap value, its Solar_Opportunity value, and whether each is at-or-above or below its citywide median (as defined in Criterion 2).
8. THE Recommendation_Engine SHALL be implemented in `apps/sunblock/src/recommendation/`, and SHALL NOT be implemented inside `skeleton/`.
9. IF a Tract is not a Complete_Tract (its `canopy_pct` or `solar_opportunity` is `null`), THEN THE Recommendation_Engine SHALL assign the Recommendation_Result "Not enough data" and a reason string of at most 200 characters, with no line-break characters, naming each missing field.
10. THE Recommendation_Engine SHALL define `RecommendationType` as the union of exactly the five Recommendation_Types and `RecommendationResult` as `RecommendationType | "Not enough data"`, and SHALL assign every loaded Tract exactly one `RecommendationResult`.

### Requirement 9: Why-this-tract recommendation panel

**User Story:** As a planning analyst, I want the recommendation and its reason next to the factor breakdown, so that I can see both the numbers and the conclusion for a selected tract.

#### Acceptance Criteria

1. THE Sunblock app's `AppConfig` SHALL register the Recommendation_Panel through a named panel slot such that THE UI_Shell renders it at the same time as the Skeleton's Why_Panel, with both visible without the user switching views.
2. WHEN the user selects a Tract on the map or in the ranked list, including when a different Tract was previously selected, THE Recommendation_Panel SHALL update to display that Tract's Recommendation_Result (a Recommendation_Type, or "Not enough data" for a Tract that is not a Complete_Tract) and its one-line reason.
3. WHILE no Tract is selected, THE Recommendation_Panel SHALL display a message indicating that no Tract is selected and instructing the user to select one, in place of a Recommendation_Result and reason.

### Requirement 10: Shortlist collection and CSV export

**User Story:** As a planning analyst, I want to shortlist tracts into phases and export the list, so that I can bring a concrete plan to a meeting.

#### Acceptance Criteria

1. THE Shortlist_Panel SHALL register through a panel slot and SHALL hold a Skeleton Collection with buckets labeled "Phase 1," "Phase 2," and "Phase 3," with no maximum item count beyond the Skeleton Collection_Module's own limits.
2. WHEN the user adds the selected Tract to a phase bucket and the Tract is not already present in the Shortlist in any phase bucket, THE Shortlist_Panel SHALL call the Skeleton Collection_Module's `addItem` function and SHALL display the Tract in that phase bucket.
3. IF the user attempts to add a Tract that is already present in the Shortlist in any phase bucket, THEN THE Shortlist_Panel SHALL call the Skeleton Collection_Module's `addItem` function, SHALL leave the Shortlist unchanged consistent with the Collection_Module's rejection, and SHALL display an error message indicating that the Tract is already in the Shortlist.
4. WHEN the user removes a Tract from the Shortlist, THE Shortlist_Panel SHALL call the Skeleton Collection_Module's `removeItem` function.
5. WHEN the user reorders a Tract within a phase bucket or moves it to another phase bucket, THE Shortlist_Panel SHALL call the Skeleton Collection_Module's `moveItem` function, using dnd-kit with keyboard sensors for the drag interaction.
6. THE Shortlist_Panel SHALL make adding, removing, reordering, and moving a Tract completable using only keyboard input, without requiring pointer (mouse or touch) input.
7. WHEN the user exports the Shortlist as CSV, THE Shortlist_Panel SHALL call the Skeleton Collection_Module's `exportCsv` function with one row per Tract containing columns for `id` (the Feature_Id as a string), `tract_id`, tract label ("Tract area {tract_id}"), the Tract's `priority_score` value, the Tract's 1-indexed rank by Priority_Score among all loaded Tracts (rank 1 for the highest Priority_Score), Recommendation_Type, and phase label, producing a file that includes the Sunblock_Adapter's attribution in the Collection_Module's trailing attribution row. THE exported `priority_score` value and rank SHALL be the Priority_Score and rank under the Weight_Vector in effect at the moment of export, matching the ranked list at that moment, and SHALL NOT be the default-weight `priority_score` attached by the Sunblock_Adapter.
8. IF a value written to the shortlist CSV is `null` or `undefined`, THEN THE Shortlist_Panel SHALL write an empty field for it, SHALL NOT write the text "null", "undefined", or "NaN", and SHALL write a Tract's Recommendation_Result "Not enough data" in the `recommendation_type` column as that text.

### Requirement 11: About the data drawer

**User Story:** As a planning analyst or advocate, I want sources, assumptions, and limitations in one place, so that I can judge how much to trust the numbers and represent them honestly.

#### Acceptance Criteria

1. WHEN the application initializes, THE About_Drawer SHALL register itself through the skeleton UI shell's panel slot extension point.
2. WHILE the About_Drawer is open, THE About_Drawer SHALL display, for every Shade_Study_Layer and the PVWatts_Call, the source URL and retrieval date read from the Manifest.
3. WHILE the About_Drawer is open, THE About_Drawer SHALL display the canopy-shading-factor and Target_Canopy_Percentage assumption values, with their units, read from the Manifest, labeling the Target_Canopy_Percentage value as the assumed target canopy and naming its source, and SHALL display `kWh_per_kW` read from the Manifest as citywide context in the form "each kW of rooftop panels produces about N kWh per year in Phoenix".
4. IF the Manifest fails to load, or is missing any source URL, retrieval date, or assumption value required by criteria 2 or 3, THEN THE About_Drawer SHALL display an indication that the affected data is unavailable, and SHALL continue rendering the remaining drawer content.
5. WHILE the About_Drawer is open, THE About_Drawer SHALL disclose that the City of Phoenix Shade Study layers carry no stated open license, that the canopy field is derived from Google Environmental Insights Explorer 2022, and that ACS-style margins of error are not available for this data.
6. WHILE the About_Drawer is open, THE About_Drawer SHALL disclose that every priority, canopy-gap, and solar-opportunity figure shown is a modeled estimate rather than a direct measurement.
7. WHILE the About_Drawer is open, THE About_Drawer SHALL disclose that tree-planting and shade investment can raise nearby property values and contribute to displacement.
8. WHILE the About_Drawer is open, THE About_Drawer SHALL name at least two anti-displacement pairing concepts, such as community land trusts and renter protections, by name only, without recommending a specific policy or jurisdictional action.
9. WHILE the About_Drawer is open, THE About_Drawer SHALL disclose that `NEW_SFABVE` is interpreted as the single-family residential share and that the City of Phoenix does not document the field.
10. WHILE the About_Drawer is open, THE About_Drawer SHALL disclose that the areas are the City of Phoenix's tract polygons without Census tract numbers.
11. WHILE the About_Drawer is open, THE About_Drawer SHALL disclose that the solar figure is a relative 0-100 index and not an energy estimate.
12. WHILE the About_Drawer is open, THE About_Drawer SHALL display, for each of `canopy_pct`, `income_per_capita`, `bipoc_pct`, `sfr_share_pct`, and `solar_opportunity`, the count of Tracts with no data (`missingCounts`) read from the Manifest, and SHALL disclose that a Tract with no data for a field is shown as "No data", is left out of that factor in scoring, and receives the recommendation "Not enough data" when its canopy or solar value is missing; IF `missingCounts` or any one of its fields is absent from the Manifest, THEN THE About_Drawer SHALL display "unavailable" for the affected count only (Requirement 11.4).

### Requirement 12: App definition and workspace integration

**User Story:** As a maintainer, I want Sunblock defined as one validated config object rendered by the Skeleton's shell, so that the app stays mostly configuration and compiles cleanly in the workspace.

#### Acceptance Criteria

1. THE Sunblock app SHALL define its `AppConfig` in `apps/sunblock/src/config.ts` using the Skeleton's `defineApp()` function, and SHALL export the resulting `AppConfig` for use by `apps/sunblock/src/App.tsx`.
2. THE Sunblock app SHALL render the Skeleton's `AppShell` component with the Sunblock `AppConfig`, replacing the smoke-screen content in `apps/sunblock/src/App.tsx`.
3. THE Sunblock app SHALL import Skeleton code only from `@cartolage/skeleton`, and SHALL keep the Recommendation_Engine, the Sunblock_Adapter, and every Sunblock panel inside `apps/sunblock/src/`.
4. WHEN `pnpm typecheck` runs from the repository root, THE Sunblock app's TypeScript project SHALL compile under `strict: true` with zero type errors, and the `pnpm typecheck` command SHALL exit with a success status.
5. WHEN `pnpm test` runs from the repository root, THE Sunblock app SHALL run the four Required properties (RP-SB1, RP-SB2, RP-SB3, RP-SB4) in a single run with no watch mode and no network call, using small invented tract samples, and all four Required properties SHALL pass with zero failing assertions.
6. THE workspace SHALL declare `@turf/boolean-point-in-polygon` and `@turf/point-on-feature` as dependencies available to the Build_Script, alongside the existing `@turf/distance` dependency, and SHALL add no dependency beyond the stack named in `.kiro/steering/tech.md`.
7. THE Skeleton changes made for this spec SHALL be limited to the Runtime_Value_Layer, the scoreToLegendClass function, the generic AppShell Throttled_Push_Hook, the two added generic palettes (`cividis` and `oranges`) in `skeleton/src/ui/tokens.ts`, the optional `getItemLabel` function on `AppConfig`, and the Layer_Picker with the Active_Layer shell-store field and its helpers (`initialActiveLayerId`, `resolveActiveLayerId`, `applyActiveLayer`), their exports through `skeleton/src/index.ts` where applicable, and their Skeleton tests, with no Sunblock-specific name in `skeleton/`.
8. WHEN `pnpm typecheck` and `pnpm test` run from the repository root after the Skeleton change, THE `skeleton` package and THE Sunblock app SHALL both compile with zero type errors and pass all tests, including the pre-existing Skeleton tests.
9. THE final implementation report SHALL list the Runtime_Value_Layer, the scoreToLegendClass function, the AppShell Throttled_Push_Hook, the two added palettes (`cividis` and `oranges`), the optional `getItemLabel` function on `AppConfig`, and the Layer_Picker with the Active_Layer shell-store field and its helpers as Skeleton changes and SHALL include the output of `git diff --stat -- skeleton/`.

### Requirement 13: Live priority map re-coloring

**User Story:** As a planning analyst, I want the priority-score map to re-color as I change weights, so that the map always matches the ranked list.

#### Acceptance Criteria

1. THE Skeleton's Layer_Registry SHALL provide the Runtime_Value_Layer in `skeleton/src/layers/`, accepting a Runtime_Value_Map keyed by feature id, using only generic names (no tract-, canopy-, solar-, income-, or recommendation-specific name), and exported through `skeleton/src/index.ts`, together with the pure function scoreToLegendClass, which the Runtime_Value_Layer's paint logic and the legend rendering both call to choose a class.
2. WHEN a Runtime_Value_Map is supplied to or replaced on a mounted Runtime_Value_Layer, THE Layer_Registry SHALL update the layer's colors through MapLibre feature-state or a data-driven expression keyed by feature id, and SHALL make no call that removes or adds the map source or the layer (optional automated test: a Skeleton unit test with a mocked map asserting zero source-add, source-remove, layer-add, and layer-remove calls during the update). The behavior is required; only the automated test is optional.
3. WHEN the user changes any weight slider or resets the weights to defaults, THE Sunblock app SHALL recompute every Tract's Priority_Score under the new Weight_Vector using the Skeleton's Scoring_Engine and SHALL supply the resulting Score_Map to the Live_Priority_Layer, subject to the Map_Update timing in criteria 6 and 7, so that the Live_Priority_Layer colors match the ranked list for the same Weight_Vector.
4. FOR ALL scores (finite in-range, finite out-of-range, and non-finite) and the fixed Priority_Legend_Breaks, THE class the Live_Priority_Layer's paint logic uses for the score SHALL equal the class the legend uses for the same score, because both call scoreToLegendClass (Required property RP-SB4). THE RP-SB4 test SHALL call scoreToLegendClass and the paint-logic and legend class-selection code paths directly, with no map rendering and no MapLibre.
5. WHEN the user changes any weight or resets the weights to defaults, THE Sunblock app SHALL perform no style update, feature-state update, or data update on the four Raw_Data_Layers (optional automated test: a unit test with a mocked map asserting zero update calls for the Raw_Data_Layers' ids). The behavior is required; only the automated test is optional.
6. WHILE Weight_Vector changes arrive in succession, THE Live_Priority_Layer SHALL keep any two consecutive Map_Updates at least 100 ms apart, so that no 100 ms window contains more than one Map_Update (optional automated test: a unit test using fake timers). The behavior is required; only the automated test is optional.
7. WHEN the last Weight_Vector change in a succession occurs, THE Live_Priority_Layer SHALL perform a Map_Update carrying the Score_Map for that final Weight_Vector no later than 100 ms after that change, so that the final value is always applied (optional automated test: a unit test using fake timers). The behavior is required; only the automated test is optional.
8. WHILE the Weight_Vector changes, THE Live_Priority_Layer legend SHALL keep the same Priority_Legend_Breaks over 0 to 100, with no change to its class boundaries, labels, or colors.
9. IF a Tract has no entry in the Score_Map, or its Score_Map value is not a finite number (including NaN, positive or negative infinity, null, and undefined), THEN THE Layer_Registry SHALL place that Tract in the "No data" class and color, as scoreToLegendClass returns for a non-finite score, with no Sunblock-specific handling.
10. WHEN the Live_Priority_Layer first mounts, THE Sunblock app SHALL seed the Score_Map with default-weight Priority_Scores computed by the Scoring_Engine (equivalent to the Sunblock_Adapter's attached `priority_score`, and not a literal read of that property), keyed by `String(Feature_Id)`, so that the first paint matches the ranked list under the default Weight_Vector.
11. IF the Score_Map entry for a Tract is a finite number below 0 or above 100, THEN THE Layer_Registry SHALL place that Tract in the lowest class (below 0) or the highest class (above 100) of the Priority_Legend_Breaks, as scoreToLegendClass returns for that score, and SHALL NOT place it in the "No data" class.
12. IF the default-weight Priority_Scores are unavailable when the Live_Priority_Layer first mounts, or the Scoring_Engine fails during a recompute, THEN THE Sunblock app SHALL show the existing error state, and SHALL leave the last successfully applied Score_Map colors unchanged (or, when none has been applied, place every Tract in the "No data" class and color).

### Requirement 14: Layer picker and single visible layer

**User Story:** As a planning analyst, I want to choose the one map layer that is shown, so that I can see the priority map re-color when I change weights and switch to a raw-data layer when I need it.

#### Acceptance Criteria

1. THE UI_Shell SHALL render a Layer_Picker in the side panel with one option per `LayerDef` registered in the Layer_Registry, in registration order, each option labeled with that `LayerDef`'s `legend.title`.
2. WHILE the layers are mounted, THE UI_Shell SHALL keep exactly one registered layer, the Active_Layer, at MapLibre layout visibility `visible`, and every other registered layer at `none`.
3. WHEN the UI_Shell starts and no Active_Layer is stored, THE UI_Shell SHALL set the Active_Layer to the first registered `LayerDef` with `visibleByDefault: true`, or to the first registered `LayerDef` when no `LayerDef` sets `visibleByDefault: true`.
4. WHEN the user picks a layer in the Layer_Picker, THE UI_Shell SHALL store that layer's id as the Active_Layer in the shell store and SHALL call the Layer_Registry's `setVisible` to show that layer and hide every other registered layer.
5. WHEN the map style loads again and the layers are re-mounted (including after a theme switch), THE UI_Shell SHALL apply the stored Active_Layer's visibility to the re-mounted layers instead of each `LayerDef`'s `visibleByDefault`.
6. IF the stored Active_Layer id matches no registered `LayerDef`, THEN THE UI_Shell SHALL use the Active_Layer given by Criterion 3.
7. THE Layer_Picker SHALL be operable by keyboard alone, with Tab moving focus into and out of the Layer_Picker and the arrow keys changing the picked layer, using native radio inputs grouped in a `fieldset` with a `legend` and no added dependency.
8. THE Sunblock app's `AppConfig` SHALL set `visibleByDefault: true` on the Live_Priority_Layer and `visibleByDefault: false` on each of the four Raw_Data_Layers, so that the Live_Priority_Layer is the Active_Layer when Sunblock opens.
9. WHILE the Live_Priority_Layer is the Active_Layer, WHEN the user changes a weight or resets the weights to defaults, THE Sunblock app SHALL apply the Map_Update of Requirement 13.3 to the Live_Priority_Layer and SHALL keep the Live_Priority_Layer the only visible layer.
10. WHILE a Raw_Data_Layer is the Active_Layer, THE Throttled_Push_Hook SHALL keep supplying the Score_Map to the hidden Live_Priority_Layer, so that the Live_Priority_Layer shows the current Weight_Vector when the user picks it again.
11. THE Layer_Picker, the Active_Layer shell-store state, and the visibility helpers SHALL live in `skeleton/` with generic names only (no tract-, canopy-, solar-, income-, or recommendation-specific name), SHALL be exported through `skeleton/src/index.ts`, and SHALL be covered by Skeleton tests.
12. THE final implementation report SHALL list the Layer_Picker change as a further Skeleton change, justified as a gap in the Skeleton's generic extension points, together with the output of `git diff --stat -- skeleton/`.

Scope note (not a system behavior): no legend component exists in the Skeleton UI today (`LayerRegistry.legend()` is computed but not rendered), so this requirement adds no legend display. Showing the Active_Layer's legend is out of scope for this fix.
