# Requirements Document

## Introduction

Detours (`apps/detours`) is the second app built on `@cartolage/skeleton`. A traveler opens the app on Phoenix, sets a search radius (3–10 mi; live Tripadvisor data at 3 mi or less, demo data above), chooses 1-3 days and interest weights (food, attractions), and gets ranked places with a "why this pick" breakdown, an auto-built itinerary, drag-and-drop editing within and between days, conflict flags, and a JSON export.

`.kiro/steering/sprint-scope.md` overrides every other steering document and `docs/kickoff/PROJECT_CONTEXT.md` wherever they differ. Foursquare, Yelp, Google anything, geocoding or typed destinations, hotels, Tripadvisor photos, `.ics` export, shareable URLs, scenario mode, user accounts, and a third app are out of scope. The Terra data plan in this spec supersedes the legacy Content API plan in `sprint-scope.md` and ADR-009 (the legacy Content API was retired on 2026-08-31), and the Tripadvisor attribution and license obligations in those documents still apply.

This spec covers:

- the demo-data build script `data/pipelines/detours/build.mjs` (run only by a human);
- the Netlify Function `apps/detours/netlify/functions/places/places.ts` (with its helper modules in the same folder) and `apps/detours/netlify.toml`;
- the Detours data adapter (live with automatic fallback to demo data);
- the radius control and radius circle;
- the Detours scoring model and its why-panel content;
- the itinerary scheduler, itinerary panel, drag and drop, conflict flags, and JSON export;
- `defineApp()` wiring for `apps/detours`, the `noindex` meta tag, and the empty, loading, and error states.

### Data plan (from ADR-009 and sprint-scope)

- **Live mode:** the browser calls `GET /api/places?lat&lng&radiusMi`. The Netlify Function calls the Tripadvisor Terra API (`https://terra.tripadvisor.com/api`) server-side with the header `X-API-Key: <TRIPADVISOR_API_KEY>` and, only when `TRIPADVISOR_REFERER` is set and non-empty, the header `Referer: <TRIPADVISOR_REFERER>` (the key may be domain-restricted). Only `location_id` may be cached; no other Tripadvisor content is written to disk, fixtures, tests, logs, or browser storage.
- **Live search plan (amended Dec 3, 2026):** Terra's radius search ignores `sort=rating` and returns the nearest places first, so the function searches bounding boxes instead. It splits the square around the search circle (radius capped at 3 mi) into 2 × 1 boxes, each under Terra's 50 km² box limit, and runs one Nearby call per box and category (`GET /locations/nearby` with `sw_lat`, `sw_lon`, `ne_lat`, `ne_lon`, `sort=rating,desc`, `size=9`): 4 Nearby calls, 18 places per category. Four calls fit Terra's account-wide search limit (1 per second, burst of 5); a 12-call 5 mi grid got 429 on the deployed site. Live coverage is therefore 3 mi; the client uses demo data above that. Terra returns coordinates, rating, rating count, bubble image URL, and listing URL in the Nearby response, so no per-place details call is needed. The function drops results outside the requested radius by haversine on the returned coordinates, dedupes by Terra `id`, and requests Terra reviews (`GET /locations/{id}/reviews?size=5`) for the top 8 kept Places by Bayesian_Rating. The planned total is 4 + 8 = 12 calls, under the hard cap of 20, with at most 2 calls in flight. The whole request is bounded by a 7-second Overall_Deadline, and a response that is incomplete because of the deadline or the call cap carries the header `X-Partial: true`. The Nearby category values are named constants verified by the human at the live STOP point (Requirement 2, criterion 3).
- **Demo mode:** when the function errors, returns 429, times out, or has no key, or when the radius is over 3 mi (then without calling the function), the adapter loads `apps/detours/public/data/places.geojson` (OpenStreetMap places with seeded synthetic ratings, `demo_data: true`). The banner reads "Demo data: live Tripadvisor ratings unavailable." (over 3 mi: "Tripadvisor data is only available with radius of 3 miles or fewer. A value over 3 miles utilizes demo data"; before the first load finishes: "Loading data…").
- Tests use invented mock responses only. No agent or test calls the live Tripadvisor or Overpass endpoints; the human runs the build script and tests live mode.

### Skeleton gaps found while reading `skeleton/src`

Detours is built from `defineApp()`, `AppShell`, `getItemLabel`, `createCollection`/`addItem`/`removeItem`/`moveItem`/`exportJson`, the scoring engine, the adapter registry (`fetch` plus `FallbackSource`), and a `points` layer. Two things cannot be done with the current public API, so this spec permits exactly these two generic Skeleton changes (no Detours, place, or Tripadvisor names), each exported through `skeleton/src/index.ts`, covered by Skeleton tests, and listed in the final implementation report with the output of `git diff --stat -- skeleton/`:

1. **Runtime area (Requirement 5):** `AppShell` loads adapters once with the fixed `config.initialArea`. A generic shell-store field `area` (an `AreaQuery`, initialised from `config.initialArea`) with a `setArea` action, an `AppShell` that reloads every adapter when `area` changes (aborting the previous load), and an optional `AppConfig.controls` slot (a component receiving `{ area, setArea }`) rendered in the side panel.
2. **Area outline (Requirement 5):** `AppShell` draws the outline of the current `area` on the map when `area.kind` is `radius`, using Turf geodesic circle geometry, and updates it when `area` changes.

The Skeleton `points` layer is color-only, and this spec deliberately adds no Skeleton change for it (the Skeleton has no legend UI and its legend labels are numeric ranges, so the non-color Category cue is provided by text in Requirement 8); the two Skeleton changes above remain the only ones. Any further Skeleton change needs a design justification and an entry in the final report.

### Required property tests

Five property-based tests (fast-check, invented data, no network) are required tasks.

| Required property | Requirement |
|---|---|
| RP-D1 Every place suggested for a radius is within that radius (haversine, with the unit applied) | Requirement 7 |
| RP-D2 Any sequence of add, remove, move, and reorder operations on the itinerary never loses or duplicates a place | Requirement 11 |
| RP-D3 Scheduled stops within a day never overlap in time | Requirement 12 |
| RP-D4 The Bayesian average lies between the prior mean and the raw mean | Requirement 6 |
| RP-D5 For any Terra responses (including full 20-item Nearby pages, 429, 401, and 403 failures at random positions, and an Overall_Deadline hit at a random position on a mock clock), the function never makes more than 20 upstream calls and never more than 2 at once | Requirement 3 |

RP-D1 to RP-D5 are required. The behaviors in criteria 6.9 and 13.5 are required, but their automated tests are optional tasks. Criterion 14.5 (WCAG 2.2 AA contrast) is a manual check during the polish pass, with no automated test.

## Glossary

- **Detours**: The app in `apps/detours`.
- **Phoenix_Center**: The fixed map center `[-112.0740, 33.4484]` as `LngLat` (`[lng, lat]`).
- **Radius_Mi**: The search radius in miles, an integer in [3, 10], default 3 (amended Dec 3, 2026, from [5, 60] default 25). Live data is requested only when Radius_Mi is 3 or less; the Places_Function accepts 1–60 and caps its search at 3.
- **Place**: One food or attraction point of interest, represented as one GeoJSON Point feature with an integer `Feature.id` and the properties in Requirement 1.3 (Demo_Data) and Requirement 2.7 (Live_Data).
- **Category**: Exactly one of `food` or `attractions`. Tripadvisor `restaurants` maps to `food`.
- **Category_Label**: The text "Food" for Category `food` and "Attraction" for Category `attractions`; used in `getItemLabel`, the Category_Key, and the Place_Panel.
- **Category_Key**: The Detours-owned side-panel component described in criterion 8.8 that lists each Category marker color with its Category_Label. It is not a Skeleton legend.
- **Demo_Data**: The Places in `places.geojson`, with `demo_data: true` and synthetic ratings and review dates.
- **Live_Data**: Places returned by the Places_Function from the Tripadvisor Terra API, with `demo_data: false`.
- **Build_Script**: The Node script `data/pipelines/detours/build.mjs`, run by a human operator.
- **Places_File**: `apps/detours/public/data/places.geojson`, written by the Build_Script.
- **Places_Function**: The Netlify Function `apps/detours/netlify/functions/places/places.ts`, served at `/api/places`.
- **Terra_API**: The Tripadvisor Terra API at base URL `https://terra.tripadvisor.com/api`, authenticated with the header `X-API-Key`. Pinned third-party reference: `https://github.com/chrischall/tripadvisor-mcp/blob/main/docs/TRIPADVISOR-API.md` (captured 2026-07-05). Tripadvisor's own documentation: `https://docs.terra.tripadvisor.com/docs/overview`.
- **Upstream_Call**: One HTTP request from the Places_Function to the Terra_API, whether it succeeds or fails.
- **Call_Budget**: The hard cap of 20 Upstream_Calls per Places_Function request. The planned maximum is 12 Upstream_Calls (4 Nearby box calls + up to 8 Reviews calls).
- **Overall_Deadline**: The 7-second limit, from the start of request handling, on the whole Places_Function request; the per-call limit of 8 seconds in 3.4 still applies but each Upstream_Call is also bounded by the remaining time to the Overall_Deadline.
- **Nearby_Category_Constants**: The two named constants `NEARBY_CATEGORY_RESTAURANTS` and `NEARBY_CATEGORY_ATTRACTIONS`, defined in one module of the Places_Function, with the initial values `RESTAURANT` and `ATTRACTION`. The pinned reference documents these uppercase values for search but does not confirm them for Nearby, so the human verifies them at the live STOP point.
- **Review_Date_Fields**: The named constant ordered list `publish_ts`, `published_date`, `publishedDate`, `published_at`, `created_at`, defined in one module of the Places_Function. Terra sends `publish_ts` (confirmed in a live reviews response, Dec 3, 2026); the others are fallbacks. `travel_date` is not used because it is the month of the trip, not the publish date. The Places_Function uses the first field of this list that is present and parseable as a date.
- **Detours_Adapter**: The `DataAdapter` in `apps/detours/src/adapters/` whose `fetch` calls the Places_Function and whose `fallback` is a `FallbackSource` over the Places_File with `dataMode` `"demo"`.
- **Data_Mode**: `"live"` when the Places came from the Places_Function, otherwise `"demo"`.
- **Demo_Banner**: The Skeleton data-mode banner showing "Demo data: live Tripadvisor ratings unavailable."
- **Bayesian_Rating**: `(C × m + n × r) / (C + n)` where `r` is the Place's raw rating (1-5), `n` is its `num_reviews`, `m` is the prior mean (the mean raw rating of the loaded Places in the same Category, or 3.5 when there are none), and `C` is the confidence constant 20.
- **Recency_Value**: The sum over a Place's review dates of `0.5 ^ (ageDays / 180)`, where `ageDays` is the whole days from the review date to today (never negative). A Place whose reviews fetch succeeded with zero reviews has an empty review-date list and Recency_Value 0. A Place whose reviews were not fetched, whose reviews fetch failed, or whose fetched reviews had no parseable date has `review_dates` `null` and no Recency_Value (`null`).
- **Detours_Scoring_Model**: The `ScoringModel<PlaceItem>` with the five factors in Requirement 6.
- **PlaceItem**: The app's typed item built from a Place feature by `toItem`, including `id` (string), `name`, `category`, `lngLat`, `rating`, `numReviews`, `reviewDates`, `distanceMi`, `demoData`, and the Tripadvisor display fields.
- **Why_Panel**: The Skeleton `WhyPanel` that shows per-factor contributions for the selected Place.
- **Itinerary**: A Skeleton `Collection<PlaceItem>` whose buckets are `Day 1`, `Day 2`, and `Day 3`; only the first N buckets are shown for N chosen days (N in 1-3).
- **Stop**: A Place in an Itinerary bucket, with an order and a computed start and end time.
- **Day_Window**: The daily schedule window from 09:00 (start) to 18:00 (end), local time, as minutes from midnight (540 to 1080).
- **Visit_Duration**: The estimated minutes at a Stop: 60 for `food`, 90 for `attractions`.
- **Travel_Speed**: The assumed 25 mi/h used to estimate travel between consecutive Stops with haversine distance.
- **Auto_Plan**: The scheduler action that fills the chosen days from the ranked Places.
- **Conflict**: A Stop whose end time is later than the Day_Window end (flag `past-end-of-day`).
- **Itinerary_Panel**: The Detours panel, registered through an `AppConfig` panel slot, that shows the days, Stops, times, and Conflicts.
- **Radius_Control**: The Detours control (rendered in the `controls` slot, Requirement 5) containing the radius slider.
- **Place_Panel**: The Detours panel, registered through an `AppConfig` panel slot, that shows the selected Place's Tripadvisor or demo details.
- **Tripadvisor_Attribution**: The text "Powered by Tripadvisor" with a link to `https://www.tripadvisor.com` and the text "Data from Tripadvisor (Terra)", plus per-listing bubble rating image (`rating_image_url`) and link (`web_url`).
- **OSM_Attribution**: "© OpenStreetMap contributors" for Demo_Data (the Skeleton map also shows OpenFreeMap and OpenMapTiles attribution).
- **Export_File**: The JSON string produced by the Itinerary export.

## Requirements

### Requirement 1: Demo data build script

**User Story:** As a judge with no keys, I want a pre-built set of Phoenix places, so that Detours works when live Tripadvisor data is unavailable.

#### Acceptance Criteria

1. WHEN the human operator runs the Build_Script, THE Build_Script SHALL send exactly one HTTP request to `https://overpass-api.de/api/interpreter` with a descriptive `User-Agent` header, requesting named nodes within 60 mi of Phoenix_Center (converted to meters) tagged `amenity=restaurant`, `amenity=cafe`, `tourism=museum`, `tourism=gallery`, `tourism=attraction`, `tourism=viewpoint`, or `leisure=park`.
2. THE Build_Script SHALL map `restaurant` and `cafe` to Category `food` and the remaining tags to Category `attractions`, keep at most 100 Places per Category, and drop any element without a `name` or without valid `[lng, lat]` coordinates (lng in [-180, 180], lat in [-90, 90]).
3. THE Build_Script SHALL write each Place as a GeoJSON Point feature with a unique positive integer `Feature.id` (sequential from 1) and the properties `name`, `category`, `rating` (number in [1, 5], one decimal), `num_reviews` (integer ≥ 0), `review_dates` (0-5 ISO dates, each within the 2 years before the run date), `osm_id`, and `demo_data: true`.
4. THE Build_Script SHALL derive `rating`, `num_reviews`, and `review_dates` from a seeded deterministic pseudo-random generator keyed by `osm_id`, so that two runs over the same Overpass response produce identical ratings, counts, and dates.
5. THE Build_Script SHALL write the result to `apps/detours/public/data/places.geojson` and SHALL print the number of Places per Category.
6. IF the Overpass request fails or returns a non-OK status, THEN THE Build_Script SHALL exit with a non-zero code, print the status, and leave any existing Places_File unchanged.
7. THE repository SHALL record Overpass/OpenStreetMap (ODbL), Tripadvisor Terra API, and the synthetic-rating method as rows in `data/SOURCES.md`, including license, retrieval date, and transformations.
8. THE Places_File SHALL contain only synthetic ratings and review dates; no Tripadvisor content SHALL appear in it.

### Requirement 2: Live places function

**User Story:** As a traveler, I want real Tripadvisor ratings and recent reviews, so that the ranking reflects what is good right now.

#### Acceptance Criteria

1. WHEN a GET request to `/api/places` carries numeric `lat`, `lng`, and `radiusMi` with lat in [-90, 90], lng in [-180, 180], and radiusMi in [1, 60] (amended Dec 3, 2026, from [5, 60], since the app now sends 3), THE Places_Function SHALL respond with a GeoJSON FeatureCollection of Live_Data Places whose Terra-returned coordinates are within `radiusMi` miles (haversine) of `[lng, lat]`.
2. IF `lat`, `lng`, or `radiusMi` is missing, non-numeric, or out of range, THEN THE Places_Function SHALL respond with HTTP 400 and a JSON error naming the invalid parameter, without making any Upstream_Call.
3. THE Places_Function SHALL send exactly 4 Nearby calls per request, `GET https://terra.tripadvisor.com/api/locations/nearby?sw_lat=<s>&sw_lon=<w>&ne_lat=<n>&ne_lon=<e>&category=<c>&sort=rating,desc&size=9`, one per box of a 2 × 1 grid over the square around the search circle (radius capped at 3 mi; every box under 50 km²) and per category, alternating `category` equal to `NEARBY_CATEGORY_RESTAURANTS` and `NEARBY_CATEGORY_ATTRACTIONS` (the Nearby_Category_Constants, defined in one module with the initial values `RESTAURANT` and `ATTRACTION`, whose exact values the human verifies at the live STOP point), and SHALL send no other search, ring-point, or details calls.
4. WHEN a Nearby response `{ data: [...], pagination }` is received, THE Places_Function SHALL read each item's Location fields from `item.location` or, when `item.location` is absent, directly from the item; use `id`, the `names` entry with `primary: true` (else the first `names` entry), `coordinates.latitude`, `coordinates.longitude`, `traveler_ratings.overall.rating`, `traveler_ratings.overall.count`, `traveler_ratings.overall.icon_url`, and `urls.tripadvisor.main`; skip every item missing `id`, name, coordinates, or rating; drop every item whose coordinates are farther than Radius_Mi from the request center by haversine; dedupe by `id`, keeping the first occurrence in the order restaurants then attractions; and map `restaurants` results to Category `food` and `attractions` results to Category `attractions`.
5. THE Places_Function SHALL request reviews (`GET https://terra.tripadvisor.com/api/locations/{id}/reviews?size=5`) for the 8 kept Places with the highest Bayesian_Rating (ties broken by `id` ascending; fewer requests when fewer than 8 Places are kept) and SHALL use at most 5 reviews per Place.
6. THE Places_Function SHALL send the header `X-API-Key: <TRIPADVISOR_API_KEY>` on every Upstream_Call, SHALL send the header `Referer: <TRIPADVISOR_REFERER>` on every Upstream_Call only when `TRIPADVISOR_REFERER` is set and non-empty, and SHALL read both values only from the server environment.
7. THE Places_Function SHALL return, per Place, the properties `location_id` (the Terra `id` as a string), `name`, `category`, `rating`, `num_reviews` (from `traveler_ratings.overall.count`), `review_dates` (a list of ISO dates, or `null` when recency is not available), `web_url` (from `urls.tripadvisor.main`), `rating_image_url` (from `icon_url`), and `demo_data: false`, with an integer `Feature.id` assigned per response.
8. IF `TRIPADVISOR_API_KEY` is not set or is empty, THEN THE Places_Function SHALL respond with HTTP 503 and a JSON error, without making any Upstream_Call.
9. IF any Upstream_Call returns HTTP 429, THEN THE Places_Function SHALL stop issuing further calls of that phase. IF no Nearby call has succeeded, it SHALL respond with HTTP 429; otherwise it SHALL keep the Places gathered so far (still requesting reviews after a Nearby 429, with `review_dates` `null` for reviews not received) and respond with HTTP 200 and `X-Partial: true` (amended Dec 3, 2026: Terra's search limit of 1 call per second with a burst of 5 can 429 a plan midway).
10. IF any Upstream_Call returns HTTP 401 or 403, THEN THE Places_Function SHALL stop issuing further Upstream_Calls and respond with HTTP 502, so that the Detours_Adapter falls back to Demo_Data.
11. THE `apps/detours/netlify.toml` SHALL map `/api/*` to `/.netlify/functions/:splat` and declare the functions directory `netlify/functions`.
12. THE Places_Function SHALL contain no React, no browser APIs, and no imports from `apps/detours/src/` UI modules.
13. IF a Nearby call fails with an error other than HTTP 429, 401, or 403 or times out, THEN THE Places_Function SHALL skip that call's result and use the results of the other Nearby calls, and IF every Nearby call fails, THEN THE Places_Function SHALL respond with HTTP 502.
14. IF a reviews call fails with an error other than HTTP 429, 401, or 403 or times out, THEN THE Places_Function SHALL return the Place with `review_dates` `null`.
15. WHEN a reviews response is received, THE Places_Function SHALL parse each review's date from the first field of the Review_Date_Fields that is present and parseable as a date, SHALL give a review with no parseable field no date, SHALL set `review_dates` to the list of parsed dates (an empty list when the fetch succeeded with zero reviews), and SHALL set `review_dates` to `null` when the fetch succeeded with at least one review and no review has a parseable date.

### Requirement 3: Call budget, concurrency, and timeouts

**User Story:** As the project owner, I want hard limits on upstream usage, so that the free tier and daily budget survive judging.

#### Acceptance Criteria

1. THE Places_Function SHALL plan at most 12 Upstream_Calls per request (4 Nearby box calls plus up to 8 reviews calls), SHALL count every Upstream_Call, and SHALL NOT issue more than 20 Upstream_Calls (the Call_Budget) per request.
2. WHEN the Call_Budget would be exceeded by a planned call, THE Places_Function SHALL skip the remaining reviews calls, starting with the lowest-ranked Place by Bayesian_Rating, and respond with the Places gathered so far, each Place whose reviews call was skipped having `review_dates` `null`.
3. THE Places_Function SHALL run at most 2 Upstream_Calls concurrently.
4. THE Places_Function SHALL abort any Upstream_Call that has not completed within 8 seconds or by the Overall_Deadline, whichever comes first, and treat it as failed.
5. THE Places_Function SHALL return the response headers `X-Upstream-Calls`, holding the number of Upstream_Calls made, and `X-Partial`, set as specified in criteria 3.9 and 3.10.
6. **Required property RP-D5:** FOR ALL generated request parameters and generated mock Terra responses (including 20-item Nearby pages for both categories, failures and 429, 401, and 403 responses at random positions, and an Overall_Deadline hit at a random position on a mock clock), THE Places_Function SHALL make at most 20 Upstream_Calls (the planned maximum being 12) and at most 2 concurrently.
7. THE Places_Function SHALL NOT write any Tripadvisor content (names, ratings, reviews, coordinates, URLs) to disk, logs, or any cache that outlives the request; only `location_id` values MAY be retained.
8. THE tests for the Places_Function SHALL use mocked `fetch` responses containing invented sample data and SHALL NOT call the live Tripadvisor API.
9. THE Places_Function SHALL enforce an overall deadline of 7 seconds measured from the start of request handling (the Overall_Deadline). WHEN the Overall_Deadline is reached, THE Places_Function SHALL stop starting new Upstream_Calls, abort in-flight Upstream_Calls, respond with the Places gathered so far, set `review_dates` to `null` for every Place whose reviews call did not finish (including calls that were never started or were aborted), and set the response header `X-Partial: true`.
10. THE Places_Function SHALL set the response header `X-Partial: true` WHEN the Overall_Deadline was reached, WHEN the Call_Budget caused reviews calls to be skipped (criterion 3.2), or WHEN a 429 ended the plan after some Nearby results (criterion 2.9), so that partial responses are flagged consistently, and SHALL set `X-Partial: false` WHEN the response is complete (the Overall_Deadline was not reached and no call was skipped by the Call_Budget).
11. IF the Overall_Deadline is reached before at least one Nearby call has completed successfully, THEN THE Places_Function SHALL respond with HTTP 502, so that the Detours_Adapter falls back to Demo_Data.
12. IF the Overall_Deadline is reached after at least one Nearby call has completed successfully, THEN THE Places_Function SHALL respond with HTTP 200 and the Places from the completed Nearby calls, radius-filtered and deduped as in criterion 2.4, with `review_dates` `null` for every Place whose reviews are missing.

### Requirement 4: Detours adapter with automatic fallback

**User Story:** As a judge, I want the app to keep working when live data is unavailable, so that I can always try it without setup.

#### Acceptance Criteria

1. THE Detours_Adapter SHALL implement the Skeleton `DataAdapter` contract with `fetch(area)` calling `/api/places` with `lat`, `lng`, and `radiusMi` taken from the `radius` AreaQuery (converting km to miles when `unit` is `'km'`).
2. WHEN `fetch` resolves, THE Detours_Adapter SHALL return Places whose Data_Mode is `"live"`.
3. IF `fetch` fails, returns a non-OK status (including 429, 502, and 503), or exceeds the adapter timeout of 11000 ms (raised from 8000 ms on Dec 3, 2026: a cold start plus the 7 s Overall_Deadline could pass 8 s), THEN THE Detours_Adapter SHALL load the Places_File through its `FallbackSource` with `dataMode: "demo"`.
4. WHEN the Data_Mode is `"demo"`, THE Detours_Adapter SHALL return only the Demo_Data Places within the requested radius of Phoenix_Center.
5. THE Detours_Adapter SHALL validate that every returned feature is a Point with `[lng, lat]` in range and the required properties, and SHALL surface a typed error naming the adapter otherwise.
6. WHEN the Data_Mode is `"demo"` and Radius_Mi is 3 or less, THE Demo_Banner SHALL display "Demo data: live Tripadvisor ratings unavailable." (over 3 mi it shows the radius text in criterion 5.1 instead, through the fallback's `dataLabel`)
7. THE Detours_Adapter SHALL declare the attribution "Tripadvisor; OpenStreetMap contributors; OpenFreeMap; OpenMapTiles".
8. THE Detours_Adapter SHALL NOT store Tripadvisor content in `localStorage`, `sessionStorage`, IndexedDB, or cookies.
9. THE Detours code SHALL NOT read any environment variable whose name begins with `VITE_` for a Tripadvisor key, and no Tripadvisor key SHALL appear in client code.
10. WHEN the Places_Function responds with HTTP 200 and the header `X-Partial: true`, THE Detours_Adapter SHALL treat the response as live data (Data_Mode `"live"`), SHALL give every Place with `review_dates` `null` a Recency_Value of `null`, and THE Demo_Banner SHALL NOT be displayed.

### Requirement 5: Radius control and radius circle

**User Story:** As a traveler, I want to change how far out I will travel and see that distance on the map, so that I only see places I am willing to reach.

#### Acceptance Criteria

1. THE Radius_Control SHALL provide a slider for Radius_Mi with minimum 3, maximum 10, step 1, default 3, and a visible numeric label "N mi" (amended Dec 3, 2026, from 5–60 step 5 default 25: live data covers at most 3 mi). WHEN Radius_Mi is over 3, THE Detours_Adapter SHALL load demo data without calling the Places_Function, and the banner SHALL read "Tripadvisor data is only available with radius of 3 miles or fewer. A value over 3 miles utilizes demo data".
2. WHEN the user changes the Radius_Control value, THE Detours app SHALL call the shell's `setArea` with `{ kind: 'radius', center: Phoenix_Center, radius, unit: 'mi' }` and THE Skeleton shell SHALL reload every adapter for the new area, aborting any in-flight load.
3. WHILE the shell is reloading after a radius change, THE Skeleton shell SHALL show the loading state and keep the previous ranking visible until the new Places arrive.
4. THE Skeleton shell SHALL draw the outline of the current `radius` area as a geodesic circle on the map and SHALL redraw it when the area changes.
5. THE Skeleton SHALL expose the runtime area as generic shell state (`area`, `setArea`, initialised from `config.initialArea`) and an optional generic `AppConfig.controls` slot, with no Detours-specific names.
6. THE Radius_Control SHALL be operable by keyboard (arrow keys change the value by one step) and SHALL expose an accessible label and the current value to assistive technology.
7. IF the radius reload fails with both live and fallback sources, THEN THE Skeleton shell SHALL show its error state with a Retry button and keep the previous radius value visible.

### Requirement 6: Scoring model and Bayesian rating

**User Story:** As a traveler, I want picks ranked by quality, recent reviews, nearness, and my interests, so that the top of the list is worth my time.

#### Acceptance Criteria

1. THE Detours_Scoring_Model SHALL define exactly five factors, each with a non-negative default weight and `normalize: 'minmax'`:
   - `quality`: the Bayesian_Rating, higher is better, default weight 0.40;
   - `recency`: the Recency_Value, higher is better, default weight 0.25;
   - `distance`: the haversine distance in miles from Phoenix_Center, lower is better, default weight 0.10;
   - `food-interest`: 1 if the Place's Category is `food`, otherwise 0, higher is better, default weight 0.125;
   - `attractions-interest`: 1 if the Place's Category is `attractions`, otherwise 0, higher is better, default weight 0.125.
2. THE `quality` factor SHALL compute the Bayesian_Rating with `C = 20` and the Category prior mean `m` defined in the Glossary.
3. WHEN a Place has no Recency_Value (`review_dates` is `null` because reviews were not fetched, the reviews fetch failed, or no fetched review had a parseable date), THE `recency` factor SHALL return `null` so that the Skeleton engine excludes the factor for that Place, and THE Why_Panel SHALL show "No recent review data" for it.
4. WHEN the Place has `num_reviews` below 5, THE Place_Panel SHALL show a "Limited reviews" badge.
5. THE Detours app SHALL show weight sliders for all five factors through the Skeleton shell, re-rank on every change, and provide the Skeleton "reset to defaults" control.
6. THE distance values SHALL carry the unit in their name (`distanceMi`) and SHALL be computed with haversine, never with Euclidean distance on degrees.
7. THE Detours app SHALL provide a `getItemLabel` that returns the Place name followed by " · " and the Category_Label as defined in criterion 8.1, while the Place name alone remains `PlaceItem.name`, used for headings and for the demo export `name` field.
8. **Required property RP-D4:** FOR ALL ratings `r` in [1, 5], review counts `n ≥ 0`, prior means `m` in [1, 5], and `C > 0`, THE Bayesian_Rating SHALL lie between `min(m, r)` and `max(m, r)` inclusive (within 1e-9), and SHALL equal `m` when `n = 0`.
9. FOR ALL Places whose review dates are shifted later by the same amount, THE Recency_Value SHALL NOT decrease, and a Place with an empty review-date list (reviews fetch succeeded with zero reviews) SHALL have Recency_Value 0. (Behavior is required; the automated test for this criterion is optional.)

### Requirement 7: Radius filtering

**User Story:** As a traveler, I want every suggestion to be within my chosen radius, so that nothing is suggested that I cannot reach.

#### Acceptance Criteria

1. THE Detours_Adapter SHALL return only Places whose haversine distance from Phoenix_Center is at most the requested radius in the requested unit, applying the filter to both Live_Data and Demo_Data.
2. THE ranked list, the map markers, and the Auto_Plan SHALL include only Places within the current Radius_Mi.
3. WHEN the radius decreases, THE Itinerary SHALL remove every Stop whose Place is outside the new radius and SHALL show a notice naming the number of removed Stops.
4. **Required property RP-D1:** FOR ALL generated centers, radii in [5, 60] mi, units in `{mi, km}`, and generated Place sets (including Places exactly on the boundary and Places in the antimeridian and polar ranges, which must not crash), every Place returned by the adapter's radius filter SHALL have a haversine distance from the center at most the radius (+1e-9 tolerance) and every excluded Place SHALL have a distance greater than the radius (−1e-9 tolerance).

### Requirement 8: Ranked list, markers, and why-panel

**User Story:** As a traveler, I want to see why a place was picked, so that I can trust and adjust the ranking.

#### Acceptance Criteria

1. THE Detours app SHALL show the Places as a `points` layer on the map, colored by Category through the Skeleton's color-only `points` layer (no Skeleton change), and SHALL NOT rely on color alone to convey Category: THE `getItemLabel` SHALL return "<name> · Food" for Category `food` and "<name> · Attraction" for Category `attractions` (the Category_Label), so that the ranked list, map popups and labels, Itinerary rows, and screen-reader announcements name the Category (criteria 8.8 and 8.9 provide the Category_Key and the Place_Panel label).
2. WHEN the user selects a Place on the map or in the ranked list, THE Skeleton Why_Panel SHALL show, for each of the five factors, the raw value, normalized value, weight, and points, and the points SHALL sum to the Place's score within 0.01.
3. THE ranked list SHALL be operable by keyboard and SHALL provide every action available on the map (select a Place and add it to the Itinerary).
4. WHEN a selected Place is Live_Data, THE Place_Panel SHALL show its `rating_image_url` bubble image with alt text giving the rating, a link to its `web_url` that opens in a new tab with `rel="noopener noreferrer"`, its `num_reviews`, the dates of its recent reviews (or "No recent review data" when `review_dates` is `null`), and both Tripadvisor_Attribution texts ("Powered by Tripadvisor" and "Data from Tripadvisor (Terra)").
5. WHEN a selected Place is Demo_Data, THE Place_Panel SHALL label its rating "Demo ratings" and its review dates "Demo review dates", SHALL show the OSM_Attribution, and SHALL NOT show a bubble image or a Tripadvisor link.
6. THE Detours page SHALL include `<meta name="robots" content="noindex">` in `apps/detours/index.html`.
7. WHILE Live_Data Places are displayed, THE Detours app SHALL show both Tripadvisor_Attribution texts ("Powered by Tripadvisor" and "Data from Tripadvisor (Terra)") in the side panel footer.
8. THE Detours app SHALL render the Category_Key in the side panel, listing each marker color with its Category_Label text ("Food" and "Attraction") and using the same colors as the map points in both the light and "night map" themes.
9. THE Place_Panel SHALL show the selected Place's Category_Label for both Live_Data and Demo_Data.

### Requirement 9: Days and interest controls

**User Story:** As a traveler, I want to choose how many days I have, so that the plan fits my trip.

#### Acceptance Criteria

1. THE Detours app SHALL provide a days control with the values 1, 2, and 3 (default 2), operable by keyboard.
2. WHEN the user lowers the number of days, THE Itinerary SHALL move every Stop from the removed days to the end of the last remaining day, preserving their order, and SHALL flag any resulting Conflict.
3. WHEN the user raises the number of days, THE Itinerary SHALL show the new empty day without changing existing Stops.
4. THE Itinerary SHALL use the Skeleton collection buckets `Day 1`, `Day 2`, and `Day 3` configured through `collection.bucketLabels`.

### Requirement 10: Auto-plan

**User Story:** As a traveler, I want a plan built for me from the top picks, so that I start with a sensible itinerary.

#### Acceptance Criteria

1. WHEN the user presses "Auto-plan", THE Itinerary_Panel SHALL fill the chosen days by taking Places in rank order, assigning each to the day with the earliest current end time whose Day_Window can still contain it, and SHALL keep the Places with no room unassigned.
2. THE Auto_Plan SHALL order the Stops within each day by nearest-neighbor from the highest-ranked Stop of that day, using haversine distance.
3. THE Auto_Plan SHALL include at most 6 Stops per day.
4. WHEN the user presses "Auto-plan" while Stops exist, THE Itinerary_Panel SHALL show an inline confirm prompt rendered inside the Itinerary_Panel (with Confirm and Cancel buttons, keyboard focus moved to the prompt, and Escape cancelling), SHALL NOT use `window.confirm` or any browser-native dialog, and WHEN the user confirms SHALL rebuild the Itinerary from the current ranking.
5. THE Auto_Plan SHALL use only Places within the current Radius_Mi.
6. IF fewer Places are available than the Auto_Plan could place, THEN THE Itinerary_Panel SHALL show the remaining days as empty with the message "No more places in this radius".
7. WHEN the user changes a weight, THE Itinerary SHALL NOT change until the user presses "Auto-plan" again.

### Requirement 11: Editing the itinerary with drag and drop

**User Story:** As a traveler, I want to rearrange my plan by dragging stops, so that the schedule fits how I want to travel.

#### Acceptance Criteria

1. THE Itinerary_Panel SHALL allow the user to add a ranked Place to a chosen day, remove a Stop, and move a Stop within its day or to another day, using the Skeleton collection operations `addItem`, `removeItem`, and `moveItem`.
2. THE Itinerary_Panel SHALL implement drag and drop with dnd-kit, including the pointer sensor and the keyboard sensor, so that every move is also possible by keyboard alone (focus a Stop, press Space to lift, arrow keys to move within and between days, Space to drop, Escape to cancel).
3. WHEN the user lifts, moves, or drops a Stop with the keyboard, THE Itinerary_Panel SHALL announce the action to assistive technology through a live region (for example "Moved Stop N to Day 2, position 3").
4. WHEN a Place is already in the Itinerary, THE Itinerary_Panel SHALL disable its add action and mark it "In itinerary".
5. WHEN a Stop is moved, THE Itinerary_Panel SHALL recompute the times of every Stop in the affected days immediately.
6. IF a move targets an unknown day or an out-of-range index, THEN THE Itinerary_Panel SHALL leave the Itinerary unchanged.
7. **Required property RP-D2:** FOR ALL generated Itineraries and generated sequences of add, remove, move (within a day and between days), and reorder operations, the multiset of Place ids across all days SHALL equal the multiset implied by the successful add and remove operations (no Place lost, none duplicated), and no id SHALL appear in more than one position.
8. THE Itinerary_Panel SHALL show an empty state ("No stops yet. Add places or press Auto-plan.") for an empty day and for an empty Itinerary.

### Requirement 12: Estimated times and conflicts

**User Story:** As a traveler, I want estimated times and warnings, so that I can see whether a day is realistic.

#### Acceptance Criteria

1. THE scheduler SHALL assign the first Stop of each day the start time 09:00 and each later Stop a start time equal to the previous Stop's end time plus the travel minutes from the previous Stop, computed as `round(haversineMi / 25 × 60)`.
2. THE scheduler SHALL set each Stop's end time to its start time plus its Visit_Duration (60 min for `food`, 90 min for `attractions`).
3. THE Itinerary_Panel SHALL show each Stop's start and end time, and the travel minutes from the previous Stop, labeled as estimates.
4. IF a Stop's end time is later than 18:00, THEN THE Itinerary_Panel SHALL flag that Stop and its day with a text label "Runs past end of day" (not color alone) and SHALL keep the Stop in the Itinerary.
5. WHEN a day has no Conflict, THE Itinerary_Panel SHALL show no Conflict label for that day.
6. THE scheduler SHALL be a pure function of the ordered Stops and SHALL produce the same times for the same input.
7. **Required property RP-D3:** FOR ALL generated days (any order, any number of Stops from 0 to 20, any coordinates in range), the scheduled Stops of a day SHALL satisfy `stop[i].start ≥ stop[i-1].end` for every `i > 0`, `stop[i].end − stop[i].start` SHALL equal its Visit_Duration, and every start time SHALL be at least 09:00.
8. THE Detours scheduler SHALL live in `apps/detours/src/scheduler/` and SHALL NOT be imported by the Skeleton.

### Requirement 13: Itinerary export

**User Story:** As a traveler, I want to export my plan, so that I can take it with me.

#### Acceptance Criteria

1. WHEN the user activates the export action (labeled "Export JSON" in demo mode and as specified in criterion 7 in live mode), THE Itinerary_Panel SHALL download the Export_File built with the Skeleton `exportJson`, containing one bucket per shown day with the Stops in order, each with `id`, `category`, `startTime`, `endTime`, `travelMinFromPrevious`, and `conflict`.
2. THE Export_File SHALL include the attribution strings of every adapter in use, and, for Live_Data, both Tripadvisor_Attribution texts ("Powered by Tripadvisor" and "Data from Tripadvisor (Terra)").
3. WHEN the Data_Mode is `"demo"`, THE Export_File SHALL include each Stop's `name`, mark each Stop `"demo_data": true`, and include the OSM_Attribution.
4. WHEN the Data_Mode is `"live"`, THE Export_File SHALL include for each Stop only its `location_id`, `category`, and schedule fields, and SHALL NOT include Tripadvisor names, ratings, reviews, coordinates, or URLs.
5. FOR ALL Itineraries, parsing the Export_File and reading each bucket's Stop ids in order SHALL reproduce the Itinerary's day-by-day order (round-trip). (Behavior is required; the automated test for this criterion is optional.)
6. IF the Itinerary has no Stops, THEN THE Itinerary_Panel SHALL disable the export action and show the empty state.
7. WHILE the Data_Mode is `"live"`, THE Itinerary_Panel SHALL label the export action "Itinerary (Tripadvisor IDs and times)" and SHALL show in the export panel the one-line note "Tripadvisor terms allow storing only location IDs."

### Requirement 14: App wiring, states, and accessibility

**User Story:** As a judge, I want a complete, usable app with no login or setup, so that I can evaluate it quickly.

#### Acceptance Criteria

1. THE `apps/detours/src/config.ts` SHALL call `defineApp()` with the Detours_Adapter, a `points` layer, the Detours_Scoring_Model, `getItemId`, `getItemLabel`, `toItem`, `collection.bucketLabels` of `["Day 1", "Day 2", "Day 3"]`, the `demoBannerText` "Demo data: live Tripadvisor ratings unavailable.", the Radius_Control in the `controls` slot, and the Place_Panel and Itinerary_Panel in `panels`, and `apps/detours/src/main.tsx` SHALL render the Skeleton `AppShell` with it.
2. THE initial AreaQuery SHALL be `{ kind: 'radius', center: Phoenix_Center, radius: 3, unit: 'mi' }` (initial zoom 12) and THE initial map center SHALL be Phoenix_Center; Detours SHALL NOT provide geocoding or destination search.
3. WHILE Places are loading, THE Detours app SHALL show a loading state; IF both live and fallback loading fail, THEN THE Detours app SHALL show an error state with a Retry button; IF no Places are within the radius, THEN THE Detours app SHALL show an empty state.
4. THE Detours app SHALL be operable by keyboard for every control (radius, days, weights, ranked list, add, remove, move, Auto-plan, export), with visible focus indicators.
5. THE Detours app SHALL display all text and controls with WCAG 2.2 AA contrast under both the light and "night map" themes (verified manually during the polish pass; no automated test required).
6. THE Detours app SHALL import only from `@cartolage/skeleton` (never deep skeleton paths), SHALL NOT import from `apps/sunblock`, and `skeleton/` SHALL contain no Detours, place, itinerary, or Tripadvisor names.
7. THE `.env.example` SHALL list `TRIPADVISOR_API_KEY` (required) and `TRIPADVISOR_REFERER` (optional) with empty values, and no key SHALL carry a `VITE_` prefix.
8. WHEN the implementation tasks finish, THE final report SHALL state what was built, how to run it (`pnpm dev:detours`, and `pnpm dlx netlify-cli dev --cwd apps/detours` for live mode), every Skeleton change with the output of `git diff --stat -- skeleton/`, and anything incomplete.
9. THE `pnpm typecheck` and `pnpm test` commands SHALL pass with all five Required properties implemented as real tasks.
