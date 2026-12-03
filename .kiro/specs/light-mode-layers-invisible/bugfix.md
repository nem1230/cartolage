# Bugfix Requirements Document

## Introduction

In both Sunblock and Detours, the data layers drawn on the map (choropleth tracts, place points, the selection outline, the radius outline) are not visible in the light theme. They are visible in the night theme. The light theme is the default, so a first-time visitor sees a basemap with no data on it. This affects every judge and user who opens either app, and it blocks the "Show" step of the shared loop.

The cause has not been reproduced in a browser. The hypotheses below come from reading the code; none is confirmed.

- **H1 (mount gated on `isStyleLoaded()`)**: `AppShell` mounts layers from a `style.load` listener, and also calls `mountAll()` immediately only when `map.isStyleLoaded()` is true. In the installed MapLibre (5.24.1), `isStyleLoaded()` is false while basemap sources or tiles are still loading, not only until the style JSON arrives. If the adapter data resolves after the initial `style.load` has fired but before basemap tiles finish, neither path runs and the layers are never added. Toggling the theme later swaps the style, and the diff path fires a fresh `style.load` when the data is already present, so the layers appear. This would explain "light (the default first load) is empty, night works". The same gate exists in the "apply picked layer" effect and the area-outline effect.
- **H2 (low contrast on the light basemap)**: the light basemap is OpenFreeMap Positron. Some palette low ends are near-white (`blues` `#eff3ff`, `oranges` `#feedde`), the no-data color (`#c8c8cc`) and the fill outline color (`#d4d4d8`) are light grays, and choropleth fill opacity is 0.75. Those could blend into Positron. This does not by itself explain Detours points, which use dark `viridis` colors.
- **H3 (stale layer paint after a theme swap)**: `mount()` skips layers that already exist, so token-derived colors are not refreshed when the theme changes. This affects color accuracy, not whether layers exist.
- **H4 (layer order)**: custom layers are added with no `beforeId`, so they sit above basemap layers. This is unlikely to hide them, but it is unverified for Positron's symbol layers.

H1 is the leading hypothesis because it affects both apps equally and matches the theme-dependent symptom. It is a hypothesis until a test or a manual check confirms it.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN either app first loads in the light theme and the adapter data resolves after the initial `style.load` event while the basemap still reports `isStyleLoaded() === false` THEN the system never adds the data source or layers to the map, so no tiles or points are drawn.

1.2 WHEN the active layer, selection outline, or area outline is applied while `isStyleLoaded()` is false after the initial `style.load` has already fired THEN the system skips the update and does not retry it, so the map stays without those layers or at the wrong active layer.

1.3 WHEN a data layer is mounted in the light theme THEN the system may paint it with colors and opacity that are hard to distinguish from the Positron basemap (hypothesis H2, unconfirmed).

### Expected Behavior (Correct)

2.1 WHEN either app first loads in the light theme and adapter data resolves at any time relative to the basemap's `style.load` event and tile loading THEN the system SHALL mount the data source and every registered layer on the map exactly once for that style, without waiting for a later theme change.

2.2 WHEN the active layer, selection outline, or area outline needs to be applied while the basemap is still loading tiles THEN the system SHALL apply it as soon as the style can accept layers, and SHALL NOT drop the update.

2.3 WHEN a data layer is displayed in the light theme THEN the system SHALL render it distinguishably from the light basemap, with the same visible result as in the night theme for the same data. If H2 is confirmed, this includes a light-theme-appropriate outline and no-data color.

### Unchanged Behavior (Regression Prevention)

3.1 WHEN the night theme is active, or the theme is toggled in either direction, THEN the system SHALL CONTINUE TO re-mount all layers after the style swap and show them.

3.2 WHEN `mount()` is called repeatedly for a source whose layers already exist THEN the system SHALL CONTINUE TO add each source and layer only once, and update source data in place.

3.3 WHEN the user picks a different active layer, selects or hovers a feature, or changes weights THEN the system SHALL CONTINUE TO show exactly one active layer, outline the selected feature, and re-rank live.

3.4 WHEN a layer has `visibleByDefault: false` and is not active THEN the system SHALL CONTINUE TO keep it hidden.

3.5 WHEN tokens, palettes, or legend breaks are computed THEN the system SHALL CONTINUE TO produce the same legend classes and colors for the same data, and keep legend colors identical to the map fill colors.

3.6 WHEN skeleton code is changed THEN the system SHALL CONTINUE TO contain no app-specific vocabulary and no imports from `apps/`.
