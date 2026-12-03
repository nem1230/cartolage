# Bugfix Requirements Document

## Introduction

In both Sunblock and Detours applications, clicking on map features (Sunblock tract polygons and Detours points) does not select the feature. The selection works correctly when clicking items in the ranked list, but map clicks have no effect. This breaks the core user interaction where users should be able to select features directly from the map to see details in the "Why" panel and application-specific panels.

The map also lacks related interaction behavior: clicking empty map space does not clear the selection, hidden layers are not excluded when picking a feature, and the selected feature has no distinct outline on the map. There is also a layout issue in the side column: the ranked list has no height bound and does not scroll the selected item into view, so the "Why" panel and app panels render far below the fold and a selected item can sit out of view inside the list.

**Constraints**

- A test that reproduces 1.1 and 1.2 (a click on a polygon feature and a click on a point feature, using a mocked MapLibre map) MUST be written and run before the fix is implemented.
- Gate decision: the user will confirm 1.1 and 1.2 manually in the running apps. If the mocked-map reproduction tests for 1.1 and 1.2 pass on the current logic, they are kept as regression guards and implementation continues without stopping. The tests MUST NOT be weakened, altered, or contrived to force a failure.
- The fix MUST be generic and live in `skeleton/`. It MUST NOT use app-specific names or code (no tract, canopy, solar, restaurant, Tripadvisor, or itinerary vocabulary) and MUST NOT change anything under `apps/`.
- Tests use Vitest and fast-check, with the network mocked. `skeleton/` MUST NOT import from `apps/`. TypeScript stays `strict`, and coordinates stay `[lng, lat]`.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN a user clicks on a Sunblock tract polygon (including runtime-value priority layer and choropleth layers) THEN the system does not select the feature (no highlight, no "Why" panel update, no app panel updates)

1.2 WHEN a user clicks on a Detours point feature THEN the system does not select the feature (no highlight, no "Why" panel update, no app panel updates)

1.3 WHEN a user hovers over any map feature (polygon or point) THEN the cursor does not change to a pointer to indicate interactivity

1.4 WHEN map layers are re-mounted after theme switches (light/night mode) THEN interactive layer event handlers may not be properly re-registered for map clicks

1.5 WHEN a user clicks map space that has no interactive feature THEN the system leaves the current selection unchanged (the click handler only reports a selection when a feature is found and never reports a clear)

1.6 WHEN a click is resolved against interactive layers THEN the system queries every registered layer that exists, without checking whether the layer is hidden (visibility "none"), and when several interactive layers cover the same feature it does not pick that feature once from the visible layers only

1.7 WHEN a feature is selected (from the map or from the list) THEN the system shows no distinct outline for it on the map, because no "selected" feature-state is ever set, and so there is no previous selection outline to clear and nothing to restore after a theme switch

1.8 WHEN an item is selected (from the map or the list) THEN the system does not scroll the selected item into view in the ranked list, so a map selection can leave the selected item out of sight inside the list (confirmed: `RankedList.tsx` has no `scrollIntoView` call)

1.9 WHEN the ranked list contains many items THEN the system renders the list with no height bound, so the "Why" panel and app panels render far below the fold and the user must scroll the side column to reach them (confirmed: `RankedList.tsx` and `shell.css` set no `max-height` on the list)

### Expected Behavior (Correct)

2.1 WHEN a user clicks on any interactive map feature (polygon or point layer) THEN the system SHALL select the feature (highlight + update "Why" panel + update app panels), matching the behavior of list selection

2.2 WHEN a user hovers over any interactive map feature THEN the cursor SHALL change to a pointer to indicate the feature is clickable

2.3 WHEN map layers are re-mounted after theme switches THEN interactive layer event handlers SHALL be properly registered to maintain click functionality

2.4 WHEN multiple layers are registered as interactive (runtime-value, choropleth, points) THEN clicking on any layer SHALL trigger feature selection

2.5 WHEN the user clicks map space with no interactive feature THEN the system SHALL clear the selection.

2.6 WHEN several interactive layers cover the same feature THEN a click SHALL select it once, using only visible layers (layers hidden with visibility "none" are ignored).

2.7 WHEN a feature is selected (from the map or the list) THEN the map SHALL show it with a distinct outline (feature-state "selected"), and the previous selection's outline SHALL be cleared; this SHALL survive theme switches.

2.8 WHEN an item is selected (from the map or the list) THEN the ranked list SHALL scroll it into view (`scrollIntoView({ block: 'nearest' })`, respecting `prefers-reduced-motion`).

2.9 THE ranked list SHALL have a bounded height (about 40vh, scrolling internally) so the "Why" panel and app panels stay visible without scrolling the side column on a 1280x800 screen.

### Unchanged Behavior (Regression Prevention)

3.1 WHEN a user clicks on an item in the ranked list THEN the system SHALL CONTINUE TO select the feature correctly (highlight + update "Why" panel + update app panels)

3.2 WHEN a user changes theme (light/night mode) THEN the system SHALL CONTINUE TO display map layers with correct styling and attribution

3.3 WHEN map loads initially THEN the system SHALL CONTINUE TO display interactive layers with correct visual styling

3.4 WHEN runtime-value layers receive updated scores THEN the system SHALL CONTINUE TO update layer colors without breaking interactivity

3.5 WHEN no interactive layers are registered THEN the system SHALL CONTINUE TO handle map clicks gracefully without errors

3.6 WHEN a user selects an item in the ranked list THEN the system SHALL CONTINUE TO update the highlight, "Why" panel, and app panels, and SHALL now also drive the map's selected outline (2.7)

3.7 WHEN a user clicks a feature on a visible interactive layer THEN the system SHALL CONTINUE TO report exactly one selected feature id

3.8 WHEN the pointer moves over map features THEN the system SHALL CONTINUE TO report hover changes only when the hovered feature id changes, and report no hover when the pointer leaves the map

3.9 WHEN a layer is shown or hidden through the layer registry THEN the system SHALL CONTINUE TO apply the visibility change without removing or re-adding the layer

3.10 WHEN a user operates the ranked list by keyboard (focus, activate, and reorder where the list supports it) THEN the system SHALL CONTINUE TO behave as before, with the same keys and focus handling

3.11 WHEN the ranked list is rendered or re-ranked THEN the system SHALL CONTINUE TO show items in the same order, with the same content per item

3.12 WHEN a user clicks an item in the ranked list THEN the system SHALL CONTINUE TO select that item exactly once, without the new scrolling or height bound changing which item is selected

3.13 WHEN the user has `prefers-reduced-motion: reduce` set THEN the system SHALL CONTINUE TO scroll without animation (no smooth scrolling) when bringing the selected item into view
