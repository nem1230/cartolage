# Light Mode Layers Invisible Bugfix Design

## Overview

In both apps, data layers (choropleth fills, place points, selection outline, radius outline) do not appear on first load in the light theme, which is the default. They appear in the night theme and after a theme toggle. Nothing has been reproduced in a browser, so this design treats the cause as a ranked set of hypotheses and makes the first step an exploration test that confirms or refutes H1 on unfixed code.

The fix strategy, assuming H1 holds: stop gating layer mounting on `map.isStyleLoaded()`, which MapLibre reports as false while basemap tiles are loading. Replace the one-shot "mount now if loaded, else wait for `style.load`" logic with a small pure scheduler (`createMountScheduler`) that attempts the mount, and retries on later map events until it succeeds for the current style. Apply the same scheduler to the active-layer effect and the area-outline effect. H2 (low contrast) is handled only if a manual check confirms it, with a minimal token change. H3 and H4 are out of scope unless the exploration shows otherwise.

All changes are in `skeleton/`. No app code changes and no app-specific vocabulary.

## Glossary

- **Bug_Condition (C)**: Adapter results are available, the map's style object exists and can accept sources and layers, `isStyleLoaded()` is false, and no `style.load` will fire again for the current style. Under C the layers are never mounted.
- **Property (P)**: After the map becomes able to accept layers, every registered source and layer is present exactly once, and the active layer, selection outline and area outline are applied.
- **Preservation**: Theme swap re-mount, idempotent `mount()`, single active layer, hidden-by-default layers, legend/fill color parity, skeleton genericity.
- **`AppShell`**: `skeleton/src/ui/AppShell.tsx`. Holds the three effects that call `map.isStyleLoaded()`: mount-all, apply-picked-layer, area outline.
- **`mountAll`**: closure in the mount effect that mounts sources and layers, applies the active layer, mounts outlines and re-applies the selection.
- **Style generation**: one MapLibre style lifetime. `setStyle` starts a new generation and fires `style.load` once for it. The fake map models this with `resetStyle()`.
- **Mount scheduler**: new pure function in the skeleton that runs an `attempt` callback, and if it reports "not ready", retries on a set of map events until it succeeds or is disposed.
- **FakeMap**: `skeleton/src/testing/fake-map.ts`, the in-memory map used in Node tests.

## Bug Details

### Bug Condition

`AppShell` registers `mountAll` on `style.load` and calls it directly only if `map.isStyleLoaded()` is true at effect time. The effect re-runs when `results` changes. In MapLibre 5.24.1, `isStyleLoaded()` is false while the style JSON, sprite, or any source tile is pending. So when adapter data resolves after the one `style.load` of the initial style and before tiles finish, the direct call is skipped, no further `style.load` comes, and the layers are never added. A theme toggle calls `setStyle`, a new `style.load` fires with data already present, and the layers appear. The apply-picked-layer effect and the area-outline effect use the same gate and drop updates the same way.

**Formal Specification:**
```
FUNCTION isBugCondition(input)
  INPUT: input of type MountScenario
         { results: AdapterResult[], styleGeneration: int,
           styleLoadFiredForGeneration: boolean,
           styleLoadedFlag: boolean,        // value of map.isStyleLoaded()
           canAcceptLayers: boolean,        // style object exists, addSource/addLayer would not throw
           mountedSources: Set<string>, mountedLayers: Set<string> }
  OUTPUT: boolean

  RETURN input.results.length > 0
         AND input.canAcceptLayers
         AND input.styleLoadFiredForGeneration            // listener already ran with no data, or before data
         AND NOT input.styleLoadedFlag                    // tiles still loading
         AND (input.mountedLayers does not contain every registered layer id)
END FUNCTION
```

### Examples

- Light theme first load, tracts resolve 400 ms after `style.load`, Positron tiles still loading (`isStyleLoaded() === false`). Expected: tracts fill and outline visible. Actual: map has no `tracts` source and no layers.
- Same load in night theme where the data resolves before `style.load`. Expected and actual: layers visible (not buggy).
- Light theme, user picks "Tree canopy %" while tiles load. Expected: canopy layer becomes the visible one. Actual: effect returns early, previous layer stays or none is shown.
- Detours radius slider changes while tiles load. Expected: radius outline redrawn. Actual: `draw()` skipped, outline stale.
- Edge: `style.load` fires after the data is available (the data-first ordering). Expected and actual: mounts once via the listener.

## Expected Behavior

### Preservation Requirements

**Unchanged Behaviors:**
- Theme toggle in either direction fires `style.load` and re-mounts all layers, outlines and the selection.
- `mount()` called repeatedly adds each source and layer once and updates data via `setData`.
- Picking a layer, selecting, hovering and weight changes still show exactly one active layer, outline the selection and re-rank live.
- `visibleByDefault: false` layers that are not active stay hidden.
- Legend classes and colors, and their parity with map fill colors, are unchanged.
- Skeleton stays free of app vocabulary and of `apps/` imports.

**Scope:**
All paths where `isStyleLoaded()` is already true when the effect runs, and all non-mount behavior (scoring, collection, interaction handlers, theme application), must behave exactly as before.

## Hypothesized Root Cause

Each hypothesis has a check that decides it.

1. **H1: mount gated on `isStyleLoaded()` (leading).** Check: exploration test with a controllable `isStyleLoaded()` on `FakeMap` that returns false after `style.load`, then deliver data. Unfixed code leaves `layerIds()` empty. Manual confirmation: in the browser on first light load, `map.getSource('<adapterId>')` is undefined while `map.isStyleLoaded()` is false, and calling `map.fire('style.load')` or toggling the theme makes layers appear.
2. **H2: low contrast on Positron.** Check: not unit-testable beyond token values. Manual: with H1 fixed, load light theme and see whether fills are distinguishable. If not, adjust light-theme `border` and `noData` tokens or the fill outline color. A pure test can assert a minimum WCAG-style contrast ratio between `lightTokens.color.noData`/`border` and the Positron land color, but only if H2 is confirmed.
3. **H3: stale paint after a theme swap.** Affects color accuracy, not presence. Out of scope here; note in the task list as a follow-up if seen.
4. **H4: layer order.** Check manually with `map.getStyle().layers` order. Unlikely to hide layers. Out of scope unless confirmed.

If the exploration test passes on unfixed code (H1 refuted), stop and re-hypothesize before changing any code.

## Correctness Properties

Property 1: Bug Condition - Layers mount once the style can accept them

_For any_ ordering of adapter-data arrival, `style.load`, and loading-state changes (`isStyleLoaded()` false then true, with `idle`/`styledata`/`sourcedata` events in between), the fixed mount logic SHALL leave every registered source and layer present exactly once for the current style generation, with the resolved active layer visible, and SHALL apply the area outline and picked-layer updates without dropping them.

**Validates: Requirements 2.1, 2.2**

Property 2: Preservation - Existing mounting and layer behavior

_For any_ scenario where the bug condition does NOT hold (`isStyleLoaded()` is true at effect time, or style swaps via `resetStyle()`, repeated `mount()` calls, layer picks, hidden-by-default layers), the fixed code SHALL produce the same map state as the original code: same sources and layers added, same single visible active layer, no duplicate adds, and identical legend colors and fill color expressions.

**Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6**

Property 3: Bug Condition - Light-theme legibility (conditional on H2)

_For any_ light-theme data layer paint, SHALL be distinguishable from the light basemap by a documented contrast threshold between the no-data color, fill outline color and the Positron land color. This property is added only if H2 is confirmed manually.

**Validates: Requirements 2.3**

## Fix Implementation

### Changes Required

**File**: `skeleton/src/map/mount-scheduler.ts` (new, exported through `skeleton/src/map/index.ts` and `skeleton/src/index.ts`)

**Function**: `createMountScheduler(map, attempt)`

1. **Pure, testable core.** Signature (types are minimal structural interfaces, so tests use `FakeMap` and the file has no React import):
   - `attempt: () => boolean` runs the mount and returns true when it succeeded, false when MapLibre was not ready (for example it threw because the style is not loaded, or `map.getStyle()` is undefined).
   - Returns `{ run(): void; dispose(): void }`.
   - `run()` calls `attempt()` immediately. If it returns false, it subscribes to `styledata`, `sourcedata`, `idle` and `style.load`, and retries on each until `attempt()` returns true, then unsubscribes. `style.load` always calls `attempt()` and re-arms for the new generation.
   - `dispose()` removes every listener. Calling `run()` after success re-attempts once (idempotent because `mount()` and `applyActiveLayer` are idempotent).
2. **Readiness check without private APIs.** `attempt` wraps the work in a `try/catch` for the "Style is not done loading" error MapLibre throws from `addSource`/`addLayer`, and rethrows anything else. It does not use `isStyleLoaded()` as the gate. A helper `isStyleNotReadyError(e: unknown): boolean` matches the MapLibre message and is unit tested.

**File**: `skeleton/src/ui/mount-plan.ts` (new, extracted from `AppShell`)

**Function**: `mountAllLayers(map, deps)`

1. Move the body of `mountAll` (registry mount for each result, `applyActiveLayer`, `outline.mount` for each result, `outline.select`) into a pure function taking `map`, `results`, `layerRegistry`, `selectionOutline`, and `{ activeLayerId, selectedId }` as plain arguments. No React, no Zustand access, so it is testable in Node with `FakeMap`.
2. Also extract `drawAreaOutline(map, area, accentColor)` (the body of `draw`) so the same scheduler and tests cover it.

**File**: `skeleton/src/ui/AppShell.tsx`

**Specific Changes**:
1. **Mount effect**: replace `map.on('style.load', mountAll); if (map.isStyleLoaded()) mountAll();` with a scheduler whose `attempt` calls `mountAllLayers` using `latestMount.current` and `useShellStore.getState()`. Call `scheduler.run()` in the effect and `scheduler.dispose()` in cleanup.
2. **Apply-picked-layer effect**: drop the `!map.isStyleLoaded()` early return and schedule `applyActiveLayer` through the same scheduler type, so a pick made while tiles load is applied when the style accepts it.
3. **Area-outline effect**: same replacement, using `drawAreaOutline`.
4. **Style swaps**: unchanged. The scheduler's `style.load` handler re-mounts, preserving 3.1.

**File**: `skeleton/src/testing/fake-map.ts`

1. Add to `FakeMap`: `isStyleLoaded(): boolean`, `setStyleLoaded(loaded: boolean): void`, and `getStyle(): object | undefined`.
2. Default `isStyleLoaded()` returns true, so every existing test keeps its behavior. `setStyleLoaded(true)` fires `idle` after flipping the flag, like the engine does when tiles finish.
3. While `styleLoaded` is false, `addSource` and `addLayer` throw `Error('Style is not done loading')` when a new test option `strictStyleLoading` is on (default off), matching MapLibre so the scheduler's retry path is exercised. `resetStyle()` keeps its current behavior.

**File (conditional on H2)**: `skeleton/src/ui/tokens.ts`

1. Adjust light-theme `border` and `noData` to darker grays, and/or set the fill outline color from a new token. Legend colors continue to read the same token, so parity (3.5) holds. Not done unless H2 is confirmed.

## Testing Strategy

### Validation Approach

Two phases: first surface a counterexample on unfixed code, then verify the fix and preservation. Tests follow project rules: Vitest, fast-check, property files named `*.property.test.ts`, shared generators in `skeleton/src/testing/`, invented data only, no watch mode. Run `pnpm typecheck` and `pnpm test` from the repo root.

### Exploratory Bug Condition Checking

**Goal**: Confirm or refute H1 before any fix.

**Test Plan**: Because `AppShell` is a React component and the tests run in Node, the exploration test reproduces the exact gating logic against `FakeMap` through the extracted function. To exercise the unfixed code, the test first runs against a faithful copy of the current gating (`if (map.isStyleLoaded()) mountAll()` plus a `style.load` listener) in a test helper, then the same scenarios run against the scheduler after the fix.

**Test Cases**:
1. **Data after style.load while loading**: `setStyleLoaded(false)`, attach the current gating, fire `style.load` (no data yet), deliver results, assert `layerIds()` contains every registered layer id. Fails on unfixed code.
2. **Picked layer while loading**: mounted layers, `setStyleLoaded(false)`, pick another layer, assert exactly one visible layer is the picked one. Fails on unfixed code.
3. **Area outline while loading**: change the area while `setStyleLoaded(false)`, assert the outline source data updated. Fails on unfixed code.
4. **Data before style.load (control)**: expected to pass on both, confirming the harness is not trivially failing.

**Expected Counterexamples**:
- `layerIds()` is `[]` after data arrives while `isStyleLoaded()` is false.
- If it passes on unfixed code, H1 is refuted: stop, then use the manual checks in the root-cause section.

### Fix Checking

**Goal**: For all inputs where the bug condition holds, the fixed logic mounts everything.

**Pseudocode:**
```
FOR ALL input WHERE isBugCondition(input) DO
  result := mountWithScheduler(input)
  ASSERT every registered source id present exactly once
     AND every registered layer id present exactly once
     AND exactly one data layer visible (the resolved active layer)
     AND outline source present with latest area data
END FOR
```

### Preservation Checking

**Goal**: For all inputs where the bug condition does NOT hold, the fixed logic produces the same map state as the original.

**Pseudocode:**
```
FOR ALL input WHERE NOT isBugCondition(input) DO
  ASSERT mapState(originalGating(input)) = mapState(schedulerGating(input))
END FOR
```

**Testing Approach**: Property-based, because event orderings are a large input space.

**Test Plan**: Observe current behavior on unfixed code first (isStyleLoaded true throughout; `resetStyle()` swaps; repeated mounts), then assert identical resulting `layerIds()`, visibility map, and add/remove call counts.

**Test Cases**:
1. **Theme swap**: after mount, `resetStyle()` then results already present, assert everything is back (3.1).
2. **Idempotence**: repeated `run()` and repeated `mount()` give zero extra `addSource`/`addLayer` calls (3.2), reusing the spy pattern in `interaction.integration.test.ts`.
3. **Single active layer and hidden-by-default** (3.3, 3.4).
4. **Legend/fill parity**: existing legend tests remain unchanged and passing (3.5).
5. **Skeleton genericity**: existing vocabulary/imports checks remain passing (3.6).

### Unit Tests

- `mount-scheduler.test.ts`: attempt succeeds first try; fails then succeeds on `idle`; unsubscribes after success; `dispose()` removes all listeners (`listenerCount` is 0); `style.load` re-arms; non-readiness errors are rethrown.
- `isStyleNotReadyError` matches the MapLibre message and nothing else.
- `fake-map.test.ts` additions: default `isStyleLoaded()` is true; `setStyleLoaded(true)` fires `idle`; strict mode throws on add while not loaded.
- `mount-plan.test.ts`: `mountAllLayers` mounts sources and layers, applies the active layer, mounts outlines, and re-applies the selection; `drawAreaOutline` adds once then updates via `setData`, and clears the data for a non-radius area.

### Property-Based Tests

- `mount-scheduler.property.test.ts` (generator in `skeleton/src/testing/`): a random sequence of events from `{style.load, styledata, sourcedata, idle, setStyleLoaded(true|false), resetStyle, deliverData}`. Invariant: once the map is loaded and data was delivered, each registered layer id appears exactly once, and `addLayer` is never called twice for the same id within one style generation.
- Preservation property: for sequences in which `isStyleLoaded()` stays true, the final map state equals that of the original gating.
- Active layer: for any registered layers and any pick order, exactly one non-hidden data layer remains after the sequence.

### Integration Tests

- Extend `interaction.integration.test.ts` style harness: first load with data after `style.load` and `isStyleLoaded() === false`, then tiles finish, assert layers, selection outline and area outline are present.
- Theme toggle while loading then loaded: layers present once for the new generation.
- Manual check (user runs `pnpm dev:sunblock` and `pnpm dev:detours`): first light load shows data without toggling; night theme unchanged; judge contrast for H2.
