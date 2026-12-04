# Kiro Log

Newest first. Each entry: date, surface, model(s), credits, what happened, the Kiro behavior worth noting, decisions, and write-up tags.
Credits: fill the blanks from your Kiro usage page and the "Est. Credits Used" line at the end of each Kiro run report.

**Tag vocabulary:** #spec #spec-rev #vibe #pbt #hooks #steering #agents #mcp #powers #ide #cli #web #bugfix #experiment #design #a11y #data #deploy #win #fail

**Credit checkpoints (cumulative used of 4,000):** 30 after sprint setup · 132 after the skeleton run · 486 after the Sunblock join fix · 896 after the light-mode bugfix · 1000 after the ui-polish spec design · 1573 after the ui-polish run and follow-ups · 1800 after the UI cleanup · 1890 after the Playwright e2e tests · 1927 after the deployment fixes · 2057 after the live Terra fixes · 2133 after the rate-limit follow-up · 2232 after the demo video setup · **2317 after the write-up, READMEs, and doc fixes (1,683 left)**.

---

## 2026-12-03 (Thu), night: Submission video: scripted Playwright recordings

**Surface:** IDE    **Model:** Opus 5.5
**Credits:** 2133 → **2232** = **99 used**    **Commits:** not yet committed

**Summary:** Kiro built a Playwright setup that records the submission video as ten separate scenes. Each scene uses slow, visible clicks with pauses, and a fake cursor so viewers can follow along. The scenes are not tests. `pnpm demo:record` records them and `video/convert.sh` turns them into MP4s for iMovie. Kiro checked everything against local preview builds on demo data only. Nothing was recorded against the deployed sites and nothing called Tripadvisor.

### What happened
1. **Separate config.** `playwright.demo.config.ts` runs Chromium headless, 1 worker, no retries, 1280×720, with `recordVideo` at the same size. `playwright.config.ts` and the e2e suite are unchanged. The e2e projects only look in `e2e/sunblock` and `e2e/detours`, so they already skip `video/`. Vitest now excludes `video/**`. The root script is `demo:record`.
2. **App URLs.** `DEMO_SUNBLOCK_URL` and `DEMO_DETOURS_URL` pick the sites to record. When a variable is unset, the config builds that app normally (no E2E map hook) and serves it with `vite preview` on port 4183 or 4184. Against the local Detours preview, `/api/places` is made to fail with a 503, as in the e2e suite, so the app falls back to demo data.
3. **Helpers (`video/demo/helpers.ts`).**
   - **Cursor:** Playwright videos show no pointer, so an injected one (dark arrow, white outline) glides to each target in 600 ms and shows a ripple on click.
   - **Clicks and pauses:** `showClick` moves the cursor, waits 400 ms, clicks, then pauses. `beat(ms)` is a plain pause.
   - **Scene start and end:** a black overlay fades out once the app has loaded, and every scene ends with a 1.5 s hold.
   - **Scrolling, dragging, zooming:** slow scrolls, clock-based drags, wheel zoom, and slider drags.
   - **Videos:** a fixture saves each test's video as `video/raw/<scene>.webm`.
4. **Map clicks without the E2E hook.** Production builds have no map hook. A scene therefore selects a feature from the ranked list first, so the camera moves to it, waits for the map to settle, and then clicks it. The camera doesn't put the feature at the center of the canvas. It centers it in the map area the side cards don't cover. `mapFocusPoint` copies the skeleton's camera padding (432 px left, 32 px bottom) to click exactly there.
5. **Ten scenes**, one per file, each its own test:
   - **01–02, cards:** HTML title cards in `video/cards/`: "Cartolage / One map skeleton. Two apps.", then Area → Fetch → Score → Show → Act revealed one step at a time.
   - **03, Sunblock overview:** legend, tract tooltips, then a slow pan and zoom out to the whole city.
   - **04, Sunblock select:** top tract from the list, then on the map; recommendation, score receipt, city comparison, and the "Why ranked" table.
   - **05, Sunblock weights:** "Solar opportunity" dragged from 1 to 0 in three steps while the map recolors and the ranking reorders; two tracts added to Phases 1 and 2; Export CSV hovered but not clicked.
   - **06, Detours overview:** data banner, radius circle, and row hovers that light up pins.
   - **07, Detours select and add:** top place from the list, a zoom-in to separate the downtown pins, a click on the pin, its details, then "Add to Day 1" on two places.
   - **08, Detours Auto-plan:** 3 days, then Auto-plan; pins and routes appear and the cursor walks through each day's stops.
   - **09, Detours reorder:** keyboard reorder (Space, ArrowDown, Space) with its announcement, then the radius control and a zoom out to the whole 3 mi circle. *(Changed later: this scene first dragged the radius to 5 mi, which switches Detours to demo data. Every Detours scene now stays at 3 mi, the slider's minimum and the largest live radius, and `openDetours` throws if a scene opens above 3 mi.)*
   - **10, end card:** `github.com/<owner>/cartolage`, read from the `origin` remote, both app URLs from the variables, and the license name from `LICENSE`.
6. **Conversion.** `video/convert.sh` converts every `video/raw/*.webm` to `video/mp4/` (H.264, `-preset veryfast`, `-crf 18`, yuv420p, 30 fps).
   - **Binary:** it uses the `ffmpeg-static` binary from `require('ffmpeg-static')` and falls back to `ffmpeg` on PATH. It explains what to do when neither exists.
   - **Download:** pnpm had skipped the package's binary download (`allowBuilds: ffmpeg-static: false`). After I approved, Kiro set it to `true` and ran `pnpm rebuild ffmpeg-static`.
   - **Output:** all ten local MP4s convert at 1280×720 and 30 fps.
   - **Ignored:** `video/raw/` and `video/mp4/` are in `.gitignore`.

Final state: all 10 scenes record locally. `pnpm typecheck` clean, `pnpm test` 184 files / 1,596 tests, `pnpm test:e2e` 15/15. The demo files type-check with `pnpm exec tsc -p video/demo/tsconfig.json`.

### Decisions
- **Scripted scenes instead of screen capture.** Re-recording after a UI change is one command, and every take has the same timing.
- **One video per scene.** Each scene can be trimmed, reordered, or re-recorded alone (`pnpm demo:record 07-`).
- **A normal production build locally**, not the `dist-e2e` build. The local recording then behaves like the deployed site, with no test-only hook.
- **Scene length about 25 s.** Timing varies by a few seconds between runs because of WebGL rendering in headless Chromium, so the scenes were trimmed to stay under 30 s on slower runs.

### Limitations
- **Not recorded against production yet.** The MP4s in `video/mp4/` come from local demo-data runs.
- **Live cost:** a production run makes 4 live plan requests (scenes 06–09, about 44 billed places each). Every re-run is billed again.
- **Black lead-in:** each video starts on black while the page loads, so it needs trimming in iMovie. With the lead-in, MP4 lengths are 22.6–30.6 s.
- **Tract click target:** the Sunblock map click lands on the center of the tract's bounding box. A strongly concave tract could miss, but the top tract works with the current data.
- **Live pins:** in live mode the top Detours place is different. If another pin is drawn on top of it after the zoom-in, the map click could select that pin instead.
- **Type checking:** `pnpm typecheck` doesn't cover root-level files (`pnpm -r` skips the root), so the demo files, like `e2e/`, are checked only by hand.

### Kiro behavior notes
- Kiro checked the layout and scene timing with temporary screenshots and timestamps, then removed the probe scene and the debug code.
- ffmpeg wasn't installed, so Kiro tested the conversion loop with a stand-in `ffmpeg`. It kept the `allowBuilds` setting as it was until I agreed to change it.
- Kiro never pointed the recordings at the deployed sites and never called Tripadvisor. The production commands were left for me to run.

### Write-up tags
#vibe #ide #experiment #win

---

## 2026-12-03 (Thu), late evening: Follow-up: loading banner, Terra's search rate limit, 3 mi live plan

**Surface:** IDE    **Model:** Opus 5.5
**Credits:** 2057 → **2133** = **76 used**    **Commits:** `8d39b5b` (loading banner, timeout); the 3 mi plan and doc fixes not yet committed

**Summary:** Two more problems showed up on the deployed site. The page said "Demo data" while live data was still loading, and the 12-call box grid from the previous entry got `429 Upstream rate limit reached`. Kiro traced the 429 to Terra's separate limit on search calls and changed the plan to 4 Nearby calls over a 3 mi circle.

### What happened
1. **Demo banner on every load.** Before any data arrived, the skeleton counted "no results yet" as demo mode, so the demo text showed on every page load. The 20-call plan took long enough that the text stayed up for seconds. The banner now reads "Loading data…" (neutral styling) until the first load finishes. This is a generic skeleton change to the banner, side panel, shell and CSS.
2. **Adapter timeout.** The Detours adapter gave up after 8 s, but a cold start plus the function's 7 s deadline could pass that. It now waits 11 s (`LIVE_TIMEOUT_MS`).
3. **429 from Terra.** A single Nearby call still went through, so the daily cap wasn't the cause. Terra's [rate limits page](https://docs.terra.tripadvisor.com/docs/rate-limits.md) gives search and nearby endpoints their own account-wide limit on every package: **1 request per second, burst of 5**. The 12 calls went out in about 3 s, and the function then dropped the whole plan.
4. **New plan (option A of three).** Covering 5 mi needs at least 10 Nearby calls (50 km² box limit), which takes longer than the 7 s deadline at 1 per second and blocks other visitors. The plan now covers 3 mi with a **2 × 1 grid** (about 47.5 km² per box), `size=9`:
   - 4 Nearby calls (inside the burst of 5) + 8 reviews = 12 calls.
   - 18 places per category, about 44 billed places per plan.
5. **429 keeps partial results.** A 429 after some Nearby results now returns them as `200` with `X-Partial: true` and still runs reviews. Reviews aren't in the search limit. A 429 before any result still returns 429.
6. **App.** The slider is now 3–10 mi and opens at 3, at zoom 12; at zoom 10 the 3 mi circle was about 76 px wide. Above 3 mi the app uses demo data with "Tripadvisor data is only available with radius of 3 miles or fewer…". The function now accepts a radius of 1–60 mi; it used to reject anything under 5.
7. **Docs.** Corrected outdated facts across the Markdown files:
   - **Detours requirements and design:** slider range, initial area, file paths, review date fields, timeout, 429 rules, call counts.
   - **ADR-010:** original plan marked as superseded, open checks resolved, rate limit added.
   - **`data/SOURCES.md`:** Terra row.
   - **Steering:** `sprint-scope.md`, `tech.md`, `product.md`, `structure.md`.

Final state: `pnpm typecheck` clean, `pnpm test` 184 files / 1,596 tests, `pnpm test:e2e` 15/15 (twice). One earlier e2e run failed once on the keyboard reorder test, which uses demo data; it passed 4/4 alone and in two full runs.

### Decisions
- **3 mi live coverage instead of 5 mi.** It was the only option that loads reliably for more than one visitor. The rejected options:
  - **B:** keep 5 mi but cover only the central 3 mi live.
  - **C:** 12 calls paced at 1 per second with a ~9.5 s deadline, about 9 s loads, and 429s for a second visitor.
- **Never more than 4 Nearby calls per request.** This is written into steering so a future run doesn't reintroduce a larger grid.
- **The server keeps a cap.** `LIVE_MAX_RADIUS_MI = 3` caps the grid even if a client asks for more. `TERRA_MAX_RADIUS_MI = 5` stays as a documented fact.

### Limitations
- **Shared limit:** the search limit is per account, so two plans started within about 4 s of each other can still get a partial result.
- **Smaller live area:** live results cover 3 mi, and 4–10 mi is always demo data. At zoom 12 part of a 10 mi circle is off-screen until you zoom out.
- **Pick quality:** each box returns its top 9 by raw rating, which favors 5.0-rated places with few reviews.
- **Not checked live:** the 3 mi plan has not been run against Terra or the deployed site yet.

### Kiro behavior notes
- Kiro checked Terra's docs and made one isolated call to tell the per-second limit from the daily cap before proposing a fix. It then stopped with three options and numbers instead of picking one.
- Kiro left history alone. Older log entries, the Detours `tasks.md`, ADR-009, and the kickoff docs still describe the plans of their time.

### Write-up tags
#deploy #data #bugfix #steering #win

---

## 2026-12-03 (Thu), evening: Live Terra fixes: response shapes, radius limit, and a box grid

**Surface:** IDE    **Model:** Opus 5.5
**Credits:** 1927 → **2057** = **130 used**    **Commits:** `ad81ef4`, `25f32a0`, `110b7dc`

> **Superseded in part by the next entry:** the 12-call 5 mi grid below hit Terra's search rate limit on the deployed site and was replaced the same evening by a 4-call, 3 mi plan.

**Summary:** Detours' first real live data exposed four mismatches between Terra and our spec. Mocked tests passed through all four. Each was found by testing against the real API, and Kiro fixed the code, tests, spec, ADR-010 and steering.

### What happened
1. **Response shapes.** Live testing found that every place was dropped and no review had a date:
   - **Names:** Terra sends `{ language, value, primary }`, but the parser read `name`. It now reads `value`, prefers the `primary` entry, and falls back to `name`.
   - **Review dates:** Kiro wrote a probe script that reads the key from `.env` without printing it, then ran it against a place with reviews. The review date field turned out to be `publish_ts`. `travel_date` was removed from the date fields because it's the month of the trip, not when the review was posted.
   - **Approximate coordinates:** some places come back at the Phoenix city centroid. Places on that point (to 4 decimals), or on a point shared by 3+ places in one response, are dropped and counted in a new `approximateExcluded` field.
   - **Logging:** one count line per Nearby search, and one per reviews call that returns no dates. No names, review text, ids or key.
2. **5 mi limit, second pass.** The previous fix capped the radius and drew a dashed 5 mi outline. You then asked for a 5–10 mi slider that opens at 5. Above 5 mi the app uses demo data without calling the function, and the banner reads "Tripadvisor data is only available with radius of 5 miles or fewer…". The old demo banner now shows only when a live request at 5 mi fails. The skeleton showed custom banner text for live data only, so it got one generic option for fallback data (`FallbackSource.dataLabel`). The coverage note and outline from the previous fix were removed, since live data can't appear above 5 mi any more.
3. **Places stacked at the center.** On the deployed site, live mode showed a few markers piled on downtown Phoenix. Kiro probed Terra and read its docs:
   - **Sort ignored:** the radius search ignores `sort=rating`, and `rating,desc` and `rating,asc` came back in the same order. It returns the nearest places first: all 20 restaurants were within 0.06 mi, out of 1,388 in the circle.
   - **No way around it:** paging stops at 60 results per point, still nearest first, and `min_rating` only shrinks the list.
   - **Boxes work:** a bounding-box search does sort by rating, but Terra caps each box at 50 km², and the 5 mi circle is about 203 km².
4. **Box grid.** The square around the circle is now split into a 2 × 3 grid of about 44 km² boxes. Each box gets one search per category with `size=3`, alternating categories: 12 Nearby calls and 18 places per category. Reviews dropped from the top 10 places to the top 8, so a plan is 20 calls, exactly the hard cap. The grid code (`search-tiles.ts`) has no Tripadvisor-specific code, and property tests check that every box stays under 50 km² and the grid covers every point of the circle.
5. **Docs.** Updated the Detours requirements, the design note, ADR-010 (amendment) and steering (`sprint-scope.md`, `tech.md`, `product.md`) so a future run doesn't bring back the old 2-call plan.

Final state: `pnpm typecheck` clean, `pnpm test` 184 files / 1,590 tests, `pnpm test:e2e` 15/15.

### Decisions
- **Cost is per place, not per call.** Terra bills each place returned, plus one per reviews call. Error responses and empty results cost nothing. More, smaller searches therefore cost less, about 44 billed places per plan versus about 50 before, and they cover the whole circle. Calls per plan rose from 12 to 20, which only affects the daily call cap set in the Terra Dashboard.
- **`size=3` per box, not 5.** This keeps billing low. `size=5` (about 68 places per plan) would give the ranking more choice.
- **No live request over 5 mi.** That request would fail or only cover the center, so the app shows demo data with a clear banner instead.
- **No caching.** Terra's caching policy only allows storing Location IDs, so one plan's results can't be reused for the next visitor, even though every live request is the same.
- **Kept on the server:** the 5 mi cap and the radius headers stay as a safeguard, even though the app no longer requests more than 5 mi.

### Limitations
- **Quality:** each box returns its top 3 by raw rating, since Terra has no sort by review count. That favors 5.0-rated places with only a few reviews. The Bayesian rating ranks them lower, but they are the pool the ranking chooses from.
- **Live coverage is 5 mi only:** the 6–10 mi part of the slider always shows demo data.
- **Time:** 20 calls, 2 at a time, inside the 7 s deadline. One live box search took about 0.5 s, so it fits with little room to spare. Slow calls end in a partial response (`X-Partial: true`, no dates for unfinished reviews), not an error.
- **Daily call cap:** at the dashboard's ~60 calls a day, that's 3 plans a day. Raise the cap if judges need more; the cost is set by places returned, not calls.
- **Gaps in the data:**
  - **Missing ratings:** some Terra places have no rating and are dropped.
  - **Reviews not returned:** some places Terra lists with reviews come back with an empty reviews page. The cause is unknown (plan access or language), and they get no recency.
- **Probe cost:** about 14 Nearby and reviews calls during diagnosis, roughly 80 billed places from the 1,000 free. Nothing from the responses was saved.
- **Not yet verified on the deployed site:** the box grid is only tested with mocks and one timed live call.

### Kiro behavior notes
- Kiro stopped and laid out options with numbers (calls, billed places, coverage) before changing the call plan, because the choice affected cost.
- Every live probe kept the key out of the output and the process list, and printed only ids, counts, ratings and coordinates. Review text appeared once in the chat while checking the reviews format and was not saved.
- Kiro ran one `git rm --cached` by mistake, which staged two deletions. It unstaged them at once.

### Write-up tags
#deploy #data #bugfix #pbt #steering #win

---

## 2026-12-03 (Thu): First deploy and live test: three problems found against the real services

**Surface:** IDE    **Model:** Opus 5.5
**Credits:** 1890 → **1927** = **37 used** (function-layout and radius-cap fixes; the config fix was by hand)    **Commits:** ____

**Summary:** The first Detours deploy to Netlify and the first live Tripadvisor test turned up three problems. Unit tests and e2e tests could not catch any of them, because those tests mock the network and never run Netlify. I found each problem by testing against the real services. I fixed the Netlify config myself while debugging the deployed site. Kiro fixed the code and tests for the other two, plus the test the config fix broke.

### What happened
1. **Netlify config paths.** `apps/detours/netlify.toml` gave `functions`, `command` and `publish` relative to the app folder. Netlify reads them relative to the repo root (the base directory), so none of them resolved. I debugged this in the deployed environment and fixed it by hand with a `sed` (commit `45947dc`, no Kiro credits). All three paths now start at the repo root, and the build command became `pnpm --filter detours build`. That change left one Kiro policy test failing, because it still expected the old `functions = "netlify/functions"`. Kiro found it, updated the test to the new path, and reported the change. That test edit was Kiro's, not mine.
2. **Function layout.** Netlify deploys every top-level file in the functions folder as its own function. The helper modules (`places-core.ts`, `tripadvisor.ts`, `call-budget.ts`) and their tests were therefore deployed as functions too. I moved all of them into `netlify/functions/places/` by hand (`git mv`), so Netlify deploys only `places/places.ts` as the `places` function. Kiro then fixed what the move broke. The import of the shared Bayesian formula needed one more `../`, and so did the policy test that checks that exact import path. Tests that read source files by path already built the path from their own folder, so they needed no change. The `/api/places` redirect needed no change either.
3. **Terra's 5 mi radius cap.** The first live call failed: Terra's Nearby search returned HTTP 400 because the radius was over 5 miles. Our spec allowed 5–60 mi and passed the slider value straight through. Kiro made these changes:
   - **Clamp:** `TERRA_MAX_RADIUS_MI = 5` in `tripadvisor-constants.ts`, with the live error and the date as its source. `buildNearbyUrl` sends `min(radiusMi, 5)`.
   - **400 handling:** an upstream 400 is now its own failure (`upstream-bad-request` → 502), so the adapter falls back to demo data.
   - **Logging:** one log line per failed upstream call, with the path (no query string, location ids masked), the status, and Terra's `field_errors` message cut to 200 characters. The key is redacted. Headers and bodies are never logged. The function had no logging before, so this is the only place that writes to the console. The static policy test now allows exactly that one `console.warn`.
   - **Reporting the cap:** new `X-Live-Radius-Mi` and `X-Radius-Clamped` headers on every 200 response.
   - **UI:** in live mode with a radius over 5 mi, the banner reads "Live data. Live Tripadvisor results cover 5 mi around the center (Tripadvisor limit)", and the map draws a dashed 5 mi outline. Demo mode is unchanged.
   - **Tests:** 30 new tests for the clamp, the 400 path, the key never reaching a log line (formatter, core and handler), and the UI note and outline. Final state: `pnpm typecheck` clean, `pnpm test` 183 files / 1,564 tests, `pnpm test:e2e` 14/14.

### Kiro behavior notes
- The order mattered: each problem only showed up once the one before it was fixed. Mocked tests passed throughout, which is the case for keeping a human live test at the STOP points.
- Kiro kept the clamp signal on the server: the client reads the coverage radius from the response headers and does not copy the constant 5. It added the note through the adapter's existing `dataLabel` hook, so the skeleton needed no change.
- Kiro didn't add a 5 mi filter, because Terra already returns nothing outside 5 mi.
- Two existing tests changed on purpose, and Kiro named both: the Nearby URL test (25 mi is now capped) and the adapter test that asserted Detours has no `dataLabel`.

### Decisions
- ADR-010 updated with the 5 mi cap ("Discovered Dec 3").
- Consequence for the demo: live mode covers 5 mi around Phoenix at most. Wider radii show live picks from the center only.

### Write-up tags
#deploy #bugfix #data #win

---

## 2026-12-03 (Thu): Initial Playwright e2e tests

**Surface:** IDE    **Model:** Sonnet 5.5
**Credits:** 1800 → **1890** = **90 used**    **Commits:** ____

**Summary (46 words):** Added Playwright e2e tests: 6 Sunblock, 8 Detours, offline except localhost and map tiles, Detours forced to demo data. Fixed row-action focus loss, the pin hover dead zone (hover layers built at mount, idle re-check) and Sunblock's banner ("Real data · City of Phoenix snapshot"). 42/42 pass repeated.

### Write-up tags
#vibe #bugfix #a11y #win

---

## 2026-12-02 (Wed), evening: UI cleanup after the ui-polish run
**Surface:** IDE    **Models:** Sonnet 5.5 (orchestrator) driving general-task-execution subagents
**Credits:** 1573 → **1800** = **227 used** (by subtraction from your usage page)    **Commits:** ____

**Summary (50 words):** Fixed night icons hidden after theme switch, drew icons and paths above basemap roads, renamed and hid the empty attribution card, made titles sentence case, merged weights into Detours Itinerary and Sunblock Recommendation, moved both up, removed emphasis styling, unified headings.

### What happened
- **Night icons missing:** after a theme switch MapLibre kept the old images, and the registry skipped same-id images, so light icons stayed. Images are now replaced when their source or colors change.
- **Layer order:** icons, clusters, routes, pins and the radius outline moved above all basemap layers; fills stay below labels. Property 4 and 5 other test files were rewritten to the new order.
- **Panels:** new `PanelSpec` / `layout` config (order, hide, titles, collapsed, `visible`) and `ShellWeightControls`. Empty "Attribution" card is now "Data credits", live mode only. All card titles sentence case.
- **Weights:** Detours weights moved into Itinerary with an "Update plan" prompt (weights only change the ranking until Auto-plan reruns); Sunblock weights moved into Recommendation.
- **Emphasis reverted:** you only wanted those cards moved up, so the primary styling was removed; all sub-headings now share `.cl-subheading` / `.cl-hint`, with a static test guarding it.
- **Row-action trade-offs from earlier** and the other open items in the previous entry are unchanged.

### Kiro behavior notes
- Diagnosis came from reading MapLibre's source (`_updateDiff`, `setState`) rather than a browser; the cause matched your symptom (light icons staying) but is unconfirmed on screen.
- I over-read "more prominent" as larger and bolder; a one-line clarification cost a second pass.
- Subagents again updated existing tests only where structure changed and listed each one.

### Decisions
- Fills stay below labels (Sunblock unchanged); only points, paths, outline and highlights go on top.
- About the data: removed the card collapse because the panel has its own toggle.
- Skeleton API: added `PanelSpec`, `AppConfig.layout`, `ShellWeightControls`, `resolvePanels`/`resolveSections`, `addDataTop`/`addOverlayTop`, `.cl-subheading`, `.cl-hint`; `emphasis`/`primary` were added then removed.

### Write-up tags
#bugfix #design #a11y #agents #win

---

## 2026-12-02 (Wed), afternoon–evening: UI polish run (all 86 tasks) + two follow-ups
**Surface:** IDE    **Models:** Sonnet 5.5 (orchestrator) driving spec-task-execution and general-task-execution subagents
**Credits:** 1000 → **1573** = **573 used** (by subtraction from your usage page; the run and the follow-ups below are one number, not split)    **Commits:** ____

### What happened
- **"Run all tasks" on the ui-polish spec: 86 of 86 tasks complete.** The orchestrator queued the whole task list, then dispatched ready tasks to subagents in waves of up to 5 in parallel (a wave marked tasks in progress, dispatched, then marked them complete from each subagent's report). Final state: `pnpm typecheck` clean, `pnpm test` 174 files / 1,446 tests passing (run twice, no flaky tests), both app builds pass.
- **Built, skeleton (generic):** token extensions (fonts, elevation, blur, motion, Okabe-Ito categorical, notice roles, warmSand/greens palettes, basemap overrides), WCAG `contrastRatio`/`readableTextColor`, below-labels layer insertion and basemap overrides, floating `Card` + `BottomSheet` layout, `SkeletonLoader` and load states, tooltip + camera wiring, improved selection/hover highlight, `LegendCard` with layer chips, points `icon`/`label`/`cluster`, `mapOverlay` extension point, 11-role `Ornament` registry with canvas rasterizer for map images, reduced-motion audit, fog vignette, toggle morph, divider growth.
- **Built, Sunblock:** shade-teal accent per Theme, palettes by layer, tooltip, City_Summary with themed frames, Tract_Card with Score_Receipt and comparison bars (assemble/grow animation), themed recommendation and phase icons, respect-rule and wording tests.
- **Built, Detours:** sunset-coral accents (light darkened to `#a83506`), Okabe-Ito categorical places layer with icons and clustering, rebuilt itinerary list with move buttons and a move-to-day select (keyboard dnd kept), Stop_Pins and Route_Lines through `mapOverlay`, 12 themed map images with solid-line and plain-circle fallbacks, Pin_Drop planner and per-pin animation, attribution and mode states in the new layout.
- **Property tests found 5 real bugs, all fixed in code without weakening the test:** `mergeTokens` broke on keys like `constructor` and `__proto__` (own-property reads now); `cameraPaddingForLayout` returned negative padding for tiny viewports; `clampTooltipPosition` could overflow the viewport; the Sunblock `median()` overflowed near ±1.8e308 (surfaced as a flaky property); one Detours pin-number color fell just under 4.5:1 (black/white fallback added).
- **Follow-up 1 (Req 19.8):** generic `rowActions` slot on `RankedList`/`AppConfig`; Detours uses it for "Add to Day N" / "In itinerary" and its separate Add list is deleted. **Follow-up 2 (Req 20.5):** `pinAnimator.endDrop()` in a `finally` around Auto-plan.
- **Canopy target:** you replaced the unverified `data/SOURCES.md` row with the verified one (City of Phoenix 2010 Tree and Shade Master Plan, 25% by 2030, verified Dec 2); the gate test now checks for that row.

### Kiro behavior notes
- Parallel waves worked but produced transient red runs: a subagent's full `pnpm test` would fail on another subagent's half-written file. Each time the owner finished and the next full run was green; a checkpoint subagent ran everything twice at the end.
- The task scheduler's "ready" list lagged by one update and sometimes returned empty right after a completion; re-querying fixed it. Checkpoint tasks (4, 11, 14, 16, 18) were closed from one real full verification run rather than five identical runs.
- One subagent's report never came back (13.2); its edits were already in the repo, so a verification re-run confirmed and closed it.
- Subagents repeatedly stopped and reported instead of weakening a failing property (5 times), which is what the steering asked for.

### Decisions
- **Per-Theme accents:** the skeleton had no per-Theme override, which Req 14.1/17.1 need. Added optional `AppConfig.themeByMode` + `resolveThemeTokens` (user said "whatever you recommend").
- **Respect rule vs legend ornament:** the night legend ornament (vertebrae) drew next to the income and % people of color legends. Added generic `LayerDef.legendOrnament?: boolean`; Sunblock sets it false for those two layers.
- **Skeleton API additions this run:** `themeByMode`/`resolveThemeTokens`, `LayerDef.categorical`, `LayerDef.icon|label|cluster`, `LayerDef.legendOrnament`, `AppConfig.getItemTooltip`, `AppConfig.mapOverlay` (+ optional builder `subscribe`), `AppConfig.ornaments`, `AppConfig.rowActions`/`RowActionProps`, `createLayerRegistry(tokens, { rasterEnvironment })`, plus two test-helper subpath exports in `skeleton/package.json` (`./testing/contrast-matrix`, `./testing/static-scan`). `git diff --stat -- skeleton/` before the follow-ups: 25 tracked files, +2,224 / −339, plus ~105 new files (includes files from earlier specs).

### Not done / open
- Req 20.5 also lists reorder, radius, days, and weight changes as ends of the Pin_Drop; only Auto-plan calls `endDrop()`.
- ARIA trade-offs in the row action: a button inside `role="option"`; accessible name `Add <place> to Day N` does not contain the visible "Add to Day N" contiguously (WCAG 2.5.3); focus is lost after Add.
- 7 pre-existing lint errors left alone (detours and sunblock, in files this spec did not introduce).
- **Nothing was viewed in a browser:** layout, fonts, animations, fog, map ornaments, line patterns, and live Tripadvisor mode are verified only by unit tests, property tests, and static scans of source and CSS.

### Write-up tags
#spec #pbt #a11y #design #agents #bugfix #win

---

## 2026-12-02 (Wed), morning–afternoon: UI polish spec (requirements → design)
**Surface:** IDE    **Models:** Opus 5.5 (creative directions), Sonnet 5.5 (spec + requirement detailing)
**Credits:** ~896 → 1000 = **~104 used**    **Commits:** ____

### What happened
- Prompted Opus to propose 3 visual directions without browser access; scored by pizza moment and feasibility. Recommendation: **Desert Modern** (warm palette, Bricolage/Inter, floating cards, high legibility). Rejected: Civic Atlas (too dusty), Night Instrument (too moody for a planning tool).
- Spec requirements-first: `.kiro/steering/design-direction.md` (fileMatch on `**/*.tsx`, `**/*.css`, `**/tokens.ts`; full Desert Modern + Boneyard/Bloom rules; Do/Don't lists) + 23 core requirements (1–23), then 3 theme requirements (24–26) after user selected "Full theming both apps" (spooky iconography + desert flowers; rejected: UI-chrome only, Detours-only).
- **Requirement-detailer subagent:** Auto-refined all 26 requirements to EARS format with precise acceptance criteria. No changes after detailing.
- **Design phase:** Architecture doc with 11 component interfaces (new skeleton exports: `DesignTokens` extended fields, `OrnamentSet` registry, `getItemTooltip` callback, `MapOverlaySpec`, `BasemapOverrides`), 21 correctness properties (contrast, theme toggle idempotence, ornament rendering, motion budgets), error handling, and 4-part theme section (concept/inventory/technical/properties). Theme layer: Sunblock badges (canopy%, priority) + Detours pins (day color, Bayesian rating). Route patterns: 6 pre-generated images (3 days × 2 themes; runtime tint not supported by MapLibre).
- **Data/SOURCES.md:** Added 25% canopy target row; marked unverified pending user confirmation of URL + license.
- **Technical highlights:** Contrast (WCAG 2.2 AA, computed): skeleton accent 5.95–6.53, Detours light accent `#c2410c` = 4.54 (clears AA by margin ~0.04), Okabe-Ito markers require 3:1 outline. Motion budgets: pin ≤400ms, toggle ≤500ms, growth ≤1000ms mapped to Req 12.1 tokens (150/250/600 ms) via delay/stagger.
- **Trim-first order:** fog vignette, theme-toggle morph, pattern growth, City_Summary frames, pin animations.
- **Conflicts resolved:** motion tokens vs. correctness properties (kept properties, applied delay/stagger). Detours light accent low contrast (kept `#c2410c`, margin noted for user decision on darkening). Tooltip Tripadvisor content boundary (callback returns name+category only, never rating bubble).

### Kiro behavior notes
- Requirement-detailer subagent: auto-refined all 26 requirements in parallel without user friction. No re-prompting needed.
- Design doc's 21 correctness properties include motion budgets, contrast, theme idempotence, and render boundary checks (skeleton ⇎ app boundary).
- Theme section tables (ornament roles, Sunblock icons, Detours pins, route patterns) provide inventory for tasks phase without exposing counts to users.
- Steering file (design-direction.md) auto-included on tsx/css/tokens reads; keeps visual language in context during tasks.

### Decisions
- Spooky + Bloom theming: full apps, both Sunblock and Detours.
- Motion tokens: 150/250/600 ms (Req 12.1) preserved; correctness properties use ≤400/500/1000 ms.
- Contrast: Detours `#c2410c` acceptable (4.54:1 margin < 0.1); user may darken if preferred.
- Canopy target: unverified; added to SOURCES.md waiting for user confirmation.

### Write-up tags
#spec #spec-rev #steering #design #a11y #pbt #win

---


## 2026-12-__ (date to confirm), after the click fix: Bugfix spec: light-mode layers invisible
**Surface:** IDE    **Models:** Auto (run, via Run all tasks)
**Credits:** start ~861 (est.) → end **896** = **~35 used** (est.)    **Commits:** ____

### What happened
- Symptom: in the light theme the data layers, selection outline and area outline did not appear until the theme was toggled.
- **Diagnosis (H1, confirmed by a failing test before any fix):** the mount, the apply-picked-layer effect and the area-outline effect were all gated on `map.isStyleLoaded()`. That returns false while basemap tiles are still loading, so data arriving in that window was never mounted. A second hypothesis (H2, low light-theme contrast) was held back as a conditional task.
- Ran the spec with Run all tasks: 11 tasks, 10 queued leaf tasks, all completed. Task 5 (H2 contrast tokens) was skipped with no code changes because it only runs if low contrast is confirmed by eye after the fix.
- Exploration test first: three bug cases failed on the unfixed gating (a: layers never mounted, b: picked layer dropped, c: outline not updated), and the control passed. Counterexamples: layer ids `["aaa","aab"]` gave `layerIds() = []`; picking `aab` left `['aaa']` visible.
- Preservation properties (7) written and passing on unfixed code before the fix: re-mount after style swap, idempotent repeated mount, exactly one visible layer for any pick order, `visibleByDefault:false` layers stay hidden, legend colors equal fill colors.
- Fix: new `createMountScheduler` (`skeleton/src/map/mount-scheduler.ts`) retries on `styledata`, `sourcedata`, `idle` and `style.load`, and `isStyleNotReadyError` matches only MapLibre's "Style is not done loading". New `skeleton/src/ui/mount-plan.ts` holds `mountAllLayers` and `drawAreaOutline`. The three `AppShell` effects now use both.
- The exploration test was re-pointed at the scheduler path with `FakeMap` strict mode on; the legacy gating cases were inverted to record the original bug, so the suite stays green.
- Added: scheduler unit and property tests, mount-plan tests, `FakeMap` tests, and two integration cases (late tiles, theme toggle while loading).
- Final state: `pnpm typecheck` clean; 97 test files, 611 tests passing. `apps/` and `.env` untouched.

### Kiro behavior notes
- Test-first again: the bug was reproduced with a failing property, then the same test was re-run after the fix instead of writing a new one.
- Kiro flagged that the working tree mixed this spec's changes with `map-feature-click-fix` changes, so `git diff --stat -- skeleton/` could not isolate this spec.
- The scheduler keeps the `style.load` listener until `dispose()`, so a later style swap re-mounts. Tests check the three retry events, not `style.load`, for "listeners removed after success".
- Weak spot noted by the run: the theme-toggle integration check on `addLayerCalls >= 2` also counts add attempts that threw while loading. The strict per-generation check lives in the property test.
- Manual browser checks (light and night themes in both apps) are left to the human.

### Write-up tags
#bugfix #spec #pbt #win

---

## 2026-12-01 (Tue), evening: UI polish spec (creative direction)
**Surface:** IDE    **Models:** Opus 5.5 (directions + spec), Sonnet 5.5 / Auto (run)
**Credits:** ~821 → ~861 = **~40 used** (est.)    **Commits:** ____

### What happened
- Asked Opus for 3 visual directions before writing requirements; chose: ____ (tweaks: ____).
- (Optional experiment) Same prompt on GPT-5.6 Sol for comparison: ____.
- Spec wrote `.kiro/steering/design-direction.md` first, then requirements/design/tasks.

### Kiro behavior notes
- ____ (what the premium model proposed that you wouldn't have thought of; what you rejected and why)

### Write-up tags
#spec #steering #design #experiment

---

## 2026-12-01 (Tue), afternoon: Bugfix spec: map clicks "do nothing"
**Surface:** IDE    **Models:** Sonnet 5.5 (spec), Auto (run)
**Credits:** ~756 → ~821 = **~65 used** (est.)

### What happened
- Reported symptom: clicking tracts (Sunblock) and pins (Detours) did nothing.
- Used Kiro's **Bugfix** spec type. I added clauses for empty-click clearing (2.5), visible-layers-only picking (2.6), a selected outline that survives theme switches (2.7), plus scroll-into-view and a bounded ranked list (2.8, 2.9).
- **Kiro's diagnosis:** reading the code, the click handler *did* select. Layer ids, feature ids, and the handler's latest-props ref all lined up, which refuted the stale-closure, id-mismatch, and mount-timing hypotheses. The real defects: no pointer cursor, no clear on empty click, hidden layers queried (Sunblock stacks 5 layers on one source), no selected feature-state, and the Why panel rendered far below an unbounded list. So "nothing happens" was really "no visible feedback".
- Fix: pure `pickFeatureId`, `attachMapInteraction`, `createSelectionOutline`, all generic in `skeleton/`, tested with a fake map (no jsdom). The 1.1/1.2 reproduction tests were kept as regression guards.

### Kiro behavior notes
- The bugfix spec made it test hypotheses against code instead of guessing. It refuted 3 plausible causes before proposing a fix. Strongest example of spec-driven debugging in the project.

### Write-up tags
#bugfix #spec #pbt #win

---

## 2026-12-01 (Tue), midday: Detours spec + Tripadvisor Terra re-target
**Surface:** IDE + CLI (data script)    **Models:** Sonnet 5.5 (spec), Auto (run)
**Credits:** 486 → ~756 = **~270 used** (est.)

### What happened
- Requirements review caught that Nearby Search might not return coordinates; added radius params and a post-Details haversine filter.
- **Design review: Kiro flagged that the Tripadvisor Content API might be sunset.** Confirmed: retired Aug 31, 2026; new keys are Terra. Re-targeted before any code was written. The call plan went from 69 to 12 calls per request (Terra's nearby search returns coordinates and ratings). Terra bills per place, so I added a hard cap of 20 calls, concurrency 2, a 7 s overall deadline, and a daily call cap in the Terra dashboard. (ADR-010)
- Updated stale steering (`sprint-scope.md`, `tech.md`) so the run wouldn't follow the old 80-call plan.
- Two generic skeleton additions: runtime `area`/`setArea` + `controls` slot, and a radius outline. Plus a fix so the ranking stays visible during a reload.
- Accessibility: points stay color-only in the skeleton; category is shown in text ("Name · Food") instead.
- Data script: the public Overpass server returned 502 on a 60-mile radius query. Switched to a bounding-box query (much cheaper for the server); the app's radius filter does the exact trim.
- **Hand fixes (no Kiro credits):** I restored the Overpass API URL in the build script with a `sed`, and edited the bbox assertions in `data/pipelines/detours/build-fields.test.ts` (lines 76–78) by hand.

### Kiro behavior notes
- Catching a provider shutdown in **design review, before implementation**, made it a one-revision fix instead of a rewrite.
- Kiro noticed the stale steering conflict itself and asked before editing.

### Decisions
- ADR-010: Terra re-target, budget, daily cap.

### Write-up tags
#spec #spec-rev #steering #data #win

---

## 2026-12-01 (Tue), morning: Sunblock real data + STOP 2
**Surface:** IDE + CLI    **Models:** Auto (fixes)
**Credits:** 132 → **486**: about **354** used for this entry and the Sunblock spec entry combined.

### What happened
- The PVWatts call failed: NREL was renamed (NLR) and retired the `nrel.gov` domain on May 29, 2026. The script stopped cleanly with a named error before writing anything. I fixed it by hand with a one-line URL change (a `sed`) to `developer.nlr.gov`.
- Real data showed the city's parcel layer is a **percentage**, not a count, so the solar model became an honest 0–100 index. There's no Census tract ID, so tracts are labeled "Tract area N".
- `NaNFieldError` on tract 94's income, yet layer 5 had a value. Root cause: the join direction. Matching each source polygon to a tract dropped values when shapes didn't line up exactly. Switched to a tract→source lookup with `pointOnFeature` and an OBJECTID agreement check. Tract 94 (layer 1 OBJECTID 94) now correctly reports `income_per_capita` from layer 5 OBJECTID 94.
- All 14 group-13 tasks completed: `build.mjs` rewritten (`computeTractPoints` + `joinTractsToLayer`), app types made null-aware, 224 tests passing, RP-SB1 to RP-SB4 pass, and `build-join.test.ts` confirms offset layers work.
- **Validation finding:** the income and minority layers number their areas differently from the canopy layer (ID agreement only 181/378; the parcel layer 376/378). A naive ID join would have attached the wrong neighborhood's income to about half the tracts. The spatial join plus a recorded agreement check avoided this. Missing values: 3 income, 2 minority; handled as null → "No data" plus exclude-factor scoring, disclosed in the About drawer.
- STOP 2 passed in the browser: live re-coloring on slider drag, shortlist + CSV, About drawer, night mode.

### Write-up tags
#data #pbt #win

---

## 2026-11-30 (Mon), evening: Sunblock spec
**Surface:** IDE    **Models:** Sonnet 5.5 (spec), Auto (run)
**Credits:** part of the ~354 combined with the next entry (132 → 486); includes the final follow-up run, ~61

### What happened
- Requirements review: the generated pipeline assumed parcel-level data, but the city layers are tract-level aggregates. That would have made the solar layer flat. Fixed before design. Requirements 1 and 2 now read the parcel count from a field on layer 2's tract feature, take tract polygons from layer 1, and keep field names in one `FIELD_MAP`.
- Design review caught: MapLibre can't color features whose ids aren't integers, so the build step assigns sequential integer ids. Also `getItemLabel` (labels instead of bare ids), re-applying colors after mount and theme switches (would have left a blank map in night mode), and two added generic palettes.
- Asked for live map re-coloring when weights change: a generic runtime-value layer + `scoreToLegendClass` shared by the map and the legend (RP-SB4), plus a 100 ms throttle in AppShell.
- 45 tasks; 184 tests at the end of the run (224 after the join fix). RP-SB1 to RP-SB4 pass.
- Skeleton diff for Sunblock: 11 files, +186/−37, all generic (runtime-value layer, palettes, getItemLabel, throttle).

### Write-up tags
#spec #spec-rev #pbt #design

---

## 2026-11-30 (Mon), afternoon: Skeleton run + STOP 1
**Surface:** IDE    **Model:** Auto (Run all tasks)
**Credits:** 30 → **132** = about **102 used**

### What happened
- `skeleton-core`: 12 tasks, 30 test files, 82 tests; RP1 to RP6 required and passing. Built the area, adapter, scoring, layer, config, map, and UI modules plus a Sunblock smoke screen.
- **PBT caught 2 real bugs** (see `pbt-catches.md`): legend signed zero (−0 printed as +0), and a score exceeding 100 by floating-point rounding.
- Accepted deviations: score clamp, weight-scaling property skips weights that underflow to zero, tsconfig/types fixes.
- STOP 1: map of Phoenix with OpenFreeMap attribution in the browser.

### Write-up tags
#spec #pbt #hooks #win

---

## 2026-11-29 (Sun): Sprint setup + skeleton spec
**Surface:** IDE    **Model:** Sonnet 5.5
**Credits:** 4,000 → 3,970 = **30 used** (steering + hooks + skeleton spec). Logged 2026-11-29 18:39.

### What happened
- Five days left, so re-scoped to an MVP (ADR-008). Added an always-on `.kiro/steering/sprint-scope.md` as a **scope fence** for autonomous runs. It covers the Nov 29 – Dec 3 sprint, overrides `PROJECT_CONTEXT.md`, and holds the MVP for the skeleton, Sunblock and Detours, the data pipeline specs, and an explicit do-not-build list. Added a `permissions.yaml` allow/deny list (allow pnpm/node/vitest/git add+commit; deny rm -rf, sudo, git push, .env writes). Mode: Approve for me / Autopilot.
- Generated product/tech/structure steering from the brief, then edited by hand.
- Hooks: typecheck + test after every task, and an auto task log (both shell commands, no credit cost).
- Skeleton spec review: **caught a data-mode bug** (fixture-only adapters would have labeled real city data "Demo"), trimmed 6 criteria to fit 5 days, fixed the dark basemap approach (OpenFreeMap has a Dark style), added the missing MapLibre CSS, made the registry data-mode property (RP6) required.

### Write-up tags
#steering #hooks #spec #spec-rev

---

## 2026-11-07 → 11-09: Planning (no Kiro credits)
- Project brief, naming (ADR-001), Phoenix chosen as demo city (ADR-002), solar approach (ADR-004), MapLibre (ADR-005), credit strategy (ADR-006), AI tools policy: Claude for research and writing, Kiro for all repo code (ADR-007).
- Rejected Google Places (its terms forbid use with a non-Google map) and Yelp (paid after a 30-day trial).
- Monorepo scaffolded by hand (Vite react-ts template, disclosed).
