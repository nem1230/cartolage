# Cartolage: one map skeleton, two apps

## 1. Summary

Cartolage (`@cartolage/skeleton`) is a TypeScript template for map apps that pick an area, score what's inside it, and let people act on the ranking [.kiro/steering/product.md]. I built two apps on it for the Skeleton Crew category [docs/kickoff/PROJECT_CONTEXT.md §3.4]:

- **Sunblock** ranks 378 Phoenix census tracts for tree planting or rooftop solar [apps/sunblock/public/data/tracts.geojson].
- **Detours** ranks restaurants and attractions around downtown Phoenix and builds a 1–3 day itinerary [.kiro/steering/product.md].

Both apps run on the same scoring engine, map shell, and side panel. Each app is mostly one `defineApp()` config [apps/sunblock/src/config.ts, apps/detours/src/config.ts].

Live apps: [Sunblock](https://cartolage-sunblock.netlify.app/) · [Detours](https://cartolage-detours.netlify.app/) · Video ____

## 2. Inspiration

Maps are one of the best ways to understand datasets, how they interact, and how to ultimately act on them. A mapping skeleton made a great choice as you can build any number of applications on top of it by just using different datasets.

What the repo records:

- **Why Phoenix for Sunblock:** heat is a mortality issue there. Maricopa County heat deaths rose from 61 in 2014 to 645 in 2023, and the city's Shade Phoenix Plan commits over $60M to shade [ADR-002, citing American Forests].
- **Why trees and solar together:** in a desert city, trees need water and roofs get strong sun. A planner has to choose between planting trees, adding solar, or building shade structures, and Sunblock makes that trade-off explicit [ADR-002, ADR-004].
- **Why Detours:** it uses the same loop for a different user, a traveler planning a short trip. It ranks places by recent reviews, not just lifetime averages [docs/kickoff/PROJECT_CONTEXT.md §4].

The pitch line I kept coming back to: *one explainable weighted scoring engine produces a planner's priority map in one app and a traveler's top picks in the other* [.kiro/steering/product.md].

## 3. What it does

### The skeleton loop

| Step | Skeleton | Sunblock | Detours |
|---|---|---|---|
| 1. Area | `AreaQuery`: bbox, radius (with an explicit unit), polygon | Phoenix census tracts | Phoenix center plus a radius slider |
| 2. Fetch | `DataAdapter` → validated GeoJSON, with data mode (live/demo) and fallback | Prebuilt `tracts.geojson` | Live Tripadvisor through a Netlify Function, or OSM demo data |
| 3. Score | Weighted, normalized, explainable scores from 0 to 100 | Priority score | Pick score |
| 4. Show | Map layers, legend, ranked list, "Why ranked" table, weight sliders | Choropleths | Markers, radius circle |
| 5. Act | Ordered collection with buckets, reorder, move, export | Shortlist by phase, CSV | Itinerary by day, JSON |

[.kiro/steering/product.md; .kiro/specs/skeleton-core/requirements.md Req 1–8]

Every score shows each factor's raw value, normalized value, weight, and points. A required property checks that the points add up to the score within 0.01 [skeleton-core Req 5, RP3].

### Sunblock

- **Scoring.** Four factors, each with a default weight of 1: per-capita income (lower is better), % people of color, canopy gap, and solar opportunity [apps/sunblock/src/scoring-model.ts].
- **Why panel.** Clicking a tract shows its score receipt (points per factor), a comparison with the city average, and the "Why ranked" table [apps/sunblock/src/panels/TractCard.tsx; skeleton/src/ui/WhyPanel.tsx].
- **Live weights.** Moving a slider re-ranks the list and recolors the map. A generic runtime-value layer pushes new scores to the map, throttled to 100 ms [KIRO_LOG 2026-11-30 evening].
- **Recommendations.** Every complete tract gets exactly one of: Plant trees, Rooftop solar, Both, Protect existing canopy, or Built shade [sunblock Req 8, RP-SB3].
- **Shortlist.** Tracts can be added to Phases 1–3 and exported as CSV. The e2e suite checks the downloaded file contains the tract and its phase [e2e/sunblock/shortlist.spec.ts].
- **About the data.** A drawer lists the sources, the solar assumptions, and the City of Phoenix license gap [apps/sunblock/src/panels/AboutDrawer.tsx; .kiro/steering/product.md].

### Detours

- **Ranking.** Places are ranked by five factors: quality, recent activity, distance, food interest, and attractions interest [apps/detours/src/scoring-model.ts].
  - **Quality** is a Bayesian rating with a confidence of 20 reviews toward the category's mean [apps/detours/src/bayesian.ts]. A rating from a few reviews is pulled toward the category average, so a 5.0 from 3 reviewers counts for less than a 5.0 from hundreds. A required property checks the result always lies between the prior and the raw rating [detours Req 6, RP-D4].
  - **Recent activity** decays with a 180-day half-life [apps/detours/src/scoring-model.ts].
- **Auto-plan.** Auto-plan fills 1–3 days inside a 09:00–18:00 window. Stops that run past the end of the day are flagged [apps/detours/src/scheduler/schedule.ts; detours Req 10, Req 12, RP-D3].
- **Editing.** Stops can be dragged within and between days with dnd-kit, including by keyboard (Space, arrow, Space). Move buttons and a move-to-day select do the same without dragging [e2e/detours/itinerary.spec.ts; KIRO_LOG 2026-12-02 run]. "Add to Day N" sits on each ranked row [ui-polish Req 19.8]. The itinerary exports as JSON [detours Req 13].
- **Live data.** The browser calls `/api/places`, a Netlify Function that calls the Tripadvisor Terra API server-side. The key never reaches the client [.kiro/steering/tech.md; apps/detours/netlify/functions/places/places.ts].
- **Demo fallback.** On any error, a 429, a missing key, or a radius over 3 mi, the app loads 200 OpenStreetMap places with seeded synthetic ratings. It shows the banner "Demo data: live Tripadvisor ratings unavailable." and labels each rating "Demo ratings" [apps/detours/public/data/places.geojson; e2e/detours/demo.spec.ts; .kiro/steering/sprint-scope.md].

## 4. How the skeleton keeps the apps separate

The rules live in steering:

- Dependencies only go from `apps/*` to `skeleton/`, never back.
- Apps import only from `@cartolage/skeleton`.
- The skeleton knows nothing about trees, canopy, tracts, solar, restaurants, reviews, Tripadvisor, or itineraries.

[.kiro/steering/structure.md]

A test enforces the last rule. `skeleton/src/boundary.test.ts` scans every skeleton source file for banned words (`tract`, `canopy`, `solar`, `itinerary`, `tripadvisor`, …) and for imports from `apps/` [skeleton/src/boundary.test.ts; skeleton-core Req 8.8].

**What lives where:**

- **`skeleton/src/`:** `area/`, `adapters/`, `scoring/`, `layers/`, `collection/`, `map/`, `ui/`, `config/`, and `testing/` (shared fast-check generators) [skeleton/src].
- **Sunblock only:** the data pipeline, tract adapter, recommendation rules, and panels [apps/sunblock/src].
- **Detours only:** the scheduler, the Tripadvisor function, and the itinerary panel [apps/detours/src, apps/detours/netlify/functions/places].

**The config surface.** An app passes an `AppConfig` to `defineApp()`, which validates it and reports every issue at once [skeleton/src/config/define-app.ts; skeleton-core Req 8, Property 18]. Fields include:

- **Required:** `initialArea`, `adapters`, `layers`, `scoring`, `getItemId`, `toItem`, `collection.bucketLabels`, `demoBannerText`.
- **Optional:** `getItemLabel`, `getItemTooltip`, `theme`, `themeByMode`, `ornaments`, `mapOverlay`, `panels`, `layout`, `controls`, `rowActions`.

[skeleton/src/config/types.ts]

**Generic extensions added for one app.** When an app needed something the skeleton lacked, I added a generic option rather than an app branch:

- **`rowActions`:** a slot for a component on each ranked-list row. Detours uses it for "Add to Day N" / "In itinerary". Detours' separate add list was deleted [ui-polish Req 19.8; KIRO_LOG 2026-12-02 run].
- **`dataLabel`:** an optional label an adapter (and later its fallback source, `FallbackSource.dataLabel`) can set to replace the default banner text.
  - Sunblock uses it to say "Real data · City of Phoenix snapshot, built …" instead of "Live data" [e2e/sunblock/manifest.ts; KIRO_LOG 2026-12-03 e2e entry].
  - Detours uses it for the over-3-mi banner [KIRO_LOG 2026-12-03 evening; skeleton/src/adapters/types.ts].
- **`controls` + runtime `area`/`setArea`:** let Detours add its radius slider. The skeleton draws the radius outline for any radius area [KIRO_LOG 2026-12-01 midday].
- **Runtime-value layer:** lets Sunblock recolor the map as weights change [KIRO_LOG 2026-11-30 evening].
- **`LayerDef.legendOrnament`:** lets Sunblock turn off the night-theme bone ornament next to the income and % people of color legends. A design rule forbids bones next to demographic values [KIRO_LOG 2026-12-02 run; .kiro/steering/design-direction.md "Respect rule"].

The Sunblock phase changed 11 skeleton files (+186/−37), all generic [KIRO_LOG 2026-11-30 evening].

## 5. How I used Kiro

### 5.1 Kiro IDE, CLI, Web, Crew: how did they differ?

Almost everything ran in the Kiro IDE. The log lists the CLI as a second surface for two sessions that ran data scripts: the Sunblock real-data fixes and the Detours spec [KIRO_LOG 2026-12-01 morning, 2026-12-01 midday]. I cut Kiro Web and Kiro Crew when I re-scoped to a 5-day sprint [ADR-008 item 4].

In the end I didn't use the CLI much, so I can't offer a real comparison. The IDE's spec workflow, hooks, and "Run all tasks" covered everything the sprint needed.

### 5.2 Custom agents

I created one custom agent, `skeleton-guardian`: a read-only reviewer (`tools: ["read"]`) that checks `skeleton/` for imports from `apps/` and app-specific names [.kiro/agents/skeleton-guardian.md]. I don't know whether it ever ran: neither the log nor the task log records a run. In practice the same rule was enforced by a test instead. `skeleton/src/boundary.test.ts` fails on any app-specific word or `apps/` import in `skeleton/`, and it runs in every `pnpm test` [skeleton/src/boundary.test.ts].

Kiro's built-in subagents did more of the work:

- **Requirement detailer:** rewrote all 26 ui-polish requirements in EARS form [KIRO_LOG 2026-12-02 morning].
- **Spec runs:** the ui-polish run had a Sonnet 5.5 orchestrator dispatch `spec-task-execution` and `general-task-execution` subagents in waves of up to 5 tasks in parallel. All 86 tasks completed [KIRO_LOG 2026-12-02 run].

The waves had a cost. One subagent's `pnpm test` would fail on another's half-written file, so runs were briefly red until both finished [KIRO_LOG 2026-12-02 run].

### 5.3 Agent hooks

I have two hooks. Both run on `PostTaskExec` and both are plain shell commands, so they cost no credits [ADR-006; KIRO_LOG 2026-11-29]:

- **Typecheck and test:** `pnpm typecheck && pnpm test` after every spec task [.kiro/hooks/post-task-typecheck-test.json].
- **Task log:** a timestamp and `git diff --stat` line appended to `docs/kiro-journal/auto/task-log.md`. That file now has 270 lines, the first from 2026-11-30 [.kiro/hooks/post-task-log.json; docs/kiro-journal/auto/task-log.md].

The typecheck-and-test hook meant no task finished on a red suite without Kiro seeing it. The task log gave me a timeline to match against credits. I didn't record a specific failure the hook caught, so I can't point to one.

### 5.4 Spec-driven development

I wrote four feature specs and two Bugfix specs [.kiro/specs/]:

| Spec | Requirements | Correctness properties | Tasks (top-level / all items) |
|---|---|---|---|
| `skeleton-core` | 10 | 20, 6 required (RP1–RP6) | 13 / 65 |
| `sunblock` | 14 | 4 (RP-SB1–4) | 14 / 67 |
| `detours` | 14 | 5 (RP-D1–5) | 13 / 69 (68 done; task 7, the live Terra check, in progress) |
| `ui-polish` | 26 | 21 [KIRO_LOG 2026-12-02 morning] | 18 / 86 |
| `map-feature-click-fix` (Bugfix) | 9 defect clauses | n/a | 12 / 21 |
| `light-mode-layers-invisible` (Bugfix) | n/a | 7 preservation properties | 6 / 11 |

Task counts are the `- [ ]` checkbox lines in each spec's `tasks.md` (top-level lines, then all lines including sub-tasks) [.kiro/specs/*/tasks.md]. KIRO_LOG gives some different figures, because entries counted at different points and in different ways.

The order was skeleton first, then each app, then polish. Each spec run went between STOP points: Kiro worked on its own with "Run all tasks", and at each STOP I tested in the browser, checked credits, and committed [docs/kickoff/SPRINT_PLAN.md; ADR-008].

**EARS requirements.** For example, skeleton Req 1.4: "WHEN a radius AreaQuery and a set of point features are supplied, THE Area_Utils SHALL return exactly the features whose Haversine_Distance from the center is less than or equal to the radius, within a tolerance of 1e-6 …" The required property is written into the same line [.kiro/specs/skeleton-core/requirements.md Req 1.4].

**Reviews changed the specs before any code was written:**

- **Skeleton spec review:** a fixture-only adapter would have labeled real city data "Demo". The fix made the data-mode property (RP6) required [KIRO_LOG 2026-11-29; skeleton-core Req 2].
- **Sunblock requirements review:** the generated pipeline assumed parcel-level data, but the city layers are tract-level. That would have made the solar layer flat. Requirements 1 and 2 were rewritten [KIRO_LOG 2026-11-30 evening].
- **Sunblock design review:** MapLibre can only color features with integer ids, so the build step now assigns them [KIRO_LOG 2026-11-30 evening].
- **Detours design review (a requirement that changed):** Kiro flagged that the Tripadvisor Content API might be sunset. It had been retired on Aug 31, 2026. Requirements 2 (live places function) and 3 (call budget) were re-targeted to Terra, and the plan went from 69 to 12 calls per request [KIRO_LOG 2026-12-01 midday; ADR-010; detours Req 2, Req 3].

**The Bugfix spec for map clicks.** The report was "clicking tracts and pins does nothing" [.kiro/specs/map-feature-click-fix/bugfix.md 1.1, 1.2]. The spec required a reproduction test before any fix [.kiro/specs/map-feature-click-fix/bugfix.md, Constraints].

Reading the code, Kiro found the click handler *did* select. It ruled out three causes: an id mismatch, a stale closure, and mount timing [.kiro/specs/map-feature-click-fix/design.md; KIRO_LOG 2026-12-01 afternoon]. The real defects were all missing feedback:

- no pointer cursor (1.3)
- no clear on an empty click (1.5)
- hidden layers still queried, which matters because Sunblock stacks 5 layers on one source (1.6)
- no `selected` feature-state, so no outline (1.7)
- a ranked list with no height bound and no scroll-into-view, so the Why panel sat far below the fold (1.8, 1.9)

[.kiro/specs/map-feature-click-fix/bugfix.md 1.3–1.9]

The fix is generic and lives in `skeleton/`: `pickFeatureId`, `attachMapInteraction`, and `createSelectionOutline` [KIRO_LOG 2026-12-01 afternoon].

The second Bugfix spec found why layers were missing in the light theme. Three effects waited on `map.isStyleLoaded()`, which returns false while basemap tiles are still loading, so data that arrived in that window never got mounted. A failing test reproduced it before the fix, which was a retry scheduler [KIRO_LOG light-mode entry; skeleton/src/map/mount-scheduler.ts].

**Spec versus vibe.** I used vibe sessions for the e2e tests, the UI cleanup, and the demo-video setup [KIRO_LOG tags #vibe]. The difference showed in how mistakes happened:

- **Spec sessions:** the Bugfix spec made Kiro test hypotheses against the code. The Detours design review caught a shut-down API before implementation.
- **Vibe sessions:** in the UI cleanup, Kiro read "more prominent" as larger and bolder, and a one-line clarification cost a second pass [KIRO_LOG 2026-12-02 evening].

Specs cost credits up front, but they caught the expensive mistakes.

### 5.5 Steering docs

Six steering files, each with one job [.kiro/steering/]:

- **`sprint-scope.md` (always):** the scope fence for autonomous runs.
  - What to build, an explicit "do not build" list (Foursquare, Yelp, Google, geocoding, `.ics`, shareable URLs, a third app, …), and the Terra call limits.
  - Agent rules: never read `.env`, never `git push`, never call the live Tripadvisor API.
  - It overrides the brief wherever they differ [ADR-008].
- **`tech.md` (always):** the stack and banned providers, `[lng, lat]` order, explicit units on every distance, haversine only, and the secrets policy.
  - Testing rules, including "a failing property is investigated, never deleted or weakened to pass."
- **`structure.md` (always):** folder layout, one-way dependencies, and the "skeleton knows nothing about tracts or Tripadvisor" rule.
- **`product.md` (always):** the loop, plus product rules such as "contributions sum to the score" and "every control works by keyboard".
- **`design-direction.md` (fileMatch on `**/*.tsx`, `**/*.css`, `**/tokens.ts`):** colors, type, contrast (WCAG 2.2 AA), motion, the Boneyard/Bloom themes, and the respect rule. It only loads when Kiro touches UI files [KIRO_LOG 2026-12-02 morning].
- **`project-context.md` (manual):** links the full 1,299-line brief, so it isn't in every prompt [.kiro/steering/project-context.md].

**The biggest difference: the scope fence, kept current.** Twice, a steering file still described an old Tripadvisor plan. That would have sent a run back to it, so Kiro raised the conflict and the files were updated before running [KIRO_LOG 2026-12-01 midday, 2026-12-03 late evening]. The rule "never plan more than 4 Nearby calls per request" is in steering so a later run can't bring back the grid that hit Terra's rate limit [.kiro/steering/sprint-scope.md].

The "never weaken a property" rule held up in practice. During the ui-polish run, subagents stopped and reported five times instead of loosening a failing property [KIRO_LOG 2026-12-02 run].

### 5.6 MCP

Not used. I configured no MCP servers, and the repo has no `.kiro/settings/mcp.json`. The only MCP-related item is a GitHub doc from a third-party Tripadvisor MCP project, which I pinned as a reference for the Terra API. It was never run as a server [data/SOURCES.md, Terra row].

### 5.7 Property-based testing

There are 64 `*.property.test.ts` files across the skeleton, both apps, and the data pipelines [repo file count]. The required properties, by requirement:

- **Skeleton:**
  - RP1, radius filter (Req 1.4)
  - RP2, scores in [0, 100]; RP3, points sum to the score; RP4, monotonicity (Req 5)
  - RP5, collection operations preserve the item set (Req 6)
  - RP6, adapter data mode and fallback (Req 2)
- **Sunblock:** RP-SB1/2, solar opportunity bounded and never increasing with canopy (Req 3); RP-SB3, exactly one recommendation (Req 8); RP-SB4, map color class equals legend class (Req 12).
- **Detours:** RP-D1, radius filter (Req 7); RP-D2, itinerary operations preserve places (Req 11); RP-D3, stops never overlap (Req 12); RP-D4, Bayesian bounds (Req 6); RP-D5, the function never makes more than 20 calls or 2 at once, even at the deadline (Req 3).

[.kiro/specs/*/requirements.md; .kiro/specs/*/design.md]

PBT found bugs that hand-picked unit tests would likely miss. Two are logged with counterexamples [docs/kiro-journal/pbt-catches.md]:

- **Signed zero:** the first legend break printed "-0" as "+0", so the label didn't match the data (Property 17).
- **Rounding:** a score came out as `100.00000000000001` (RP2). Scores are now clamped, and RP3 still holds.

The ui-polish run found five more, all fixed in code [KIRO_LOG 2026-12-02 run]:

- `mergeTokens` broke on keys like `constructor` and `__proto__`.
- Camera padding went negative on tiny viewports.
- The tooltip could overflow the viewport.
- Sunblock's `median()` overflowed near ±1.8e308.
- One Detours pin-number color fell just under 4.5:1 contrast.

The light-mode Bugfix spec used PBT the other way around. An exploration property failed on the unfixed code first. The counterexample was layer ids `["aaa","aab"]`, which gave no mounted layers [KIRO_LOG light-mode entry].

### 5.8 Kiro powers

Not used. No Kiro powers were installed or activated for this project.

### 5.9 Playwright end-to-end tests

The e2e suite has 15 tests: 6 for Sunblock and 9 for Detours [e2e/]. A fixture blocks every host except localhost and the map tiles, and fails any test that tries to reach Tripadvisor. Detours is forced to demo data by making `/api/places` return 503 [e2e/support/fixtures.ts; e2e/detours/app.ts].

Writing the suite fixed three bugs [KIRO_LOG 2026-12-03 e2e entry]:

- **Focus loss:** focus was lost after pressing "Add to Day N". The ui-polish run had listed this as open [KIRO_LOG 2026-12-02 run]. The test "after adding, the button reads 'In itinerary' and keeps focus" now guards it [e2e/detours/add-to-day.spec.ts].
- **Hover dead zone:** a pin could not be hovered in some spots.
- **Banner wording:** Sunblock's banner claimed live data. It now reads "Real data · City of Phoenix snapshot".

Kiro also used Playwright to script the submission video as ten recorded scenes [KIRO_LOG 2026-12-03 night].

### 5.10 Models and credit strategy

ADR-006 planned to match models to tasks:

- premium models for specs and hard logic
- 0.06–0.25× models for UI, tests, and scripts
- shell-only automatic hooks
- a budget per phase

[ADR-006]

What the log shows in practice [KIRO_LOG model lines]:

- **Sonnet 5.5:** writing specs.
- **Auto:** "Run all tasks".
- **Opus 5.5:** creative direction, then the live Terra debugging and the video setup.

I never came close to the credit limit, so I didn't push work down to the cheapest tiers. The smallest model I used was DeepSeek 3.2 (0.25× of Auto) [ADR-006]. The log doesn't record which session used it.

### 5.11 Permissions and guardrails

- **Permissions file:** a user-scope `permissions.yaml` allowed `pnpm`, `node`, `vitest`, `git add` and `git commit`, and denied `rm -rf`, `sudo`, `git push`, and writes to `.env` [ADR-008; docs/kickoff/SPRINT_PLAN.md]. Kiro ran in Autopilot / "Approve for me" between STOP points [KIRO_LOG 2026-11-29].
- **Steering rules:** never read `.env`, never push, never call the live Tripadvisor API [.kiro/steering/sprint-scope.md]. I pushed by hand at each STOP [ADR-008].
- **Where I relaxed the live-API rule:** during live debugging on Dec 3, I approved a probe script that read the key from `.env` without printing it and made about 15 live Terra calls: about 14 during diagnosis and one to check the rate limit [KIRO_LOG 2026-12-03 evening, late evening]. The probes printed only ids, counts, ratings, and coordinates. Nothing from the responses was stored [KIRO_LOG 2026-12-03 evening].
- **Kiro's mistakes:** it ran one `git rm --cached` by mistake and unstaged it at once [KIRO_LOG 2026-12-03 evening]. It also asked before changing a pnpm build setting during the video work [KIRO_LOG 2026-12-03 night].

## 6. Challenges

Most of these only showed up against real services. Mocked tests passed through all of them [KIRO_LOG 2026-12-03 evening].

**NREL became NLR.**
- *Before:* the Sunblock pipeline's PVWatts call failed. NREL had been renamed NLR and the `nrel.gov` API domain was retired on May 29, 2026. The script stopped with a named error before writing anything.
- *After:* I fixed it by hand with a one-line URL change (a `sed`) to `developer.nlr.gov` [KIRO_LOG 2026-12-01 morning; data/SOURCES.md].

**The tract join.**
- *Before:* tract 94 threw `NaNFieldError` on income, even though the income layer had a value. Each source polygon was matched to a tract, and values were dropped when shapes didn't line up exactly.
- *After:* the join now goes the other way. Each tract looks up its value at a `pointOnFeature` point and checks that the OBJECTIDs agree [KIRO_LOG 2026-12-01 morning; `638aad9`].
- *What the checks showed:* the income and minority layers agree with the canopy layer's IDs for only 181 of 378 tracts. A plain ID join would have given about half the tracts another neighborhood's income [KIRO_LOG 2026-12-01 morning].

**Overpass load.**
- *Before:* the public Overpass server returned 502 on a 60-mile radius query for the Detours demo places.
- *After:* Kiro switched to a bounding-box query, which is cheaper for the server. The app's radius filter does the exact trim [KIRO_LOG 2026-12-01 midday; `654f8ac`].
- *By hand:* I restored the Overpass API URL with a `sed`, and updated the bbox assertions in `data/pipelines/detours/build-fields.test.ts` (lines 76–78) [KIRO_LOG 2026-12-01 midday].

**The Tripadvisor API was retired mid-hackathon.**
- *Before:* the Detours design targeted the Content API.
- *After:* review caught its retirement on Aug 31, 2026, and the spec was re-targeted to Terra before any code existed. The cost was one design revision [ADR-010; KIRO_LOG 2026-12-01 midday].

**Terra's 5 mi radius cap.**
- *Before:* the first live call returned HTTP 400 because our spec passed radii up to 60 mi.
- *After:* the radius is clamped to 5 mi, and a 400 now falls back to demo data [KIRO_LOG 2026-12-03; ADR-010].
- Two later findings followed:
  - **Sort ignored:** the radius search ignores `sort=rating` and returns the nearest places first. All 20 restaurants came back within 0.06 mi of the center, so the function switched to bounding-box searches.
  - **Rate limit:** a 12-call grid then hit Terra's account-wide search limit (1 per second, burst of 5). The final plan is 4 Nearby calls over a 3 mi circle [KIRO_LOG 2026-12-03 evening, late evening; ADR-010 Amendment].

**Names were objects.**
- *Before:* every live place was dropped. Terra sends names as `{ language, value, primary }`, and the parser read `name`.
- *After:* the parser reads `value` and prefers the `primary` entry. The same probe found the review date field is `publish_ts` [KIRO_LOG 2026-12-03 evening].

**Centroid-geocoded places.**
- *Before:* some places came back at Terra's Phoenix centroid.
- *After:* places on that point, or on a point shared by 3+ places in one response, are dropped and counted as `approximateExcluded` [KIRO_LOG 2026-12-03 evening].

**Netlify config and function layout.**
- *Config, before:* `netlify.toml` gave paths relative to the app folder, but Netlify reads them from the repo root, so nothing resolved. *After:* I fixed the paths by hand with a `sed` [`45947dc`; KIRO_LOG 2026-12-03]. That broke one policy test, and Kiro updated it [KIRO_LOG 2026-12-03].
- *Layout, before:* Netlify deployed every top-level file in the functions folder as its own function, helpers and tests included. *After:* I moved them into `netlify/functions/places/` with `git mv`, and Kiro fixed the import paths and a policy test the move broke [`4890718`; KIRO_LOG 2026-12-03].

**The 25% canopy target.**
- *Before:* the ui-polish spec added a "25% canopy" row to `data/SOURCES.md`, marked unverified [KIRO_LOG 2026-12-02 morning].
- *After:* I verified it against the City of Phoenix 2010 Tree and Shade Master Plan (25% average by 2030) and replaced the row by hand. Kiro's gate test now checks for that row [KIRO_LOG 2026-12-02 run; data/SOURCES.md].

**Fixes I made by hand** [KIRO_LOG 2026-12-01 morning, 2026-12-01 midday, 2026-12-02 run, 2026-12-03]:
- the NREL→NLR URL (`sed`, Dec 1)
- the Overpass URL restore (`sed`, Dec 1)
- the bbox assertions in `data/pipelines/detours/build-fields.test.ts`, lines 76–78 (Dec 1)
- the canopy row in `data/SOURCES.md` (Dec 2)
- the `netlify.toml` paths (`sed`, Dec 3)
- moving the function files into `places/` (`git mv`, Dec 3)

Kiro made the other code and test changes in this section, including the policy-test updates after the Netlify fixes.

## 7. Accomplishments

- **Tests:**
  - `pnpm test`: 184 files, 1,596 tests passing.
  - `pnpm test:e2e`: 15 of 15 passing.
  - Both run on 2026-12-03 for this draft [local run].
- **Specs:** six specs, four feature and two Bugfix [.kiro/specs/].
- **PBT:** seven recorded bugs found by property tests and fixed in code, none by weakening a test [docs/kiro-journal/pbt-catches.md; KIRO_LOG 2026-12-02 run].
- **Two working apps on one skeleton:**
  - The boundary test stops app vocabulary from leaking into `skeleton/` [skeleton/src/boundary.test.ts].
  - Detours keeps working with no key, over its limits, or when Tripadvisor is down [e2e/detours/demo.spec.ts; e2e/detours/radius.spec.ts].
- **Accessibility:** keyboard reordering in both apps [apps/sunblock/src/panels/ShortlistPanel.tsx; apps/detours/src/panels/ItineraryRow.tsx]. A property test checks contrast across every token pair in both themes [.kiro/steering/design-direction.md; skeleton/src/ui/contrast-matrix.property.test.ts].

## 8. What I learned

- **Mocked tests can't find a wrong assumption about a real API.** The Terra name format, the 5 mi cap, the ignored sort, and the rate limit all passed mocks. Each one needed a human live test at a STOP point [KIRO_LOG 2026-12-03 entries].
- **Spec reviews are cheap compared with rewrites.** The flat solar layer, the integer feature ids, and the retired API were all caught in review [KIRO_LOG 2026-11-30 evening, 2026-12-01 midday].
- **Steering has to be kept current.** An outdated steering file is worse than none, because an autonomous run follows it [KIRO_LOG 2026-12-01 midday].
- **Kiro is most useful when it stops with options.** For the Terra call plan, it laid out three options with calls, billed places, and coverage, and left the choice to me [KIRO_LOG 2026-12-03 late evening].
- **Property tests find the float edge cases.** Signed zero and `100.00000000000001` are not cases I would have written by hand [docs/kiro-journal/pbt-catches.md].

## 9. Known limitations

- **Row actions inside a listbox:** the "Add to Day N" button sits inside a `role="option"` row. Its accessible name, "Add <place> to Day N", doesn't contain the visible text "Add to Day N" in one piece (WCAG 2.5.3) [KIRO_LOG 2026-12-02 run; apps/detours/src/panels/PlaceRowAction.tsx].
- **Live radius:** Terra caps radius searches at 5 mi, and its search rate limit led me to cover only 3 mi live. From 4 to 10 mi Detours always shows demo data, with a banner saying so [ADR-010; KIRO_LOG 2026-12-03 late evening]. The 3 mi plan has not been verified live yet [KIRO_LOG 2026-12-03 late evening; .kiro/specs/detours/tasks.md task 7].
- **Static Sunblock data:** Sunblock uses a snapshot of the City of Phoenix Shade Study built on 2026-12-01, not a live feed. The banner says so [apps/sunblock/public/data/manifest.json; e2e/sunblock/manifest.ts].
- **Tract labels:** the city layers carry no Census tract ID, so tracts are labeled "Tract area N" [KIRO_LOG 2026-12-01 morning].
- **Reuse terms:** the City of Phoenix layers have no explicit open license, and the canopy values come from Google Environmental Insights Explorer. I use them with attribution as public city data and disclose the gap in the About drawer [data/SOURCES.md; ADR-008].
- **Solar is a relative index:** the solar layer is a relative 0–100 index, because the city's parcel layer is a percentage, not a count [KIRO_LOG 2026-12-01 morning].
- **Pick quality:** each Terra box returns its top places by raw rating, which favors 5.0 ratings with few reviews [ADR-010 Amendment].

## 10. What's next

- Replace the City of Phoenix canopy with an openly licensed source (USGS enhanced TCC, CC0, or Meta/WRI CHMv2, CC BY 4.0) [ADR-008; data/SOURCES.md].
- Fix the row-action ARIA pattern [KIRO_LOG 2026-12-02 run].
- Finish the live Terra check for the 3 mi plan, and read Terra's display terms in full [.kiro/specs/detours/tasks.md task 7; ADR-010].
- End the pin-drop animation on reorder, radius, days, and weight changes, not only on Auto-plan [ui-polish Req 20.5; KIRO_LOG 2026-12-02 run].
- A swappable map renderer, deferred during planning [ADR-005].

## 11. Disclosure

**No pre-existing project code.** The git history starts with a commit on 2026-11-07 that adds only `LICENSE` [`002fcc0`]. The Submission Period began Oct 30 [docs/kickoff/PROJECT_CONTEXT.md §3.1].

On 2026-11-09 I added the planning docs and a monorepo scaffold [`e253d64`]:

- I set up the scaffold by hand: the stock Vite `react-ts` template in `apps/sunblock` and `apps/detours`, the root `package.json`, `pnpm-workspace.yaml`, and `skeleton/package.json` [`e253d64`; KIRO_LOG planning entry].
- Open-source libraries are listed in each `package.json`.

**Other AI tools.** I used Claude (Anthropic) for research, planning, the ADRs, data and licensing checks, and writing Kiro prompts [ADR-007; ADR-008 item 5]. All repository code was written by Kiro, apart from:

- the hand fixes listed in section 6
- the workspace scaffold above

[ADR-007]

This write-up was drafted by Kiro from the repo's evidence, and so were some `KIRO_LOG` entries.

## 12. Data sources and attribution

From `data/SOURCES.md` (rows marked SPRINT, plus the shared basemap):

| Source | Used for | Terms |
|---|---|---|
| OpenFreeMap (© OpenMapTiles, data © OpenStreetMap contributors) | Basemap tiles, both apps | MIT project, ODbL data, attribution required |
| City of Phoenix Shade Study, layers 1, 2, 4, 5 | Sunblock tract canopy, SFR share, % people of color, per-capita income | © City of Phoenix Office of Heat Response and Mitigation; no explicit open license |
| NREL/NLR PVWatts v8 | One baseline solar value | Federal API, free key |
| City of Phoenix 2010 Tree and Shade Master Plan | 25% canopy target | City publication; reuse terms not recorded |
| Tripadvisor Terra API | Detours live ratings, review dates, rating images, listing links | Tripadvisor terms; only `location_id` may be cached |
| OpenStreetMap via Overpass | Detours demo places | ODbL, "© OpenStreetMap contributors" |
| Seeded synthetic ratings | Detours demo ratings and dates | Project-generated, labeled "Demo ratings" |

In-app attribution strings:

- **Sunblock:** "City of Phoenix Office of Heat Response and Mitigation; NREL PVWatts" [apps/sunblock/src/adapters/sunblock-adapter.ts].
- **Detours:** "Tripadvisor; OpenStreetMap contributors; OpenFreeMap; OpenMapTiles" [apps/detours/src/adapters/detours-adapter.ts]. In live mode it also shows "Powered by Tripadvisor" with bubble images and listing links [apps/detours/src/panels/PlacePanel.tsx].

`SOURCES.md` also lists sources I researched and rejected: Google Places, Yelp, Foursquare, Census ACS, and CHMv2 [data/SOURCES.md].

## 13. Credits

**Total: 2,317 of 4,000 used** [KIRO_LOG checkpoints].

| Stage | Credits | Models | Source |
|---|---|---|---|
| Sprint setup + skeleton spec | 30 | Sonnet 5.5 | KIRO_LOG 2026-11-29 |
| Skeleton run + STOP 1 | ~102 | Auto | KIRO_LOG 2026-11-30 afternoon |
| Sunblock spec + real data + STOP 2 | ~354 | Sonnet 5.5, Auto | KIRO_LOG 2026-11-30 evening, 2026-12-01 morning |
| Detours spec + Terra re-target | ~270 (est.) | Sonnet 5.5, Auto | KIRO_LOG 2026-12-01 midday |
| Bugfix: map clicks | ~65 (est.) | Sonnet 5.5, Auto | KIRO_LOG 2026-12-01 afternoon |
| UI polish creative direction | ~40 (est.) | Opus 5.5, Sonnet 5.5 / Auto | KIRO_LOG 2026-12-01 evening |
| Bugfix: light-mode layers | ~35 (est.) | Auto | KIRO_LOG light-mode entry |
| UI polish spec (requirements → design) | ~104 | Opus 5.5, Sonnet 5.5 | KIRO_LOG 2026-12-02 morning |
| UI polish run + follow-ups | 573 | Sonnet 5.5 + subagents | KIRO_LOG 2026-12-02 run |
| UI cleanup | 227 | Sonnet 5.5 + subagents | KIRO_LOG 2026-12-02 evening |
| Playwright e2e | 90 | Sonnet 5.5 | KIRO_LOG 2026-12-03 |
| First deploy fixes | 37 | Opus 5.5 | KIRO_LOG 2026-12-03 |
| Live Terra fixes | 130 | Opus 5.5 | KIRO_LOG 2026-12-03 evening |
| Rate-limit follow-up | 76 | Opus 5.5 | KIRO_LOG 2026-12-03 late evening |
| Demo video setup | 99 | Opus 5.5 | KIRO_LOG 2026-12-03 night |
| Write-up, READMEs, and doc fixes | 85 | Opus 5.5 | KIRO_LOG checkpoints |
