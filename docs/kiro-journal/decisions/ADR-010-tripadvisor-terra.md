# ADR-010: Re-target Detours live data to Tripadvisor Terra

**Date:** 2026-12-01   **Status:** accepted. Supersedes the API details in ADR-009 (the provider choice and fallback design still stand).

## Context
ADR-009 designed the Detours live function against the Tripadvisor **Content API** (`api.content.tripadvisor.com/api/v1`: Nearby Search, Location Details, Location Reviews, 5,000 free calls/month). While reviewing the Detours design on Dec 1, we found that Tripadvisor **retired the Content API on August 31, 2026**. Its keys no longer work, and its documentation now says to migrate to **Terra**. New signups receive Terra keys only.

## What changed with Terra
| | Content API (retired) | Terra (Discover tier) |
|---|---|---|
| Base URL | `api.content.tripadvisor.com/api/v1` | `terra.tripadvisor.com/api` |
| Auth | `key` query parameter | `X-API-Key` header |
| Nearby search | ≤ 10 results, no coordinates guaranteed | `GET /locations/nearby` with `lat`, `lon`, `radius`, `unit`, `category`, `sort=rating`, `size`; items include coordinates, rating, review count, rating image, and listing URL |
| Details call needed? | Yes, for coordinates and rating | No |
| Reviews | ≤ 5 most recent | `GET /locations/{id}/reviews?size=5` |
| Free usage | 5,000 calls/month | **1,000 billable entities once per account** (never resets) |
| Billing unit | Per call | **Per location returned** (search: 1 per location; reviews: 1 per location per call), from $0.015/entity |
| Limits | 50 QPS | 10 QPS, 10,000 calls/day; **daily call cap configurable in the Terra Dashboard** |

## Decision
- Re-target the Places_Function to Terra: **2 Nearby calls** (restaurants, attractions; `sort=rating`, `size=20`, radius = Radius_Mi), haversine filter on returned coordinates, dedupe by id, then **reviews for the top 10** Places by Bayesian rating.
- **Budget:** 12 planned calls; hard cap **20** per request; concurrency **≤ 2**; 8 s per call; **7 s overall deadline**, returning partial results with `X-Partial: true`.
- `X-API-Key` always; `Referer` only when `TRIPADVISOR_REFERER` is set. 401/403 → 502 and 429 → 429, both of which make the adapter fall back to demo data.
- **Cost control:** daily call cap of about 60 in the Terra Dashboard (≈5 plan requests/day). Past the cap, Terra returns 429 and Detours shows demo data. Worst case is roughly under $4/day; expected judging cost is a few dollars.
- The automatic OSM demo fallback (ADR-009) is unchanged, so judges always get a working app.

## Consequences
- Simpler function: 12 calls instead of 69, and no ring-point ordering approximation.
- Live mode shows at most the top 20 rated places per category within the radius. At large radii, that means the best-rated places, not every place.
- **Open checks at STOP 3:** confirm Terra category values (`RESTAURANT` / `ATTRACTION` assumed, from a third-party capture dated 2026-07-05), the review published-date field name, and Terra's display and caching terms (attribution, non-Tripadvisor maps, storage).
- **Discovered Dec 3:** Terra's Nearby search rejects any radius over 5 mi (HTTP 400, found in the first live test). The function now sends at most 5 mi, so live results never reach past 5 mi from the center. The radius slider now runs 5–10 mi and opens at 5; above 5 mi the app uses demo data without calling the function, and the banner says Tripadvisor data needs a radius of 5 miles or fewer.
- **Discovered Dec 3 (2):** the radius search ignores `sort=rating` and returns the nearest places first; all 20 restaurants came back within 0.06 mi of the center. See the amendment below.
- Write-up angle: the provider retired its API mid-hackathon. Spec-first review caught it **before** implementation, and re-targeting cost one design revision instead of a rewrite.

## Amendment (Dec 3): bounding-box grid
- **Why:** with nearest-first results, live mode showed a handful of places stacked at the Phoenix center. Paging doesn't help (Terra stops at 60 results per point, still nearest first), and `min_rating` narrows the list without spreading it. A bounding-box search does sort by rating, but each box must be at most 50 km² (live 400), and the 5 mi circle is about 203 km².
- **Decision:** split the square around the circle into a **2 × 3 grid** (about 44 km² per box at 5 mi) and run one box search per box and category with **`size=3`**. That's 12 Nearby calls and 18 places per category across the whole circle. Reviews go to the **top 8** places, for **20 planned calls** (the hard cap). Categories alternate, so a deadline cut leaves both partly covered.
- **Cost:** Terra bills per place returned (reviews: one per call), so a plan is about 36 + 8 = **44 billed entities**, down from about 50 with 2 × `size=20` + 10 reviews. Calls per plan go from 12 to 20, which only matters for the daily call cap in the Terra Dashboard. Caching results to save calls isn't an option: Terra's caching policy allows only Location IDs.
- **Trade-offs:** each box returns its top 3 by raw rating, which favors 5.0-rated places with few reviews; the Bayesian rating ranks those lower. 20 calls at concurrency 2 is 10 rounds within the 7 s deadline; one live box call took about 0.5 s, and slow calls end in a partial response, not an error.

## Kiro's role
Kiro flagged the possible sunset during design review. The retirement and Terra details were confirmed with Claude, and Kiro re-targeted the requirements and design.
