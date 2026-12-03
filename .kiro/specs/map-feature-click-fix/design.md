# Map Feature Click Fix Bugfix Design

## Overview

Map interaction in the skeleton is incomplete. `MapShell` forwards clicks and hovers to the shell, but it never clears the selection on an empty click, never changes the cursor, queries hidden layers, and nothing draws a selection outline on the map. The ranked list is the only place a selection is visible. The side column also has a layout problem: `RankedList` is an unbounded `<ul>` that never scrolls the selected item into view, so a map selection can leave the selected item out of sight and the "Why" panel and app panels sit far below the fold.

This revision grounds the fix in the real code. Reading `MapShell`, `AppShell`, the layer registry, the store, `RankedList`, `SidePanel`, `shell.css` and the maplibre-gl 5.24.1 source gives these results:

- The layer id, source id and feature id wiring is consistent for all three layer types. The ID-mismatch, stale-closure and timing hypotheses in the earlier draft are refuted by static reading.
- Clauses 1.3, 1.5, 1.6 and 1.7 are proven defects: the code has no cursor handling, no clear path, no visibility check and no `selected` feature-state.
- Clauses 1.8 and 1.9 are proven defects: `RankedList.tsx` has no `scrollIntoView` call, and neither it nor `shell.css` sets a height bound on the list.
- Static reading does not show why a click on a visible feature would fail to reach `onSelect` (1.1, 1.2). A reproduction test runs against the unchanged logic first. If it passes, it stays as a regression guard, implementation continues without stopping, and the result goes into the final report for the user's manual confirmation (see Testing Strategy).

The fix lives only in `skeleton/`, is generic, and changes nothing under `apps/`:

1. A pure `pickFeatureId` function (visible layers only, one id).
2. A small `attachMapInteraction` module that owns click, hover and cursor behavior against a map-like object, so it can be tested in Node.
3. A generic selection outline module (`createSelectionOutline`) that draws and updates a `selected` feature-state outline per source.
4. `AppShell` wiring that drives the outline from the store's `selectedId` and clears the selection on an empty click.
5. A pure `scroll-into-view.ts` helper and a thin effect in `RankedList` that scrolls the selected item into view (`block: 'nearest'`, no animation under reduced motion).
6. A height bound on `.cl-ranked-list` in `shell.css` (about 40vh, internal scroll).

## Glossary

- **Bug_Condition (C)**: Any map interaction, selection, or list layout in which the shell fails to do what 2.1 to 2.9 require (see Bug Details)
- **Property (P)**: The desired behavior for those interactions (see Correctness Properties)
- **Preservation**: Ranked-list selection, theme switching, layer styling, runtime-value updates, hover reporting and layer visibility switching, all unchanged
- **MapShell**: React component in `skeleton/src/map/MapShell.tsx` that owns the MapLibre map and its event handlers
- **AppShell**: React component in `skeleton/src/ui/AppShell.tsx` that loads data, mounts layers on every `style.load`, and connects the map to the Zustand store
- **LayerRegistry**: Object from `createLayerRegistry` in `skeleton/src/layers/registry.ts`. `mount` adds one MapLibre layer per `LayerDef`, under `def.id`
- **interactiveLayerIds**: `LayerRegistry.interactiveLayerIds()`, which returns `defs.map((d) => d.id)`
- **Visible layer**: A layer that exists on the map and whose layout `visibility` is not `"none"`
- **Selection outline**: Two generic layers per source, a line layer for polygons and a circle layer for points. Both draw only where feature-state `selected` is true
- **Feature-state `selected`**: Boolean key set with `map.setFeatureState({ source, id }, { selected })`. It merges with other keys, so it coexists with the runtime-value layer's `class` key
- **Raw id**: `feature.id` as GeoJSON delivers it (an integer). The store holds `String(rawId)`
- **RankedList**: React component in `skeleton/src/ui/RankedList.tsx`. It renders a `<ul role="listbox" tabIndex={0}>` with one `<li role="option">` per item, keyed by `it.id`. It takes `selectedId` as a prop (from `useShellStore` via `SidePanel`)
- **Selected item element**: The `<li>` whose `it.id === selectedId`. Absent when nothing is selected or the id is not in the list
- **List scroll container**: The `ul.cl-ranked-list` element once it has a bounded height and `overflow-y: auto`. The ancestor `.cl-side-col` (`overflow-y: auto`) is a second scroll container
- **Reduced motion**: The `(prefers-reduced-motion: reduce)` media query matches, or `matchMedia` is unavailable (treated as reduced so nothing animates)
- **scroll-into-view helper**: Pure module `skeleton/src/ui/scroll-into-view.ts` that computes scroll options from a reduced-motion flag and scrolls an element-like object if it can

## Bug Details

### Bug Condition

The bug is a set of missing or incorrect map interaction behaviors. Each clause below has its own trigger. C(X) holds when any of them holds.

**Formal Specification:**
```
FUNCTION isBugCondition(input)
  INPUT: input of type MapInteraction =
           Click   { point, visibleHitIds, anyHitIds }
         | Hover   { point, visibleHitIds }
         | Select  { selectedId, source }        // selection changed from the map OR the list
         | StyleLoad { selectedId }               // style swapped (theme change)
         | ListLayout { itemCount, maxHeightBound } // ranked list rendered in the side column
  OUTPUT: boolean

  RETURN
     // 1.1, 1.2, 2.1, 2.4: visible feature clicked, no selection reported
     (input IS Click AND visibleHitIds IS NOT EMPTY AND NOT onSelectCalledOnce(first(visibleHitIds)))
  OR // 1.3, 2.2: hover over a visible feature without a pointer cursor
     (input IS Hover AND visibleHitIds IS NOT EMPTY AND cursor != 'pointer')
  OR // 1.5, 2.5: click with no visible feature leaves the selection unchanged
     (input IS Click AND visibleHitIds IS EMPTY AND NOT selectionCleared)
  OR // 1.6, 2.6: hidden layers are queried, or one feature is reported more than once
     (input IS Click AND (queriedLayers INCLUDES hiddenLayer OR reportedIds.length > 1))
  OR // 1.7, 2.7: no outline for the selected feature, or the previous outline is not cleared
     (input IS Select AND NOT onlySelectedFeatureHasStateTrue(input.selectedId))
  OR // 1.4, 2.3, 2.7: outline lost after a style swap
     (input IS StyleLoad AND input.selectedId != null AND NOT outlineRestored(input.selectedId))
  OR // 1.8, 2.8: selected item exists in the list but is not scrolled into view
     (input IS Select AND input.selectedId != null AND selectedItemElementExists(input.selectedId)
        AND NOT scrolledIntoViewNearest(input.selectedId))
  OR // 1.9, 2.9: list has items but no height bound, so it pushes the panels below it off screen
     (input IS ListLayout AND input.itemCount > 0 AND input.maxHeightBound IS NONE)
END FUNCTION
```

### Examples

- **Hover (1.3)**: The pointer moves over a polygon or point. Expected: canvas cursor is `pointer`. Actual: cursor stays the MapLibre default (`grab`).
- **Empty click (1.5)**: A tract or place is selected, and the user clicks open map. Expected: selection clears. Actual: selection stays; the click handler never reports a clear.
- **Several layers on one source (1.6)**: One source backs five fill layers and only one is visible. Expected: only the visible layer is queried and the feature is reported once. Actual: all five ids are passed to `queryRenderedFeatures`, and nothing checks visibility.
- **List selection (1.7)**: The user selects item 17 in the ranked list. Expected: feature 17 gets an outline on the map. Actual: the map shows no change, because nothing ever sets feature-state `selected`.
- **Theme switch (1.4, 2.7)**: Feature 17 is selected, then the theme changes. Expected: after `style.load`, the outline is back on feature 17. Actual: no outline exists to restore.
- **Click on a visible polygon or point (1.1, 1.2)**: Expected: `onSelect(id)` is called once. Actual: not reproduced by static reading (see Hypothesized Root Cause). The reproduction test settles it.
- **Non-numeric feature id (edge)**: A feature has a string id that cannot carry feature-state. Expected: no crash; selection and panels work, the outline is skipped for that feature.
- **Map selection far down the list (1.8)**: A list of 300 items (each row is roughly 36 to 40 px, so the list is about 11,000 px tall), and the user clicks the feature ranked 240 on the map. Expected: the list scrolls so row 240 is visible, with the least movement (`block: 'nearest'`). Actual: the list does not move; the store changes and the highlighted row is far out of view.
- **Unbounded list (1.9)**: With 300 items the "Why" panel starts about 11,000 px below the top of the list. Expected: the list is capped at about 40vh and scrolls inside itself. Actual: the side column becomes one very long scroll.
- **Reduced motion (2.8)**: The OS reports `prefers-reduced-motion: reduce`. Expected: the scroll is instant (`behavior: 'auto'`). With no preference, the scroll may animate (`behavior: 'smooth'`).
- **No scroll API (edge)**: `scrollIntoView` or `matchMedia` is missing (Node tests, old engines). Expected: no crash, no scroll.

## Expected Behavior

### Preservation Requirements

**Unchanged Behaviors:**
- Clicking a ranked-list item selects it and updates the highlight, "Why" panel and app panels (3.1, 3.6).
- Theme switching still restyles the map and keeps attribution (3.2). Initial load still shows interactive layers with the same styling (3.3).
- Runtime-value score pushes still recolor via feature-state `class` and never add or remove layers or sources (3.4).
- With no interactive layers registered, map clicks and moves raise no errors (3.5).
- A click on a feature of a visible layer reports exactly one id (3.7).
- Hover is reported only when the hovered id changes, and `null` is reported when the pointer leaves the map (3.8).
- `registry.setVisible` and `applyActiveLayer` still switch visibility with `setLayoutProperty` only (3.9).
- `registry.mount` is not modified, so the existing assertions on `addLayer` call counts keep holding.
- Ranked-list keyboard handling is unchanged (3.10): the list keeps `role="listbox"`, `tabIndex={0}`, `aria-activedescendant`, and the same `onKeyDown` keys (ArrowDown, ArrowUp, Home, End, Enter, Space), `onFocus`, `onBlur` and `onMouseLeave` handlers. The skeleton list does not reorder items; reordering lives in app panels and is not touched. The new scroll never calls `focus()`, so focus stays where it was.
- Ranked-list content and order are unchanged (3.11): `items` order, `key={it.id}`, and each row's rank, label and score are the same.
- A click on a list item still calls `onSelect(it.id)` exactly once (3.12). The scroll runs in an effect after the render that follows the store update; it cannot call `onSelect` and cannot change the selection.
- Under `prefers-reduced-motion: reduce` the scroll stays instant (3.13). The existing `shell.css` reduced-motion block (`scroll-behavior: auto !important`) stays, and the helper passes `behavior: 'auto'` explicitly, because an explicit `behavior: 'smooth'` would override that CSS.

**Scope:**
Everything that is not a map click, a map hover, a selection/style change, the ranked list's scroll position, or the ranked list's height is untouched: weight sliders, ranking, area controls, data loading and error states, the `DataMode` banner, exports. No file under `apps/` changes.

## Hypothesized Root Cause

Each question was answered from the code.

**Q1. Why does a map click fail today?**

Checked and found consistent:
- **Layer ids match.** `registry.mount` calls `map.addLayer({ id: def.id, ... })` for all three types: `runtime-value` and `choropleth` add a `fill` layer, `points` adds a `circle` layer. `interactiveLayerIds()` returns `defs.map((d) => d.id)`. `MapShell.queryIds()` filters those with `map.getLayer(id) !== undefined`.
- **`interactiveLayerIds` is stable and complete.** `AppShell` builds it with `useMemo(() => layerRegistry.interactiveLayerIds(), [layerRegistry])`. The registry is built in a `useMemo` that registers every `config.layers` def before returning, so the list is never partial. It is rebuilt only when `tokens` or `config.layers` change (theme switch).
- **Handler timing is fine.** `MapShell` registers `click`, `mousemove` and `mouseout` once in a mount-only effect. The handlers read `latest.current.props` at event time, so `interactiveLayerIds`, `onSelect` and `onHover` are never stale. `queryIds()` re-checks `getLayer` on every event, so layers that mount later are picked up.
- **Feature ids are consistent.** Both fixtures use sequential positive integer `Feature.id` values (pipelines `assignFeatureIds` and `buildPlacesFile`). There is no `promoteId` and no vector source. MapLibre returns `feature.id` as a number for GeoJSON sources, `featureIdOf` returns it, `handleSelect` stores `String(id)`, and `toItem` produces `String(feature.id)` for both apps. This matches the ranked-list ids. Feature-state already works on these ids (the runtime-value layer recolors through `setFeatureState({ source, id })` with the same integers).
- **React StrictMode** (used by both apps) runs the mount effect twice. The first map is removed; `onReady` is called with the second map last, so `AppShell` holds the live map.
- **Theme switch.** `MapShell` calls `map.setStyle(url)` with MapLibre's default `diff: true`. In maplibre-gl 5.24.1 (`Map._diffStyle`, `Style.setState`) the URL is fetched and diffed against the current serialized style, which includes layers and sources added at runtime. The diff removes them and then fires `style.load`. `AppShell.mountAll` already re-adds layers on that event. Event handlers live on the map object and survive. This was read from the library source and not run in a browser.

Proven defects (grep and code evidence):
- **1.3**: `getCanvas` and `cursor` do not appear in `MapShell` or anywhere in `skeleton/src` except two `cursor: pointer` styles on DOM buttons and list items.
- **1.5**: `onClick` calls `onSelect` only when `id !== null`. There is no else branch and no clear callback on `MapShell` or `AppShell`.
- **1.6**: `queryIds()` checks `getLayer` but never `getLayoutProperty(id, 'visibility')`. Sunblock registers five layers on one source and hides four of them (`applyActiveLayer`), and all five ids are passed to the query.
- **1.7**: The string `selected` does not appear as a feature-state key anywhere in `skeleton/src`. `useShellStore.selectedId` is read by `SidePanel`, `RankedList` and `WhyPanel`, never by the map.
- **1.8**: `RankedList.tsx` has no `scrollIntoView` call, no ref to any `<li>`, and no effect on `selectedId`. Items are rendered as `<li key={it.id}>` inside one `<ul>`. The selected item gets the `cl-selected` class and `aria-selected`, which only restyle it.
- **1.9**: `.cl-ranked-list` has no rule in `shell.css` except the `:focus-visible` outline, and the `<ul>`'s inline style sets only `listStyle`, `margin` and `padding`. The list is a flex item in `.cl-side-panel` (a column flex container with auto height) inside `.cl-side-col` (`overflow-y: auto`), so it grows to its full content height and the side column becomes the only scroller.

Not explained by the code:
- **1.1 and 1.2** (click on a visible polygon or point reports nothing). Reading the code, a click on a visible feature reaches `onSelect(id)` and then `select(String(id))`. If the reproduction test passes on the current logic, the reported symptom is not a handler bug.

Best explanation for the reported symptom: the "Why" panel and app panels render below `RankedList`, which is unbounded (1.9) and never scrolls the selected item into view (1.8). A successful map click changes the store, but the visible change is far below the fold. Combined with the missing cursor (1.3) and outline (1.7), the map gives no feedback at all. The fix covers all four. Whether a click already selects in the browser is confirmed by the user after the work (see Testing Strategy, gate).

Ranked by what the evidence supports:
1. Missing map feedback (1.3, 1.7) plus the unbounded list and missing scroll (1.8, 1.9) explain "nothing happens".
2. Everything else in the earlier hypotheses (id mismatch, stale closure, mount timing, runtime-value interference) is refuted.

### Side column layout (read from the code)

Verified by reading:
- Scroll container for the list: after the fix, `ul.cl-ranked-list`. It is also the focusable element (`tabIndex={0}`). Its `onKeyDown` calls `preventDefault()` for the arrow keys, Home, End, Enter and Space, so the browser's own keyboard scrolling does not run for those keys. PageUp and PageDown are not handled and still scroll it.
- Outer scroller: `.cl-side-col` is `display: flex; flex-direction: column; min-height: 0; overflow-y: auto; padding: 12px` inside `.cl-shell` (`height: 100vh`, a two-column grid). Its single child `.cl-side-panel` is a column flex container with auto height and `gap: 12px`. Because that height is content-based, a `max-height` on the list takes effect directly. No `flex-shrink` or `min-height: 0` change is needed on the list.
- Side-panel order: header with `ThemeToggle`, `DataModeBanner`, optional app controls, `LayerPicker`, `WeightSliders`, `RankedList`, `WhyPanel`, app panels. The list is below the sliders and above the panels the user wants to see.
- Tokens (`SHARED` in `tokens.ts`): spacing md 12 px, sm 8 px; type md 14/20 px, lg 18/26 px.

Estimated by arithmetic, not measured (the agent does not run dev servers). At 1280x800 the side column content box is about 776 px tall (800 minus 2 × 12 px padding). For Sunblock, the blocks above the list are roughly: header 32, banner 32, layer picker with 5 radios 154, weight sliders for 4 factors plus reset button 220, plus five 12 px gaps, for about 500 px. A list at 40vh is 320 px. That puts the top of the "Why" panel at about 820 px, which is below the 776 px fold. Detours adds app controls and a category key above the list, so it is worse. This means a 40vh list alone probably does not make the "Why" panel visible without scrolling the side column in either app. Requirement 2.9 fixes the bound at about 40vh, so the design uses it and treats the 1280x800 outcome as a manual check (see Testing Strategy). The single CSS value is the tuning lever if the check shows the panel is still below the fold.

Short viewports: `max-height: max(40vh, 8rem)` keeps at least about three rows (a row is about 36 to 40 px) when 40vh would be smaller than 128 px. Below roughly 320 px of viewport height the list is taller than 40vh, and the side column's own `overflow-y: auto` keeps every control reachable.

Narrow viewports (`max-width: 720px`): the shell becomes one column with the side column in the lower 50vh, so a 40vh list fills most of it. 2.9 names only 1280x800, so no media rule is added. This is part of the manual check.

Known limitation (not in the clauses): the keyboard "active" option moves with the arrow keys but is not the selected item. The new scroll follows `selectedId` only, so with a bounded list a keyboard user can arrow past the visible rows before pressing Enter. Before the fix the same movement was equally off screen inside the long side column. Scrolling the active option would be a small follow-up using the same helper; it is not in this fix and is listed in the final report.

## Correctness Properties

Property 1: Bug Condition - Map Feature Click Selection

_For any_ map click event where at least one interactive feature on a visible layer exists at the click point, the fixed interaction handler SHALL call `onSelect` exactly once with the id of the first such feature (topmost first), regardless of which interactive layer it comes from (runtime-value, choropleth or points).

**Validates: Requirements 2.1, 2.4**

Property 2: Preservation - Non-Map Interactions and Existing Behavior

_For any_ input that is not covered by Properties 1 and 3 to 9 (ranked-list selection, theme change, weight change, runtime-value push, layer visibility switch, no-layers click, hover change reporting, list keyboard use, list re-ranking), the fixed code SHALL produce the same observable behavior as the original code, with these additions only: a list selection also drives the map outline (Property 7), the selected item is scrolled into view (Property 8), and the list height is bounded (Property 9). The list's items, order, keys, keyboard handlers, focus handling, and the single `onSelect` call per click stay as they were.

**Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10, 3.11, 3.12, 3.13**

Property 3: Hover Feedback - Pointer Cursor on Hover

_For any_ map hover event, the fixed handler SHALL set the canvas cursor to `pointer` when an interactive feature on a visible layer is under the pointer, and SHALL reset it to the default (empty string) when none is, and when the pointer leaves the map.

**Validates: Requirements 2.2**

Property 4: Theme Switch Preservation - Interactive Layer Maintenance

_For any_ style swap (`style.load`) after which layers have been removed and re-added, the fixed code SHALL keep map click and hover handling working with no re-registration, and SHALL re-add the selection outline layers and re-apply feature-state `selected` for the stored selection.

**Validates: Requirements 2.3, 2.7**

Property 5: Empty Click Clears Selection

_For any_ map click where no interactive feature on a visible layer is under the point (empty map, or only hidden layers), the fixed handler SHALL call `onClear` exactly once and SHALL NOT call `onSelect`.

**Validates: Requirements 2.5**

Property 6: Visible Layers Only, One Result

_For any_ set of interactive layers with arbitrary visibility, and any list of rendered features (including features from hidden layers and the same feature reported by several layers), `pickFeatureId` SHALL never return an id that only appears on hidden layers, SHALL return at most one id, and SHALL return the same id for the same input. When every returned feature carries the same id, the result SHALL be that id for any feature order.

**Validates: Requirements 2.6, 3.7**

Property 7: Single Selected Outline

_For any_ sequence of selections (from the map or from the list), clears, data reloads and style swaps, the selection outline SHALL leave at most one feature with feature-state `selected: true` per map. After the last operation, exactly one feature has it when the final selected id names a feature with an integer raw id in the mounted data, and none otherwise. Feature-state keys other than `selected` SHALL be left untouched.

**Validates: Requirements 2.7, 3.4, 3.6**

Property 8: Scroll Selected Item Into View - Options and Safety

_For any_ reduced-motion flag and any target (null, an object without `scrollIntoView`, or an object with `scrollIntoView`), `scrollIntoViewIfPresent` SHALL never throw; SHALL call `scrollIntoView` at most once and only when the target has it; SHALL pass `block: 'nearest'` on every call; SHALL pass `behavior: 'auto'` whenever the flag says reduced motion (and `'smooth'` otherwise); and SHALL call no other member of the target (in particular never `focus`). `prefersReducedMotion` SHALL return the media query's `matches` when `matchMedia` exists and `true` when it does not. In `RankedList`, the helper SHALL run when `selectedId` changes, so a selection made on the map and a selection made in the list both scroll the selected item.

**Validates: Requirements 2.8, 3.10, 3.12, 3.13**

Property 9: Bounded List Height

_For any_ ranked list length and any viewport height, the `.cl-ranked-list` rule in `shell.css` SHALL bound the list's height to about 40vh (`max-height: max(40vh, 8rem)`) and SHALL scroll the overflow inside the list (`overflow-y: auto`), so the list never grows the side column by more than that bound and the "Why" panel and app panels sit directly below it. The reduced-motion block in `shell.css` SHALL keep `scroll-behavior: auto`.

**Validates: Requirements 2.9, 3.11, 3.13**

## Fix Implementation

### Changes Required

All changes are in `skeleton/`. No file under `apps/` changes. New code must not use the words banned by `skeleton/src/boundary.test.ts` (tract, canopy, solar, restaurant, review, itinerary, Tripadvisor, and so on).

**File (new)**: `skeleton/src/map/pick.ts`

**Function**: `pickFeatureId(map, point, interactiveLayerIds)`. `map` is a minimal structural type with `getLayer`, `getLayoutProperty` and `queryRenderedFeatures`, so tests can pass a fake.

**Specific Changes**:
1. **Visible layer filter**: keep ids where `map.getLayer(id) !== undefined` and `map.getLayoutProperty(id, 'visibility') !== 'none'`; drop duplicate ids. If none remain, return `null` without querying.
2. **Single query**: call `queryRenderedFeatures(point, { layers: visible })` once.
3. **Defensive post-filter**: ignore any returned feature whose `layer.id` is not in the visible set, so hidden layers can never leak a result even if the engine returns them.
4. **First id wins**: iterate in returned order (topmost first), return the first non-null id from `featureIdOf` (moved here from `MapShell`: `feature.id`, else `properties.id` when a string or number). Because a feature covered by several layers carries the same id, it is reported once.

**File (new)**: `skeleton/src/map/interaction.ts`

**Function**: `attachMapInteraction(map, getHandlers)`. `map` needs `on`, `off`, `getCanvas` and the pick surface. `getHandlers()` returns `{ interactiveLayerIds, onSelect, onClear, onHover }` and is read at event time (same latest-ref pattern as today). Returns a detach function.

**Specific Changes**:
1. **Click**: `id = pickFeatureId(...)`. If `id !== null`, call `onSelect(id)`; otherwise call `onClear()`. MapLibre does not fire `click` after a drag, so panning does not clear. Map controls (attribution) sit outside the canvas container, so clicks on them do not reach the map `click` event. This is read from the library, not exercised.
2. **Hover and cursor**: on `mousemove`, pick; on id change, call `onHover(id)` (unchanged reporting, 3.8) and set `map.getCanvas().style.cursor` to `'pointer'` when `id !== null`, else `''`. On `mouseout`, reset the cursor and report `null` if something was hovered.
3. **No layers**: with no visible layer, `pickFeatureId` returns `null`, so clicks call `onClear` and moves do nothing else. No error (3.5).

**File**: `skeleton/src/map/MapShell.tsx`

**Specific Changes**:
1. Replace the inline `queryIds`, `pick`, `onClick`, `onMove`, `onLeave` with `attachMapInteraction(map, () => latest.current.props)`; detach in the effect cleanup.
2. Add optional prop `onClear?: () => void` to `MapShellProps` (additive public API change; `onSelect`'s signature is unchanged).
3. Keep the error handler, style-load handler, attribution control and theme effect as they are.

**File (new)**: `skeleton/src/layers/selection.ts`

**Function**: `createSelectionOutline(tokens)` returning `{ mount(map, sourceId, data), select(map, id: string | null) }`.

**Specific Changes**:
1. **`mount(map, sourceId, data)`**: idempotent. Adds, if missing, two layers on `sourceId`, after the data layers: a `line` layer (polygon edges) with `line-color` set to `tokens.color.accent` and `line-width` set to `['case', ['boolean', ['feature-state', 'selected'], false], 3, 0]`, and a `circle` layer filtered with `['==', ['geometry-type'], 'Point']` (so circle layers do not draw polygon vertices) with transparent fill, `circle-radius` 9, and the same feature-state expression driving `circle-stroke-width`. Both properties accept `feature-state` in the style spec (checked against `@maplibre/maplibre-gl-style-spec` 24.10). Layer ids are derived from the source id (for example `cl-selected-line:<source>`). They are not in `interactiveLayerIds()`, so they are never picked, and `applyActiveLayer` ignores them because it iterates `registry.list()` only (3.9).
2. **Id lookup**: while mounting, build `Map<string, number>` from `String(feature.id)` to `feature.id` for features whose id is an integer (the same rule the registry uses for runtime values). This resolves the store's string id back to the raw id that `setFeatureState` needs, with no app-specific code. Features with other id shapes are skipped; selecting one is a no-op on the map.
3. **`select(map, id)`**: if a previous `{ source, rawId }` is remembered and `map.getSource(source)` exists, set `{ selected: false }` on it. Forget it. If `id === null`, stop. Otherwise find the source whose lookup has `id`, and if `map.getSource(source)` exists, set `{ selected: true }` and remember it. `setFeatureState` merges keys, so the runtime-value layer's `class` is untouched; `removeFeatureState` is never used.
4. **Why `false`, not remove**: after a data reload the ids can be renumbered; the previous id's state is explicitly cleared before the new one is set, so two features never carry `selected: true`.

**File**: `skeleton/src/layers/index.ts`

**Specific Changes**: export `createSelectionOutline` and the `SelectionOutline` type. Because `skeleton/src/index.ts` already does `export * from './layers/index'`, these become public API through the single entry. No other public API changes.

**File**: `skeleton/src/ui/AppShell.tsx`

**Specific Changes**:
1. Create `selectionOutline` in a `useMemo` keyed by `tokens` (next to `layerRegistry`).
2. In `mountAll` (runs on every `style.load` and whenever results change), after the `registry.mount` calls and `applyActiveLayer`, call `selectionOutline.mount(...)` for each result and then `selectionOutline.select(map, useShellStore.getState().selectedId)`. This restores the outline after a theme swap, even though the outline object itself is rebuilt with the tokens.
3. Add an effect on `[map, selectedId, selectionOutline, results]` that calls `selectionOutline.select(map, selectedId)`, so list selection and map selection both drive the outline from the one store field.
4. Add `handleClear = useCallback(() => select(null), [select])` and pass it as `onClear` to `MapShell`. The store already has `select(id: string | null)`; `store.ts` does not change.

**File (new)**: `skeleton/src/ui/scroll-into-view.ts`

Pure module, no React, no DOM globals. It uses small structural types so tests pass plain objects. New code must avoid the banned words in `boundary.test.ts`.

**Specific Changes**:
1. **Types**: `ScrollOptionsLike = { block: 'nearest'; behavior: 'auto' | 'smooth' }`, `ScrollableLike = { scrollIntoView?: (options?: ScrollOptionsLike) => void }`, `MediaHostLike = { matchMedia?: (query: string) => { matches: boolean } }`. An `HTMLLIElement` and `window` are assignable to these, so `RankedList` needs no casts.
2. **`scrollOptionsFor(reducedMotion: boolean): ScrollOptionsLike`**: returns `{ block: 'nearest', behavior: reducedMotion ? 'auto' : 'smooth' }`. Decision: animate only when motion is allowed. Always passing `'auto'` would also satisfy 3.13, but 2.8 asks the scroll to "respect" the preference, and a short animation helps a user see where a map selection landed in a long list. The cost is one conditional and one property test. `'auto'` (not `'instant'`) is used for the reduced case because it defers to CSS `scroll-behavior`, which the existing reduced-motion block forces to `auto`.
3. **`prefersReducedMotion(host: MediaHostLike | null | undefined): boolean`**: if `host?.matchMedia` is a function, return `host.matchMedia('(prefers-reduced-motion: reduce)').matches`; otherwise return `true`. Without `matchMedia` nothing can be measured, so the safe choice is no animation.
4. **`scrollIntoViewIfPresent(el: ScrollableLike | null | undefined, reducedMotion: boolean): boolean`**: if `el` and `el.scrollIntoView` are both functions, call `el.scrollIntoView(scrollOptionsFor(reducedMotion))` once and return `true`; otherwise return `false`. It touches no other member of `el`. The `block: 'nearest'` option moves each scroll container (the list, then `.cl-side-col` if needed) the minimum distance and does nothing if the row is already fully visible.

**File**: `skeleton/src/ui/RankedList.tsx`

**Specific Changes** (additive; the handlers, markup and props stay as they are):
1. **Imports**: add `useEffect` and `useRef` from `react`, and the two helper functions from `./scroll-into-view`.
2. **Hook placement**: declare the ref and the effect next to the existing `useState` calls, before the `if (items.length === 0)` early return, so the hook order never changes between renders.
3. **Selected item ref**: `const selectedItemRef = useRef<HTMLLIElement | null>(null)`. On each `<li>`, add `ref={selected ? selectedItemRef : undefined}`. Only the selected row holds the ref, so no element lookup by id or selector is needed (ids may contain characters that are awkward in selectors).
4. **Effect**: `useEffect(() => { scrollIntoViewIfPresent(selectedItemRef.current, prefersReducedMotion(typeof window === 'undefined' ? undefined : window)); }, [selectedId])`. The effect runs after the commit in which the selected `<li>` carries the ref. Reduced motion is read when the effect runs, so a changed OS setting applies to the next selection. The effect depends on `selectedId` only. It does not re-run on hover, re-ranking or weight changes, so it never fights the user's own scrolling.
5. **Both selection sources**: `SidePanel` passes `useShellStore`'s `selectedId` as the `selectedId` prop. A map click goes `MapShell` → `AppShell.handleSelect` → `store.select`, and a list click goes `onSelect` → `store.select`. Both change the same field, so one effect covers both. A list click on a row that is already fully visible scrolls nothing (`nearest`). A partly visible row is nudged fully into view.
6. **No focus or selection side effects**: the effect calls only `scrollIntoView`. It does not call `focus()`, `onSelect`, `onHover` or `setActiveIndex`. `scrollIntoView` does not move keyboard focus and fires no click or key event. It can make a stationary pointer land over a different row, which fires that row's existing `onMouseEnter` and reports a hover, never a selection. That matches what manual wheel scrolling already does.

**File**: `skeleton/src/ui/shell.css`

**Specific Changes**: add a rule after the existing `.cl-ranked-item` rule:
```
.cl-ranked-list {
  max-height: max(40vh, 8rem);
  overflow-y: auto;
  overscroll-behavior: contain;
}
```
1. **Bound**: `max(40vh, 8rem)` is about 40vh on normal screens (320 px at 800 px tall) and never shrinks below about three rows on short ones. CSS `max()` has been available in all evergreen browsers since 2020. In a browser without it, the declaration is ignored and the list is unbounded, which is the current behavior.
2. **Internal scroll**: `overflow-y: auto` makes the `<ul>` the scroll container for 1.8. `overscroll-behavior: contain` stops a scroll that reaches the list's end from dragging the side column.
3. **Why a class rule and not the inline style**: the `<ul>` already has an inline `style` for list reset; the new rule sits in `shell.css` with the rest of the layout, and no inline property conflicts with it.
4. **Unchanged in `shell.css`**: the `.cl-ranked-list:focus-visible` outline (an outline is not clipped by the element's own overflow), and the `prefers-reduced-motion` block.
5. **Not added**: a media rule for `max-width: 720px` (2.9 names 1280x800 only).

**Files that do not change**: `registry.ts`, `types.ts`, `active-layer.ts`, `runtime-push.ts`, `store.ts`, `SidePanel.tsx`, `skeleton/src/index.ts`, `skeleton/src/ui/index.ts`, everything under `apps/`.

**Files changed or added, in one place**: new `map/pick.ts`, `map/interaction.ts`, `layers/selection.ts`, `ui/scroll-into-view.ts`, `testing/fake-map.ts`, `testing/scroll-target.ts`; changed `map/MapShell.tsx`, `layers/index.ts`, `ui/AppShell.tsx`, `ui/RankedList.tsx`, `ui/shell.css`; and the new test files listed under Testing Strategy.

**Public API summary** (through `skeleton/src/index.ts`): added `createSelectionOutline`, type `SelectionOutline`, and optional `MapShellProps.onClear`. `pickFeatureId`, `attachMapInteraction` and the scroll-into-view helper stay internal.

## Testing Strategy

### Validation Approach

The repo has no DOM test environment (no jsdom, no React Testing Library), so React components are not rendered in tests. Adding one would be a new dependency outside the stack. Instead, behavior lives in pure modules (`pick.ts`, `interaction.ts`, `selection.ts`, `scroll-into-view.ts`) that take a map-like or element-like object, and tests drive them with fakes. The `MapShell`, `AppShell` and `RankedList` wiring is checked by `pnpm typecheck`, by static source checks where the repo already uses them, and by a manual check (below).

A shared fake lives at `skeleton/src/testing/fake-map.ts` (the folder the boundary test exempts). It records `on/off` handlers and can fire them; holds layers with `visibility`, sources, and a feature-state table keyed by source and id with merge semantics; answers `queryRenderedFeatures(point, { layers })` from a configurable feature list; exposes `getCanvas().style.cursor`; and has a `resetStyle()` that drops all layers, sources and state and fires `style.load`, to model MapLibre's diff swap. Tests use invented ids and geometry only.

### Exploratory Bug Condition Checking

**Goal**: Show what fails on the current logic before changing it, and confirm or refute the root-cause analysis.

**Test Plan**: Task order matters. Tests are written first, then run against the unchanged logic.

1. Extract the current handlers unchanged into `interaction.ts` (a pure refactor with the same behavior: pick over `getLayer`-filtered ids, `onSelect` only when an id is found, hover on change, no cursor, no clear) so the reproduction can run against today's logic. `MapShell` delegates to it.
2. Write `interaction.test.ts` with the reproduction and the new-behavior tests below, run `pnpm test` (single run), and record which fail.

**Test Cases**:
1. **Polygon click (1.1)**: fake map with a visible `fill` layer; a polygon feature with integer id under the point. Assert `onSelect` is called once with that id. Fake-map layers cover a runtime-value layer and a choropleth layer.
2. **Point click (1.2)**: same with a visible `circle` layer and a point feature.
3. **Hover cursor (1.3)**: move over a feature; assert cursor `pointer`; move off; assert `''` (fails on unfixed code).
4. **Empty click (1.5)**: click with no features; assert `onClear` called once (fails on unfixed code).
5. **Hidden layer (1.6)**: five layers on one source, four with `visibility: 'none'`, fake engine that returns features from every layer it is asked about; assert the query's `layers` argument contains only visible ids (fails on unfixed code).
6. **Selected state (1.7)**: `createSelectionOutline(...).select(map, '17')` sets `{ selected: true }` on source and raw id 17 (fails: module absent).
7. **Scroll on select (1.8)**: `scroll-into-view.test.ts` and the `RankedList.tsx` static check in `ranked-list-layout.test.ts` (fails: helper module absent, no effect in `RankedList.tsx`).
8. **List height bound (1.9)**: the `shell.css` static check for the `.cl-ranked-list` rule (fails: no such rule).

**Expected Counterexamples**:
- Test cases 3 to 8 fail on the current logic: no cursor writes, no clear callback, hidden ids in the query, no `selected` state, no scroll helper or effect, no list height rule.

**Gate for 1.1 and 1.2** (decision recorded in `bugfix.md` Constraints):
1. Test cases 1 and 2 are written and run first, against the unchanged logic (the pure extraction of the current handlers into `interaction.ts`).
2. Static reading predicts they pass. `bugfix.md` asks for the reproduction before the fix, and the user will confirm 1.1 and 1.2 manually in the running apps.
3. If they pass, they are kept as regression guards and implementation continues without stopping. They are not edited, weakened or contrived to fail.
4. If they fail, the failure is the reproduction. Implementation continues, and the fix is checked against them.
5. In both cases the result (pass or fail, and the test output summary) goes into the final report, so the user can compare it with the manual check.

### Test Plan

**(a) Failing-first reproduction of 1.1 and 1.2**: `skeleton/src/map/interaction.test.ts`, test cases 1 and 2 above, written and run first, result recorded as described in the gate. A pass does not block the remaining tasks.

**(b) Behavior tests** (`interaction.test.ts`, `selection.test.ts`):
- 2.2: hover over feature sets `pointer`; leave and `mouseout` reset it.
- 2.3 and 2.7: select 17, call `resetStyle()` (layers, sources and state gone, `style.load` fired), run the mount and select path again; assert layers, outline layers and `selected` on 17 are back, and a click still reports through the same registered handlers.
- 2.5: empty click calls `onClear` once and `onSelect` zero times; a click over a hidden-only area also clears.
- 2.6: hidden layers are never queried and a feature returned by three layers reports once.
- 2.7: select A then B sets B true and A false; `select(null)` leaves none true; a string-id feature selects without error and sets no state.
- 3.4 interplay: a runtime-value `class` state set through `registry.setRuntimeValues` is still present after select and clear.

**(c) Properties (fast-check)**:
- `skeleton/src/map/pick.property.test.ts`: generators for layer sets with random visibility, and rendered-feature lists drawn from visible and hidden layers (the fake ignores the `layers` option, to test the post-filter). Checks: result is never an id that appears only on hidden layers (Property 6); result is `null` or a single string or number; same input gives the same output; when all features share one id the result is that id for any permutation.
- `skeleton/src/layers/selection.property.test.ts`: random sequences of `select(id | null)`, `mount` again (data reload with renumbered ids), and `resetStyle()` followed by mount and select. After every step, at most one feature has `selected: true` (Property 7). After the last step, exactly one when the last selected id exists as an integer id in the data, else none. Other state keys unchanged.

**(d) Preservation checks** (Property 2):
- Existing suites stay green unchanged: `layers.test.ts` (`addLayer` called once per mount and `setVisible` order), `runtime-value-updates.test.ts` (no add or remove across `setRuntimeValues`), `active-layer.test.ts`, `layer-picker.test.ts`, `store.test.ts`, `runtime-push*.test.ts`, `boundary.test.ts`.
- New tests: hover reports only on id change and reports `null` on `mouseout` (3.8); a click on a visible feature reports exactly one id (3.7); no interactive layers gives no throw on click and move (3.5); `selection.mount` followed by `applyActiveLayer` leaves visibility switching to `setLayoutProperty` on registry layers only and never touches outline layers (3.9).
- New tests for the list: see (e). Existing `store.test.ts` stays green unchanged, which covers that `select` still sets `selectedId` (3.1, 3.12).
- Manual: the user runs `pnpm dev:sunblock` and `pnpm dev:detours` to check cursor, outline, empty click and theme switch, plus the list checks in (f). The agent does not start dev servers.
- Commands, from the repo root, single run: `pnpm typecheck` and `pnpm test`. No watch mode.

**(e) List scroll and height (1.8, 1.9, 2.8, 2.9, 3.10 to 3.13)**:
- `skeleton/src/ui/scroll-into-view.test.ts` and `scroll-into-view.property.test.ts`: the helper tests described under Unit Tests and Property-Based Tests. The property uses `fc.boolean()` for the flag and a generator in `skeleton/src/testing/scroll-target.ts` that yields `null`, `undefined`, an object without `scrollIntoView`, an object whose `scrollIntoView` is not a function, and an object with a `scrollIntoView` spy plus `focus`, `click` and `blur` spies. Property 8 checks listed in Property-Based Tests.
- `skeleton/src/ui/ranked-list-layout.test.ts`: static source checks with `readFileSync`, matching the repo's existing precedent (`layer-picker.test.ts` reads `LayerPicker.tsx` and `SidePanel.tsx`; nothing in the repo parses CSS, so this is a plain text check, not a layout test).
  - `shell.css`: the block that starts with `.cl-ranked-list {` (matched with `/^\.cl-ranked-list\s*\{([^}]*)\}/m`, which skips the grouped `:focus-visible` selector) contains a `max-height` declaration with `40vh` and `overflow-y: auto` (Property 9).
  - `shell.css`: the `@media (prefers-reduced-motion: reduce)` block still contains `scroll-behavior: auto !important` (3.13).
  - `RankedList.tsx`: imports the helper from `./scroll-into-view`; calls `useEffect` with a dependency list of exactly `[selectedId]`; contains `scrollIntoViewIfPresent(`; the effect body has none of `.focus(`, `onSelect(`, `onHover(`, `setActiveIndex(`; the two `onSelect(` call sites are unchanged (3.10, 3.12).
  - These checks are text matches. They show the pieces are present and the forbidden calls are absent. They do not prove the browser scrolls, which the manual checks cover.

**(f) Manual checks** (the user runs the apps; the agent does not run dev servers):
- 1280x800, Sunblock and Detours: the ranked list stops at about 320 px and scrolls inside itself; the side column no longer grows with the list length. Record where the top of the "Why" panel falls. By the arithmetic in the layout section it probably sits below the fold in both apps. If it does, the CSS bound (`40vh`) is the only knob, and the finding goes in the final report.
- Click a feature far down the ranking on the map: the list scrolls to the row with the least movement, and the row is highlighted. Click an already visible row in the list: no visible jump.
- Keyboard: Tab to the list, arrow keys, Home and End, Enter and Space behave as before, and focus stays on the list after a map selection.
- Reduced motion (OS setting or DevTools "Emulate CSS prefers-reduced-motion"): the scroll is instant. Without it, the scroll animates.
- 1280x400 (very short): the list is still at least about three rows and the side column scrolls to every control.
- 700 px wide (single-column layout): the list and the panels are reachable by scrolling the lower pane.

### Fix Checking

**Goal**: For all inputs where the bug condition holds, the fixed code produces the expected behavior.

**Pseudocode:**
```
FOR ALL input WHERE isBugCondition(input) DO
  result := interaction_fixed(input)
  ASSERT expectedBehavior(result)
END FOR

FUNCTION expectedBehavior(result)
  RETURN (click, visible hit      => onSelect called once with first visible id, onClear not called)
     AND (click, no visible hit   => onClear called once, onSelect not called)
     AND (hover, visible hit      => cursor == 'pointer'; else cursor == '')
     AND (query layers            => subset of visible layer ids)
     AND (select(id)              => at most one feature has selected == true,
                                     and it is the feature whose raw id maps to id)
     AND (style.load with selection => outline layers present and selected == true restored)
     AND (select(id), row exists  => scrollIntoView called once, block 'nearest',
                                     behavior 'auto' under reduced motion, 'smooth' otherwise;
                                     no focus call, no selection change)
     AND (list layout, items > 0  => .cl-ranked-list has max-height about 40vh and overflow-y auto)
END FUNCTION
```

### Preservation Checking

**Goal**: For all inputs where the bug condition does not hold, the fixed code behaves as the original did.

**Pseudocode:**
```
FOR ALL input WHERE NOT isBugCondition(input) DO
  ASSERT original(input) = fixed(input)
END FOR
```

**Testing Approach**: Property-based tests generate many layer sets, feature orders and selection sequences, which covers combinations a hand-written example would miss (several layers on one feature, id reuse after reload, repeated style swaps).

**Test Cases**:
1. **Ranked-list selection**: store `select(id)` still sets `selectedId`; the only addition is the outline (`store.test.ts` unchanged and green).
2. **Hover change reporting**: same-id moves do not call `onHover` again; `mouseout` reports `null` once.
3. **Layer visibility**: `setVisible` and `applyActiveLayer` calls are identical to before; outline layers are never touched by them.
4. **Runtime-value updates**: `setRuntimeValues` still writes only `class`, never adds or removes layers, and `selected` survives it.
5. **List keyboard, order and content (3.10, 3.11)**: the `RankedList.tsx` diff is additive (one import line, one ref, one effect, one `ref` prop). The `onKeyDown`, `onFocus`, `onBlur`, `onMouseLeave`, `onMouseEnter` and `onClick` bodies, the `key`, and the row markup are byte-for-byte unchanged. Checked by reviewing `git diff -- skeleton/src/ui/RankedList.tsx` and by the static test in Test Plan (e).
6. **Single selection per click (3.12)**: the static test asserts `onSelect(` appears at the same two call sites as before (the Enter/Space branch and the row click) and that the effect body contains no `onSelect`, `onHover`, `setActiveIndex` or `.focus(`.
7. **Reduced motion (3.13)**: the static test asserts the `prefers-reduced-motion` block in `shell.css` still contains `scroll-behavior: auto !important`, and Property 8 shows the helper never asks for `'smooth'` when reduced motion is on.

### Unit Tests

- `pick.test.ts`: visibility filter, duplicate layer ids, missing `getLayer`, `featureIdOf` fallbacks (`feature.id` 0 is valid, `properties.id` string and number, neither gives `null`), no query when no visible layers.
- `interaction.test.ts`: click, hover, cursor, clear, mouseout, detach removes listeners, handlers read latest props.
- `selection.test.ts`: layer creation is idempotent, filter on the circle layer, lookup ignores non-integer ids, previous state cleared before new state set, source missing is a no-op.
- `scroll-into-view.test.ts` (plain fake objects, no DOM): `scrollOptionsFor(true)` is `{ block: 'nearest', behavior: 'auto' }` and `scrollOptionsFor(false)` is `{ block: 'nearest', behavior: 'smooth' }`; `prefersReducedMotion` returns `matches` for a fake host (true and false), and `true` for a host without `matchMedia`, for `undefined`, and for `null`; the query string is `(prefers-reduced-motion: reduce)`; `scrollIntoViewIfPresent` returns `false` and does nothing for `null`, `undefined`, `{}` and `{ scrollIntoView: 5 }`; with a fake that has `scrollIntoView` and a `focus` spy, it calls `scrollIntoView` once with the options, returns `true`, and never calls `focus`.
- `ranked-list-layout.test.ts` (static source check, same approach as the `LayerPicker` markup check in `layer-picker.test.ts`): see Test Plan (e).

### Property-Based Tests

- Pick: never returns an id from a hidden layer, at most one id, deterministic, permutation-stable when ids agree.
- Selection: at most one `selected: true` across arbitrary sequences of select, clear, reload and style reset; other state keys untouched.
- Scroll helper: for any flag and any target shape, never throws, at most one call, `block` always `'nearest'`, `behavior` never `'smooth'` when the flag is true (Property 8).
- Generators go in `skeleton/src/testing/` next to the fake map (`scroll-target.ts` for the fake scroll targets).

### Integration Tests

- Pure-seam integration: register a runtime-value layer and a choropleth layer on one source with the real `createLayerRegistry`, mount through the fake map, mount the outline, attach interaction, then run click, hover, `applyActiveLayer` switch, `setRuntimeValues`, `resetStyle` and re-mount, and assert the final feature-state table and callbacks.
- Edge cases: empty data, no layers, string ids, a source removed mid-sequence.
- Scroll seam: with the real `useShellStore`, call `select('240')` (the map path calls the same store action as the list path) and compose `scrollIntoViewIfPresent(fakeRowFor(selectedId), prefersReducedMotion(fakeHost))` the way the effect does, for a fake host with reduced motion on and off. Assert one call with the expected options and that the fake row's other members (`focus`) are untouched. The React effect itself (one line calling these two functions) is not run in Node.
- Full `AppShell` rendering is not covered by automated tests (no DOM environment). `pnpm typecheck` checks the wiring (`onClear` prop, outline calls), and the manual check above covers behavior.
