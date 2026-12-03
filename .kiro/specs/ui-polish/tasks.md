# Implementation Plan: ui-polish

## Overview

TypeScript (strict), React, Vite, MapLibre, Vitest, fast-check. The plan builds the generic skeleton first (tokens, layer order, layout, interaction, legend, points, overlay, ornaments, motion), then Sunblock, then Detours. Decorative items (fog vignette, theme-toggle morph, pattern growth, Score_Receipt animation, City_Summary frames, pin animations) come last so they are easy to drop. Nothing is marked cut.

Rules that apply to every task:
- Run `pnpm typecheck` and `pnpm test` (single run) from the repo root before marking a task done.
- `skeleton/` stays generic: no app words (tree, canopy, tract, solar, restaurant, review, itinerary, Sunblock, Detours, Tripadvisor). Apps import only from `@cartolage/skeleton`.
- No new dependencies. Network is mocked. No Tripadvisor content in tests, fixtures, or logs.
- Every property test is a real required task, in a `*.property.test.ts` file with at least 100 runs, tagged `Feature: ui-polish, Property N: <title>`. Shared generators live in `skeleton/src/testing/`.
- Do not delete, skip, or weaken any existing test (Req 23.3, 23.4).
- Detours light accent is `#a83506` (5.80:1 vs bg, 6.36:1 vs surface). The 25% canopy target stays out of code until the user verifies it (task 12.1).

## Tasks

- [x] 1. Foundations: tokens, contrast helpers, generators, steering
  - [x] 1.1 Extend `skeleton/src/ui/tokens.ts`
    - Add font, elevation, blur, motion (150/250/600 ms), 8-color Okabe-Ito categorical, notice and noticeText roles, spacing `2xl`, type `display`, radius `lg` 16px, `basemapOverrides` (light and night), and palettes `warmSand` and `greens`.
    - Extend `applyTokens` with the new `--cl-*` properties (one per categorical index); write nothing for basemap URLs or overrides.
    - Set skeleton default accents per the design contrast table; keep `mergeTokens` pure (arrays replace whole, no input mutation).
    - Update existing token tests only where they assert on changed shape.
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.9, 3.5_
  - [x] 1.2 Add `skeleton/src/ui/contrast.ts`
    - Implement `contrastRatio` (WCAG 2.2 relative luminance) and `readableTextColor(bg, candidates)`; export through `skeleton/src/ui/index.ts` and `skeleton/src/index.ts`.
    - _Requirements: 3.1, 26.2, 22.4_
  - [x] 1.6 Conform `.kiro/steering/design-direction.md` to Req 1
    - Verify front matter (`inclusion: fileMatch`, the three patterns), color roles for both Themes, accents, contrast targets, type scale, spacing, radii, elevation, motion, reduced motion, map rules, Do and Don't lists. Accent for Detours light is `#a83506`. Edit only what is missing.
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8_
  - [x] 1.3 Shared generators and fake-map support in `skeleton/src/testing/`
    - Add generic fast-check generators: partial token overrides, layer-definition sets (1–10), point sets, ordered-group plans (1–3 groups of items), style layer lists with and without symbol layers, selection sequences.
    - Extend `fake-map.ts` with layer ordering, `setPaintProperty`, `addImage`/`hasImage`/`removeImage`, `style.load` replay, and camera-call recording (duration). Keep `fake-map.test.ts` passing.
    - _Requirements: 2.9, 5.6, 8.8, 11.7, 22.1_
  - [x] 1.4 Write property test for token merge
    - **Property 1: Token merge is a pure deep merge**
    - **Validates: Requirements 2.9**
  - [x] 1.5 Write property tests for contrast in the skeleton
    - **Property 2: Contrast holds for every Theme × token-set × fg × bg** (skeleton default set here; export a reusable `assertContrastMatrix(tokens, label)` helper from `skeleton/src/testing/` for the apps' merged-token tests in 13.7 and 15.1). Thresholds: text, textMuted, accent ≥ 4.5 against surface and bg; accent focus ≥ 3; notice pair ≥ 4.5; failures report Theme, token set, token names, ratio.
    - **Property 3: Card contrast survives with or without backdrop-filter** (surface alpha ≥ 0.92; text ≥ 4.5 over black and white composites)
    - **Validates: Requirements 3.1, 3.2, 3.4, 3.5, 3.6**

- [x] 2. Basemap overrides and layer order
  - [x] 2.1 Add `skeleton/src/map/label-order.ts` and `basemap-overrides.ts`
    - `firstLabelLayerId`, `addBelowLabels` (top of stack when no symbol layer), `applyBasemapOverrides` (skip missing layer or property, never throw). Export from `skeleton/src/map/index.ts`.
    - _Requirements: 2.6, 2.7, 5.1, 5.2, 5.3, 5.4_
  - [x] 2.2 Wire into registry, selection, area outline, and `MapShell`
    - Insert every Data_Layer through `addBelowLabels`; Selection_Outline above other Data_Layers; re-mount once per `style.load`. `MapShell` takes style URLs and overrides from merged tokens, applies overrides on every `style.load`, colors the style-error banner from tokens, and keeps all attributions after a Theme switch.
    - _Requirements: 2.6, 2.8, 5.1, 5.2, 5.3, 5.4, 5.5, 5.7_
  - [x] 2.3 Write property test for layer order
    - **Property 4: Data layers stay below labels, once, in registration order**
    - **Validates: Requirements 5.3, 5.4, 5.5, 5.6, 18.7**
  - [x] 2.4 Write property test for basemap overrides
    - **Property 5: Basemap overrides never throw on missing targets**
    - **Validates: Requirements 2.7, 5.1, 5.2**

- [x] 3. Floating layout, fonts, and loading states
  - [x] 3.1 Add store state, `Card`, and `BottomSheet`
    - Store: `cardCollapsed`, `toggleCard`, `sheetHeight`, `cycleSheet` (peek → half → full → peek), `reducedMotion` seeded from `matchMedia`. `Card` (collapse button with `aria-expanded`, focus stays on button, expanded on first load). `BottomSheet` with handle button, CSS-only heights, live-region or accessible-name height. Styles via classes and `--cl-*` only. Export from `skeleton/src/ui/index.ts`.
    - _Requirements: 6.3, 6.4, 6.5, 6.6, 6.9, 6.10_
  - [x] 3.2 Restructure `AppShell` and `SidePanel`
    - Full-bleed map; all panel content in Cards at ≥768 px (height-limited, body scrolls, attribution and zoom controls stay clear) or one Bottom_Sheet below 768 px; switch without reload or state loss; focused controls never obscured. Fonts: display font on h1–h3 and Card titles, UI font elsewhere, `tabular-nums` on numerics. Remove themable inline styles.
    - _Requirements: 4.3, 4.4, 4.5, 4.6, 6.1, 6.2, 6.7, 6.8, 6.10, 13.3_
  - [x] 3.3 Add `SkeletonLoader` and loading, reloading, error, empty states
    - First load: `role="status"`, "Loading data…", 3–8 placeholder rows. Reload with prior success: keep list, show status text only. Error with Retry and empty state restyled with tokens, keeping last good results.
    - _Requirements: 10.1, 10.2, 10.3, 10.5, 10.6_
  - [x] 3.4 Load fonts in both apps
    - Add one Google Fonts `<link>` (Bricolage Grotesque, Inter, `display=swap`) to `apps/sunblock/index.html` and `apps/detours/index.html`. Keep Detours `noindex` meta.
    - _Requirements: 4.1, 4.2, 21.8_
  - [x] 3.5 Write example tests for layout and loading
    - Card collapse toggles `aria-expanded` and keeps focus; sheet cycles and announces; crossing 768 px keeps weights and selection; loader row count and `role="status"`; reload keeps list; error and empty states.
    - _Requirements: 6.3, 6.4, 6.6, 6.7, 10.1, 10.2, 10.3, 10.5, 10.6_

- [x] 4. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 5. Tooltip, hover, selection, and camera
  - [x] 5.1 Add `skeleton/src/map/camera.ts`
    - `cameraPaddingForLayout`, `moveCameraToFeature` (`fitBounds` for polygon or line, `easeTo` for point; duration 1–1000 ms normally, 0 under Reduced_Motion). Export from the map index.
    - _Requirements: 8.4, 8.6, 8.7, 12.3_
  - [x] 5.3 Improve selection highlight
    - Polygon and line: 3px accent line over a wider blurred halo via feature-state `selected`. Point: larger radius plus accent ring. At most one selected feature; clear removes it.
    - _Requirements: 8.1, 8.2, 8.3_
  - [x] 5.2 Add `Tooltip` and `getItemTooltip` config option
    - Optional `getItemTooltip` on `AppConfig`; `TooltipController`; at most one tooltip; clamped in viewport; hoverable; Esc hides until item changes; empty or throwing callback shows nothing. Hover paint differs from selected paint, selected wins when both. Export types.
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.9, 7.10, 22.4, 22.5_
  - [x] 5.4 Wire camera and tooltip into `AppShell`
    - Ranked-list selection moves the camera with layout padding; map-click selection leaves the camera alone; list focus shows the tooltip at the feature's representative point.
    - _Requirements: 7.2, 8.4, 8.5, 8.6, 8.7_
  - [x] 5.5 Write property test for tooltip text
    - **Property 6: Tooltip text equals the callback result**
    - **Validates: Requirements 7.7, 7.8**
  - [x] 5.6 Write property test for single selection
    - **Property 7: At most one feature is selected**
    - **Validates: Requirements 8.3**
  - [x] 5.7 Write property test for reduced-motion camera
    - **Property 8: Reduced-motion camera duration is zero**
    - **Validates: Requirements 8.7, 8.8**

- [x] 6. Legend card and layer chips
  - [x] 6.1 Add `LegendCard` with stepped bar and Layer_Chips
    - Segments from `registry.legend()` in order with labels; "No data" last; empty-state text when no classes; one chip per layer (title or id) with `aria-pressed`, exactly one active; chips replace the rendered `LayerPicker`, which stays exported. Break logic unchanged.
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7, 13.5_
  - [x] 6.2 Write property test for chip ids
    - **Property 9: Layer_Chip ids equal registered layer ids in order**
    - **Validates: Requirements 9.7, 9.8**
  - [x] 6.3 Write property test for stepped-bar segments
    - **Property 10: Stepped-bar segments equal the legend model**
    - **Validates: Requirements 9.1, 9.2, 9.9**

- [x] 7. Points icons, labels, and clustering
  - [x] 7.1 Add `icon`, `label`, and `cluster` to `LayerDef` and the registry
    - Register images once before the layer; unmapped or failed icon falls back to the circle color; empty label draws nothing; cluster count markers; cluster click centers at expansion zoom without changing selection; omitting all three keeps the identical circle layer; feature-state ids unchanged; config validation rejects `maxZoom` outside 0–24 and `radiusPx` outside 1–200, naming layer and setting. Export option types.
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5, 11.6, 11.8, 11.9, 22.4, 22.5_
  - [x] 7.2 Write property test for clustering
    - **Property 11: Clustering partitions the points exactly** (pure clustering model or mocked source in `skeleton/src/testing/`)
    - **Validates: Requirements 11.7**
  - [x] 7.3 Write tests for icon fallback and theme-switch re-registration
    - Missing mapping, `addImage` failure, no duplicate-image error after `style.load`, same icons after switch, config validation errors.
    - _Requirements: 11.2, 11.5, 11.10_

- [x] 8. Map overlay extension point
  - [x] 8.1 Add `skeleton/src/map/overlay.ts` and `mapOverlay` config option
    - `MapOverlaySpec` (sources, layers, images); mount below labels; re-mount on every `style.load`; no app vocabulary. Wire into `MapShell`; export types.
    - _Requirements: 18.7, 18.8, 22.4, 22.5_
  - [x] 8.2 Write tests for overlay mounting
    - Mounted below the label layer, re-mounted once per `style.load`, no leftover ids after a spec change, boundary test passes.
    - _Requirements: 18.7, 18.8, 22.1_

- [x] 9. Ornaments (Boneyard and Bloom)
  - [x] 9.1 Add `skeleton/src/ui/ornament/` types, defaults, `Ornament`, `resolveOrnaments`
    - All 11 roles, per Theme, inline SVG on a 24×24 grid, `currentColor` plus one `--cl-ornament-accent`, generic words only, distinct silhouettes. `Ornament` renders `aria-hidden`, not focusable. App entry overrides default per role. Add `ornaments` to `AppConfig`; export.
    - _Requirements: 24.1, 24.2, 24.3, 24.4, 24.10, 22.4_
  - [x] 9.2 Add `raster.ts` and integrate map ornaments in `MapShell`
    - `rasterizeOrnament` (SVG → canvas → ImageData at pixelRatio 2), registrar with `ensure` and `release`; on `style.load` release old-theme ids, register new ones before dependent layers; any failure yields the plain style with no user error. Use for cluster markers, no-data hatch, and area-outline connector pattern.
    - _Requirements: 24.6, 24.7, 24.8, 11.4_
  - [x] 9.3 Place DOM ornaments in the shell
    - Brand mark, theme-toggle icon (static), card divider, loader, empty and error states, legend segment shapes (shape only), tooltip cap, no-data hatch. Visible text and accessible names unchanged; ornament text ≥ 4.5:1, meaningful strokes ≥ 3:1.
    - _Requirements: 24.1, 24.4, 24.5, 24.7, 24.11, 25.9_
  - [x] 9.4 Write property test for ornament roles
    - **Property 16: Every ornament role resolves to a non-empty asset**
    - **Validates: Requirements 24.3, 24.10**
  - [x] 9.5 Write property test for banned words
    - **Property 17: Skeleton default ornaments use no banned words**
    - **Validates: Requirements 22.1, 24.2**
  - [x] 9.6 Write property test for stale image ids
    - **Property 20: Theme switch leaves no stale image ids referenced**
    - **Validates: Requirements 24.7, 26.12**
  - [x] 9.7 Write property test for ornamented legend
    - **Property 21: Legend ornament preserves colors, order, labels**
    - **Validates: Requirements 24.5**
  - [x] 9.8 Write example test for the `Ornament` component
    - `aria-hidden="true"`, not in tab order, no accessible name, raster failure falls back without throwing.
    - _Requirements: 24.4, 24.8_

- [x] 10. Motion, keyboard, and target size
  - [x] 10.1 Reduced motion and duration tokens
    - Every CSS transition and animation uses `--cl-motion-*` only; under `prefers-reduced-motion: reduce` they resolve to instant end states, shimmer and loader static, camera duration 0; live preference change applies to the next transition without losing state.
    - _Requirements: 10.4, 12.1, 12.2, 12.3, 12.4, 12.5, 24.9_
  - [x] 10.2 Focus, target size, and styling audit
    - `:focus-visible` ring (accent, 2px, offset 2px) on all controls; targets ≥ 24×24; no `aria-label` attribute selectors; no themable inline styles in skeleton or apps; add static tests that scan CSS and TSX for these.
    - _Requirements: 6.10, 13.1, 13.2, 13.3, 13.4, 13.5, 19.9_

- [x] 11. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 12. Canopy target gate
  - [x] 12.1 Keep the 25% canopy target out of new code
    - Add `apps/sunblock/src/canopy-target-gate.test.ts` that fails if any file added or changed by ui-polish imports `TARGET_CANOPY_PERCENTAGE` or hard-codes the value 25 as a target. Pre-existing uses (`recommendation/canopy-gap.ts`, the about-facts test, the build script) are listed in an explicit allowlist with a comment pointing to `data/SOURCES.md`; they are not changed by this spec. Leave the `data/SOURCES.md` row flagged unverified. The City_Summary takes the target as an optional input that defaults to absent.
    - _Requirements: 15.2, 15.3_

- [x] 13. Sunblock
  - [x] 13.1 Remove Vite starter leftovers
    - Strip starter rules from `src/index.css`; delete `App.css` and `src/assets/{hero.png,react.svg,vite.svg}` with their imports; set `<title>Sunblock</title>`.
    - _Requirements: 14.6, 14.7, 14.8_
  - [x] 13.2 Theme, palettes, and tooltip in `apps/sunblock/src/config.ts`
    - Accent `#0f6c73` light, `#5fd0cf` night. Priority layer `warmSand`, canopy `greens`, income `blues`, people-of-color `cividis`, solar `oranges`; no two layers share a palette. `getItemTooltip` returns tract label text without demographic values.
    - _Requirements: 14.1, 14.2, 14.3, 14.4, 14.5, 7.1_
  - [x] 13.3 Add City_Summary
    - Scored count and median `canopy_pct` (one decimal, `%`). The below-target share renders only when a target is supplied; with no target the summary shows count and median and no target wording or placeholder. Null canopy tracts are excluded with an excluded count; all-null shows "no canopy data", never NaN, Infinity, or 0%. Descriptive wording, no causal claims.
    - _Requirements: 15.1, 15.2, 15.4, 15.5_
  - [x] 13.4 Write property test for City_Summary math
    - **Property 12: City_Summary below-target math** (the target is a generated parameter, not the repo constant)
    - **Validates: Requirements 15.4, 15.6**
  - [x] 13.5 Add Tract_Card Score_Receipt and comparison bars
    - Recommendation_Badge (inline SVG plus text; "Not enough data" for null), reason text, score to one decimal, stacked bar with a segment per factor with points > 0, "No data" and "0 points" rows, "0 points" when score is 0, comparison bars against the loaded-tract mean with units, existing WhyPanel kept below, respectful wording.
    - _Requirements: 16.1, 16.2, 16.3, 16.5, 16.6, 16.7, 16.8_
  - [x] 13.6 Write property test for receipt segments
    - **Property 13: Score_Receipt segments sum to the score**
    - **Validates: Requirements 16.4, 16.5**
  - [x] 13.7 Write contrast property test for Sunblock merged tokens
    - Use the helper from 1.5 over the Sunblock merged tokens (both Themes).
    - **Property 2: Contrast holds for every Theme × token-set × fg × bg** (Sunblock set)
    - **Validates: Requirements 3.1, 3.2, 3.6**
  - [x] 13.8 Add themed iconography
    - Ornament overrides per recommendation (six icons per Theme), phase icons beside unchanged "Phase N" text, Score_Receipt bar shapes (bones joined by cartilage, stems with leaves) with widths, colors, order, and labels unchanged. All `aria-hidden`, distinct silhouettes, strokes ≥ 3:1.
    - _Requirements: 25.1, 25.2, 25.3, 25.4, 25.5, 25.6, 25.9_
  - [x] 13.9 Write respect-rule and wording tests
    - Scan tract, recommendation, and demographic copy for themed and deficit or causal words; assert no skull or bone ornament beside income or % people of color values; demographic legends use only the generic no-data hatch.
    - _Requirements: 16.9, 25.8_

- [x] 14. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 15. Detours
  - [x] 15.1 Darken the light accent and gate contrast
    - In `apps/detours/src/config.ts` set light accent `#a83506` (was `#c2410c`); keep night `#ff9466` (7.56 and 8.29, passes). Update `config.test.ts` expected values. Add a Detours merged-token contrast property test using the 1.5 helper, with an extra assertion that the light accent is ≥ 5.5:1 against both surface and bg.
    - **Property 2: Contrast holds for every Theme × token-set × fg × bg** (Detours set)
    - **Validates: Requirements 3.1, 3.2, 3.6, 17.1**
  - [x] 15.5 Rework the itinerary list
    - Travel_Chip between consecutive stops ("N min"), ↑ and ↓ buttons (disabled at ends, names include direction and label), move-to-day select (current day selected, 1–3 days), shared live region announcements including failure, focus retention, controls ≥ 24×24 with focus ring, one ranked list with Add control and unchanged add behavior, class-based styles with no `aria-label` selectors, day and stop numbers shown.
    - _Requirements: 18.9, 19.1, 19.2, 19.3, 19.4, 19.5, 19.6, 19.8, 19.9, 19.10, 19.11, 19.12_
  - [x] 15.6 Write property test for itinerary moves
    - **Property 14: Itinerary moves preserve the stop multiset** (extend the existing itinerary-ops tests; do not reduce them)
    - **Validates: Requirements 18.6, 19.7**
  - [x] 15.2 Places layer styling
    - Color by `category_code` from the categorical palette (food first, attractions second), outline ≥ 3:1 against bg, category icons through the points icon option, clustering with `maxZoom` 9 so zoom 10 shows individual markers, CategoryKey swatches equal layer colors, `getItemTooltip` returns name and category only, selection behavior unchanged.
    - _Requirements: 17.2, 17.3, 17.4, 17.5, 17.6, 17.7, 21.1_
  - [x] 15.12 Write keyboard drag-and-drop test
    - dnd-kit keyboard sensor: pick up, arrow move, drop with Space or Enter, cancel with Esc restores, focus stays on item.
    - _Requirements: 13.6_
  - [x] 15.3 Build Stop_Pins and Route_Lines through `mapOverlay`
    - Pure builders in `apps/detours/src/scheduler/` or `src/map/`: one numbered pin per stop in Day_Color, one Route_Line per day with ≥ 2 stops (none for 0 or 1), vertices in `[lng, lat]` order, haversine miles label, no routing call; updates on every itinerary change and survives `style.load`.
    - _Requirements: 18.1, 18.2, 18.3, 18.4, 18.6, 18.7, 18.8_
  - [x] 15.4 Write property test for route vertices
    - **Property 15: Route_Line vertices equal stop coordinates in order**
    - **Validates: Requirements 18.5**
  - [x] 15.8 Attribution and mode states in the new layout
    - Live: place Card shows bubble image and "Tripadvisor", "Powered by Tripadvisor" link, listing link (new tab), missing image or link omitted; footer attribution kept. Demo: banner text unchanged, "Demo ratings" next to every rating, no Tripadvisor UI. Mode changes update everything without reload. No Tripadvisor content written to storage.
    - _Requirements: 21.1, 21.2, 21.3, 21.4, 21.5, 21.6, 21.7_
  - [x] 15.7 Implement Pin_Drop reveal logic
    - Reveal pins and day-list stops together in itinerary order with an 80 ms (±20) stagger; final itinerary equals `buildAutoPlan`; user action, new Auto-plan, or setting change ends the drop and shows the full plan first; declined confirm or empty plan runs none; Reduced_Motion shows everything in one update.
    - _Requirements: 20.1, 20.2, 20.3, 20.4, 20.5, 20.6, 20.7_
  - [x] 15.9 Add themed iconography and map images
    - Category icons, Stop_Pins (bone tags and flowers), route patterns (3 per Theme, 6 total) with solid Day_Color line fallback, plain numbered circle fallback, Travel_Chip, day-header, and conflict-flag icons beside unchanged text, all `aria-hidden`; Theme switch swaps all images without reloading places. Pin number color via `readableTextColor`; outline ≥ 3:1 against basemap bg.
    - _Requirements: 26.1, 26.2, 26.3, 26.4, 26.5, 26.6, 26.7, 26.8, 26.9, 26.12, 26.13_
  - [x] 15.10 Write property test for pin contrast
    - **Property 18: Pin-number contrast for every Day_Color × Theme**
    - **Validates: Requirements 26.2, 26.3**
  - [x] 15.11 Write property test for route patterns
    - **Property 19: Exactly one route pattern image per Day_Color per Theme**
    - **Validates: Requirements 26.5**

- [x] 16. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 17. Decorative extras (lowest priority, last; each is independent and droppable)
  - [x] 17.1 Night fog vignette
    - CSS overlay confined to the outer 10% of each edge, `pointer-events: none`, central area untinted, night only.
    - _Requirements: 24.12_
  - [x] 17.4 Score_Receipt assemble and grow animation
    - Bones assemble (night) or stem grows (light) across the stacked bar within the `slow` token (600 ms), ending on the same final bar; instant under Reduced_Motion.
    - _Requirements: 25.10, 25.11_
  - [x] 17.2 Theme-toggle morph
    - Animate the toggle icon within the `base` token (≤ 500 ms); end state immediately under Reduced_Motion.
    - _Requirements: 24.9, 24.13_
  - [x] 17.5 City_Summary themed frames
    - Lantern frame (night) and planter frame (light) around the tiles; numbers and labels unchanged; strokes ≥ 3:1.
    - _Requirements: 25.7, 25.9_
  - [x] 17.6 Per-pin animations
    - Night: pin rises with a rattle rotating ≤ 10°. Light: pin blooms open. Each ≤ 400 ms inside the 80 ms stagger, whole sequence ≤ 2,000 ms for up to 3 days; Route_Line segment drawn after its pin; none under Reduced_Motion.
    - _Requirements: 26.10, 26.11_
  - [x] 17.3 Pattern growth animation
    - Connector and route patterns grow within the `slow` token (≤ 1,000 ms); end state immediately under Reduced_Motion.
    - _Requirements: 24.9, 24.13_

- [x] 18. Final checkpoint - Ensure all tests pass
  - Run `pnpm typecheck` and `pnpm test`. Confirm no existing test was removed or weakened and no `package.json` dependency changed.
  - Produce the implementation report with every changed file under `skeleton/` plus verbatim `git diff --stat -- skeleton/`, and list the allowlisted pre-existing canopy-target uses for the user's decision.
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Property coverage: P1 (1.4), P2 (1.5, 13.7, 15.1), P3 (1.5), P4 (2.3), P5 (2.4), P6 (5.5), P7 (5.6), P8 (5.7), P9 (6.2), P10 (6.3), P11 (7.2), P12 (13.4), P13 (13.6), P14 (15.6), P15 (15.4), P16 (9.4), P17 (9.5), P18 (15.10), P19 (15.11), P20 (9.6), P21 (9.7).
- Sub-task numbers are not strictly in numeric order inside a group; the dependency graph is the execution order. Within each group, listed order is the recommended order.
- Requirement 15.1 and 15.6 mention the 25% target. Until the user verifies it, the City_Summary omits the below-target share, and Property 12 tests the math with a generated target.
- The design's "trim-first" labels are superseded by the user's decision; task 17 only orders those items last.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2", "1.6", "3.4", "12.1"] },
    { "id": 1, "tasks": ["1.3", "2.1", "9.1", "13.1"] },
    { "id": 2, "tasks": ["1.4", "1.5", "2.2", "3.1", "9.4", "9.5", "9.8"] },
    { "id": 3, "tasks": ["2.3", "2.4", "3.2", "9.2", "15.1"] },
    { "id": 4, "tasks": ["3.3", "5.1", "5.3", "7.1", "15.5"] },
    { "id": 5, "tasks": ["3.5", "5.2", "5.6", "5.7", "7.2", "7.3", "15.6"] },
    { "id": 6, "tasks": ["5.5", "6.1", "8.1", "13.2", "15.2", "15.12"] },
    { "id": 7, "tasks": ["5.4", "6.2", "6.3", "8.2", "13.3", "13.7", "15.3"] },
    { "id": 8, "tasks": ["9.3", "9.6", "13.4", "13.5", "15.4"] },
    { "id": 9, "tasks": ["9.7", "10.1", "13.6", "15.8"] },
    { "id": 10, "tasks": ["10.2", "13.8", "15.7"] },
    { "id": 11, "tasks": ["13.9", "15.9", "17.1", "17.4"] },
    { "id": 12, "tasks": ["15.10", "15.11", "17.2", "17.5", "17.6"] },
    { "id": 13, "tasks": ["17.3"] }
  ]
}
```
