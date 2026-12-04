# ADR-010: Re-target Detours live data to Tripadvisor Terra

**Date:** 2026-12-01   **Status:** accepted. Supersedes the API details in ADR-009 (the provider choice and fallback design still stand).

## Context
ADR-009 designed the Detours live function against the Tripadvisor **Content API** (`api.content.tripadvisor.com/api/v1`: Nearby Search, Location Details, Location Reviews, 5,000 free calls/month). While reviewing the Detours design on Dec 1, we found that Tripadvisor **retired the Content API on August 31, 2026**. Its keys no longer work, and its documentation now says to migrate to **Terra**. New signups receive Terra keys only.

## What changed with Terra
| | Content API (retired) | Terra (Discover tier) |
|---|---|---|
| Base URL | `api.content.tripadvisor.com/api/v1` | `terra.tripadvisor.com/api` |
| Auth | `key` query parameter | `X-API-Key` header |
| Nearby search | ≤ 10 results, no coordinates guaranteed | `GET /locations/nearby` by radius (`lat`, `lon`, `radius` ≤ 5 mi, `unit`) or bounding box (`sw_lat`…`ne_lon`, ≤ 50 km²), plus `category`, `sort`, `size` ≤ 20; items include coordinates, rating, review count, rating image, and listing URL. Found live Dec 3: the radius search ignores `sort=rating` (nearest first); boxes sort by rating |
| Details call needed? | Yes, for coordinates and rating | No |
| Reviews | ≤ 5 most recent | `GET /locations/{id}/reviews?size=5` |
| Free usage | 5,000 calls/month | **1,000 billable entities once per account** (never resets) |
| Billing unit | Per call | **Per location returned** (search: 1 per location; reviews: 1 per location per call), from $0.015/entity |
| Limits | 50 QPS | 10 QPS, 10,000 calls/day; **daily call cap configurable in the Terra Dashboard**; search/nearby endpoints **1 per second, burst 5**, account-wide |

## Decision
- *(Original plan, Dec 1; the Nearby part is superseded by the amendment below.)* Re-target the Places_Function to Terra: **2 Nearby calls** (restaurants, attractions; `sort=rating`, `size=20`, radius = Radius_Mi), haversine filter on returned coordinates, dedupe by id, then **reviews for the top 10** Places by Bayesian rating.
- **Budget:** 12 planned calls (still 12 after the amendment: 4 Nearby + 8 reviews); hard cap **20** per request; concurrency **≤ 2**; 8 s per call; **7 s overall deadline**, returning partial results with `X-Partial: true`.
- `X-API-Key` always; `Referer` only when `TRIPADVISOR_REFERER` is set. 401/403 → 502 and 429 → 429, both of which make the adapter fall back to demo data.
- **Cost control:** daily call cap of about 60 in the Terra Dashboard (≈5 plan requests/day). Past the cap, Terra returns 429 and Detours shows demo data. Worst case is roughly under $4/day; expected judging cost is a few dollars.
- The automatic OSM demo fallback (ADR-009) is unchanged, so judges always get a working app.

## Consequences
- Simpler function: 12 calls instead of 69, and no ring-point ordering approximation.
- *(Original plan.)* Live mode would show at most the top 20 rated places per category within the radius. After the amendment, live mode shows up to 18 per category within 3 mi.
- **Open checks at STOP 3:** category values `RESTAURANT` / `ATTRACTION` and the review date field (`publish_ts`) were confirmed live on Dec 3. Terra's caching policy allows only Location IDs to be stored. Still open: a full read of Terra's display terms (attribution, non-Tripadvisor maps).
- **Discovered Dec 3:** Terra's Nearby search rejects any radius over 5 mi (HTTP 400, found in the first live test), so live results can never reach past 5 mi from the center. After the rate-limit finding below, live coverage is 3 mi: the radius slider runs 3–10 mi and opens at 3, and above 3 mi the app uses demo data without calling the function, with a banner saying Tripadvisor data needs a radius of 3 miles or fewer.
- **Discovered Dec 3 (2):** the radius search ignores `sort=rating` and returns the nearest places first; all 20 restaurants came back within 0.06 mi of the center. See the amendment below.
- Write-up angle: the provider retired its API mid-hackathon. Spec-first review caught it **before** implementation, and re-targeting cost one design revision instead of a rewrite.

## Amendment (Dec 3): bounding-box grid
- **Why:** with nearest-first results, live mode showed a handful of places stacked at the Phoenix center. Paging doesn't help (Terra stops at 60 results per point, still nearest first), and `min_rating` narrows the list without spreading it. A bounding-box search does sort by rating, but each box must be at most 50 km² (live 400).
- **First try, replaced the same day:** a 2 × 3 grid over the full 5 mi circle, `size=3`, 12 Nearby calls. On the deployed site it got `429 Upstream rate limit reached`. Terra's [rate limits](https://docs.terra.tripadvisor.com/docs/rate-limits.md) give search and nearby endpoints their own account-wide limit of **1 request per second with a burst of 5**, on every package. Twelve calls in about 3 s pass the burst; the function then dropped the whole plan. Covering 5 mi needs at least 10 Nearby calls (5 boxes per category), which at 1 per second takes longer than the 7 s deadline and leaves nothing for a second visitor.
- **Decision:** cover a **3 mi** circle with a **2 × 1 grid** (about 47.5 km² per box) and run one box search per box and category with **`size=9`**: **4 Nearby calls**, inside the burst of 5, and 18 places per category. Reviews go to the **top 8** places, for **12 planned calls** (cap 20). Categories alternate, so a cut leaves both partly covered. The client opens at 3 mi (zoom 12) and uses demo data above 3 mi.
- **429 handling:** a Terra 429 after some Nearby results no longer discards them. The function keeps what arrived, still runs reviews (not in the search limit), and answers `200` with `X-Partial: true`. A 429 before any result still answers 429; 401/403 still answers 502.
- **Cost:** Terra bills per place returned (reviews: one per call), so a plan is about 36 + 8 = **44 billed entities**, down from about 50 with the original 2 × `size=20` + 10 reviews. Caching results isn't an option: Terra's caching policy allows only Location IDs.
- **Trade-offs:** live coverage shrank from 5 mi to 3 mi. Each box returns its top 9 by raw rating, which favors 5.0-rated places with few reviews; the Bayesian rating ranks those lower. The search limit is per account, so two plans started within about 4 s of each other can still get a partial result. The adapter waits up to 11 s for the function, covering a cold start plus the 7 s deadline.

## Kiro's role
Kiro flagged the possible sunset during design review. The retirement and Terra details were confirmed with Claude, and Kiro re-targeted the requirements and design.
