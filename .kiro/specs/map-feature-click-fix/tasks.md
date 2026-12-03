# Implementation Plan

## Overview

This plan implements the fix described in `design.md` for the requirements in `bugfix.md`. All code changes live in `skeleton/`. Nothing under `apps/` changes.

Order of work:
1. Shared test fakes, a pure refactor that extracts today's handler logic unchanged into `interaction.ts`, then the 1.1 and 1.2 reproduction tests run against that unchanged logic (task 1).
2. Preservation tests on the unchanged logic (task 2).
3. Tests for the other defects (1.3, 1.5 to 1.9), written first and shown failing (tasks 3 to 5).
4. The fix (task 6), then the required property-based tests, integration tests and regression checks (tasks 7 to 11).
5. Final checkpoint with the report contents (task 12).

## Working rules (apply to every task)

- Do not read, print or edit `.env`. Never run `git push`.
- Do not start dev servers. The user runs `pnpm dev:sunblock` and `pnpm dev:detours`.
- Run tests in single-run mode only, never watch mode. For one file use `pnpm --filter @cartolage/skeleton exec vitest --run <path>`. For the whole repo use `pnpm test` and `pnpm typecheck` from the repo root.
- Do not create summary, notes or report markdown files. Results are reported in chat.
- Add no dependencies (no jsdom, no React Testing Library). React components are not rendered in tests; behavior lives in pure modules driven by fakes.
- New skeleton code and tests under `skeleton/src/` (outside `skeleton/src/testing/`) must not use the words banned by `skeleton/src/boundary.test.ts`.
- Tests use invented ids and geometry only. Coordinates are `[lng, lat]`.
- Failing-first tests (tasks 3 to 5) import modules that do not exist yet, so `pnpm typecheck` can report missing modules until task 6 is done. Do not add stubs to silence it. Show the failures with `vitest --run`.
- A failing test is investigated and never deleted or weakened to pass.

## Tasks

- [x] 1. Shared test fakes, pure handler extraction, and 1.1/1.2 reproduction tests on unchanged logic
  - **Property 1: Bug Condition** - Map Feature Click Selection (reproduction for 1.1 and 1.2)
  - **IMPORTANT**: Do the steps in this order. The reproduction must run against today's behavior, not the fixed behavior.
  - Step A, test fakes in `skeleton/src/testing/` (this folder is exempt from the boundary test):
    - Create `fake-map.ts`. It records `on`/`off` handlers and can fire them. It holds layers with `visibility`, sources, and a feature-state table keyed by source and id with merge semantics (`setFeatureState` merges keys). It answers `queryRenderedFeatures(point, { layers })` from a configurable feature list and can be set to ignore the `layers` option. It exposes `getCanvas().style.cursor`, `getLayer`, `getLayoutProperty`, `getSource`, and `resetStyle()` which drops all layers, sources and state and fires `style.load`.
    - Create `scroll-target.ts`: a fast-check generator yielding `null`, `undefined`, an object without `scrollIntoView`, an object whose `scrollIntoView` is not a function, and an object with a `scrollIntoView` spy plus `focus`, `click` and `blur` spies.
  - Step B, pure refactor with no behavior change:
    - Create `skeleton/src/map/interaction.ts` exporting `attachMapInteraction(map, getHandlers)`. `map` is a minimal structural type (`on`, `off`, `getCanvas`, `getLayer`, `queryRenderedFeatures`). `getHandlers()` returns `{ interactiveLayerIds, onSelect, onHover }` and is read at event time. It returns a detach function.
    - Move the current `queryIds`, `pick`, `featureIdOf`, `onClick`, `onMove` and `onLeave` logic from `MapShell.tsx` into it exactly as it is today: filter ids with `getLayer`, no visibility check, `onSelect` only when an id is found, hover reported only on change, `null` on mouseout, no cursor writes, no clear.
    - In `MapShell.tsx`, replace the inline handlers with `attachMapInteraction(map, () => latest.current.props)` and call the detach function in the effect cleanup. Keep the error handler, style-load handler, attribution control and theme effect untouched.
    - Run `pnpm typecheck` and `pnpm test`. Both must stay green with no test changes. This confirms the refactor changed nothing.
  - Step C, reproduction tests in `skeleton/src/map/interaction.test.ts`:
    - Polygon click: fake map with a visible `fill` layer and a polygon feature with an integer id under the point. Assert `onSelect` is called once with that id.
    - Point click: same with a visible `circle` layer and a point feature.
    - Run them with `pnpm --filter @cartolage/skeleton exec vitest --run skeleton/src/map/interaction.test.ts` (adjust the path to the filter's cwd).
  - **Gate (decision recorded in `bugfix.md`)**: Static reading predicts these tests PASS on the unchanged logic. If they pass, keep them as regression guards, do NOT edit, weaken or contrive them, and CONTINUE to task 2 without stopping. If they fail, the failure is the reproduction; keep going and check the fix against them.
  - **Record the result** (pass or fail, plus a short output summary) for the final report in task 12, so the user can compare it with the manual check of 1.1 and 1.2 in the running apps.
  - Mark the task complete when the fakes exist, the refactor is green, and the reproduction tests are written, run, and the result is recorded.
  - _Requirements: 1.1, 1.2, 2.1, 2.4, 3.5, 3.7, 3.8_

- [x] 2. Write preservation property tests (BEFORE implementing fix)
  - **Property 2: Preservation** - Non-Map Interactions and Existing Behavior
  - **IMPORTANT**: Follow observation-first methodology. Observe on the current code (post-refactor, same behavior), then write tests that assert what was observed.
  - Run `pnpm test` first and note that all existing suites pass (`layers.test.ts`, `runtime-value-updates.test.ts`, `active-layer.test.ts`, `layer-picker.test.ts`, `store.test.ts`, `runtime-push*.test.ts`, `boundary.test.ts`). They must stay unchanged.
  - In `skeleton/src/map/interaction.test.ts` add, using the fake map:
    - A click on a feature of a visible layer reports exactly one id, `onSelect` called once (3.7).
    - Hover reports only when the hovered id changes, and reports `null` once on `mouseout` (3.8).
    - With no interactive layers registered, click and mousemove raise no error and call no `onSelect` or `onHover` (3.5).
  - Add a fast-check property in `skeleton/src/map/interaction.property.test.ts`: for any sequence of mousemoves over generated features, `onHover` calls never repeat the same id back to back, and a final `mouseout` yields `null` only if something was hovered.
  - In `skeleton/src/ui/ranked-list-layout.test.ts` (static source checks with `readFileSync`, same approach as `layer-picker.test.ts`), add a preservation block that passes on current code:
    - `RankedList.tsx` still has `role="listbox"`, `tabIndex={0}`, `aria-activedescendant`, the `onKeyDown` keys (ArrowDown, ArrowUp, Home, End, Enter, Space), and `onFocus`, `onBlur`, `onMouseLeave` handlers (3.10).
    - `onSelect(` appears at exactly the two existing call sites: the Enter/Space branch and the row click (3.12).
    - Rows keep `key={it.id}` (3.11).
    - The `@media (prefers-reduced-motion: reduce)` block in `shell.css` contains `scroll-behavior: auto !important` (3.13).
  - Run the tests on the current code.
  - **EXPECTED OUTCOME**: Tests PASS (this confirms baseline behavior to preserve).
  - Mark the task complete when the tests are written, run, and passing on the current code.
  - _Requirements: 3.1, 3.4, 3.5, 3.7, 3.8, 3.9, 3.10, 3.11, 3.12, 3.13_

- [x] 3. Write failing tests for hover cursor, empty click and hidden-layer picking (1.3, 1.5, 1.6)
  - **Property 3: Hover Feedback** - Pointer cursor on hover over a visible feature, reset otherwise
  - **Property 5: Empty Click Clears Selection** - `onClear` once, `onSelect` never
  - **Property 6: Visible Layers Only, One Result** - example tests (the fast-check property is task 7)
  - **IMPORTANT**: Write these BEFORE the fix. Do not alter them to make them pass later.
  - In `skeleton/src/map/interaction.test.ts` add:
    - Hover over a feature sets `getCanvas().style.cursor` to `'pointer'`; moving off a feature and `mouseout` reset it to `''` (1.3, 2.2).
    - A click with no features calls `onClear` once and `onSelect` zero times (1.5, 2.5).
    - A click over an area covered only by hidden layers also calls `onClear` once (2.5, 2.6).
    - Five layers on one source, four with `visibility: 'none'`, fake engine that returns features from every layer it is asked about: the `layers` argument of `queryRenderedFeatures` contains only the visible id, and a feature returned by several layers is reported once (1.6, 2.6).
    - Detach removes the registered listeners; handlers read the latest props at event time.
  - Create `skeleton/src/map/pick.test.ts` for `pickFeatureId(map, point, interactiveLayerIds)`: visibility filter, duplicate layer ids, missing layer, `feature.id` of `0` is valid, `properties.id` fallback for string and number, neither gives `null`, no query call when no visible layers, features from hidden layers ignored even if the engine returns them.
  - Run the tests.
  - **EXPECTED OUTCOME**: Cursor, empty-click and hidden-layer tests FAIL on current logic (no cursor writes, no clear callback, hidden ids in the query). `pick.test.ts` fails because the module does not exist. Document the failures.
  - _Requirements: 1.3, 1.5, 1.6, 2.2, 2.5, 2.6_

- [x] 4. Write failing tests for the selection outline and style swap (1.7, 1.4)
  - **Property 7: Single Selected Outline** - example tests (the fast-check property is task 8)
  - **Property 4: Theme Switch Preservation** - outline and handlers survive a style swap
  - **IMPORTANT**: Write these BEFORE the fix.
  - Create `skeleton/src/layers/selection.test.ts` against `createSelectionOutline(tokens)`, using the fake map:
    - `select(map, '17')` sets `{ selected: true }` on the source and raw integer id 17 (1.7).
    - Select A then B sets B true and A false; `select(null)` leaves none true (2.7).
    - `mount` is idempotent and adds one `line` layer and one `circle` layer per source, with the circle layer filtered to `Point` geometry. Outline layer ids are not in `interactiveLayerIds()`.
    - A feature with a string id selects without error and sets no state.
    - A missing source makes `select` a no-op.
    - A runtime-value `class` state set through the registry survives select and clear (3.4).
    - After `resetStyle()` (layers, sources and state gone, `style.load` fired), running mount and select again restores the outline layers and `selected: true` on 17, and a click still reaches the same registered handlers without re-registering them (1.4, 2.3, 2.7).
    - `selection.mount` followed by `applyActiveLayer` changes visibility only on registry layers and never touches outline layers (3.9).
  - Run the tests.
  - **EXPECTED OUTCOME**: Tests FAIL because `layers/selection.ts` does not exist. Document the failures.
  - _Requirements: 1.4, 1.7, 2.3, 2.7, 3.4, 3.9_

- [x] 5. Write failing tests for scroll-into-view and list height (1.8, 1.9)
  - **Property 8: Scroll Selected Item Into View** - example tests (the fast-check property is task 9)
  - **Property 9: Bounded List Height** - static source checks
  - **IMPORTANT**: Write these BEFORE the fix.
  - Create `skeleton/src/ui/scroll-into-view.test.ts` with plain fake objects, no DOM:
    - `scrollOptionsFor(true)` is `{ block: 'nearest', behavior: 'auto' }`; `scrollOptionsFor(false)` is `{ block: 'nearest', behavior: 'smooth' }` (2.8, 3.13).
    - `prefersReducedMotion` returns `matches` for a fake host (true and false), uses the query `(prefers-reduced-motion: reduce)`, and returns `true` for a host without `matchMedia`, for `undefined` and for `null`.
    - `scrollIntoViewIfPresent` returns `false` and does nothing for `null`, `undefined`, `{}` and `{ scrollIntoView: 5 }`. With a fake that has `scrollIntoView` and a `focus` spy it calls `scrollIntoView` once with the options, returns `true`, and never calls `focus`.
    - Scroll seam with the real `useShellStore`: call `select('240')`, then compose `scrollIntoViewIfPresent(fakeRowFor(selectedId), prefersReducedMotion(fakeHost))` as the effect does, for reduced motion on and off. Assert one call with the expected options and that other members of the fake row are untouched (1.8).
  - In `skeleton/src/ui/ranked-list-layout.test.ts` add a block for the fix (separate from the preservation block of task 2):
    - `shell.css`: the block matched by `/^\.cl-ranked-list\s*\{([^}]*)\}/m` contains a `max-height` declaration with `40vh` and `overflow-y: auto` (1.9, 2.9).
    - `RankedList.tsx`: imports from `./scroll-into-view`; calls `useEffect` with a dependency list of exactly `[selectedId]`; contains `scrollIntoViewIfPresent(`; the effect body contains none of `.focus(`, `onSelect(`, `onHover(`, `setActiveIndex(` (1.8, 3.10, 3.12).
  - Run the tests.
  - **EXPECTED OUTCOME**: Tests FAIL (helper module absent, no effect in `RankedList.tsx`, no `.cl-ranked-list` rule). Document the failures.
  - _Requirements: 1.8, 1.9, 2.8, 2.9, 3.10, 3.12, 3.13_

- [x] 6. Fix for map click selection, hover cursor, empty-click clear, selection outline, list scroll and list height

  - [x] 6.1 Create `skeleton/src/map/pick.ts`
    - Export `pickFeatureId(map, point, interactiveLayerIds)` with a minimal structural `map` type (`getLayer`, `getLayoutProperty`, `queryRenderedFeatures`).
    - Keep ids where `getLayer(id) !== undefined` and `getLayoutProperty(id, 'visibility') !== 'none'`; drop duplicates. If none remain, return `null` without querying.
    - Query once with `{ layers: visible }`. Ignore returned features whose `layer.id` is not in the visible set.
    - Return the first non-null id in returned order, using `featureIdOf` moved here from `interaction.ts` (`feature.id`, else `properties.id` when string or number).
    - _Bug_Condition: isBugCondition(input) where input IS Click AND (queriedLayers INCLUDES hiddenLayer OR reportedIds.length > 1)_
    - _Expected_Behavior: expectedBehavior(result) from design: query layers are a subset of visible layer ids; one id reported_
    - _Preservation: 3.7, 3.5_
    - _Requirements: 2.4, 2.6, 3.5, 3.7_

  - [x] 6.2 Update `skeleton/src/map/interaction.ts`
    - Use `pickFeatureId` for click and mousemove.
    - Click: `onSelect(id)` when an id is found, otherwise `onClear()`.
    - Mousemove: on id change call `onHover(id)` (unchanged reporting) and set `map.getCanvas().style.cursor` to `'pointer'` when `id !== null`, else `''`.
    - Mouseout: reset the cursor and report `null` only if something was hovered.
    - `getHandlers()` now also returns `onClear`. Detach still removes all listeners.
    - _Bug_Condition: isBugCondition(input) where input IS Hover with visibleHitIds not empty and cursor != 'pointer', or input IS Click with visibleHitIds empty and NOT selectionCleared_
    - _Expected_Behavior: cursor 'pointer' over a visible feature and '' otherwise; `onClear` once on an empty click_
    - _Preservation: 3.5, 3.7, 3.8_
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 3.5, 3.7, 3.8_

  - [x] 6.3 Add the `onClear` prop to `skeleton/src/map/MapShell.tsx`
    - Add optional `onClear?: () => void` to `MapShellProps` and pass it through `latest.current.props` to `attachMapInteraction`. The `onSelect` signature does not change.
    - _Expected_Behavior: empty click reaches `onClear`_
    - _Requirements: 2.5_

  - [x] 6.4 Create `skeleton/src/layers/selection.ts` and export it
    - Implement `createSelectionOutline(tokens)` returning `{ mount(map, sourceId, data), select(map, id: string | null) }`.
    - `mount`: idempotent. Adds, if missing, a `line` layer (`line-color` from `tokens.color.accent`, `line-width` driven by `['case', ['boolean', ['feature-state', 'selected'], false], 3, 0]`) and a `circle` layer filtered with `['==', ['geometry-type'], 'Point']` (transparent fill, radius 9, `circle-stroke-width` driven by the same expression). Layer ids are derived from the source id. Builds a `Map<string, number>` from `String(feature.id)` to integer `feature.id`; features with other id shapes are skipped.
    - `select`: set `{ selected: false }` on the remembered previous `{ source, rawId }` when the source still exists, forget it, stop if `id === null`, else set `{ selected: true }` on the matching feature and remember it. Never call `removeFeatureState`. Do not modify `registry.mount`.
    - Export `createSelectionOutline` and type `SelectionOutline` from `skeleton/src/layers/index.ts` (public through `skeleton/src/index.ts`).
    - _Bug_Condition: isBugCondition(input) where input IS Select AND NOT onlySelectedFeatureHasStateTrue(input.selectedId)_
    - _Expected_Behavior: at most one feature has `selected: true`, the selected one; other state keys untouched_
    - _Preservation: 3.4, 3.9_
    - _Requirements: 2.7, 3.4, 3.9_

  - [x] 6.5 Wire the outline and clear into `skeleton/src/ui/AppShell.tsx`
    - Create `selectionOutline` in a `useMemo` keyed by `tokens`.
    - In `mountAll` (runs on every `style.load` and when results change), after `registry.mount` and `applyActiveLayer`, call `selectionOutline.mount(...)` for each result, then `selectionOutline.select(map, useShellStore.getState().selectedId)`.
    - Add an effect on `[map, selectedId, selectionOutline, results]` that calls `selectionOutline.select(map, selectedId)`.
    - Add `handleClear = useCallback(() => select(null), [select])` and pass it as `onClear` to `MapShell`. `store.ts` does not change.
    - _Bug_Condition: isBugCondition(input) where input IS StyleLoad AND input.selectedId != null AND NOT outlineRestored(input.selectedId)_
    - _Expected_Behavior: outline restored after style swap; list and map selection both drive the outline; empty click clears the store selection_
    - _Preservation: 3.1, 3.2, 3.3, 3.6_
    - _Requirements: 2.3, 2.5, 2.7, 3.1, 3.2, 3.3, 3.6_

  - [x] 6.6 Create `skeleton/src/ui/scroll-into-view.ts` and wire `RankedList.tsx`
    - Helper, no React and no DOM globals: types `ScrollOptionsLike`, `ScrollableLike`, `MediaHostLike`; `scrollOptionsFor(reducedMotion)` returns `{ block: 'nearest', behavior: reducedMotion ? 'auto' : 'smooth' }`; `prefersReducedMotion(host)` returns `host.matchMedia('(prefers-reduced-motion: reduce)').matches` when `matchMedia` is a function, else `true`; `scrollIntoViewIfPresent(el, reducedMotion)` calls `el.scrollIntoView(options)` once and returns `true` only when `el.scrollIntoView` is a function, else returns `false`, touching no other member.
    - `RankedList.tsx`, additive only: import `useEffect`, `useRef` and the two helpers; declare `selectedItemRef = useRef<HTMLLIElement | null>(null)` and the effect before the `items.length === 0` early return; add `ref={selected ? selectedItemRef : undefined}` on each `<li>`; effect `scrollIntoViewIfPresent(selectedItemRef.current, prefersReducedMotion(typeof window === 'undefined' ? undefined : window))` with dependency list `[selectedId]`.
    - The effect never calls `focus()`, `onSelect`, `onHover` or `setActiveIndex`. Handlers, markup, keys and order are unchanged.
    - _Bug_Condition: isBugCondition(input) where input IS Select AND selectedItemElementExists AND NOT scrolledIntoViewNearest_
    - _Expected_Behavior: one `scrollIntoView` call with `block: 'nearest'`, `behavior: 'auto'` under reduced motion and `'smooth'` otherwise; no focus or selection change_
    - _Preservation: 3.10, 3.11, 3.12, 3.13_
    - _Requirements: 2.8, 3.10, 3.11, 3.12, 3.13_

  - [x] 6.7 Add the list height bound to `skeleton/src/ui/shell.css`
    - After the `.cl-ranked-item` rule add `.cl-ranked-list { max-height: max(40vh, 8rem); overflow-y: auto; overscroll-behavior: contain; }`.
    - Leave the `.cl-ranked-list:focus-visible` rule and the `prefers-reduced-motion` block unchanged. Add no media rule for narrow screens.
    - _Bug_Condition: isBugCondition(input) where input IS ListLayout AND input.itemCount > 0 AND input.maxHeightBound IS NONE_
    - _Expected_Behavior: `.cl-ranked-list` has `max-height` about 40vh and `overflow-y: auto`_
    - _Preservation: 3.11, 3.13_
    - _Requirements: 2.9, 3.11, 3.13_

  - [x] 6.8 Verify the bug condition tests now pass
    - **Property 1: Expected Behavior** - Map Feature Click Selection
    - **IMPORTANT**: Re-run the SAME reproduction tests from task 1. Do not write new tests.
    - Also re-run the failing-first tests from tasks 3, 4 and 5 (Properties 3, 4, 5, 6, 7, 8, 9 example and static tests), unchanged.
    - **EXPECTED OUTCOME**: All of them PASS.
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9_

  - [x] 6.9 Verify preservation tests still pass
    - **Property 2: Preservation** - Non-Map Interactions and Existing Behavior
    - **IMPORTANT**: Re-run the SAME tests from task 2. Do not write new tests.
    - Run `pnpm test` and confirm the existing suites listed in task 2 still pass unchanged.
    - **EXPECTED OUTCOME**: Tests PASS (no regressions).
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10, 3.11, 3.12, 3.13_

- [x] 7. Write the required property test for visible-layer picking
  - **Property 6: Visible Layers Only, One Result** - `skeleton/src/map/pick.property.test.ts`
  - Generators for layer sets with random visibility and rendered-feature lists drawn from visible and hidden layers. The fake ignores the `layers` option so the post-filter is tested.
  - Assert: the result is never an id that appears only on hidden layers; the result is `null` or a single string or number; the same input gives the same output; when all returned features share one id, the result is that id for any permutation.
  - Put any shared generators in `skeleton/src/testing/`.
  - Run with single-run Vitest. A failing property is investigated (code, test or requirement), never deleted or weakened.
  - **EXPECTED OUTCOME**: Test PASSES on the fixed code.
  - _Requirements: 2.6, 3.7_

- [x] 8. Write the required property test for the selection outline
  - **Property 7: Single Selected Outline** - `skeleton/src/layers/selection.property.test.ts`
  - Generate random sequences of `select(id | null)`, a repeat `mount` with renumbered ids (data reload), and `resetStyle()` followed by mount and select.
  - After every step assert at most one feature has `selected: true`. After the last step assert exactly one when the last selected id exists as an integer id in the data, else none. Assert feature-state keys other than `selected` are unchanged.
  - Run with single-run Vitest. Investigate failures; never weaken the property.
  - **EXPECTED OUTCOME**: Test PASSES on the fixed code.
  - _Requirements: 2.7, 3.4, 3.6_

- [x] 9. Write the required property test for the scroll helper
  - **Property 8: Scroll Selected Item Into View - Options and Safety** - `skeleton/src/ui/scroll-into-view.property.test.ts`
  - Use `fc.boolean()` for the reduced-motion flag and the generator from `skeleton/src/testing/scroll-target.ts` for targets.
  - Assert for any flag and any target: never throws; `scrollIntoView` is called at most once and only when the target has it; `block` is always `'nearest'`; `behavior` is `'auto'` whenever the flag is true and `'smooth'` otherwise; no other member of the target is called, in particular never `focus`.
  - Assert `prefersReducedMotion` returns the media query's `matches` when `matchMedia` exists and `true` when it does not.
  - Run with single-run Vitest. Investigate failures; never weaken the property.
  - **EXPECTED OUTCOME**: Test PASSES.
  - _Requirements: 2.8, 3.10, 3.12, 3.13_

- [x] 10. Write the pure-seam integration tests
  - **Property 2: Preservation** - Layers, runtime values and visibility work together with the new interaction and outline
  - Create `skeleton/src/map/interaction.integration.test.ts` using the real `createLayerRegistry`, the fake map, the outline and `attachMapInteraction`.
  - Register a runtime-value layer and a choropleth layer on one source, mount through the fake map, mount the outline, attach interaction. Then run click, hover, `applyActiveLayer` switch, `setRuntimeValues`, `resetStyle()` and re-mount. Assert the final feature-state table (`class` and `selected` keys both correct) and the callbacks received.
  - Edge cases: empty data, no layers, string ids, a source removed mid-sequence. None may throw.
  - Assert `registry.setVisible` and `applyActiveLayer` use `setLayoutProperty` only and that `setRuntimeValues` adds or removes no layers or sources (3.4, 3.9).
  - Run with single-run Vitest.
  - **EXPECTED OUTCOME**: Tests PASS.
  - _Requirements: 2.3, 2.7, 3.2, 3.3, 3.4, 3.5, 3.9_

- [x] 11. Preservation regression review of the list and the existing suites
  - **Property 2: Preservation** - Ranked list keyboard, order, content and single selection
  - Review `git diff -- skeleton/src/ui/RankedList.tsx`. It must be additive only: one import change, one ref, one effect, one `ref` prop. The `onKeyDown`, `onFocus`, `onBlur`, `onMouseLeave`, `onMouseEnter` and `onClick` bodies, the `key`, and the row markup must be unchanged.
  - Confirm the static preservation block of `ranked-list-layout.test.ts` (task 2) and the fix block (task 5) both pass.
  - Run `pnpm test` and confirm the existing suites (`layers.test.ts`, `runtime-value-updates.test.ts`, `active-layer.test.ts`, `layer-picker.test.ts`, `store.test.ts`, `runtime-push*.test.ts`, `boundary.test.ts`) pass without edits. Check with `git diff --stat -- skeleton/` that none of those test files appear as modified.
  - **EXPECTED OUTCOME**: All pass, no existing test edited.
  - _Requirements: 3.1, 3.4, 3.6, 3.9, 3.10, 3.11, 3.12, 3.13_

- [x] 12. Checkpoint - Final verification and report
  - From the repo root run `pnpm typecheck`, then `pnpm test` (single run, never watch mode). Both must pass.
  - Run `git diff --stat -- skeleton/` and keep the output for the report.
  - Run `git status --short -- apps/` and `git diff --stat -- apps/`. Confirm nothing under `apps/` changed.
  - Confirm `skeleton/src/boundary.test.ts` passes, so no banned app vocabulary is in `skeleton/` and `skeleton/` does not import from `apps/`.
  - Confirm no `.env` access, no `git push`, no dev server started, no new dependency in any `package.json`, and no new markdown files.
  - The final report (in chat, not a file) lists:
    - The 1.1 and 1.2 reproduction result from task 1 (pass or fail, with a short output summary) and a request that the user confirm 1.1 and 1.2 manually in the running apps.
    - The `git diff --stat -- skeleton/` output.
    - Public API additions: `createSelectionOutline`, type `SelectionOutline`, and the optional `MapShellProps.onClear`. `pickFeatureId`, `attachMapInteraction` and the scroll helper stay internal.
    - Manual checks for the user (the user runs `pnpm dev:sunblock` and `pnpm dev:detours`):
      - 1280x800 in Sunblock and Detours: the list stops at about 320 px and scrolls inside itself. Note the design's finding that 40vh alone probably does not keep the "Why" panel above the fold in either app (Detours is worse). Record where the top of the "Why" panel falls. The CSS `max-height` is the one value to tune.
      - Cursor is a pointer over features; clicking empty map clears the selection; the selected outline moves with list and map selection.
      - Theme switch with a selection: the outline comes back after the style swap and clicks still work.
      - Click a feature far down the ranking: the list scrolls the row into view with the least movement. Clicking an already visible row causes no jump.
      - Keyboard: Tab to the list, arrows, Home, End, Enter and Space behave as before, and focus stays on the list after a map selection.
      - Reduced motion (OS setting or DevTools emulation): the scroll is instant. Without it the scroll animates.
      - 1280x400: the list keeps about three rows and the side column scrolls to every control.
      - 700 px wide: the list and panels are reachable in the lower pane.
    - Known limitation: the keyboard "active" option moves with the arrow keys but is not the selected item, and the new scroll follows `selectedId` only. With the bounded list, a keyboard user can arrow past the visible rows before pressing Enter. Scrolling the active option with the same helper is a possible follow-up, not part of this fix.
  - Ask the user if questions arise.

## Notes

- Property numbers match `design.md`: 1 bug condition, 2 preservation, 3 hover cursor, 4 theme switch, 5 empty click, 6 visible layers only, 7 single selected outline, 8 scroll helper, 9 bounded list height.
- The property-based tests in tasks 7, 8 and 9 and the static test for Property 9 (tasks 2 and 5) are required, not optional.
- `.config.kiro` already exists and is not recreated.
