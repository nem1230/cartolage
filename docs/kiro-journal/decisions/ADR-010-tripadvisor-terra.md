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
- **Discovered Dec 3:** Terra's Nearby search rejects any radius over 5 mi (HTTP 400, found in the first live test). The function now sends at most 5 mi, so live results never reach past 5 mi from the center. The UI says so with a banner note and a dashed 5 mi outline. Demo mode still covers the full radius.
- Write-up angle: the provider retired its API mid-hackathon. Spec-first review caught it **before** implementation, and re-targeting cost one design revision instead of a rewrite.

## Kiro's role
Kiro flagged the possible sunset during design review. The retirement and Terra details were confirmed with Claude, and Kiro re-targeted the requirements and design.
