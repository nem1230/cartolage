# Requirements Document

## Introduction

UI polish for Cartolage, Sunblock, and Detours, following the "Desert Modern" direction in `.kiro/steering/design-direction.md`. The work fixes the findings from the UI code review (data layers hiding labels, no legend, unpainted hover, no camera move on selection, low-visibility Detours markers, basemap ignoring theme overrides, a single crowded scroll column, Vite starter CSS in Sunblock, drag-only itinerary reordering, no contrast test) and adds one signature moment per app.

Each Theme also gets a playful character layered on the Desert Modern tokens: **Boneyard** for the night Theme (bones joined by cartilage, a pun on the brand Cartolage and on the package being "the skeleton", plus moons, cobwebs, ghosts, and haunted trees) and **Bloom** for the light Theme (green and botanical: leaves, vines, and Sonoran wildflowers such as saguaro blossom and palo verde). Theming is full in both apps, including map icons and Sunblock recommendation badges. Ornaments decorate the tool only: they never change data colors, order, labels, or accessible names.

Scope rules:
- No new product features beyond those listed here. No new npm dependencies, UI frameworks, or gesture libraries. MapLibre, React, and CSS only.
- Skeleton changes are generic. `skeleton/` gains no app names or app-domain words and never imports from `apps/`.
- Legend break logic (classification) is unchanged. Quantile breaks are out of scope.
- Coordinates stay `[lng, lat]`. TypeScript stays strict. All existing tests keep passing.
- Budget: about 900 Kiro credits; the plan will have about 12 top-level tasks. Ornaments may be trimmed first if over budget (fog vignette, theme-toggle morph, pattern growth animation).

## Glossary

- **Skeleton**: the `@cartolage/skeleton` package in `skeleton/`.
- **Shell**: the Skeleton `AppShell` component and its children (map, cards, side content).
- **Map_Shell**: the Skeleton `MapShell` component that owns the MapLibre map.
- **Layer_Registry**: the Skeleton layer registry (`skeleton/src/layers/registry.ts`).
- **Selection_Outline**: the Skeleton selection highlight (`skeleton/src/layers/selection.ts`).
- **Tokens**: the `DesignTokens` structure in `skeleton/src/ui/tokens.ts`, merged with an app's `config.theme` override into **Merged_Tokens**.
- **Merged_Tokens**: the result of `mergeTokens(defaultTokens, config.theme)` for one app.
- **Theme**: `light` or `night`.
- **Notice**: the `notice` color role (also called `info`), a neutral informational color pair (background and text) distinct from `danger`, used for non-error banners such as the demo-mode banner.
- **Card**: a floating, collapsible panel drawn over the full-bleed map.
- **Bottom_Sheet**: the single panel container used when the viewport is narrower than 768 CSS px, with heights `peek`, `half`, and `full`.
- **Sheet_Handle**: the button that switches the Bottom_Sheet height.
- **Legend_Card**: the floating Card that shows the active layer's legend as a stepped bar plus one Layer_Chip per registered layer.
- **Layer_Chip**: a toggle button in the Legend_Card that makes one registered layer active. Layer_Chips replace the radio LayerPicker as the layer switcher.
- **LayerPicker**: the existing Skeleton radio-group layer switcher component.
- **Tooltip**: the pill-shaped label shown at a feature's map position on hover or keyboard focus.
- **Tooltip_Callback**: the optional generic config callback `getItemTooltip(item) => string`.
- **Map_Overlay**: an optional, generic Skeleton extension point through which an app supplies GeoJSON sources and MapLibre layer specs; the Map_Shell mounts them below the Label_Layer and re-mounts them after every `style.load`.
- **Data_Layer**: any map layer added by the Layer_Registry, the Selection_Outline, the Skeleton area outline, or a Map_Overlay.
- **Label_Layer**: the first basemap layer of type `symbol` in the current style.
- **Basemap_Overrides**: a token map of basemap layer id to paint property values, defined per Theme and applied with `setPaintProperty` on every `style.load`.
- **Reduced_Motion**: the state where the user agent reports `prefers-reduced-motion: reduce`.
- **Contrast_Ratio**: the WCAG 2.x contrast ratio between two sRGB colors, computed with the WCAG 2.2 relative-luminance formula.
- **Skeleton_Loader**: the shimmer placeholder shown while data loads.
- **Points_Layer**: a Layer_Registry layer of type `points`.
- **Cluster**: a MapLibre GeoJSON cluster feature representing several points at low zoom.
- **Named_Palette_Set**: the Skeleton's set of named sequential palettes (for example `viridis`, `cividis`, `blues`, `oranges`), referenced by name from layer definitions.
- **Sunblock**: the app in `apps/sunblock`.
- **City_Summary**: the Sunblock strip showing tract count, median canopy percentage, and share of tracts below the Canopy_Target.
- **Canopy_Target**: the 25% citywide canopy goal from the City of Phoenix Tree and Shade Master Plan.
- **Tract_Card**: the Sunblock Card for the selected tract.
- **Score_Receipt**: the top of the Tract_Card: a Recommendation_Badge and a stacked bar of factor points that sum to the tract score.
- **Recommendation_Badge**: a large label plus icon for one of Plant trees, Rooftop solar, Both, Built shade, Protect existing canopy.
- **Detours**: the app in `apps/detours`.
- **Stop**: a place in a Detours itinerary day.
- **Day_Color**: the Okabe-Ito color assigned to an itinerary day.
- **Stop_Pin**: a numbered, Day_Color map marker for a Stop.
- **Route_Line**: a straight-line polyline per day connecting that day's Stops in order.
- **Travel_Chip**: the label between two consecutive Stops showing `travelMinFromPrevious`.
- **Pin_Drop**: the Detours signature moment where Stop_Pins appear one at a time after Auto-plan.
- **Implementation_Report**: the final report delivered when this spec's tasks are finished.
- **Ornament_Role**: one named decorative slot in the UI or map: `brandMark`, `themeToggleIcon`, `divider`, `loader`, `emptyState`, `errorState`, `legendSegment`, `connectorPattern`, `clusterMarker`, `tooltipCap`, or `noDataHatch`.
- **Ornament_Set**: a per-Theme map from Ornament_Role to an inline SVG asset, supplied by the Skeleton defaults and optionally overridden per role by an app config.
- **Boneyard**: the night Theme character: bones joined by cartilage, moons, cobwebs, fog, ghosts, and (in apps only) haunted trees.
- **Bloom**: the light Theme character: leaves, vines, stems, seeds, petals, and (in apps only) Sonoran plants such as palo verde and saguaro blossom.
- **Map_Ornament**: an ornament SVG rasterized to an image via canvas and registered with `map.addImage` for use by a map layer (for example a line pattern, cluster marker, no-data hatch, Stop_Pin, or category icon).

## Requirements

### Requirement 1: Design direction steering file

**User Story:** As a developer, I want the visual direction written as rules, so that every UI change follows one identity.

#### Acceptance Criteria

1. THE repository SHALL contain `.kiro/steering/design-direction.md` whose YAML front matter sets `inclusion: fileMatch` and `fileMatchPattern: ["**/*.tsx", "**/*.css", "**/tokens.ts"]`, with no other inclusion mode.
2. THE design-direction file SHALL define color roles `bg`, `surface`, `text`, `textMuted`, `border`, `accent`, `danger`, and `info`/`notice`, each with a value or usage rule for both the light Theme and the night Theme.
3. THE design-direction file SHALL define one accent per app (Sunblock and Detours) for each Theme, supplied as `config.theme` overrides, and SHALL state that Skeleton Tokens contain only generic neutral defaults and no app names.
4. THE design-direction file SHALL state WCAG 2.2 AA contrast targets for both Themes: at least 4.5:1 for `text`, `textMuted`, and `accent` against `surface` and `bg`, and at least 3:1 for meaningful non-text graphics.
5. THE design-direction file SHALL define a type scale with a size and line height in px for each step, spacing steps in px, radii in px, elevation levels, a blur value in px with a minimum surface opacity, and motion durations in ms.
6. THE design-direction file SHALL define Reduced_Motion behavior that turns off transitions and animations and sets camera moves to zero duration when `prefers-reduced-motion: reduce` is active.
7. THE design-direction file SHALL define map styling rules covering basemap tweaks for both Themes, attribution that stays on, Data_Layers placed below the first label layer, and the visual treatment of fills, hover, and selection.
8. THE design-direction file SHALL contain a "Do" list and a "Don't" list, each with at least one rule, and the "Don't" list SHALL forbid new npm dependencies for UI, CSS, icons, animation, or gestures.

### Requirement 2: Token structure

**User Story:** As an app author, I want tokens for fonts, elevation, motion, categorical colors, and basemap tweaks, so that I can theme an app through config alone.

#### Acceptance Criteria

1. THE Tokens SHALL include, in addition to the existing color, spacing, type, radius, palette, and basemap fields: font families (`display`, `ui`), each ending in a system sans-serif fallback; elevation shadows (`card`, `raised`); a blur radius; motion durations (`fast` 150 ms, `base` 250 ms, `slow` 600 ms); a categorical palette of 8 colors; a Notice color role for each Theme; and Basemap_Overrides as a map from basemap layer id to paint property values, defined separately for the light and night Theme.
2. THE Tokens SHALL extend the existing scales with spacing `2xl` (32px), type `display` (32px size, 38px line height), and radius `lg` set to 16px.
3. THE Skeleton default Tokens SHALL use the generic light neutrals (bg `#f7efe4`, surface `#fffaf3`, text `#2a1f17`, muted `#6b5a4c`) and night neutrals (bg `#1b1420`, surface `#251c2b`, text `#f3e9dc`, muted `#bcaea0`), and a default accent that meets 4.5:1 contrast against both bg and surface in the same Theme.
4. THE Skeleton default Tokens SHALL contain no app names and no per-app accent values.
5. WHEN `applyTokens` runs, THE `applyTokens` function SHALL write each new font, elevation, blur, motion, Notice, and categorical-palette value as its own `--cl-*` CSS custom property, with one property per categorical color index, and SHALL write no property for basemap style URLs or Basemap_Overrides.
6. WHEN the map style finishes loading, including after a Theme switch, THE Map_Shell SHALL load the style URL for the current Theme from Merged_Tokens and apply every Basemap_Overrides entry for that Theme.
7. IF a Basemap_Overrides entry names a layer id or paint property that the loaded style lacks, THEN THE Map_Shell SHALL skip that entry, apply the remaining entries, and keep the map rendering without a thrown error.
8. WHEN the Map_Shell shows the style-error banner, THE Map_Shell SHALL color the banner from the Merged_Tokens `danger`, `surface`, and `text` values for the current Theme.
9. FOR ALL token overrides, `mergeTokens(base, override)` SHALL return a value where every leaf key present in the override equals the override value, every array in the override replaces the base array whole, every key absent or `undefined` in the override equals the base value, and neither `base` nor `override` is mutated (merge property).

### Requirement 3: Contrast in both themes

**User Story:** As a user with low vision, I want text and graphics to meet WCAG 2.2 AA in both themes, so that I can read the UI.

#### Acceptance Criteria

1. THE Skeleton SHALL provide, for both the light and night Themes, Skeleton default Tokens and per-app Merged_Tokens in which the Contrast_Ratio of each of `text`, `textMuted`, and `accent` against each of `surface` and `bg` is at least 4.5:1, verified by a property test over every Theme × token-set × foreground × background combination (2 × 3 × 3 × 2 = 36 pairs).
2. THE Skeleton SHALL provide, for both Themes, Skeleton default Tokens and per-app Merged_Tokens in which the Contrast_Ratio of the focus-indicator color (`accent`) against each of `surface` and `bg` is at least 3:1, verified by the property test from criterion 1.
3. WHERE a `border` color is the only visual cue that separates or identifies an interactive control or state, THE Skeleton SHALL use a border color whose Contrast_Ratio against the adjacent `surface` is at least 3:1 in both Themes; decorative borders that carry no meaning are exempt.
4. THE Card surface SHALL have a background alpha of at least 0.92 in both Themes, and Card text SHALL keep the contrast from criterion 1 when computed against the Card color composited over pure black and over pure white, so that contrast holds with or without `backdrop-filter` support.
5. THE demo-mode banner SHALL use the Notice color role, distinct from `danger`, for its background and text, with a Contrast_Ratio between banner text and banner background of at least 4.5:1 in both Themes.
6. IF any token pair from criteria 1, 2, or 5 falls below its threshold, THEN THE property test SHALL fail and report the Theme, the token set, the two token names, and the computed Contrast_Ratio, and the fix SHALL change the token, not the test.

### Requirement 4: Fonts

**User Story:** As a user, I want a consistent typeface, so that the apps feel like one product.

#### Acceptance Criteria

1. THE Sunblock and Detours `index.html` files SHALL each load Bricolage Grotesque and Inter through one Google Fonts `<link>` element that requests `display=swap`, with no new npm dependency.
2. THE Skeleton default Tokens SHALL set the display font family to Bricolage Grotesque and the UI font family to Inter, each followed by a system sans-serif fallback stack ending in `sans-serif`.
3. THE Shell SHALL render every `h1`–`h3` element and Card title in the display font token (`--cl-*` custom property) and all other Shell text in the UI font token.
4. IF the Google Fonts request fails or is blocked, THEN THE Shell SHALL render all text in the system sans-serif fallback with no layout error, missing text, or console error from Shell code.
5. WHERE an app's `config.theme` overrides a font family token, THE Shell SHALL render the matching text in the override value.
6. THE Shell SHALL render numeric values (scores, factor points, weights, minutes, counts, and table cells) with `font-variant-numeric: tabular-nums`.

### Requirement 5: Basemap styling and layer order

**User Story:** As a user, I want street and place labels readable above the data, so that I know where a tract or place is.

#### Acceptance Criteria

1. WHEN the Map_Shell receives a `style.load` event, THE Map_Shell SHALL apply every Basemap_Override whose layer id exists in the new style and skip, without throwing, every Basemap_Override whose layer id is missing.
2. IF applying a Basemap_Override paint value fails, THEN THE Map_Shell SHALL skip that override, continue applying the remaining Basemap_Overrides, and keep the map rendering the basemap without the style-error banner.
3. WHEN the Layer_Registry, the Selection_Outline, the Skeleton area outline, or a Map_Overlay adds a Data_Layer, THE Skeleton SHALL insert the Data_Layer directly below the Label_Layer of the current style. (Refined after review: "below the Label_Layer" applies to fill layers only; point markers, icons, clusters, the area outline, Map_Overlay layers and the hover and selection highlights draw above all basemap layers.)
4. IF the current style has no Label_Layer, THEN THE Skeleton SHALL add the Data_Layer at the top of the layer stack without throwing.
5. WHEN the Map_Shell receives a `style.load` event after a Theme switch, THE Skeleton SHALL re-mount every previously mounted Data_Layer exactly once, below the new style's Label_Layer, with the Selection_Outline layers above all other Data_Layers.
6. FOR ALL styles (with and without a Label_Layer) and registered layer sets, after mounting and after any number of `style.load` re-mounts, every Data_Layer index SHALL be lower than the Label_Layer index, no Data_Layer id SHALL appear more than once, and the relative order of Data_Layers SHALL equal their registration order (property test with a mocked map).
7. THE Map_Shell SHALL display OpenFreeMap, OpenMapTiles, and OpenStreetMap attribution plus the attribution of every active adapter in both Themes, including after a Theme switch.

### Requirement 6: Floating card layout

**User Story:** As a user, I want the map full-bleed with panels floating over it, so that I see more of the map.

#### Acceptance Criteria

1. WHILE the viewport is at least 768 CSS px wide, THE Shell SHALL render the map at 100% of the viewport width and height, with every panel the side column renders today (title, theme toggle, data-mode banner, app controls, layer switcher, weight sliders, ranked list, why panel, and app panels) inside floating Cards drawn over the map and no panel content outside a Card.
2. WHILE the viewport is at least 768 CSS px wide, THE Shell SHALL limit each Card to the viewport height minus a fixed margin and scroll the Card body vertically when its content is taller, so that the map's attribution control and zoom controls stay visible and unobstructed.
3. WHEN a user activates a Card's collapse button by pointer, Enter, or Space, THE Shell SHALL toggle the Card body between shown and hidden, keep the Card header and collapse button visible, keep focus on the collapse button, and set the button's `aria-expanded` to `true` when the body is shown and `false` when the body is hidden.
4. THE Shell SHALL render every Card body expanded on first load and SHALL keep a Card's expanded state unchanged when the Card's content updates (for example, after a re-rank or a new selection).
5. WHILE the viewport is narrower than 768 CSS px, THE Shell SHALL render all panel content inside exactly one Bottom_Sheet, with no floating Cards visible, and SHALL open the Bottom_Sheet at the `peek` height on first load.
6. WHEN a user activates the Sheet_Handle by pointer, Enter, or Space, THE Shell SHALL advance the Bottom_Sheet height in the order peek → half → full → peek, keep focus on the Sheet_Handle, and expose the new height name through the Sheet_Handle's accessible name or a polite live region.
7. WHEN the viewport width crosses 768 CSS px in either direction, THE Shell SHALL switch between the Card layout and the Bottom_Sheet layout without a page reload and without resetting weight values, the selected item, or collection contents.
8. WHILE a Card or the Bottom_Sheet overlaps the map, THE Shell SHALL keep every focused control inside the Cards, the Bottom_Sheet, and the map at least partly visible and uncovered by another Card or the Bottom_Sheet (WCAG 2.2 SC 2.4.11 Focus Not Obscured).
9. THE Bottom_Sheet SHALL change height through CSS only (classes or `--cl-*` custom properties), with no gesture library and no new npm dependency.
10. THE Shell SHALL style themable values (colors, fonts, radii, shadows, spacing) with classes and `--cl-*` custom properties, and SHALL set no themable value through an inline `style` attribute.

### Requirement 7: Hover tooltip

**User Story:** As a user, I want a label when I hover a feature or focus it in the list, so that I can identify it without clicking.

#### Acceptance Criteria

1. WHERE an app config provides a Tooltip_Callback, WHEN the pointer moves onto a feature of an interactive layer, THE Shell SHALL show one Tooltip within 100 ms, anchored at the pointer position, containing the Tooltip_Callback result for that feature's item, and lying fully inside the map viewport.
2. WHERE an app config provides a Tooltip_Callback, WHEN a ranked-list item receives keyboard focus, THE Shell SHALL show the Tooltip for that item within 100 ms, anchored at the feature's representative point (the point coordinate for point features, an interior point for polygon features), lying fully inside the map viewport.
3. WHEN the pointer leaves all interactive-layer features and the Tooltip, or keyboard focus leaves the ranked list, THE Shell SHALL hide the Tooltip within 300 ms.
4. WHEN a user presses Esc while a Tooltip is visible, THE Shell SHALL hide the Tooltip without moving focus and keep the Tooltip hidden until the hovered or focused item changes to a different item.
5. WHILE the pointer is over a visible Tooltip, THE Shell SHALL keep the Tooltip visible and its content unchanged (WCAG 1.4.13 hoverable).
6. WHERE an app config omits the Tooltip_Callback, THE Shell SHALL show no Tooltip.
7. IF the Tooltip_Callback throws or returns an empty string for an item, THEN THE Shell SHALL show no Tooltip for that item and keep hover, focus, and selection behavior unchanged.
8. THE Shell SHALL render Tooltip text exactly equal to the Tooltip_Callback result for the hovered or focused item, for all items (property test).
9. THE Shell SHALL show at most one Tooltip at a time.
10. WHEN a feature becomes the hovered item, by pointer or by ranked-list keyboard focus, THE Shell SHALL paint that feature on the map with a hover style that differs from the selected style in at least one of color, line width, or opacity, and SHALL show the selected style for a feature that is both hovered and selected.

### Requirement 8: Selection highlight and camera

**User Story:** As a user, I want the selected feature clearly marked and in view, so that I can find it after picking it from the list.

#### Acceptance Criteria

1. WHEN a polygon or line feature is selected by map click or from the ranked list, THE Selection_Outline SHALL draw a 3px accent-color line over a halo line that is at least 3px wider and has a `line-blur` greater than 0, both set through feature-state `selected`.
2. WHEN a point feature is selected by map click or from the ranked list, THE Selection_Outline SHALL draw the point with a radius larger than its unselected radius plus an accent-color ring, set through feature-state `selected`.
3. WHEN the selection changes to another feature or is cleared, THE Selection_Outline SHALL remove the highlight from the previously selected feature so that at most 1 feature shows the selected style.
4. WHEN a feature is selected from the ranked list, THE Shell SHALL move the camera with `fitBounds` to the feature's bounds for polygon or line features, or with `easeTo` to the feature's coordinates for point features, using padding equal to the screen area covered by open Cards (viewport 768 CSS px or wider) or by the Bottom_Sheet at its current height (viewport narrower than 768 CSS px).
5. WHEN a feature is selected by map click, THE Shell SHALL leave the camera position and zoom unchanged.
6. WHILE Reduced_Motion is not active, WHEN the Shell moves the camera for a ranked-list selection, THE Shell SHALL use a move duration from 1 ms to 1000 ms.
7. WHILE Reduced_Motion is active, WHEN the Shell moves the camera for a ranked-list selection, THE Shell SHALL move the camera with `jumpTo` or a move with duration 0.
8. FOR ALL selections while Reduced_Motion is active, the camera move duration SHALL be 0 (property test with a mocked map).

### Requirement 9: Legend card

**User Story:** As a user, I want a legend for the active layer, so that I know what colors mean.

#### Acceptance Criteria

1. WHILE a layer is active, THE Shell SHALL render a Legend_Card that shows each class returned by `registry.legend(activeLayerId, data)` as one segment of a stepped bar, in the order returned, with the class's color and a visible text label for each segment.
2. WHERE the active layer's legend contains a class marked `noData`, THE Legend_Card SHALL render that class as its own segment labeled "No data", placed after all value classes.
3. IF `registry.legend()` returns zero classes for the active layer, THEN THE Legend_Card SHALL show an empty-state text label instead of the stepped bar and keep the Layer_Chips operable.
4. THE Legend_Card SHALL show exactly one Layer_Chip per registered layer, labeled with that layer's legend title, or with the layer id if the title is empty.
5. WHEN a user activates a Layer_Chip by pointer click, Enter, or Space, THE Shell SHALL set `activeLayerId` to that chip's layer id and update the stepped bar to that layer's legend classes in the same render.
6. THE Shell SHALL use the Layer_Chips as the only rendered layer switcher in place of the LayerPicker, and THE Skeleton SHALL keep the LayerPicker component exported so that existing LayerPicker tests keep passing.
7. THE Layer_Chips SHALL expose the active state to assistive technology through `aria-pressed` or radio semantics, with exactly one chip in the active state at any time.
8. FOR ALL registered layer sets of 1 to 10 layers, the Layer_Chip ids SHALL equal the registered layer ids in registration order (property test).
9. FOR ALL layers and input data, the label, color, `min`, and `max` of each stepped-bar segment SHALL equal the values of the matching class from `registry.legend()` for the same input, and the existing equal-interval break logic SHALL stay unchanged.

### Requirement 10: Loading state

**User Story:** As a user, I want a visible loading placeholder, so that I know data is coming.

#### Acceptance Criteria

1. WHILE data is loading and no earlier load has succeeded, THE Shell SHALL show a Skeleton_Loader in place of the ranked list, with `role="status"`, the visible text "Loading data…", and between 3 and 8 placeholder rows styled with Tokens.
2. WHILE data is reloading after an area change and an earlier load has succeeded, THE Shell SHALL keep the last successful ranked list visible and show the text "Loading data…" in an element with `role="status"`, without replacing the list with a Skeleton_Loader.
3. WHEN loading finishes with success or error, THE Shell SHALL remove the Skeleton_Loader and the loading status text.
4. WHILE Reduced_Motion is active, THE Skeleton_Loader SHALL show no shimmer, transition, or animation, with computed animation and transition durations of 0 ms.
5. IF loading fails, THEN THE Shell SHALL show the existing error state with its message and Retry button, restyled with Tokens, and keep the last successful results visible when there are any.
6. IF loading succeeds with zero results, THEN THE Shell SHALL show the existing empty state, restyled with Tokens.

### Requirement 11: Points layer icons, labels, and clustering

**User Story:** As an app author, I want optional icons, text labels, and clustering on point layers, so that dense point data stays readable.

#### Acceptance Criteria

1. WHERE a Points_Layer definition provides an icon mapping from a feature property value to an image, THE Layer_Registry SHALL register each mapped image once with `map.addImage` before adding the layer, and draw the points with a symbol layer that shows the image mapped to each feature's property value.
2. IF a feature's icon property value has no entry in the icon mapping, or its image fails to register, THEN THE Layer_Registry SHALL draw that feature with the default circle color for the layer, keep drawing all other features, and continue without throwing.
3. WHERE a Points_Layer definition provides a text-label property, THE Layer_Registry SHALL draw that property's value as a text label next to each point, and draw no label and raise no error for a feature whose label property is missing or an empty string.
4. WHERE a Points_Layer definition enables clustering with a maximum cluster zoom (0 to 24) and a cluster radius in screen pixels (1 to 200), THE Layer_Registry SHALL group points into Clusters at zoom levels up to and including the maximum cluster zoom, draw each Cluster as one marker labeled with its point count, and draw individual points at higher zooms.
5. IF a Points_Layer clustering setting falls outside the ranges in criterion 4, THEN THE Skeleton config validation SHALL reject the app config with an error naming the layer and the invalid setting.
6. WHEN a user clicks or taps a Cluster, THE Shell SHALL move the camera to center on the Cluster at that Cluster's expansion zoom and leave the current feature selection unchanged.
7. FOR ALL point sets, every input point SHALL appear exactly once, either inside exactly one Cluster or as one unclustered point, so the sum of Cluster point counts plus the unclustered point count equals the input point count (property test against the clustering model or a mocked source).
8. WHILE a Points_Layer uses icons, labels, or clustering, THE Layer_Registry SHALL keep the existing hover and select feature-state behavior for unclustered points, keyed by the same integer feature ids.
9. WHERE a Points_Layer definition omits icons, labels, and clustering, THE Layer_Registry SHALL draw the layer as a circle layer colored by the configured property, with the same layer type, paint properties, and feature-state behavior as before this change.
10. WHEN the style reloads after a Theme switch, THE Layer_Registry SHALL re-register every mapped image the new style lacks before adding symbol layers, skip images already present without a duplicate-image error, and draw the same icons, labels, and Clusters as before the switch.

### Requirement 12: Motion and reduced motion

**User Story:** As a user sensitive to motion, I want animations off when I ask for reduced motion, so that the UI does not make me unwell.

#### Acceptance Criteria

1. THE Shell, Sunblock, and Detours SHALL set every CSS transition and animation duration to exactly one of the motion duration tokens: fast (150 ms), base (250 ms), or slow (600 ms).
2. WHILE Reduced_Motion is active, THE Shell, Sunblock, and Detours SHALL apply every CSS transition and animation as an instant change, with no intermediate frames, to the same end state that the full-motion version reaches.
3. WHILE Reduced_Motion is active, WHEN the map camera moves to a new target, THE Shell SHALL jump directly to the target view without an animated MapLibre camera transition.
4. WHILE Reduced_Motion is active, THE Shell, Sunblock, and Detours SHALL show loading, empty, and error states as static indicators that remain visible for as long as the state lasts.
5. WHEN the Reduced_Motion preference changes while an app is open, THE Shell SHALL apply the new motion behavior to the next transition, animation, or camera move without a page reload, and keep the user's current selections, weights, and collection contents.

### Requirement 13: Keyboard and target size

**User Story:** As a keyboard user, I want every control reachable and visible on focus, so that I can use both apps without a pointer.

#### Acceptance Criteria

1. THE Shell, Sunblock, and Detours SHALL make every interactive control added or restyled by this spec reachable with Tab and Shift+Tab in DOM reading order, and operable with Enter or Space (buttons, Layer_Chips, toggles) or the arrow keys (sliders), with no keyboard trap (WCAG 2.1.1).
2. WHEN an interactive control receives keyboard focus, THE Shell, Sunblock, and Detours SHALL show a `:focus-visible` indicator at least 2 CSS px thick with a Contrast_Ratio of at least 3:1 against the adjacent background in both Themes (WCAG 2.4.7).
3. WHEN an interactive control receives keyboard focus, THE Shell, Sunblock, and Detours SHALL keep at least part of the focused control and its focus indicator visible, uncovered by any Card, banner, drawer, or Tooltip (WCAG 2.4.11).
4. THE Shell, Sunblock, and Detours SHALL give every interactive control a target of at least 24×24 CSS px, or a 24 CSS px diameter circle centered on an undersized target that does not intersect another target or its circle (WCAG 2.2 SC 2.5.8), with inline text links and MapLibre's built-in map controls as the only exceptions.
5. THE Shell, Sunblock, and Detours SHALL convey every color-coded meaning (choropleth class, category, recommendation, conflict flag, data-mode banner, active Layer_Chip state) with a visible text label, number, or icon as well as color (WCAG 1.4.1).
6. WHILE an itinerary item is picked up with the dnd-kit keyboard sensor, THE Detours app SHALL move the item with the arrow keys, drop the item with Space or Enter, cancel the move with Esc and return the item to its original position, and keep focus on the moved item after the drop or cancel.

### Requirement 14: Sunblock theme and cleanup

**User Story:** As a Sunblock user, I want a civic, Phoenix-feeling look without leftover starter styles, so that the app looks finished.

#### Acceptance Criteria

1. THE Sunblock `config.theme` SHALL set the accent color to `#0f6c73` in the light Theme and `#5fd0cf` in the night Theme, applied through the Skeleton theme mechanism with no per-component color overrides.
2. THE Sunblock priority-score layer SHALL use a warm, color-blind-safe sequential palette running from light sand to deep terracotta (for example ColorBrewer YlOrBr), added to the Named_Palette_Set under a generic name that contains no app name or app-domain word.
3. THE Sunblock tree-canopy layer SHALL use a green sequential palette (low values light, high values dark green) that is a member of the Named_Palette_Set, added under a generic name if absent, and no other Sunblock layer SHALL use that green palette.
4. THE Sunblock per-capita-income layer SHALL use `blues` and the people-of-color layer SHALL use `cividis`, and neither layer SHALL use the priority-score palette, `oranges`, or any palette whose high end is red or orange.
5. THE Sunblock solar-opportunity layer SHALL keep the `oranges` palette, and no two Sunblock choropleth layers SHALL share the same palette.
6. THE Sunblock `src/index.css` SHALL contain none of the Vite starter rules: the 18px root font size, the 56px `h1` size, the purple custom properties, `color-scheme: light dark`, and the `prefers-color-scheme: dark` media block.
7. THE Sunblock app SHALL contain no `App.css` file and none of the starter files `src/assets/hero.png`, `src/assets/react.svg`, and `src/assets/vite.svg`, and no Sunblock source file SHALL import any of them, so that `pnpm typecheck` and `pnpm --filter sunblock build` pass.
8. THE Sunblock `index.html` `<title>` SHALL be exactly "Sunblock".

### Requirement 15: Sunblock city summary

**User Story:** As a planning analyst, I want a citywide summary, so that I can frame one tract against the city.

#### Acceptance Criteria

1. WHEN the Sunblock scored items load or are re-scored, THE City_Summary SHALL show the count of scored tracts, the median `canopy_pct` rounded to one decimal place with a percent sign, and the percentage of tracts with `canopy_pct` strictly below the Canopy_Target (25%), rounded to the nearest whole percent.
2. THE City_Summary SHALL label the Canopy_Target as the City of Phoenix Tree and Shade Master Plan goal, and SHALL use descriptive wording with no claim that canopy levels cause any outcome.
3. THE `data/SOURCES.md` file SHALL contain a row citing the Canopy_Target to the City of Phoenix Tree and Shade Master Plan before Sunblock code uses the value, flagged for user verification of the URL and terms.
4. IF one or more scored tracts have a null `canopy_pct`, THEN THE City_Summary SHALL exclude those tracts from the median and the below-target percentage, and show the excluded tract count.
5. IF no scored tract has a non-null `canopy_pct`, THEN THE City_Summary SHALL show the scored tract count and a "no canopy data" indication in place of the median and the below-target percentage, without showing NaN, Infinity, or 0%.
6. FOR ALL tract sets with at least one non-null `canopy_pct`, the below-target percentage SHALL lie in [0, 100] and equal 100 × (count with `canopy_pct` < 25) ÷ (count with non-null `canopy_pct`), and the median SHALL lie between the minimum and maximum non-null `canopy_pct` (property test).

### Requirement 16: Sunblock tract card and score receipt

**User Story:** As a planning analyst, I want a tract card that leads with the recommendation and shows how the score adds up, so that I can explain the ranking.

#### Acceptance Criteria

1. WHEN a tract is selected, THE Tract_Card SHALL open with the Score_Receipt as its first section, containing a Recommendation_Badge with an inline SVG icon and the text label for the tract's `recommendation_type` (Plant trees, Rooftop solar, Both, Built shade, or Protect existing canopy), followed by the tract's `recommendation_reason` text.
2. IF the selected tract's `recommendation_type` is null, THEN THE Recommendation_Badge SHALL show the text "Not enough data" with its own inline SVG icon, and THE Tract_Card SHALL still render without error.
3. THE Score_Receipt SHALL show the tract score from 0 to 100 with one decimal place, and a stacked bar with one segment for each factor whose points are greater than 0, where each segment's width is that factor's points divided by the tract score and each segment has a text label with the factor name and its points to one decimal place.
4. FOR ALL scored tracts, the sum of stacked-bar segment points SHALL equal the tract score within 0.01, and each segment's width fraction SHALL equal its points divided by the score within 0.001 (property test).
5. IF a factor's contribution is marked `missing` or its points equal 0, THEN THE Score_Receipt SHALL list that factor by name with the text "No data" or "0 points" respectively and draw no segment for that factor, and IF the tract score is 0, THEN THE Score_Receipt SHALL show the text "0 points" in place of the stacked bar.
6. THE Tract_Card SHALL show one comparison bar per factor, comparing the tract's raw value to the city average (the arithmetic mean of that factor's raw value across all loaded tracts that have a value for that factor), with numeric labels and units for both, and SHALL show "No data" for the tract while still showing the city average when the tract's value for that factor is missing.
7. THE Tract_Card SHALL keep the existing WhyPanel table (raw, normalized, weight, points) below the Score_Receipt, with values identical to those in the stacked bar.
8. THE Tract_Card SHALL convey every factor, segment, and recommendation through a text label or icon in addition to color.
9. THE Tract_Card text SHALL use respectful, asset-based wording, with no causal claims (including "causes", "caused by", "due to", "results in") and no deficit labels (including "poor", "blighted", "deficient").

### Requirement 17: Detours theme and markers

**User Story:** As a traveler, I want markers I can see on both basemaps, so that I can spot food and attractions.

#### Acceptance Criteria

1. THE Detours `config.theme` SHALL set accent `#a83506` in the light Theme (Contrast_Ratio at least 5.5:1 against both `surface` and `bg`) and `#ff9466` in the night Theme.
2. THE Detours places layer SHALL color each point by `category_code` from the Tokens categorical palette (Okabe-Ito), with food (code 0) using the first palette color and attractions (code 1) using the second, in place of the sequential `viridis` palette.
3. THE Detours CategoryKey panel SHALL show, for each category, a swatch whose color equals the color the places layer uses for that category in the active Theme.
4. THE Detours places layer SHALL draw every point with a 1 px or wider outline whose Contrast_Ratio against the active Theme's Tokens bg color is at least 3:1, in both Themes.
5. THE Detours places layer SHALL show a category icon on each unclustered point through the Points_Layer icon option, with one icon for food and a different icon for attractions.
6. WHILE the map zoom is below 10, THE Detours places layer SHALL group points into Clusters through the Points_Layer clustering option (maximum cluster zoom 9), and WHILE the map zoom is 10 or above, THE Detours places layer SHALL show every point unclustered, so that the initial view at zoom 10 shows individual icon markers.
7. WHEN a user selects an unclustered place marker, THE Detours app SHALL select that place in the same way the Detours app did before icons and clustering were added.

### Requirement 18: Detours itinerary on the map

**User Story:** As a traveler, I want my stops numbered and connected on the map, so that I can see each day's route.

#### Acceptance Criteria

1. THE Detours app SHALL draw exactly one Stop_Pin for each Stop in each shown day (day 1 to day 3), placed at the Stop's `[lng, lat]` coordinates, numbered 1 to N by position within its day, and colored with that day's Day_Color.
2. WHEN a day has 2 or more Stops, THE Detours app SHALL draw exactly one Route_Line for that day connecting its Stops in itinerary order, colored with that day's Day_Color.
3. IF a day has 0 or 1 Stops, THEN THE Detours app SHALL draw no Route_Line for that day and keep showing that day's Stop_Pin, if any, without error.
4. THE Detours app SHALL label each Route_Line as straight-line distance, with a total in miles computed by haversine over consecutive Stops, and SHALL make no routing API call.
5. FOR ALL itineraries of 1 to 3 days, each day's Route_Line vertex sequence SHALL equal that day's Stop coordinates in itinerary order, in `[lng, lat]` order (property test).
6. WHEN a Stop is added, removed, reordered within a day, or moved between days, THE Detours app SHALL update the Stop_Pins, Stop numbers, and Route_Lines to match the itinerary on the next render, with no Stop_Pin or Route_Line left over from the previous state.
7. WHEN the map style reloads (for example, on a Theme switch), THE Detours app SHALL show the same Stop_Pins and Route_Lines as before the reload, drawn below the basemap labels.
8. THE Skeleton SHALL provide the Map_Overlay as an optional, generic extension point that accepts app-supplied GeoJSON sources and MapLibre layer specs, mounts them below the Label_Layer, and re-mounts them after every `style.load`, and THE Detours app SHALL draw Stop_Pins and Route_Lines through the Map_Overlay; the Map_Overlay code SHALL contain no itinerary, Stop, or day names.
9. THE Detours itinerary list SHALL show the day number and Stop number next to each Stop, equal to the number on that Stop's Stop_Pin.

### Requirement 19: Detours itinerary list

**User Story:** As a traveler, I want travel times between stops and a non-drag way to reorder, so that I can plan by keyboard or single pointer.

#### Acceptance Criteria

1. WHILE a day contains two or more Stops, THE Detours itinerary list SHALL show exactly one Travel_Chip between each pair of consecutive Stops in that day, displaying the later Stop's existing `travelMinFromPrevious` value as a whole number of minutes with the unit "min", and SHALL show no Travel_Chip before the first Stop of a day.
2. WHEN the user activates the ↑ or ↓ button on an itinerary row, THE Detours itinerary row SHALL move that Stop exactly one position earlier (↑) or later (↓) within its day, leaving every other Stop in its day in the same relative order, and each button SHALL have an accessible name that includes the direction and the Stop's label.
3. WHEN the user chooses a day in a row's move-to-day select, THE Detours itinerary row SHALL move the Stop to the last position of the chosen day, where the select lists only the currently shown days (1 to 3), shows the Stop's current day as selected, and leaves the itinerary unchanged when the current day is chosen.
4. WHEN a Stop moves through the ↑ / ↓ buttons or the move-to-day select, THE Detours app SHALL announce the Stop's label, the destination day label, and the Stop's new 1-based position through the same live region used for drag-and-drop announcements.
5. IF a Stop is first in its day, THEN THE Detours itinerary row SHALL disable the ↑ button.
6. IF a Stop is last in its day, THEN THE Detours itinerary row SHALL disable the ↓ button.
7. FOR ALL itineraries of 1 to 3 days and every ↑, ↓, or move-to-day move, the set of Stop ids, the total Stop count, and the membership of days not involved in the move SHALL be unchanged after the move, and each Stop SHALL appear in exactly one day (property test).
8. THE Detours side content SHALL show a single ranked list of places with an Add control per row, replacing the duplicate "Ranked places" list, with no change to add behavior: the target-day choice, the disabled Add control and "In itinerary" label for places already added, and the add announcement SHALL work as they do today.
9. THE Detours app SHALL style itinerary and ranked-list controls with classes, and the Detours stylesheet SHALL contain no `aria-label` attribute selectors.
10. WHEN a Stop moves through the ↑ / ↓ buttons or the move-to-day select, THE Detours itinerary row SHALL keep keyboard focus on the control that was used, or on the moved Stop's other enabled move control if the used control became disabled.
11. IF a button or select move cannot be applied, THEN THE Detours app SHALL leave the itinerary unchanged and announce through the live region that the Stop could not be moved.
12. THE Detours itinerary row SHALL render each ↑, ↓, move-to-day, and Remove control with a target of at least 24×24 CSS px and a visible `:focus-visible` ring (WCAG 2.2 SC 2.5.7 and 2.5.8).

### Requirement 20: Detours signature moment (Pin_Drop)

**User Story:** As a traveler, I want Auto-plan to visibly build my trip, so that the result feels made for me.

#### Acceptance Criteria

1. WHEN a user confirms Auto-plan, THE Detours app SHALL reveal Stop_Pins one at a time in itinerary order (all Day 1 Stops in list order, then Day 2, then Day 3), with 80 ms (±20 ms) between one pin and the next.
2. WHEN a Stop_Pin is revealed during Pin_Drop, THE Detours app SHALL show the matching Stop in its day list at the same step, so that the number of visible Stops in the day lists always equals the number of visible Stop_Pins.
3. WHILE Reduced_Motion is active, WHEN a user confirms Auto-plan, THE Detours app SHALL show all Stop_Pins and all day-list Stops in one update, with no stagger delay and no pin animation.
4. WHEN the Pin_Drop finishes, THE Detours app SHALL show the same itinerary that buildAutoPlan returns for the same inputs: the same Stops, assigned to the same days, in the same order.
5. IF the user reorders or moves a Stop, starts Auto-plan again, or changes the radius, days, or interest weights before the Pin_Drop finishes, THEN THE Detours app SHALL end the Pin_Drop at once, show the complete Auto-plan itinerary and all its Stop_Pins, and then apply the user's action to that itinerary.
6. IF the user declines the Auto-plan confirm prompt, THEN THE Detours app SHALL run no Pin_Drop and leave the existing itinerary and Stop_Pins unchanged.
7. IF buildAutoPlan returns no Stops, THEN THE Detours app SHALL run no Pin_Drop and show the itinerary empty state.

### Requirement 21: Detours data attribution in the new layout

**User Story:** As a traveler, I want to see where ratings come from, so that I can trust or discount them.

#### Acceptance Criteria

1. WHILE Detours data mode is live, THE Detours Tooltip SHALL show the place name and category only, with no rating value; THE Detours place Card SHALL show the rating bubble image (`ratingImageUrl`) and the text "Tripadvisor" next to the rating; and THE Detours side content SHALL keep the Tripadvisor attribution footer visible whenever live data is shown.
2. WHILE Detours data mode is live, THE Detours app SHALL show in the place Card a "Powered by Tripadvisor" attribution link and a link to the selected place's listing (`webUrl`), both opening in a new browser tab.
3. IF a live place has no `ratingImageUrl` or no `webUrl`, THEN THE Detours app SHALL leave out the missing image or link for that place, still show its numeric rating and the Tripadvisor attribution text, and show no broken image or empty link.
4. WHILE Detours data mode is demo, THE Detours app SHALL show the banner "Demo data: live Tripadvisor ratings unavailable." at all times, and SHALL show a "Demo ratings" label next to every rating shown, including in the place Card and the ranked list; the Tooltip shows no rating and therefore carries no "Demo ratings" label.
5. WHILE Detours data mode is demo, THE Detours app SHALL show no Tripadvisor attribution, rating bubble images, or Tripadvisor listing links.
6. WHEN Detours data mode changes between live and demo, THE Detours app SHALL update the banner, rating labels, and attribution in the ranked list and the place Card to match the new mode, with no reload.
7. THE Detours app SHALL NOT write Tripadvisor content (names, ratings, reviews, coordinates, image URLs, or listing URLs) to browser storage from the Tooltip or the place Card.
8. THE Detours page SHALL keep `<meta name="robots" content="noindex">` in its HTML head.

### Requirement 22: Skeleton genericity and change accounting

**User Story:** As a maintainer, I want skeleton changes generic and listed, so that the template stays reusable.

#### Acceptance Criteria

1. THE Skeleton SHALL contain no whole-word, case-insensitive occurrence of an app name or app-domain word (tree, trees, canopy, tract, tracts, solar, restaurant, restaurants, review, reviews, Tripadvisor, itinerary, itineraries, Sunblock, Detours) in any file under `skeleton/src/`, so that substrings such as "contract" do not count as matches.
2. THE Skeleton SHALL contain no import or re-export whose module specifier references `apps/`, `@cartolage/sunblock`, or `@cartolage/detours`.
3. WHEN `pnpm test` runs, THE Skeleton boundary test SHALL fail and report the offending file and the matched word or import if criterion 1 or 2 is violated, and SHALL pass otherwise.
4. THE Skeleton SHALL export every new option type and function added by this spec (Tooltip_Callback, Points_Layer icon, label, and clustering options, Map_Overlay, Basemap_Overrides, and new token fields) from `skeleton/src/index.ts`, so that an app can import each of them from `@cartolage/skeleton` without a deep path and `pnpm typecheck` passes.
5. WHERE a new Skeleton option is added by this spec, THE Skeleton SHALL keep that option optional, so that an app config that omits the option passes `pnpm typecheck` and renders the same as before this spec.
6. THE Implementation_Report SHALL list every file under `skeleton/` that this spec changed, with a one-line description of each change, and SHALL include the verbatim output of `git diff --stat -- skeleton/`, with every file in that output appearing in the list.

### Requirement 23: Regression safety

**User Story:** As a maintainer, I want the polish to break nothing, so that the demo still works on Friday.

#### Acceptance Criteria

1. WHEN a task is marked finished, THE repository SHALL exit with code 0 from both `pnpm typecheck` and `pnpm test` (Vitest single run), each run from the repo root.
2. IF `pnpm typecheck` or `pnpm test` exits non-zero after a task's changes, THEN THE task SHALL stay unfinished until the failure is fixed, and the failing code, test, or requirement SHALL be investigated before any test is changed.
3. THE implementation SHALL keep every test that existed before the ui-polish spec, deleting none of them, with no test skipped, marked `.only` or `.todo`, or stripped of assertions, and no property test with a reduced run count or narrowed generators.
4. IF an existing test asserts on copy or markup that a ui-polish requirement changes, THEN THE implementation SHALL update only the expected copy or markup values in that test to the text that requirement specifies, and the test SHALL keep checking the same behavior with at least as many assertions as before.
5. THE implementation SHALL leave the `dependencies`, `devDependencies`, and `peerDependencies` entries of every `package.json` in the workspace unchanged, and SHALL add no new package to the lockfile.

### Requirement 24: Theme ornaments (shared)

**User Story:** As a user, I want each theme to have its own playful character, so that the apps are memorable and fun to use.

#### Acceptance Criteria

1. THE Skeleton SHALL provide an optional generic Ornament_Set config per Theme, keyed by exactly these Ornament_Roles: `brandMark`, `themeToggleIcon`, `divider`, `loader`, `emptyState`, `errorState`, `legendSegment` (shape of stepped-bar segments), `connectorPattern` (line pattern for paths and outlines), `clusterMarker`, `tooltipCap`, and `noDataHatch`, with every asset supplied as inline SVG.
2. THE Skeleton SHALL ship a default night Ornament_Set (Boneyard: bone dividers, vertebra legend segments joined by cartilage discs, bone-and-cartilage connector pattern, moon theme toggle, rattling-bones loader, cobweb no-data hatch) and a default light Ornament_Set (Bloom: vine dividers, leaf legend segments on a stem, vine-and-leaf connector pattern, sun-and-flower theme toggle, sprouting-seed loader, seed-dot no-data hatch), with none of the words tree, trees, canopy, tract, solar, restaurant, review, itinerary, Sunblock, Detours, or Tripadvisor in either default's identifiers, file names, or SVG content.
3. WHERE an app supplies its own Ornament_Set entry for an Ornament_Role, THE Shell SHALL use the app entry for that Ornament_Role and the default entry for every Ornament_Role the app omits.
4. THE Shell SHALL mark every decorative ornament `aria-hidden="true"`, keep ornaments out of the keyboard tab order, and keep all existing visible text, accessible names, banner text, and button names unchanged.
5. THE Shell SHALL let the `legendSegment` ornament change only segment shape, leaving segment color, segment count, segment order, and labels identical to the un-ornamented legend.
6. WHEN the map fires `style.load`, THE Map_Shell SHALL rasterize the active Theme's `connectorPattern`, `clusterMarker`, and `noDataHatch` SVGs to Map_Ornaments via canvas and register each with `map.addImage` before the layers that reference them render.
7. WHEN the user switches Theme, THE Shell SHALL replace every DOM ornament and every registered Map_Ornament with the new Theme's assets, with no ornament from the previous Theme remaining visible after the switch completes.
8. IF rasterizing or registering a Map_Ornament fails, THEN THE Map_Shell SHALL render the affected layer with its un-ornamented style (solid line, plain circle marker, or flat no-data fill), keep all data features visible and clickable, and show no error to the user.
9. WHILE Reduced_Motion is active, THE Shell SHALL render the loader, theme-toggle morph, and pattern growth ornaments in their end state with no animation.
10. FOR ALL Ornament_Roles and both Themes, the default Ornament_Set SHALL define a non-empty asset (property test).
11. THE Skeleton SHALL keep cluster counts and any other text drawn on ornaments at a Contrast_Ratio of at least 4.5:1 against the underlying ornament fill in both Themes.
12. WHERE the night map-edge fog vignette is enabled, THE Map_Shell SHALL draw the vignette with `pointer-events: none`, confine the vignette to the outer 10% of the map's width at the left and right edges and the outer 10% of the map's height at the top and bottom edges, and leave the central area untinted.
13. WHILE Reduced_Motion is inactive, THE Shell SHALL finish the theme-toggle morph within 500 ms and the pattern growth animation within 1,000 ms.

### Requirement 25: Sunblock themed iconography

**User Story:** As a planning analyst, I want Sunblock's icons to match the theme, so that the tool feels lively while staying respectful.

#### Acceptance Criteria

1. WHILE the Theme is `night`, THE Recommendation_Badge SHALL show exactly one icon per recommendation: friendly haunted tree (Plant trees), moonlit panel with bat (Rooftop solar), haunted tree plus panel (Both), cobwebbed ramada (Built shade), tree guarded by a lantern ghost (Protect existing canopy), and ghost question mark (Not enough data, shown when the recommendation is null).
2. WHILE the Theme is `light`, THE Recommendation_Badge SHALL show exactly one icon per recommendation: blooming palo verde (Plant trees), sunflower panel (Rooftop solar), palo verde plus panel (Both), vine-covered ramada (Built shade), palo verde ringed with wildflowers (Protect existing canopy), and seed packet (Not enough data).
3. THE Recommendation_Badge SHALL keep its existing text label, unchanged and visible next to the icon in both Themes, so that the icon is never the only carrier of the recommendation, and SHALL render each icon as decorative and hidden from assistive technology with a shape that differs from every other recommendation's icon in the same Theme.
4. WHEN the Theme switches, THE Sunblock app SHALL replace every themed icon, phase icon, Score_Receipt bar style, and City_Summary frame with the new Theme's version without a page reload, keeping visible text, numbers, and the selected tract unchanged.
5. THE Sunblock app SHALL show one phase icon in each shortlist phase header next to the existing, unchanged "Phase N" text: crescent, half, and full moon for Phases 1–3 in the night Theme; seed, sprout, and bloom for Phases 1–3 in the light Theme.
6. THE Score_Receipt SHALL draw its stacked-bar segments as bones joined by cartilage in the night Theme and as stem segments with leaves in the light Theme, with segment widths, colors, order, labels, and point values equal to those shown before theming.
7. THE City_Summary SHALL frame its tiles with a lantern frame in the night Theme and a planter frame in the light Theme, with the tile numbers and labels unchanged.
8. THE Sunblock app SHALL apply spooky and floral motifs to tool controls only, with no motif describing residents or neighborhoods: no skull or bone icon appears inside or next to any income or % people of color value, and no tract, recommendation, or demographic text contains themed words (for example "dead", "haunted", "dying", "cursed", "graveyard").
9. THE Sunblock app SHALL draw every themed icon and frame stroke that carries meaning with a Contrast_Ratio of at least 3:1 against its adjacent background in both Themes.
10. WHILE Reduced_Motion is inactive, WHEN the Score_Receipt opens, THE Sunblock app SHALL animate the bones assembling (night Theme) or the stem growing (light Theme) across the stacked bar, finishing within 600 ms, with the final bar matching criterion 6.
11. WHILE Reduced_Motion is active, WHEN the Score_Receipt opens, THE Sunblock app SHALL show the final stacked bar immediately, with no animation.

### Requirement 26: Detours themed iconography

**User Story:** As a traveler, I want the map and plan to look playful in each theme, so that planning feels fun.

#### Acceptance Criteria

1. THE Detours places layer SHALL use theme-specific category icons (night Theme: a cauldron for food and a lantern ghost for attractions; light Theme: a prickly-pear plate for food and a saguaro blossom for attractions), with the two icons in each Theme having different silhouettes so that the categories differ in grayscale, and with the Okabe-Ito category colors and the text category key unchanged.
2. THE Detours app SHALL draw Stop_Pins as bone tags in the night Theme and as flowers with Day_Color petals in the light Theme, each showing its stop number with a Contrast_Ratio of at least 4.5:1 against the pin fill (dark text where the Day_Color is light, for example Okabe-Ito yellow), verified by a property test over every Day_Color in both Themes.
3. THE Detours app SHALL draw each Stop_Pin with an outline whose Contrast_Ratio against the active Theme's basemap background is at least 3:1, for every Day_Color in both Themes.
4. THE Detours app SHALL draw each Route_Line in its Day_Color as bone segments joined by a cartilage disc at each Stop in the night Theme, or as a vine with leaves in the light Theme, with vertex order unchanged.
5. THE Detours app SHALL generate exactly one route pattern Map_Ornament for each Day_Color (Day 1–3) in each Theme, six images in total, and register each with the map before the Route_Lines that use it are drawn.
6. IF a themed Stop_Pin or route pattern image fails to generate or register, THEN THE Detours app SHALL fall back to a plain numbered circle pin or a solid Day_Color line for the affected item, keep the map interactive and the itinerary unchanged, and show no error to the user.
7. THE Detours app SHALL show a small bone icon (night Theme) or leaf icon (light Theme) in each Travel_Chip beside the unchanged "N min" text.
8. THE Detours app SHALL show a themed icon in each day header beside the unchanged day label: crescent, half, and full moon for Days 1–3 in the night Theme; morning, midday, and evening blooms for Days 1–3 in the light Theme.
9. THE Detours app SHALL show a cobwebbed hourglass icon (night Theme) or a wilting flower icon (light Theme) in the conflict flag beside the unchanged "Runs past end of day" text.
10. WHILE Reduced_Motion is inactive, WHEN Pin_Drop runs, THE Detours app SHALL animate each Stop_Pin in stop order and then draw the Route_Line segment to that Stop_Pin, with each pin's animation starting at its Requirement 20 reveal step (80 ms ±20 ms stagger) and running inside that stagger sequence: in the night Theme each pin rises from the ground with a rattle rotating it no more than 10°, and in the light Theme each pin blooms open; each pin's animation SHALL finish within 400 ms, and the whole sequence within 2,000 ms for any plan of up to 3 days.
11. WHILE Reduced_Motion is active, WHEN Pin_Drop would run, THE Detours app SHALL show all Stop_Pins and Route_Lines in their final state at the same moment, with no motion.
12. WHEN the user switches Theme, THE Detours app SHALL swap every themed icon, Stop_Pin, and route pattern to the new Theme's set without reloading place data, keeping Stop order, day assignment, and the selected place unchanged.
13. THE Detours app SHALL keep the existing visible text and accessible names of the Auto-plan button, the demo banner, and the Tripadvisor attribution (including bubble rating images and listing links), and SHALL mark every themed icon `aria-hidden="true"` so that no themed icon adds to any accessible name.
