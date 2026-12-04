# Design Document: detours

## Overview

Detours is the second real app on `@cartolage/skeleton`. It replaces the Vite smoke screen in `apps/detours` with a configured `AppConfig`, a Netlify Function that proxies the Tripadvisor Terra API (`https://terra.tripadvisor.com/api`) with a hard call budget of 20 (planned 12: 2 Nearby calls plus up to 10 reviews calls), a 7-second overall deadline that returns the Places gathered so far flagged with an `X-Partial` response header, a `DataAdapter` with automatic fallback to a prebuilt OSM demo file, a five-factor scoring model (quality, recency, distance, two interest factors), and Detours-only logic (an itinerary scheduler, drag-and-drop editing, and strict-by-mode export) on top of the Skeleton's existing adapter, scoring, layer, and collection primitives.

Two things the current Skeleton public API cannot do are the two changes the requirements document already authorizes: a runtime `AreaQuery` the shell can reload from (instead of the fixed `config.initialArea`), and a geodesic outline of that area drawn on the map. Both are generic (no Detours, place, or Tripadvisor names) and are detailed in "Components and Interfaces" item 2 and "Skeleton Changes Summary".

Those are the only two Skeleton changes; there is no third. In particular, the Skeleton `points` layer is color-only and the shell draws no legend, so Category is conveyed by Detours-owned text (`placeLabel`, the Place_Panel line, and a `CategoryKey` in the `controls` slot), with a derived numeric `category_code` property giving the marker color. Everything else — the days/weights controls, the places function, the adapter, the scoring model, the scheduler, the itinerary panel, and export — is Detours-only code, following the pattern Sunblock already established (a thin `config.ts`, app-owned panels registered through the existing `AppConfig.panels` slot, and the Skeleton `collection` module used exactly as `ShortlistPanel.tsx` already uses it).

### Decisions made while grounding this design in the real code

| Decision | Rationale |
|---|---|
| The Bayesian prior mean `m` and each Place's `recency_value` are computed once per load, over the whole batch, and attached to feature properties (`bayesian_rating`, `recency_value`) before the adapter returns the FeatureCollection — not inside a `ScoringFactor.value(item)` closure. | `ScoringFactor.value` is `(item: F) => number \| null`, a function of one item with no access to the rest of the batch. `m` needs every loaded Place's raw rating in the same category. This mirrors Sunblock's `sunblock-adapter.ts`, which attaches `priority_score`/`recommendation_type` to feature properties before `toItem` ever runs, for the identical reason. |
| The Detours_Adapter stores the `AreaQuery` of its most recent `fetch` call in a closure variable, read by `fallback.load()`. | `FallbackSource.load(opts?: { signal })` carries no `area` parameter (checked in `skeleton/src/adapters/types.ts`), yet Requirement 4.4 needs demo Places filtered to the requested radius. The registry (`skeleton/src/adapters/registry.ts`) always calls `fetch(area, opts)` before ever calling `fallback.load()` for the same `load()` invocation, so the closure variable is set synchronously before any async work starts and is correct for that call. This is a documented limitation of the current `FallbackSource` contract, not a new Skeleton change — changing the contract itself is out of scope (the requirements authorize exactly two Skeleton changes, and this isn't one of them). |
| The Places_Function makes exactly 2 Nearby calls (one per category) and then up to 10 reviews calls, with no per-place details phase, no ring points, and no candidate-ordering step. | Terra's Nearby response already carries coordinates, rating, rating count, bubble image URL, and listing URL (Requirement 2.4), so there is nothing to fetch in a details phase. With `sort=rating&size=20` per category, the candidate set is at most 40 and needs no ordering or truncation of our own. The radius gate is a haversine filter on the returned coordinates from the request center (Requirement 2.4), so it does not depend on any upstream per-result distance field. |
| Places_Function core logic is pure (`netlify/functions/places/places-core.ts`, `tripadvisor.ts`, `tripadvisor-constants.ts`, `call-budget.ts`): every Terra call goes through one injected `fetchImpl`, and the clock is injected the same way (`deadline: { atMs, now }`), so tests mock `fetchImpl`, drive the 7 s deadline with a mock clock, and never touch the network. `places.ts` is a thin handler that reads `process.env`, parses the request, calls the core, and shapes the `Response`. | Matches the sprint-scope rule ("tests mock fetch, never call the live Tripadvisor API") and the structure steering rule that Netlify Functions are server code with no browser APIs. Splitting a pure core from an I/O-shaped handler is what makes the 12/20-call planning, the parsing and filtering rules, and the review selection unit-testable without a real HTTP server. |
| A concurrency slot in `runBudgeted` is held until the task's promise settles, not until the abort signal fires. Aborting a task (per-call timeout or deadline) only signals it; the slot is released in the settle handler. | RP-D5 asserts at most 2 calls in flight, including at the instant the deadline fires. If a slot were released on abort, a replacement task could start while the aborted call was still unwinding, and a mock that counts in-flight calls until their promise settles would observe 3. Counting until settle makes the bound hold without special cases. The cost is that tasks must reject promptly on abort; `fetch` with a `signal` does, and the test mock is required to. After the deadline no replacement starts anyway. |
| `X-Partial` is `true` only when the response is incomplete for a structural reason: the Overall_Deadline was reached, or the Call_Budget caused reviews calls to be skipped. An ordinary reviews failure (a non-OK status other than 429/401/403, or a network error) sets that Place's `review_dates` to `null` but leaves `X-Partial` `false`. On non-200 responses `X-Partial` is `false` because no Places are delivered. | Follows Requirement 3.10, which names only the deadline and the budget skip as partial causes. A single flaky reviews call is already visible per Place as `null` recency, and flagging it would make `X-Partial` noisy. The pure core returns a `partial: boolean` computed from those two causes only. |
| The function computes haversine with `@turf/distance` directly and imports the Bayesian formula from a dependency-free `apps/detours/src/bayesian.ts`; it does not import `@cartolage/skeleton`. | The Skeleton's public entry also exports React and MapLibre UI, which Requirement 2.12 keeps out of the function. `@turf/distance` is the steering-approved geo-math library (already a Skeleton dependency; added to `apps/detours/package.json`). `bayesian.ts` holds only `bayesianRating` and `categoryPriorMean` with no imports, so the client `scoring-model.ts` and the function share one formula. It is the single allowed import from `src/` in the static source check. |
| The itinerary's `Collection<PlaceItem>` is owned by `ItineraryPanel.tsx`'s own component state (`useState`), created with three fixed buckets `day-1`/`day-2`/`day-3` labeled "Day 1"/"Day 2"/"Day 3", exactly as `ShortlistPanel.tsx` owns its own `Collection<TractItem>` with `PHASES`. `config.collection.bucketLabels` is the fixed declarative list Requirement 14.1 asks for; it is not a live collection instance (confirmed — `defineApp`/`validateConfig` only checks it's an array, and `AppShell` never constructs a `Collection`). | Reuses an established, already-working pattern instead of inventing a second one; keeps the Skeleton boundary (`collection` module is generic, the actual `Collection<PlaceItem>` and its buckets are Detours-owned state). |
| `days` (1–3) is separate local state in `ItineraryPanel`. All three buckets always exist in the `Collection`; `days` controls which buckets are visible, droppable, and eligible for Auto-plan. Lowering `days` moves Stops out of now-hidden buckets into the last visible bucket (Requirement 9.2) before hiding them. | Keeps `moveItem`'s bucket set stable (no dynamic bucket add/remove, which the Skeleton collection module doesn't support), while satisfying "raising days shows a new empty day without changing existing Stops" for free — the bucket already exists and was simply hidden. |
| Category is conveyed by text everywhere, and color is decoration. `placeLabel` returns `${name} · ${CATEGORY_LABEL[category]}` ("Food" or "Attraction"), and a Detours-owned `CategoryKey` lists the two colors with their Category_Label text. Marker color comes from the Skeleton `points` layer through a derived numeric `category_code` feature property (0 for `food`, 1 for `attractions`). | The Skeleton `points` layer (`layers/registry.ts`) colors circles with `colorExpression(def, data)` from a numeric `def.property`, split into at most `classes` equal-interval classes, and class `i` gets `tokens.palettes[def.palette ?? 'viridis'][i]`. `circle-radius` is fixed at 6, and there is no shape or string-valued styling. `LayerDef.legend` is `{ title, format?, classes? }`, its generated labels are always "<format(min)> to <format(max)>" (numeric ranges), and the shell renders no legend UI (only `LayerPicker` reads `legend.title`). So a numeric property is needed for color and the category names must come from a Detours-owned component. Requirements 8.1, 8.8, and 8.9 are met without a Skeleton change. |

### Conflicts and gaps found against the real code

1. **`AppShell`'s loading state currently clears the ranking.** `results` is `load.status === 'ready' ? load.results : []`, so the instant a reload starts (`setLoad({ status: 'loading' })`), `items`/`ranking` go empty — the ranked list, map, and any panel reading `items` would flash blank on every radius change. Requirement 5.3 ("keep the previous ranking visible until the new Places arrive") needs `results` to hold the last-ready value while `status === 'loading'`. This is folded into Skeleton change 1 (same file, same change, not a third change) — see "Components and Interfaces" item 2 and "Skeleton Changes Summary".
2. **`FallbackSource.load` has no `area` parameter.** Addressed above via the adapter-local closure variable, not a contract change.
3. **No existing Skeleton precedent for a non-adapter-driven map layer.** The area outline isn't backed by any `DataAdapter`/`LayerRegistry` entry (it has no "source"), so it is drawn directly by `AppShell` against the `map` ref it already holds, with its own fixed source/layer id (`cl-area-outline`), parallel to but outside `LayerRegistry`.
4. **`apps/detours/src/App.tsx` is still the Vite smoke screen** (counter button, Vite/React links) and `apps/detours/src/App.css`/`index.css` are the default Vite styles. Both are replaced wholesale, matching Sunblock's `App.tsx` (`<AppShell config={config} />`) — there is no existing `App.test.ts` in `apps/detours` enforcing the smoke screen (confirmed), so no superseded test needs rewriting here, unlike Sunblock's case.
5. **The Skeleton `points` layer is color-only and the shell has no legend UI.** Markers cannot differ by shape, and the legend labels are numeric ranges, so neither can name a Category. Handled entirely in Detours (see the Decisions table, "Components and Interfaces" items 7 and 9, and "Known limitations"), with no Skeleton change.

### Terra assumptions to verify at the STOP point

The Terra request and response shapes come from a pinned third-party reference ([tripadvisor-mcp `TRIPADVISOR-API.md`](https://github.com/chrischall/tripadvisor-mcp/blob/main/docs/TRIPADVISOR-API.md), captured 2026-07-05) and Tripadvisor's [Terra overview](https://docs.terra.tripadvisor.com/docs/overview). The agent never calls the live API, so the human confirms the following during the live test:

1. **Nearby category values.** `NEARBY_CATEGORY_RESTAURANTS = 'RESTAURANT'` and `NEARBY_CATEGORY_ATTRACTIONS = 'ATTRACTION'` are documented as uppercase values for Search in the pinned reference but are unverified for Nearby. They live as two named constants in `tripadvisor-constants.ts`, so a wrong value is a one-line fix.
2. **Review date field names.** *Resolved Dec 3, 2026: Terra sends `publish_ts`; `REVIEW_DATE_FIELDS` is now `['publish_ts', 'published_date', 'publishedDate', 'published_at', 'created_at']` and `travel_date` (trip month) is no longer used.* Originally the review date field was undocumented and the list was tried in order per review, and the human confirmed which one Terra actually returns (and that reviews are the elements of `data`, with the date fields directly on each element).
3. **`sort=rating`, `size=20`, and `unit=MI` are honored** by the Nearby endpoint, and `radius` is in miles when `unit=MI`.
4. **Candidate ceiling.** *Superseded Dec 3, 2026: the plan is now 4 box searches with `size=9`, at most 36 candidates within a 3 mi circle (see the Places Function amendment).* Two Nearby calls with `size=20` and no pagination yield at most 40 candidates before the radius filter. At a 25-60 mi radius over a metro area, the result is therefore the top-rated 20 per category, not every place in the circle. This is accepted by the requirements; the haversine filter can only reduce the count further.
5. **Steering drift.** `.kiro/steering/sprint-scope.md`, `.kiro/steering/tech.md`, and ADR-009 still describe the retired Content API (base URL `api.content.tripadvisor.com`, ring-point search, a Location Details phase, and the old per-request call and concurrency limits, with no overall deadline). Requirements 2 and 3 supersede them. The human should update those documents; this design does not edit them.
6. **Netlify synchronous function timeout.** The default is believed to be 10 s but is unverified for this site and plan. The 7 s Overall_Deadline is chosen to keep the function inside it, and the human should confirm the actual limit at the STOP point.
7. **Response headers.** `X-Upstream-Calls` and `X-Partial` are headers set by the Places_Function on its own response, not Terra headers, so nothing about them depends on Terra. The human should confirm that Netlify passes both through unchanged (they are only read in tests and in the browser network tab; the adapter does not read them).

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    Shell["Skeleton AppShell\n(area, setArea, outline)"]
    Adapter["Detours_Adapter\nfetch + fallback"]
    Panels["Place_Panel / Itinerary_Panel\n(dnd-kit, scheduler, export)"]
    Shell --> Adapter
    Shell --> Panels
  end
  subgraph Netlify
    Handler["places.ts\n(thin handler; captures start time,\nsets X-Upstream-Calls and X-Partial)"]
    Core["places-core.ts\n(pure: parse, haversine filter,\ndedupe, select reviews, partial flag)"]
    Budget["call-budget.ts\n(generic budgeted runner:\ncap 20, concurrency 2, 8 s per call,\n7 s overall deadline)"]
    Handler --> Core
    Core --> Budget
  end
  Adapter -- "GET /api/places" --> Handler
  Handler -- "200 + X-Partial, or 429/502/503" --> Adapter
  Budget -- "fetchImpl:\n2 Nearby + up to 10 reviews" --> TA["Tripadvisor Terra API\nterra.tripadvisor.com/api"]
  Adapter -- "on failure" --> Fixture["/data/places.geojson\n(OSM + synthetic ratings)"]
```

### File layout

```
apps/detours/
  netlify.toml
  index.html                              # <meta name="robots" content="noindex">
  src/
    App.tsx                               # <AppShell config={config} />
    main.tsx
    config.ts                             # defineApp()
    bayesian.ts                           # bayesianRating, categoryPriorMean (pure, no imports; shared with the function)
    scoring-model.ts                      # recencyValue, detoursScoringModel (re-exports bayesian.ts)
    adapters/
      detours-adapter.ts                  # createDetoursAdapter()
      place-item.ts                       # PlaceProperties, PlaceItem, toPlaceItem, placeLabel, CATEGORY_LABEL, CATEGORY_PALETTE
    panels/
      DetoursControls.tsx                 # the `controls` slot component: RadiusControl, then CategoryKey
      RadiusControl.tsx                   # radius slider (and days control)
      CategoryKey.tsx                     # swatch + Category_Label text for Food / Attraction
      PlacePanel.tsx
      ItineraryPanel.tsx
      ItineraryRow.tsx                    # one draggable Stop row (dnd-kit sortable)
    scheduler/
      schedule.ts                         # pure: computeStopTimes, DAY_WINDOW, VISIT_DURATION
      auto-plan.ts                        # pure: buildAutoPlan
      itinerary-state.ts                  # addStop/removeStop/moveStop/pruneOutOfRadius/setDays
      export.ts                           # buildExportFile (live-strict vs demo)
  netlify/functions/places/              # one folder, so Netlify deploys only places.ts as a function
    places.ts                             # thin handler (captures start time, env, Request -> Response, X-* headers)
    places-core.ts                        # pure: validateParams, selectReviewCandidates, assembleResponse, runPlacesRequest
    tripadvisor.ts                        # Terra base URL, headers, box URLs (nearbyBoxes, buildNearbyBoxUrl), parsers, excludeApproximate
    tripadvisor-constants.ts              # NEARBY_CATEGORY_*, REVIEW_DATE_FIELDS, grid and limit constants, OVERALL_DEADLINE_MS (7000)
    call-budget.ts                        # createCallBudget, runBudgeted with deadline (generic, no Tripadvisor names)
    search-tiles.ts                       # coveringTiles, boxAreaKm2 (generic box grid)
    upstream-log.ts                       # log line formatting (path, status, field_errors; counts only)
  public/data/places.geojson              # written by data/pipelines/detours/build.mjs

data/pipelines/detours/
  build.mjs
  build-fields.test.ts / build-rng.property.test.ts

skeleton/src/
  area/outline.ts                         # areaOutline(area): Feature<Polygon> | null  (new)
  area/outline.property.test.ts           # (new)
  ui/store.ts                             # + area, setArea                              (changed)
  ui/AppShell.tsx                         # + area-driven reload/abort, outline draw,
                                           #   + fix: keep previous `results` while loading (changed)
  ui/SidePanel.tsx                        # + render config.controls, pass area/setArea   (changed)
  config/types.ts                         # + AppConfig.controls                          (changed)
```

## Components and Interfaces

### 1. Build script (`data/pipelines/detours/build.mjs`)

Run only by a human operator (Requirement 1). One `fetch` to `https://overpass-api.de/api/interpreter` with a descriptive `User-Agent`, querying named nodes within 60 mi (converted to meters) of Phoenix_Center for the seven OSM tags. Pure functions, each independently testable with no network:

- `mapCategory(tags): 'food' | 'attractions' | null` — `restaurant`/`cafe` → `food`; the other five tags → `attractions`; anything else → `null` (dropped).
- `toPlaceFeature(element, index): Feature | null` — drops elements with no `name` or invalid `[lng, lat]`; returns `null` for those (caller filters nulls and the 100-per-category cap).
- `seededRandom(osmId): () => number` — a small deterministic PRNG (xmur3 hash of `osm_id` seeding mulberry32), used as `seededRandom(osmId)` to derive `rating` (one decimal, [1, 5]), `num_reviews` (integer ≥ 0), and 0–5 `review_dates` (ISO dates within the 2 years before the run date). Same `osm_id` in two runs over the same Overpass response ⇒ byte-identical output (Requirement 1.4).
- `buildPlacesFile(elements, now)` — orchestrates the above, enforces the 100-per-category cap (kept in element order; no reordering), assigns sequential positive integer `Feature.id`s starting at 1, and returns `{ featureCollection, counts }`.
- `main()` — one `fetch`; on non-OK or network failure, prints the status and exits non-zero without touching the existing file; on success, writes `apps/detours/public/data/places.geojson` and prints per-category counts.

### 2. Skeleton extensions: runtime area and area outline

**Runtime area** (`AppConfig.controls`, `ShellState.area`/`setArea`, `AppShell` reload):

```ts
// skeleton/src/config/types.ts
export interface AppConfig<F> {
  // ...unchanged fields
  /** Optional control rendered in the side panel, given the current runtime area. */
  controls?: ComponentType<{ area: AreaQuery; setArea: (next: AreaQuery) => void }>;
}
```

```ts
// skeleton/src/ui/store.ts
interface ShellState {
  // ...unchanged fields
  area: AreaQuery | null;
  setArea: (area: AreaQuery) => void;
}
```

`AppShell` initializes `area` from `config.initialArea` on mount (one effect, same shape as the existing `resetWeights(defaultWeights(...))` effect), reads `area` from the store instead of closing over `config.initialArea`, and the adapter-load effect's dependency array uses `area` in place of `config.initialArea` — the existing `AbortController`-per-effect pattern is unchanged, so a new area change aborts the in-flight load exactly as a retry attempt does today. The same change fixes Conflicts item 1: a `lastResults` ref holds the most recent `status === 'ready'` results, and `results` reads from it while `status === 'loading'`, so the ranked list, map, and panels keep showing the previous data until the new load settles (Requirement 5.3). `SidePanel` gains `area`/`setArea` props (passed through from `AppShell`) and renders `config.controls` with them, next to `DataModeBanner`.

**Area outline** (geodesic circle):

```ts
// skeleton/src/area/outline.ts
import circle from '@turf/circle';
import type { AreaQuery } from './types';

/** A geodesic circle Feature for a radius AreaQuery, or null for any other AreaQuery kind. */
export function areaOutline(area: AreaQuery): GeoJSON.Feature<GeoJSON.Polygon> | null {
  if (area.kind !== 'radius') return null;
  return circle(area.center, area.radius, { steps: 64, units: area.unit === 'mi' ? 'miles' : 'kilometers' });
}
```

`AppShell` gets one more effect keyed on `[map, area]`: it calls `areaOutline(area)` and, through the `map` ref directly (not `LayerRegistry`, which is adapter-scoped), adds/updates a dedicated GeoJSON source `cl-area-outline` and a `line` layer painted with `tokens.color.accent`, or removes the layer/empties the source when the result is `null`. `@turf/circle` is added to `skeleton/package.json` (already an approved family — Turf.js is the steering-mandated geo-math library; `@turf/distance` is already a dependency).

### 3. Places Function (`apps/detours/netlify/functions/places/`)

> **Amended Dec 3, 2026 (ADR-010 amendment).** Live tests showed that Terra's radius search ignores `sort=rating` and returns the nearest places first, caps `radius` at 5 mi and boxes at 50 km², and limits search/nearby calls to 1 per second with a burst of 5, account-wide. Phase 1 is now a box grid: `search-tiles.ts` (generic) splits the square around the circle (capped at 3 mi) into 2 × 1 boxes, and `tripadvisor.ts` builds one `sort=rating,desc&size=9` box search per box and category (`nearbyBoxes`, `buildNearbyBoxUrl`). Reviews go to the top 8 places. A Terra 429 after some Nearby results keeps them (`200`, `X-Partial: true`). Places at Terra's approximate Phoenix centroid, or at a point shared by 3+ places in one response, are dropped and counted as `approximateExcluded`. Older text below that says "2 Nearby calls", "radius", or "top 10" describes the original plan.

The function runs two phases against the Terra API and nothing else:

1. **Nearby (exactly 4 calls, at most 2 in flight).** One `GET /locations/nearby` box search per grid box and category, alternating restaurants and attractions.
2. **Reviews (up to 8 calls, at most 2 in flight).** One `GET /locations/{id}/reviews?size=5` for each of the top 8 kept Places by Bayesian_Rating.

The planned total is 12 Upstream_Calls, the hard cap is 20, concurrency is 2, each call has an 8000 ms timeout, and the whole request has a 7000 ms Overall_Deadline measured from the start of request handling. These numbers appear once, as the arguments `createCallBudget(20)`, `concurrency: 2`, `timeoutMs: 8000`, and `deadline` (built from `OVERALL_DEADLINE_MS = 7000` in `tripadvisor-constants.ts`) in `runPlacesRequest`. Because the deadline is shorter than the per-call timeout, the deadline is the limit that actually fires in practice; the 8 s per-call limit is kept as Requirement 3.4 states and as a guard if the deadline constant is ever raised.

**`call-budget.ts`** — generic, no Tripadvisor vocabulary, reusable by any budgeted-call site:

```ts
export interface CallBudget {
  /** True and reserves a slot if under the limit; false (no reservation) otherwise. */
  tryReserve(): boolean;
  readonly used: number;
}
export function createCallBudget(max: number): CallBudget;

export interface BudgetedTask<T> {
  run(signal: AbortSignal): Promise<T>;
}
/** An absolute overall deadline on an injected clock, so tests can use a mock clock. */
export interface Deadline {
  atMs: number;          // same time base as `now()`
  now: () => number;     // production: Date.now
}
export type FailCause = 'error' | 'timeout' | 'deadline';
export type SkipCause = 'budget' | 'deadline' | 'stopped';
export type Failed = { failed: true; reason: unknown; cause: FailCause };  // task threw, or was aborted by timeout/deadline
export type Skipped = { skipped: true; cause: SkipCause };                 // never started
export interface RunBudgetedOptions<T> {
  concurrency: number;
  timeoutMs: number;
  budget: CallBudget;
  /** Overall deadline shared by every call in the run (and by any later run given the same object). */
  deadline: Deadline;
  /**
   * Inspected for every settled result (including `Failed`). Returning true stops
   * issuing further tasks. Tasks already in flight are allowed to settle.
   */
  shouldStop: (result: T | Failed) => boolean;
}
export interface RunBudgetedResult<T> {
  /** Same length and order as `tasks`. */
  results: (T | Failed | Skipped)[];
  used: number;
  /** Whichever stop happened first: `shouldStop` returned true, the deadline passed, or neither. */
  stoppedBy: 'shouldStop' | 'deadline' | null;
  /** The settled result that made `shouldStop` return true; null unless `stoppedBy === 'shouldStop'`. */
  stopResult: (T | Failed) | null;
}
/**
 * Runs `tasks` in order with bounded concurrency. Before starting each task it checks, in this order:
 *   1. a stop was already requested -> `Skipped('stopped')`;
 *   2. `deadline.now() >= deadline.atMs` -> `Skipped('deadline')`, and `stoppedBy` becomes 'deadline';
 *   3. `budget.tryReserve()` fails -> `Skipped('budget')`.
 * A started task gets its own AbortController, aborted after
 * `min(timeoutMs, deadline.atMs - deadline.now())` measured at start. When that abort fires the
 * task is recorded as `Failed` with cause 'deadline' (remaining time <= timeoutMs) or 'timeout',
 * and a 'deadline' abort also sets `stoppedBy = 'deadline'`.
 * Once `shouldStop` returns true for a settled result, no further tasks are started.
 */
export async function runBudgeted<T>(
  tasks: readonly BudgetedTask<T>[],
  opts: RunBudgetedOptions<T>,
): Promise<RunBudgetedResult<T>>;
```

`shouldStop` serves 429 and 401/403: the runner does not know why the caller wants to stop, and the caller reads `stoppedBy === 'shouldStop'` and `stopResult` to choose the response status. The deadline is a separate, built-in stop reason (`stoppedBy === 'deadline'`) because it is not a property of any one result.

**Deadline mechanics.** Taking the minimum of `timeoutMs` and the remaining time at the moment a task starts means every in-flight task is already scheduled to abort no later than `deadline.atMs`, so the runner needs no separate deadline timer. The clock is read only through `deadline.now()`. Timers are ordinary `setTimeout`s, so a test pairs a mock clock with fake timers advanced in step (`now = () => Date.now()` under Vitest fake timers, or an explicit counter the test advances together with `vi.advanceTimersByTime`). The tests choose where in the call sequence the deadline lands by generating per-call latencies against that clock.

**Concurrency bound at the deadline.** A concurrency slot is held until the task's promise settles, not until the abort fires. When the deadline aborts the two in-flight calls, each slot stays occupied until its call rejects, and no replacement is started because the deadline has already passed (rule 2 above). At no point do more than `concurrency` tasks exist between their start and their settlement, which is exactly what RP-D5's in-flight counter measures. The consequence is that `runBudgeted` returns only after aborted tasks settle, so tasks must honor the signal. In the function, `fetchImpl(url, { signal })` rejects on abort, and the test mock must do the same.

This one function is what makes RP-D5 hold by construction: nothing in `places-core.ts` ever calls `fetchImpl` directly. Every Upstream_Call is a `BudgetedTask` passed through `runBudgeted`, so the 20-call ceiling, the 2-way concurrency cap, the 8 s per-call timeout, the 7 s overall deadline, and the stop-on-429/401/403 behavior are enforced in exactly one place.

**`tripadvisor-constants.ts`** — the two values that need human verification live here and nowhere else:

```ts
export const NEARBY_CATEGORY_RESTAURANTS = 'RESTAURANT';
export const NEARBY_CATEGORY_ATTRACTIONS = 'ATTRACTION';
export const REVIEW_DATE_FIELDS = ['publish_ts', 'published_date', 'publishedDate', 'published_at', 'created_at'] as const; // publish_ts confirmed live, Dec 3, 2026
```

The pinned third-party reference documents uppercase category values for Search, not for Nearby, so these two constants are unverified for Nearby. The human verifies them at the live STOP point (see "Terra assumptions to verify at the STOP point").

**`tripadvisor.ts`** — pure request and response shapes. It makes no network calls itself:

- `TERRA_BASE_URL = 'https://terra.tripadvisor.com/api'`.
- `buildUpstreamHeaders(env)` returns `{ 'X-API-Key': env.TRIPADVISOR_API_KEY, Accept: 'application/json' }` and adds `Referer: env.TRIPADVISOR_REFERER` only when that value is set and non-empty. The two values are read only from the server environment (Requirement 2.6).
- `buildNearbyUrl({ lat, lng, radiusMi }, category)` returns `${TERRA_BASE_URL}/locations/nearby?lat=<lat>&lon=<lng>&radius=<radiusMi>&unit=MI&category=<category>&sort=rating&size=20`.
- `buildReviewsUrl(id)` returns `${TERRA_BASE_URL}/locations/${encodeURIComponent(id)}/reviews?size=5`.
- `type UpstreamOutcome = { kind: 'ok'; body: unknown } | { kind: 'http-error'; status: number }`. A task resolves to one of these for every HTTP response, so a non-2xx status is data, not an exception. Network errors and timeouts reject and become `Failed` in `runBudgeted`.
- `parseNearbyResponse(body, category): NearbyPlace[]` follows Requirement 2.4. It reads the `data` array of `{ data: [...], pagination }`. For each item it reads the Location fields from `item.location` when that object is present, otherwise directly from the item. It extracts `id`, the `names` entry with `primary: true` (else the first `names` entry), `coordinates.latitude` and `coordinates.longitude`, `traveler_ratings.overall.rating`, `.count`, and `.icon_url`, and `urls.tripadvisor.main`. It skips every item missing `id`, a name, finite in-range coordinates, or a finite rating. A missing `count` becomes 0, and a missing `icon_url` or `urls.tripadvisor.main` leaves `ratingImageUrl` or `webUrl` undefined. It returns `[]` when `data` is not an array.
- `parseReviewDates(body): string[] | null` follows Requirements 2.14 and 2.15 and the Glossary entry for Recency_Value. For each review in `data`, it takes the first field of `REVIEW_DATE_FIELDS` that is present and parses to a valid date, and converts it to an ISO string. A review with no parseable field contributes no date. The result is `[]` when `data` is an empty array (the fetch succeeded with zero reviews), `null` when `data` has at least one review and none has a parseable date, and the list of parsed dates otherwise. A body whose `data` is not an array also yields `null`.

**`places-core.ts`** — the parsing, filtering, selection, and phase logic as pure functions over injected `fetchImpl`, each unit-testable without a network:

- `validateParams(query): { lat, lng, radiusMi } | { error: string }` — Requirement 2.2's gate.
- `keepPlaces(restaurants: NearbyPlace[], attractions: NearbyPlace[], center, radiusMi): Place[]` — drops items whose coordinates are farther than `radiusMi` from the request center by haversine (`@turf/distance`, `units: 'miles'`), then dedupes by `locationId` keeping the first occurrence in the order restaurants then attractions, and sets `category` to `food` for the restaurants list and `attractions` for the attractions list (Requirement 2.4).
- `selectReviewCandidates(places, max = 10): Place[]` — ranks by `bayesianRating(rating, numReviews, m, 20)`, where `m` is `categoryPriorMean` over the kept `places` for that Place's category (3.5 when the category has none), with ties broken by `locationId` ascending, and returns the top `max`. The result is the rank order the reviews tasks are queued in. It imports the pure formula from `apps/detours/src/bayesian.ts`.
- `assembleResponse(places, reviewDatesById): GeoJSON.FeatureCollection<Point, PlaceProperties>` — the final shape with `demo_data: false` and sequential integer `Feature.id`s. A Place with no entry in `reviewDatesById` gets `review_dates: null`.
- `runPlacesRequest(params, deps)` — orchestrates the two phases. `deps` is `{ fetchImpl, env, deadline, maxCalls = 20 }`. `deadline` is a `Deadline` (`{ atMs, now }`) built by the handler (production) or by the test (mock clock); `maxCalls` is injectable only so tests can force budget exhaustion. The same `deadline` object is passed to both phases, so there is one Overall_Deadline for the whole request. It does this:
  1. Creates `createCallBudget(maxCalls)` and the headers from `buildUpstreamHeaders(env)`.
  2. **Phase 1.** Builds exactly four Nearby box tasks (two boxes, alternating restaurants and attractions; originally two radius tasks) and runs them through `runBudgeted` with `concurrency: 2`, `timeoutMs: 8000`, `deadline`, and `shouldStop` true for an `UpstreamOutcome` of `http-error` with status 429, 401, or 403.
  3. If `stoppedBy === 'shouldStop'`, returns `rate-limited` (status 429) or `upstream-auth` (status 401/403, mapped to 502) immediately, with no Phase 2.
  4. Treats a Nearby result as usable only when it is an `ok` outcome. Any other result (a `Failed`, a `Skipped`, or an `http-error` such as 404 or 500) means that category contributes nothing. If neither Nearby call was usable, returns `deadline-exceeded` (502) when `stoppedBy === 'deadline'` and `all-nearby-failed` (502) otherwise (Requirements 2.13 and 3.11). If one was usable, continues with that one.
  5. Calls `parseNearbyResponse` and `keepPlaces` on the usable results only, so Phase 2 selection never sees a category whose Nearby call was aborted.
  6. **Phase 2.** If Phase 1 ended with `stoppedBy === 'deadline'`, no Phase 2 task is built and every kept Place gets `review_dates: null`. Otherwise it builds one reviews task per Place from `selectReviewCandidates(kept)`, in rank order (none when no Places were kept), and runs them through `runBudgeted` with the same options and the same `deadline`. If `stoppedBy === 'shouldStop'`, returns `rate-limited` or `upstream-auth` as above.
  7. Maps each reviews result to `review_dates`: an `ok` outcome gives `parseReviewDates(body)`; a `Failed` (any cause), an `http-error`, or a `Skipped` result (any cause), and every Place that had no reviews task, gives `null` (Requirements 2.14, 3.2, and 3.9).
  8. Computes `partial = deadlineReached || budgetSkipped`, where `deadlineReached` is `stoppedBy === 'deadline'` from either phase and `budgetSkipped` is true when any reviews result is `Skipped` with cause `'budget'`. A reviews result that is `Failed` with cause `'error'` or an `http-error` does not set `partial` (Decisions table, Requirement 3.10). A Place that simply fell outside the top 10 has no reviews task and does not set it either.
  9. Returns the assembled FeatureCollection, `budget.used` (for `X-Upstream-Calls`), `partial` (for `X-Partial`), and the status `ok`. The other statuses return the same `upstreamCalls` and `partial: false`.

**How the skip order of Requirement 3.2 falls out.** Phase 1 runs to completion before any Phase 2 task is built, so the 2 Nearby calls always take their budget slots first. Phase 2 tasks are queued in descending Bayesian_Rating order, and `runBudgeted` starts tasks strictly in queue order, calling `tryReserve()` immediately before each start. A budget's `used` count only grows, so once `tryReserve()` returns false it returns false for every later task. The set of `Skipped` tasks is therefore always a suffix of the queue, which is the lowest-ranked Places. No separate skip rule exists. The deadline behaves the same way: once `deadline.now() >= deadline.atMs`, every later task is `Skipped('deadline')`, so deadline-skipped tasks are also a suffix. Reviews calls that were already in flight when the deadline passed are `Failed('deadline')`, not skipped, and keep their place in the queue order.

**Deadline outcomes (Requirements 3.9, 3.11, 3.12).**

| When the deadline is reached | Result |
|---|---|
| Before any Nearby call has completed with an `ok` outcome | `deadline-exceeded`, HTTP 502, so the adapter falls back to Demo_Data. |
| After at least one Nearby call completed `ok` (including while the other Nearby call or reviews calls are in flight) | HTTP 200 with the radius-filtered, deduped Places from the completed Nearby calls. `review_dates` is `null` for every Place whose reviews call did not finish or never started. Reviews calls that finished before the deadline keep their dates. `partial` is `true`. | With the planned 12 calls under a cap of 20 this is a safety net that normal requests never reach; tests reach it by passing a small `maxCalls` (for example 5, which leaves the 3 highest-ranked Places with reviews and the other 7 with `review_dates: null`).

**`places.ts`** — the thin handler. Its first statement is `const startMs = Date.now()`, before the environment read and parameter validation, so the Overall_Deadline is measured from the start of request handling. It builds `deadline = { atMs: startMs + OVERALL_DEADLINE_MS, now: Date.now }`. It reads `TRIPADVISOR_API_KEY` and `TRIPADVISOR_REFERER` from `process.env`, parses and validates the query string (400, Requirement 2.2), responds 503 when `TRIPADVISOR_API_KEY` is missing or empty (Requirement 2.8; a missing `TRIPADVISOR_REFERER` is not an error), then calls `runPlacesRequest` with the real `fetch` and that `deadline`. It maps the returned status to the response:

| `runPlacesRequest` status | HTTP response |
|---|---|
| `ok` | 200 with the FeatureCollection; `X-Partial` is the returned `partial` |
| `rate-limited` (upstream 429) | 429 |
| `upstream-auth` (upstream 401 or 403) | 502 |
| `all-nearby-failed` | 502 |
| `deadline-exceeded` (deadline before any Nearby success) | 502 |

Every response carries `X-Upstream-Calls` (0 for the 400 and 503 cases) and `X-Partial`. `X-Partial` is `true` only on a 200 response whose `partial` is `true`; it is `false` on a complete 200 and on every non-200 response, because no Places are delivered with those. The handler has no React, no browser APIs, and no import from `apps/detours/src/` except the pure `bayesian.ts` (through `places-core.ts`).

**Latency note.** The ordering is 7 s Overall_Deadline < 8 s adapter timeout (Requirement 4.3) < the platform's synchronous function timeout. The function therefore answers (with a 200 partial response or a 502) before the adapter gives up and falls back to Demo_Data, instead of the browser abandoning a response that was about to arrive. Netlify's synchronous default of 10 s is unverified (Terra assumption 6); the deadline keeps the function's own work, including response assembly after the deadline, inside it with about 3 s of margin. The 8 s adapter timeout also covers network latency and any cold start, which is why the function's deadline is set 1 s below it. Since every call's abort delay is capped by the time remaining to the deadline, the worst case for a request is the deadline plus the time aborted calls take to settle, not 10 calls times 8 s.

### 4. Detours adapter (`apps/detours/src/adapters/detours-adapter.ts`)

```ts
export const DETOURS_ATTRIBUTION =
  'Tripadvisor; OpenStreetMap contributors; OpenFreeMap; OpenMapTiles';

export function createDetoursAdapter(model: ScoringModel<PlaceItem>): DataAdapter<PlaceProperties> {
  let lastRequestedArea: Extract<AreaQuery, { kind: 'radius' }> | null = null; // see Decisions table

  return {
    id: 'detours-places',
    label: 'Phoenix places',
    attribution: DETOURS_ATTRIBUTION,
    timeoutMs: 11_000, // LIVE_TIMEOUT_MS; was 8000 until Dec 3, 2026
    async fetch(area, opts) {
      lastRequestedArea = toRadiusArea(area); // captured before any await
      const { lat, lng, radiusMi } = toLatLngRadiusMi(lastRequestedArea);
      const res = await fetch(`/api/places?lat=${lat}&lng=${lng}&radiusMi=${radiusMi}`, opts);
      if (!res.ok) throw new PlacesRequestError(res.status);
      return enrichAndFilter(await res.json(), lastRequestedArea);
    },
    fallback: {
      id: 'places-demo',
      dataMode: 'demo',
      async load(opts) {
        const res = await fetch('/data/places.geojson', opts);
        const fc = await res.json();
        return enrichAndFilter(fc, lastRequestedArea ?? DEFAULT_AREA);
      },
    },
  };
}
```

`enrichAndFilter(fc, area)` is the shared pure step for both branches: (1) apply the shared radius filter (Skeleton's `filterByRadius`/`distanceBetween`, unit-converted when `area.unit === 'km'`) — this is RP-D1 applied identically to live and demo data (Requirement 7.1); (2) compute `categoryPriorMean` per category over the filtered batch and attach `bayesian_rating`/`recency_value` to each feature's properties (item 5), and attach the numeric `category_code` (0 for `food`, 1 for `attractions`) that the `points` layer colors by (item 9); `category_code` is derived from `category`, never read from Terra or OSM, and is overwritten if a source ever supplied one; (3) run `validateFeatureCollection` (already done again by the registry, but running it here first produces a clearer `AdapterValidationError` naming `"detours-places"` before the registry's own pass, per Requirement 4.5).

**`X-Partial` (Requirement 4.10).** A 200 response with `X-Partial: true` is still live data. The adapter does not read the `X-Partial` header for mode purposes: `fetch` resolves, the registry assigns Data_Mode `"live"`, and the Demo_Banner stays hidden. The incompleteness is already carried in the data, because every Place whose reviews are missing has `review_dates: null`, which `enrichAndFilter` attaches as `recency_value: null` and the scoring engine handles by excluding the recency factor for that Place. No adapter code branches on the header, and a test confirms that a partial 200 yields mode `live` and null recency.

`PlacesRequestError` and any thrown fallback error both reject up to the registry, which — per the existing, unchanged `createAdapterRegistry.load()` logic — retries with `fallback.load()` on any `fetch` failure, non-OK status (429/502/503 included, since those surface as thrown errors here), or the registry's own 8000 ms timeout (Requirement 4.3). No Detours code needs to branch on status codes beyond throwing — the registry's existing primary/secondary logic is reused exactly as-is.

### 5. Scoring model (`apps/detours/src/scoring-model.ts`, `apps/detours/src/bayesian.ts`)

```ts
// bayesian.ts: pure, no imports; shared with the Places_Function
export function bayesianRating(r: number, n: number, m: number, c: number): number;
export function categoryPriorMean(places: readonly { category: string; rating: number }[], category: string): number; // 3.5 when none

// scoring-model.ts (re-exports the two functions above)
export function recencyValue(reviewDates: readonly string[] | null, now: Date): number | null; // null when reviewDates is null (not fetched)

export const detoursScoringModel: ScoringModel<PlaceItem> = {
  id: 'detours',
  factors: [
    { id: 'quality', label: 'Quality', value: (p) => p.bayesianRating, direction: 'higher-is-better', normalize: 'minmax', defaultWeight: 0.40 },
    { id: 'recency', label: 'Recent activity', value: (p) => p.recencyValue, direction: 'higher-is-better', normalize: 'minmax', defaultWeight: 0.25 },
    { id: 'distance', label: 'Distance', value: (p) => p.distanceMi, direction: 'lower-is-better', normalize: 'minmax', defaultWeight: 0.10 },
    { id: 'food-interest', label: 'Food interest', value: (p) => (p.category === 'food' ? 1 : 0), direction: 'higher-is-better', normalize: 'minmax', defaultWeight: 0.125 },
    { id: 'attractions-interest', label: 'Attractions interest', value: (p) => (p.category === 'attractions' ? 1 : 0), direction: 'higher-is-better', normalize: 'minmax', defaultWeight: 0.125 },
  ],
};
```

`PlaceItem.bayesianRating`/`recencyValue` are read from the pre-computed `bayesian_rating`/`recency_value` feature properties (item 4) by `toPlaceItem`; `distanceMi` is computed directly in `toPlaceItem` with the Skeleton's `distanceBetween(PHOENIX_CENTER, lngLat, 'mi')` (no cross-item context needed, unlike quality/recency). `recencyValue` returns `null` when `review_dates` is `null` (live mode: the Place is outside the top 10 by Bayesian_Rating, its reviews call failed or was skipped, or no fetched review had a parseable date; Requirement 6.3), and returns 0 for an empty list (reviews fetched, none exist). In the adapter, `recency_value` is attached as `null` for the first case and `0` for the second, so the two are never conflated. The Skeleton's existing exclude-factor-on-null policy (`scoring/engine.ts`) handles the rest; `Why_Panel`'s `explain` text for a `null` recency contribution reads "No recent review data" via the factor's `explain` callback.

### 6. Scheduler and itinerary state (`apps/detours/src/scheduler/`)

**`schedule.ts`** (pure, no Skeleton import, not imported by the Skeleton — Requirement 12.8):

```ts
export const DAY_WINDOW = { startMin: 540, endMin: 1080 } as const; // 09:00-18:00
export const VISIT_DURATION_MIN: Record<Category, number> = { food: 60, attractions: 90 };
export const TRAVEL_SPEED_MPH = 25;

export interface ScheduleInput { category: Category; lngLat: LngLat }
export interface ScheduledStop { startMin: number; endMin: number; travelMinFromPrevious: number; conflict: boolean }

/** Pure function of the ordered stops; same input always yields the same output (Requirement 12.6). */
export function computeStopTimes(stops: readonly ScheduleInput[]): ScheduledStop[];
```

`computeStopTimes` assigns stop 0 `startMin = 540`; each later stop's `startMin` = previous `endMin` + `round(haversineMi(prev, cur) / 25 * 60)` (Skeleton `distanceBetween`); `endMin = startMin + VISIT_DURATION_MIN[category]`; `conflict = endMin > DAY_WINDOW.endMin`.

**`auto-plan.ts`** (pure): `buildAutoPlan(rankedPlaceIds, dayCount)` greedily assigns ranked ids to the day bucket with the earliest current projected end time whose window can still contain the next stop (estimated with `computeStopTimes` run incrementally per day), capped at 6 stops/day, leaving places with no room unassigned; within each day, `orderByNearestNeighbor(dayPlaceIds, allPlaces)` reorders by nearest-neighbor haversine from the first (highest-ranked) stop.

**`itinerary-state.ts`** — the Detours-specific wrapper around the Skeleton's `addItem`/`removeItem`/`moveItem`, which is what RP-D2 actually tests (the generic Skeleton operations already have their own id-preservation property — see "Correctness Properties" Property 2):

```ts
export function addStop(c: Collection<PlaceItem>, bucketId: string, place: PlaceItem): Result<Collection<PlaceItem>, CollectionError>;
export function removeStop(c: Collection<PlaceItem>, id: string): Result<Collection<PlaceItem>, CollectionError>;
export function moveStop(c: Collection<PlaceItem>, id: string, toBucketId: string, toIndex: number): Result<Collection<PlaceItem>, CollectionError>;
/** Removes every Stop whose place id is not in `inRadiusIds`; returns the new collection and the removed count (Requirement 7.3). */
export function pruneOutOfRadius(c: Collection<PlaceItem>, inRadiusIds: ReadonlySet<string>): { collection: Collection<PlaceItem>; removedCount: number };
/** Moves Stops from buckets beyond `days` to the end of the last visible bucket, preserving order (Requirement 9.2). */
export function collapseToDays(c: Collection<PlaceItem>, days: 1 | 2 | 3): Collection<PlaceItem>;
/** Per-day schedule, recomputed after every structural change (Requirement 11.5). */
export function scheduleDay(c: Collection<PlaceItem>, bucketId: string): ScheduledStop[];
```

`addStop`/`removeStop`/`moveStop` are thin pass-throughs to the Skeleton functions (no re-implementation of the id-preservation logic); `scheduleDay` is called by `ItineraryPanel` after every `addStop`/`removeStop`/`moveStop`/`collapseToDays` call to refresh the displayed times.

### 7. Panels

**`PlacePanel.tsx`** (`PanelProps<PlaceItem>`) — shows the selected Place's details. Heading: the bare `PlaceItem.name`. Directly under it, for both live and demo Places, one line with the Category_Label (`CATEGORY_LABEL[category]`: "Food" or "Attraction") as text (Requirement 8.9). Live: `rating_image_url` (`<img alt="Rated {rating} of 5">`), `web_url` link (`target="_blank" rel="noopener noreferrer"`), `num_reviews`, the dates of the recent reviews or "No recent review data" when `review_dates` is `null` (an empty list shows "No reviews yet"), both Tripadvisor_Attribution texts ("Powered by Tripadvisor" linking to `https://www.tripadvisor.com`, and "Data from Tripadvisor (Terra)"), and a "Limited reviews" badge when `num_reviews < 5`. The same two attribution texts are rendered in the side panel footer whenever Live_Data Places are displayed (Requirement 8.7), rendered by a small `LiveAttribution` panel registered last in `config.panels`. The Skeleton `SidePanel` renders `config.panels` in object order at the bottom of the side panel and has no footer slot, so this needs no Skeleton change. `LiveAttribution` renders nothing unless some Place in `items` has `demoData: false`. Demo: "Demo ratings"/"Demo review dates" labels, OSM_Attribution, no image/link.

**`ItineraryPanel.tsx`** (`PanelProps<PlaceItem>`) — owns `days` and the `Collection<PlaceItem>` state (Decisions table). Renders one `BucketList` per visible day (same dnd-kit shape as `ShortlistPanel.tsx`: `DndContext` with `PointerSensor` + `KeyboardSensor`/`sortableKeyboardCoordinates`, a live region `<div aria-live="polite">` updated on lift/move/drop with a message like "Moved {label} to Day 2, position 3"), an "Add to itinerary" action per ranked Place disabled and labeled "In itinerary" when already present, an inline Auto-plan confirm (local `confirmOpen` boolean, a `<div role="alertdialog">` with Confirm/Cancel buttons, a `useEffect` that moves focus into it when opened, an `onKeyDown` handler for `Escape` — never `window.confirm`), per-Stop estimated start/end/travel-minutes text and a "Runs past end of day" label when `conflict`, and an empty-state message when a day or the whole itinerary has no Stops. A `useEffect` on the incoming `items` prop calls `pruneOutOfRadius` and shows a "Removed N places outside the new radius" notice when the count drops (Requirement 7.3); a `useEffect` on the days control calls `collapseToDays`.

### 8. Export (`apps/detours/src/scheduler/export.ts`)

```ts
export function buildExportFile(
  c: Collection<PlaceItem>,
  days: 1 | 2 | 3,
  dataMode: DataMode,
  attributions: string[],
): string; // JSON string via the Skeleton's exportJson
```

Builds a per-bucket item shape before calling the Skeleton's `exportJson(collection, { attributions })` (which already guarantees bucket/item order and the attributions array — see Property 16 in `skeleton/src/collection/export.property.test.ts`, reused as-is): demo mode includes `{ id, name, category, startTime, endTime, travelMinFromPrevious, conflict, demo_data: true }` plus `OSM_Attribution` in `attributions`; live mode includes only `{ id: location_id, category, startTime, endTime, travelMinFromPrevious, conflict }` — no name/rating/review/coordinate/URL field is read from `PlaceItem` for the live branch, enforced by the function only ever destructuring that fixed field list, never spreading the item. `attributions` always includes every adapter's attribution string; live mode additionally includes both Tripadvisor_Attribution texts, "Powered by Tripadvisor" and "Data from Tripadvisor (Terra)" (Requirement 13.2). The export button in `ItineraryPanel` is disabled when the itinerary is empty and is labeled "Export JSON" (demo) or "Itinerary (Tripadvisor IDs and times)" (live), with the one-line note shown in live mode per Requirement 13.7.

### 9. App wiring (`apps/detours/src/config.ts`, `App.tsx`, `main.tsx`, `index.html`)

Mirrors `apps/sunblock/src/config.ts`: `defineApp<PlaceItem>({ id: 'detours', initialArea: { kind: 'radius', center: PHOENIX_CENTER, radius: 3, unit: 'mi' }, initialCenter: PHOENIX_CENTER, initialZoom: 12, adapters: [adapter], layers: [placesLayer], scoring: detoursScoringModel, getItemId: (p) => p.id, getItemLabel: placeLabel, toItem: toPlaceItem, collection: { bucketLabels: ['Day 1', 'Day 2', 'Day 3'] }, demoBannerText: 'Demo data: live Tripadvisor ratings unavailable.', controls: DetoursControls, panels: { place: PlacePanel, itinerary: ItineraryPanel, attribution: LiveAttribution } })`. `RadiusControl` (a small component, not a Skeleton change) renders the slider (5–60, step 5) and a days control (1/2/3) using native `<input type="range">`/radio group for keyboard support, calling `setArea({ kind: 'radius', center: PHOENIX_CENTER, radius, unit: 'mi' })` on change. `App.tsx` is `<AppShell config={config} />`.

**Places layer and Category cue (Requirements 8.1, 8.8, 8.9).** The layer definition is:

```ts
const placesLayer: LayerDef = {
  id: 'places',
  source: adapter.id,                 // 'detours-places'
  type: 'points',
  property: 'category_code',          // numeric: 0 = food, 1 = attractions (attached by enrichAndFilter)
  palette: CATEGORY_PALETTE,          // 'viridis', one shared constant with CategoryKey
  legend: { title: 'Places', classes: 2 },
  visibleByDefault: true,
};
```

With `classes: 2` and values in {0, 1}, the Skeleton's equal-interval split puts `food` in class 0 (`palette[0]`) and `attractions` in class 1 (`palette[1]`). The Skeleton draws no legend, so the Category names reach the user through three Detours-owned channels, all text:

1. `placeLabel(item)` returns `${item.name} · ${CATEGORY_LABEL[item.category]}`, with `CATEGORY_LABEL = { food: 'Food', attractions: 'Attraction' }` exported from `place-item.ts`. `PlaceItem.name` stays the bare name and is used for the Place_Panel heading and the demo export `name`. Because `getItemLabel` is the one label the Skeleton uses, the ranked list, map popups and labels, Itinerary rows, and the dnd-kit live-region announcements ("Moved {label} to Day 2, position 3") all name the Category.
2. `PlacePanel` shows the Category_Label as its own line (item 7).
3. `CategoryKey` (below) lists both colors with their Category_Label text.

**`CategoryKey.tsx`** renders `<ul aria-label="Marker colors">` with two `<li>` items, each a swatch `<span aria-hidden="true">` (decoration, `background-color` only) followed by the text "Food" or "Attraction" from `CATEGORY_LABEL`. The text is the cue, and the swatch carries no information a screen reader needs. `DetoursControls.tsx` is the component passed as `config.controls`: one wrapper that renders `RadiusControl` and then `CategoryKey`, so the key sits in the existing `controls` slot and needs no new Skeleton slot. It forwards `{ area, setArea }` to `RadiusControl`.

*Reading the active theme with the public API only.* The swatch colors must equal the marker colors in both themes. `skeleton/src/index.ts` re-exports `useShellStore`, `lightTokens`, `nightMapTokens`, and `mergeTokens` from `ui/index.ts`, and `AppShell` itself derives its tokens as `mergeTokens(theme === 'night' ? nightMapTokens : lightTokens, config.theme)` with `theme` from `useShellStore((s) => s.theme)`. `CategoryKey` repeats exactly that expression, using the same `theme` selector and the same override that `config.ts` passes to `defineApp` (a shared `THEME_OVERRIDE` constant, `undefined` unless Detours sets one), then reads `tokens.palettes[CATEGORY_PALETTE][0]` for Food and `[1]` for Attraction. The layer's `palette` and the key's lookup both use the one `CATEGORY_PALETTE` constant and `category_code` index (0 and 1), so they cannot drift apart. Both come from public exports, so no Skeleton change is needed. (The shell also writes the same colors as `--cl-palette-<name>-<i>` CSS custom properties on its root, which could drive the swatches from CSS. The design does not use them because that variable naming is not part of the typed public API.)

**Known limitations.**

1. *Single-category batches.* The Skeleton computes class breaks from the loaded data. When only one Category is present in the loaded batch (for example, one Nearby call failed in live mode, or the radius is small), the breaks degenerate and every point gets the first palette color. The text cues stay correct (labels, popups, rows, Place_Panel), but an Attraction marker in that case has `palette[0]`, which the key shows beside "Food". The requirements accept color as decoration, so this is accepted with no Skeleton change. It is a manual check in the polish pass: load a one-category batch and confirm the labels, not the colors, carry the Category.
2. *Palette contrast.* Marker colors are `viridis[0]` (`#440154`) and `viridis[1]` (`#3b528b`) in the light theme. They are distinguishable but close in lightness, and this is another reason the text cue is primary. The same manual polish pass checks both themes. `index.html` gets `<meta name="robots" content="noindex">`.

**Configuration and sources.** `.env.example` lists `TRIPADVISOR_API_KEY` (required) and `TRIPADVISOR_REFERER` (optional, sent as `Referer` only when non-empty), both with empty values and no `VITE_` prefix (Requirement 14.7). `data/SOURCES.md` gets a row for the Tripadvisor Terra API (`https://terra.tripadvisor.com/api`, used server-side through the Places_Function, only `location_id` retained, with the pinned reference URL and capture date) replacing any row that names the legacy Content API, plus the Overpass/OpenStreetMap row and the synthetic-rating row from Requirement 1.7. The task that touches these files edits them; this design does not.

## Data Models

```ts
// apps/detours/src/adapters/place-item.ts
export type Category = 'food' | 'attractions';

export interface PlaceProperties {
  location_id: string;           // osm_id string in demo mode, Tripadvisor location_id in live mode
  name: string;
  category: Category;
  rating: number;                // 1-5, one decimal
  num_reviews: number;
  review_dates: string[] | null; // [] = reviews fetched, none exist; null = unavailable (live only: not fetched, fetch failed, skipped, or aborted by the deadline, or no parseable date)
  demo_data: boolean;
  // live-only Tripadvisor display fields:
  web_url?: string;
  rating_image_url?: string;
  // adapter-computed (item 4), present after enrichAndFilter:
  bayesian_rating?: number;
  recency_value?: number | null;
  category_code?: 0 | 1;         // derived from `category` (food = 0, attractions = 1); the numeric property the points layer colors by. Not from Terra or OSM.
}

export interface PlaceItem {
  id: string;                    // String(feature.id)
  name: string;
  category: Category;
  lngLat: LngLat;
  rating: number;
  numReviews: number;
  reviewDates: string[] | null;
  distanceMi: number;
  bayesianRating: number;
  recencyValue: number | null;
  demoData: boolean;
  webUrl?: string;
  ratingImageUrl?: string;
}

export function toPlaceItem(feature: GeoJSON.Feature): PlaceItem;
export const CATEGORY_LABEL: Record<Category, string> = { food: 'Food', attractions: 'Attraction' };
export const CATEGORY_CODE: Record<Category, 0 | 1> = { food: 0, attractions: 1 };
export const CATEGORY_PALETTE: PaletteName = 'viridis'; // shared by the places layer and CategoryKey
/** `${p.name} · ${CATEGORY_LABEL[p.category]}`. `PlaceItem.name` stays the bare name. */
export function placeLabel(p: PlaceItem): string;
```

```ts
// apps/detours/src/scheduler/schedule.ts
export interface ScheduledStop {
  startMin: number; // minutes from midnight, >= 540
  endMin: number;
  travelMinFromPrevious: number;
  conflict: boolean; // endMin > 1080
}
```

```ts
// apps/detours/netlify/functions/places/places-core.ts
export interface RequestParams { lat: number; lng: number; radiusMi: number }
export type Place = NearbyPlace;         // a NearbyPlace after keepPlaces: in radius, deduped
export type PlacesStatus = 'ok' | 'rate-limited' | 'upstream-auth' | 'all-nearby-failed' | 'deadline-exceeded';
export interface PlacesResult {
  status: PlacesStatus;
  collection?: GeoJSON.FeatureCollection; // present only when status is 'ok'
  upstreamCalls: number;                  // -> X-Upstream-Calls
  partial: boolean;                       // -> X-Partial; true only for status 'ok' with the deadline reached or budget-skipped reviews
}
```

```ts
// apps/detours/netlify/functions/tripadvisor.ts
// The function declares its own two-literal Category so it imports nothing from src/ except bayesian.ts.
export type Category = 'food' | 'attractions';
export interface NearbyPlace {
  locationId: string;            // Terra `id`
  name: string;                  // primary name, else first name
  category: Category;            // set from which Nearby call returned it
  rating: number;                // traveler_ratings.overall.rating
  numReviews: number;            // traveler_ratings.overall.count, 0 when absent
  lngLat: LngLat;                // [coordinates.longitude, coordinates.latitude]
  webUrl?: string;               // urls.tripadvisor.main
  ratingImageUrl?: string;       // traveler_ratings.overall.icon_url
}
export type UpstreamOutcome = { kind: 'ok'; body: unknown } | { kind: 'http-error'; status: number };
```

## Error Handling

| Situation | Behavior |
|---|---|
| Build script: Overpass network error or non-OK status | Nonzero exit, print status, leave the existing Places_File unchanged (1.6). |
| Build script: element has no name or invalid coordinates | Dropped silently (not an error); counted only in the per-category totals (1.2). |
| Places_Function: missing/non-numeric/out-of-range `lat`/`lng`/`radiusMi` | 400 with a JSON error naming the invalid parameter; zero Upstream_Calls (2.2). |
| Places_Function: `TRIPADVISOR_API_KEY` unset or empty | 503 with a JSON error; zero Upstream_Calls (2.8). An unset or empty `TRIPADVISOR_REFERER` is not an error; the `Referer` header is simply omitted (2.6). |
| Places_Function: any Upstream_Call returns 429 | `shouldStop` fires, `runBudgeted` starts no further tasks, `runPlacesRequest` returns `rate-limited`, and the handler responds 429 (2.9). |
| Places_Function: any Upstream_Call returns 401 or 403 | Same short-circuit; `runPlacesRequest` returns `upstream-auth` and the handler responds 502, so the adapter falls back to Demo_Data (2.10). |
| Places_Function: one Nearby call fails or times out (non-429/401/403) | That category contributes nothing; the other category's results are used (2.13). |
| Places_Function: both Nearby calls fail (non-429/401/403, no deadline) | `all-nearby-failed`; handler responds 502 (2.13). |
| Places_Function: Overall_Deadline reached before any Nearby call succeeded | In-flight calls are aborted, nothing further starts, status `deadline-exceeded`; handler responds 502 and the adapter falls back to Demo_Data (3.9, 3.11). |
| Places_Function: Overall_Deadline reached after at least one Nearby call succeeded | HTTP 200 with the Places from the completed Nearby calls (radius-filtered, deduped); `review_dates: null` for every Place whose reviews call was aborted or never started; `X-Partial: true` (3.9, 3.10, 3.12). |
| Places_Function: a reviews call fails with an ordinary error (network error, or a non-OK status other than 429/401/403) | That Place is returned with `review_dates: null` and execution continues (2.14). `X-Partial` is not set by this alone (3.10). |
| Places_Function: reviews succeed with zero reviews, or with reviews but no parseable date | `review_dates` is `[]` for zero reviews and `null` when reviews exist but none has a parseable date (2.15). |
| Places_Function: budget exhausted before every reviews call starts | The lowest-ranked reviews tasks (a suffix of the queue) are never started and those Places get `review_dates: null`; `X-Partial: true` (3.2, 3.10). Unreachable at 12 planned calls under the cap of 20; exercised in tests with a small injected `maxCalls`. |
| Detours_Adapter: HTTP 200 with `X-Partial: true` | Treated as live data, Data_Mode `"live"`, no Demo_Banner; Places with `review_dates: null` get `recency_value: null` (4.10). The header is not read. |
| Detours_Adapter: `fetch` throws, non-OK, radius over 3 mi, or registry's 11000 ms timeout | Registry's existing primary/secondary logic calls `fallback.load()`; `dataMode: 'demo'` (4.3). |
| Detours_Adapter: both `fetch` and `fallback.load()` fail | Registry throws `AdapterFailureError`; `AppShell`'s existing error state with Retry (already-generic Skeleton behavior). |
| Detours_Adapter: a returned feature fails validation (bad geometry, missing property) | `AdapterValidationError` naming `"detours-places"` and the feature index (4.5), surfaced through the same error state. |
| ItineraryPanel: `addStop`/`removeStop`/`moveStop` return `{ ok: false }` | Collection state unchanged (Skeleton guarantee); an inline message is shown, matching `ShortlistPanel`'s existing pattern. |
| ItineraryPanel: radius shrinks under an existing Stop | `pruneOutOfRadius` removes it and the panel shows the removed count (7.3); no error. |
| ItineraryPanel: Auto-plan pressed with existing Stops | Inline confirm prompt; Cancel/Escape leaves the Itinerary unchanged; Confirm rebuilds it (10.4). |
| ItineraryPanel: export pressed with an empty Itinerary | Export action is disabled; this situation cannot be reached from the UI (13.6). |

## Testing Strategy

Pure logic (`build.mjs`'s category/RNG/feature functions, `places-core.ts`, `tripadvisor.ts`, `call-budget.ts`, `scoring-model.ts`, `schedule.ts`, `auto-plan.ts`, `itinerary-state.ts`, `export.ts`, `area/outline.ts`) is property-testable and framework-free. MapLibre rendering, dnd-kit keyboard interaction, and React layout are covered by example tests and static source checks, matching the precedent `skeleton-core` and `sunblock` already set (no new DOM-harness dependency; the repo has none today).

**Required** (fast-check, ≥100 iterations each — 200 for parity with `skeleton-core`/`sunblock`'s own convention; no network; mocked `fetch` with invented sample data only; tagged `// Feature: detours, Property N: <title>`, referencing this document):

- **RP-D1** — Radius filter correctness, shared by live and demo. Targets the Skeleton's `filterByRadius`/`distanceBetween` through `enrichAndFilter`, generated with `skeleton/src/testing/area.ts`'s `arbRadiusQuery`/`arbPointFeatures` (already includes antimeridian/polar edge coordinates — reused directly, no new generator needed).
- **RP-D2** — Itinerary operations preserve the Place-id multiset. Targets `addStop`/`removeStop`/`moveStop` (the thin Detours wrapper) plus `collapseToDays`, generated with a Detours-specific extension of the Skeleton's `arbCollectionOps` shape (same op kinds, three fixed day buckets, a `collapseToDays` op added to the oneof) — this additionally re-verifies, at the wrapper level, the guarantee the Skeleton's own `Property 15` already proves generically for `addItem`/`removeItem`/`moveItem`.
- **RP-D3** — Scheduled stops never overlap, each stop's duration matches its category, every start is ≥ 09:00, and `conflict` exactly matches `endMin > 1080`. Targets `computeStopTimes` directly, generated with 0–20 stops of random category/coordinates (including antimeridian/polar `LngLat`s via `arbLngLat`).
- **RP-D4** — The Bayesian average lies within `[min(m, r), max(m, r)]` and equals `m` when `n = 0`. Targets `bayesianRating` directly, generated with `r` in `[1, 5]`, `n >= 0`, `m` in `[1, 5]`, `C > 0`.
- **RP-D5** — The Places_Function never issues more than 20 Upstream_Calls (planned 12) and never more than 2 concurrently, including when the Overall_Deadline fires. Targets `runPlacesRequest` with a generated mock `fetchImpl`: full 20-item Nearby pages for both categories (invented names, ids, and coordinates, with random overlap between the two lists and random out-of-radius items), and a failure, 429, 401, or 403 injected at a random position in the call sequence. Each mock call has a generated latency on a mock clock (Vitest fake timers, `deadline.now = () => Date.now()`), so the 7 s deadline lands at a random position in the call sequence, including before, between, and after the two phases. The mock rejects when its `signal` aborts, and the in-flight counter is incremented when a call starts and decremented only when its promise settles, so the observed peak is the true concurrency. The test asserts the peak never exceeds 2, the total calls never exceed 20, no call starts at or after `deadline.atMs`, and, when nothing fails and the deadline is not reached, at most 12 calls are made.

**Optional automated tests, required behavior** (per the requirements document's framing; implemented only if the ~12-task budget allows):

- 6.9 — a property that shifting every review date later by the same amount never decreases `recencyValue`, and a Place with fetched, empty review dates has `recencyValue` 0.
- 13.5 — a property that parsing `buildExportFile`'s output and reading each bucket's Stop ids in order reproduces the Itinerary's day-by-day order (substantially the same claim the Skeleton's own `Property 16` already proves generically for `exportJson`).

**Manual, no automated test** (per the requirements document): 14.5 (WCAG 2.2 AA contrast), verified during the polish pass.

**Representative unit/example tests** (not elevated to new properties — see the prework analysis for the per-criterion reasoning):

- Build script: one worked `seededRandom(osmId)` determinism example (same `osm_id`, two calls, identical output); one example per stop-and-report path (Overpass non-OK, Overpass network error); one example confirming the exactly-one-`fetch`-call shape and `User-Agent` header; a property test on `mapCategory`/`toPlaceFeature`/the 100-per-category cap over generated element lists (this one *is* a property — see item 1 — included here because it isn't one of the five required properties, not because it's merely an example).
- Places_Function, parsing and filtering (example tests over invented Terra-shaped bodies, not required properties):
  - `parseNearbyResponse` reads Location fields from `item.location` for a wrapped item and directly from the item for a flat item, and gives the same `NearbyPlace` for both shapes.
  - It picks the `primary: true` name, falls back to the first name, and skips items missing `id`, name, coordinates (absent, non-finite, or out of range), or rating. A missing `count` becomes 0.
  - `keepPlaces` drops an item just outside `radiusMi` and keeps one just inside, dedupes an id present in both lists keeping the restaurants copy, and maps categories by source list.
  - `selectReviewCandidates` returns at most 10 Places, breaks equal ranks by `locationId` ascending, and uses 3.5 as the prior mean for a category with no kept Places.
  - `parseReviewDates` uses the first parseable field of `REVIEW_DATE_FIELDS` per review (including a review whose first field is present but unparseable and whose second is valid), returns `[]` for zero reviews, and returns `null` for reviews with no parseable date or a malformed body.
- Places_Function, request flow (example tests with a mocked `fetchImpl`):
  - The request makes exactly 2 Nearby calls whose URLs carry `unit=MI`, `sort=rating`, `size=20`, and the two category constants, followed by one reviews call per selected Place.
  - `X-API-Key` is sent on every call, and `Referer` is sent only when `TRIPADVISOR_REFERER` is set and non-empty (set, empty, and unset cases).
  - A 429 on a Nearby call and on a reviews call each produce 429 with no further calls; a 401 and a 403 each produce 502 with no further calls.
  - One failed Nearby call uses the other category; two failed Nearby calls produce 502; a failed or timed-out reviews call yields `review_dates: null` for that Place only.
  - A small injected `maxCalls` (for example 5) skips exactly the lowest-ranked reviews calls, never a Nearby call.
  - The per-call 8 s timeout (a deadline constant raised above 8 s in the test, so the timeout is what fires), the `X-Upstream-Calls` header, and the 400 (invalid params) and 503 (missing or empty key, missing referer alone is fine) responses.
  - **Deadline and `X-Partial` (mock clock, mocked `fetchImpl`):**
    - Deadline before the first Nearby success (both Nearby calls still pending at 7 s) gives 502, `deadline-exceeded`, no reviews calls, and `X-Partial: false`.
    - Deadline after one Nearby success (the other Nearby still pending) gives 200 with the completed category's Places (radius-filtered, deduped), `review_dates: null` on all of them, and `X-Partial: true`.
    - Deadline during Phase 2 gives 200 with `X-Partial: true`; reviews calls that finished keep their dates, in-flight ones are aborted, and the rest never start, all with `review_dates: null`.
    - Budget-skipped reviews (small `maxCalls`) give 200 with `X-Partial: true` and `null` on the skipped Places.
    - A complete run (all calls finish before the deadline, none skipped) gives `X-Partial: false`.
    - An ordinary reviews failure (a 500 or a network error on one reviews call) gives `review_dates: null` for that Place and `X-Partial: false`.
    - The handler captures the start time before parameter validation, so the deadline is `start + 7000 ms`: with a mock clock that has advanced during validation, the remaining time seen by the first call is `7000 - elapsed`.
  - **`runBudgeted` (generic, no Tripadvisor vocabulary):** an example per stop reason (`shouldStop`, `deadline`, budget exhaustion) checking `stoppedBy`, the `Failed`/`Skipped` causes, and that aborted tasks hold their slot until they settle.
- Places_Function, static and policy checks: `places.ts`, `places-core.ts`, and `tripadvisor.ts` import no React or browser APIs and nothing from `apps/detours/src/` except `bayesian.ts`; no `console.*` call logs place content; only `location_id` survives past the request; `tripadvisor-constants.ts` is the only module defining the two Nearby category values and the review date field list.
- Adapter: a mocked `/api/places` 200 response with `X-Partial: true` and some `review_dates: null` Places resolves to Data_Mode `live`, no Demo_Banner, and `recency_value: null` for those Places (Requirement 4.10); `runAdapterContract` conformance; the km→mi conversion example; one example per failure kind (`fetch` throws, each of 429/502/503, timeout) asserting fallback with `dataMode: 'demo'`; one example asserting a feature missing a required property throws `AdapterValidationError` naming `"detours-places"`; a static-source/one-example check that no Tripadvisor content is written to `localStorage`/`sessionStorage`/IndexedDB/cookies; a static scan confirming no `VITE_`-prefixed Tripadvisor key and no key literal in `apps/detours/src/`.
- Scoring: a config test asserting the five factors, their weights, and `normalize: 'minmax'`; one example that a Place with `review_dates: null` gets `recencyValue: null` and the Why_Panel's `explain` text "No recent review data", and that a Place with `review_dates: []` gets `recencyValue: 0`; one example for the `num_reviews < 5` "Limited reviews" badge at the boundary (4 vs. 5); one example reusing the Skeleton's existing `contributions-sum.property.test.ts` coverage by wiring `detoursScoringModel` through `WhyPanel` once.
- Scheduler/Auto-plan: one worked travel-minutes example (`round(haversineMi / 25 * 60)`); one example of the greedy earliest-end-time day assignment with an exact-capacity and an over-capacity ranked list; the 6-stops-per-day boundary (6 vs. 7 candidates); the "fewer Places than capacity" empty-day message; the nearest-neighbor ordering with distinguishable distances; an example confirming a weight change alone leaves the Itinerary's `Collection` unchanged until Auto-plan runs again.
- ItineraryPanel: dnd-kit pointer+keyboard sensor wiring (same shape as `ShortlistPanel.tsx`'s existing, unexercised-by-tests pattern — manual check, consistent with that precedent); live-region announcement text per action kind; "In itinerary" disabled-state example; a property test for `pruneOutOfRadius`'s exact-removed-count claim over generated itineraries and generated shrink radii (Requirement 7.3 — a real property, not one of the five required, included for its own input sensitivity); a property test for `collapseToDays`' order-preserving move (Requirement 9.2); empty-day/empty-itinerary message examples; a static check that no `ItineraryPanel` code path calls `window.confirm`.
- Export: one example per mode (demo field set + `OSM_Attribution`; live field set — asserting the exact key list and that no name/rating/review/coordinate/URL field is present — + both Tripadvisor_Attribution texts, "Powered by Tripadvisor" and "Data from Tripadvisor (Terra)" + the live label/note text); the export-disabled-when-empty example.
- App wiring: a config test mirroring Sunblock's (`defineApp` succeeds, `initialArea`/`initialCenter` are Phoenix_Center, no geocoding-related field exists); a static check that `index.html` contains the `noindex` meta tag; a static scan of `apps/detours/src` for `VITE_`-prefixed or literal Tripadvisor key strings; `.env.example` lists `TRIPADVISOR_API_KEY` (required) and `TRIPADVISOR_REFERER` (optional) with empty values; the `config.ts` places layer has `type: 'points'`, `property: 'category_code'`, `legend.classes: 2`, and `palette` equal to `CATEGORY_PALETTE`, and `getItemLabel` is `placeLabel`.
- Category cue (Requirements 6.7, 8.1, 8.8, 8.9; example tests only, no new required property): `placeLabel` returns "<name> · Food" and "<name> · Attraction" for a `food` and an `attractions` item while `PlaceItem.name` stays the bare name; `CategoryKey` renders the texts "Food" and "Attraction", each swatch element has `aria-hidden="true"`, and the swatch colors equal palette indices 0 and 1 of `CATEGORY_PALETTE` under both `lightTokens` and `nightMapTokens` (theme set through `useShellStore`); the adapter's `enrichAndFilter` attaches `category_code` 0 for `food` and 1 for `attractions` on both the live and the fallback path, overwriting any incoming value; `PlacePanel` shows the Category_Label for a live and a demo Place. The single-category color limitation and the marker-color contrast are manual checks in the polish pass (see "Known limitations" in Components and Interfaces item 9).
- Skeleton changes: one example that an `area` change aborts the in-flight load and the resolved ranking always corresponds to the last `area` set (two overlapping mocked-adapter loads, a slow one started then superseded); one example that `results`/ranking stay at their last-ready value while `status === 'loading'`; a property test for `areaOutline` — for generated radius queries (including tiny/huge radii and centers near the poles/antimeridian, reusing `arbRadiusQuery`), every polygon vertex is within a small tolerance of `radius` haversine distance from `center`, and `areaOutline` returns `null` for every non-`radius` `AreaQuery` kind; `skeleton/src/boundary.test.ts` (unchanged, reused as-is) continues to fail the build on any Detours vocabulary leaking into `skeleton/`.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Radius filter correctness, shared by live and demo (RP-D1)

For any center, radius in [5, 60] (in `mi` or `km`), and any generated set of Point features (including points exactly on the boundary and in the antimeridian/polar ranges), every feature kept by the Detours_Adapter's radius filter has a haversine distance from the center of at most the radius plus 1e-9, and every excluded feature has a distance greater than the radius minus 1e-9. The same filter function is applied whether the batch came from `fetch` or from `fallback.load()`, so the property holds identically for Live_Data and Demo_Data.

**Validates: Requirements 7.1, 7.4, 4.4**

### Property 2: Itinerary operations preserve the Place-id multiset (RP-D2)

For any generated sequence of add, remove, move (within a day and between days), and `collapseToDays` operations applied through the Detours itinerary wrapper (`addStop`/`removeStop`/`moveStop`/`collapseToDays`), the multiset of Place ids across all three day buckets always equals the multiset implied by the successful add and remove operations so far (no id lost, none duplicated), and no id appears in more than one bucket or more than once within a bucket.

**Validates: Requirements 11.7, 9.2**

### Property 3: Scheduled stops within a day never overlap (RP-D3)

For any generated day of 0 to 20 stops, in any order, with any in-range coordinates, `computeStopTimes` produces a schedule where `stop[i].startMin >= stop[i-1].endMin` for every `i > 0`, `stop[i].endMin - stop[i].startMin` equals that stop's `VISIT_DURATION_MIN[category]`, every `stop[i].startMin >= 540`, and `stop[i].conflict` equals `stop[i].endMin > 1080`.

**Validates: Requirements 12.7, 12.1, 12.2, 12.4, 12.5**

### Property 4: The Bayesian average lies between the prior mean and the raw mean (RP-D4)

For any rating `r` in [1, 5], review count `n >= 0`, prior mean `m` in [1, 5], and confidence constant `C > 0`, `bayesianRating(r, n, m, C)` lies within `[min(m, r), max(m, r)]` (within 1e-9), and equals `m` when `n = 0`.

**Validates: Requirements 6.8, 6.2**

### Property 5: The Places_Function never exceeds its call budget or concurrency cap (RP-D5)

For any generated request parameters and generated mock Terra responses — including full 20-item Nearby pages for both categories, failures, 429s, 401s, or 403s at random positions in the call sequence, and an Overall_Deadline reached at a random position on a mock clock — `runPlacesRequest` makes at most 20 Upstream_Calls in total (with a planned maximum of 12 when nothing fails), never has more than 2 calls in flight at once (a call counts as in flight until its promise settles, including calls aborted by the deadline), and starts no call at or after the deadline.

**Validates: Requirements 3.1, 3.3, 3.6, 3.9**

**Reflection on redundancy:** Requirement 2.1's "returns Live_Data within radius" is not a separate property from Property 1 (the same shared filter function; Property 1's generator already covers live-shaped feature batches). Requirement 12.6 ("the scheduler is a pure function") is not a separate property from Property 3 — Property 3's own test harness calls `computeStopTimes` as a plain function with fixed arguments, which is only a meaningful test if the function is in fact pure, so purity is a tested precondition rather than an independent claim. Requirement 6.1/6.2's "quality uses the Bayesian_Rating with C=20 and the category prior mean" is wiring (checked by example) layered on top of Property 4's formula-bounds claim, not a second formula property. Requirement 13.1/13.2's export ordering and attribution pass-through are not re-proven here because the Skeleton's own `Property 16` (`skeleton/src/collection/export.property.test.ts`) already proves `exportJson` preserves bucket/item order and the supplied attributions array for any item shape, and Detours' `buildExportFile` adds only a fixed field-selection step on top, covered by example per mode.

## Requirements Coverage

| Requirement | Covered by |
|---|---|
| 1. Demo data build script | `data/pipelines/detours/build.mjs`: `mapCategory`, `toPlaceFeature`, `seededRandom`, `buildPlacesFile`, `main()` |
| 2. Live places function | `netlify/functions/places/places.ts`, `places-core.ts` (`validateParams`, `keepPlaces`, `selectReviewCandidates`, `assembleResponse`, `runPlacesRequest`), `tripadvisor.ts` (`parseNearbyResponse`, `parseReviewDates`, `buildUpstreamHeaders`), `tripadvisor-constants.ts` |
| 3.1-3.8 Call budget, concurrency, timeouts | `call-budget.ts` (`createCallBudget`, `runBudgeted`); RP-D5 |
| 3.9 Overall_Deadline (7 s) | `places.ts` (captures start time, builds `deadline`), `tripadvisor-constants.ts` (`OVERALL_DEADLINE_MS`), `call-budget.ts` (`Deadline`, per-call abort at `min(timeoutMs, remaining)`, `stoppedBy: 'deadline'`), `places-core.ts` (`runPlacesRequest` steps 4, 6, 7); RP-D5 |
| 3.5, 3.10 `X-Upstream-Calls`, `X-Partial` | `places-core.ts` (`partial` computed from deadline reached or budget-skipped reviews), `places.ts` (headers on every response) |
| 3.11, 3.12 Deadline outcomes | `runPlacesRequest` status `deadline-exceeded` (502) and the partial 200 path; "Deadline outcomes" table; deadline example tests |
| 4. Detours adapter with fallback | `adapters/detours-adapter.ts` (`createDetoursAdapter`, `enrichAndFilter`), reused Skeleton `createAdapterRegistry` primary/secondary logic |
| 4.10 Partial live response | `detours-adapter.ts` does not read `X-Partial`; mode stays `live`, no banner; null `review_dates` flow to `recency_value: null` |
| 5. Radius control and radius circle | Skeleton `ui/store.ts` (`area`, `setArea`), `config/types.ts` (`controls`), `ui/AppShell.tsx` (reload/abort, keep-previous-results fix, outline effect), `area/outline.ts` (`areaOutline`); Detours `RadiusControl` in `config.ts` |
| 6. Scoring model and Bayesian rating | `scoring-model.ts` (`bayesianRating`, `categoryPriorMean`, `recencyValue`, `detoursScoringModel`); RP-D4; 6.9 optional property |
| 7. Radius filtering | `detours-adapter.ts` `enrichAndFilter`; RP-D1 |
| 6.7 `getItemLabel` | `place-item.ts` (`placeLabel`, `CATEGORY_LABEL`); `PlaceItem.name` stays the bare name |
| 8. Ranked list, markers, why-panel | Skeleton `RankedList`/`WhyPanel`/points layer, reused as-is; `PlacePanel.tsx` |
| 8.1 Category not by color alone | `placeLabel` (text in ranked list, popups, Itinerary rows, dnd announcements); `category_code` attached in `enrichAndFilter` and used as the places layer `property` in `config.ts` |
| 8.8 Category_Key | `panels/CategoryKey.tsx`, rendered by `panels/DetoursControls.tsx` in the `controls` slot; swatch colors from the public token exports and `useShellStore` theme |
| 8.9 Category_Label in Place_Panel | `PlacePanel.tsx` (Category_Label line, live and demo) |
| 9. Days and interest controls | `RadiusControl`'s days control; `itinerary-state.ts` `collapseToDays` |
| 10. Auto-plan | `scheduler/auto-plan.ts` (`buildAutoPlan`, `orderByNearestNeighbor`); `ItineraryPanel.tsx`'s inline confirm |
| 11. Editing with drag and drop | `ItineraryPanel.tsx`, `ItineraryRow.tsx` (dnd-kit), `itinerary-state.ts` (`addStop`/`removeStop`/`moveStop`); RP-D2 |
| 12. Estimated times and conflicts | `scheduler/schedule.ts` (`computeStopTimes`); RP-D3 |
| 13. Itinerary export | `scheduler/export.ts` (`buildExportFile`), Skeleton `exportJson` reused as-is |
| 14. App wiring, states, accessibility | `config.ts`, `App.tsx`, `main.tsx`, `index.html`; Skeleton `AppShell`'s existing loading/error/empty states, reused as-is |

## Skeleton Changes Summary

Exactly the two generic changes the requirements document authorizes (Introduction, Requirement 5.5), both additive and carrying no Detours/place/Tripadvisor vocabulary:

1. **Runtime area**: `skeleton/src/config/types.ts` (`AppConfig.controls`), `skeleton/src/ui/store.ts` (`ShellState.area`/`setArea`), `skeleton/src/ui/AppShell.tsx` (area-initialization effect, area-keyed reload-with-abort effect replacing the `config.initialArea`-keyed one, and the `lastResults`-ref fix so `results` hold their last-ready value while `status === 'loading'`, needed to satisfy Requirement 5.3 within this same change), `skeleton/src/ui/SidePanel.tsx` (`area`/`setArea` props, rendering `config.controls`).
2. **Area outline**: `skeleton/src/area/outline.ts` (new, `areaOutline`), `skeleton/src/area/index.ts` (export), `skeleton/src/ui/AppShell.tsx` (the `cl-area-outline` source/layer effect), `skeleton/package.json` (`@turf/circle` dependency, same Turf.js family as the existing `@turf/distance`).

There is no third Skeleton change. The Skeleton `points` layer stays color-only and the shell stays without a legend UI; the Category cue (`category_code`, `placeLabel`, `CategoryKey`, and the Place_Panel line) is Detours-only code built on the existing public exports (`useShellStore`, `lightTokens`, `nightMapTokens`, `mergeTokens`, `PaletteName`).

Each change comes with Skeleton tests (`skeleton/src/area/outline.property.test.ts`, extended `skeleton/src/ui/store.test.ts`, a new area-reload/outline test alongside the existing `AppShell`-adjacent tests). `skeleton/src/boundary.test.ts` already scans every Skeleton source file for banned words and import paths and will fail the build if either change introduces Detours vocabulary. The final report lists both changes and includes the output of `git diff --stat -- skeleton/` run after implementation, expected to show only the files above plus their test files.
