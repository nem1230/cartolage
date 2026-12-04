---
inclusion: always
---
# Product

Scope authority: `sprint-scope.md` overrides this file and `docs/kickoff/PROJECT_CONTEXT.md` wherever they differ. Deadline: Fri Dec 4, 2026, 2:00 PM PT.

## What we're building
- **Cartolage** (`@cartolage/skeleton`): a lean, typed TypeScript template for apps that pick an area, score what's in it, and let people act on the ranking.
- **Sunblock** (`apps/sunblock`): urban equity planning. Ranks Phoenix census tracts for tree planting and/or rooftop solar.
- **Detours** (`apps/detours`): travel itinerary. Ranks places within a radius of Phoenix and builds a 1–3 day plan.
- Pitch line: one explainable weighted scoring engine produces a planner's priority map in one app and a traveler's top picks in the other.

## Demo city
- Phoenix, AZ. Map center `[-112.0740, 33.4484]` ([lng, lat]).
- Both apps open on Phoenix. No destination search or geocoding.

## Users
- Sunblock primary: city sustainability, urban forestry, or planning analyst.
- Sunblock secondary: community advocacy group making a case for investment.
- Detours: a traveler planning a 1–3 day trip around Phoenix.
- Judges: must be able to use both apps with no login and no setup.

## The shared loop (every feature maps to one step)
| Step | Skeleton | Sunblock | Detours |
|---|---|---|---|
| 1. Area | `AreaQuery` (bbox, radius, polygon, adminUnits) | Phoenix census tracts | Phoenix center + radius slider (3–10 mi; live at 3 mi or less) |
| 2. Fetch | `DataAdapter` → GeoJSON FeatureCollection | Prebuilt `tracts.geojson` (City of Phoenix Shade Study + one PVWatts call) | Live Tripadvisor via Netlify Function; fallback `places.geojson` (OSM + synthetic ratings) |
| 3. Score | Weighted, normalized, explainable engine, scores 0–100 | Priority = need × canopy gap × solar opportunity | Pick = Bayesian rating + review recency (180-day half-life) + category weight − light distance penalty |
| 4. Show | Map layers, legend, ranked list, "why ranked?" panel, weight sliders | Choropleths + "why this tract" | Markers + radius circle + "why this pick" |
| 5. Act | Ordered collection with buckets, reorder, move, export | Shortlist grouped by phase, CSV export | Auto-itinerary by day, drag and drop, conflict flags, JSON export |

## Product rules
- Every score shows per-factor contributions (raw, normalized, weight, points) that sum to the score.
- Weight changes re-rank instantly. Include "reset to defaults."
- Every interactive control works by keyboard, including list reordering.
- Attribution is visible wherever third-party data appears, and in exports.
- Sunblock assigns exactly one recommendation per scored tract: Plant trees, Rooftop solar, Both, Protect existing canopy, or Built shade.
- Sunblock has an "About the data" drawer: sources, solar assumptions, the City of Phoenix license gap, and limitations.
- Sunblock language is respectful and asset-based. No causal claims from correlations.
- Detours live data shows Tripadvisor attribution, bubble rating images, and listing links.
- Detours demo data shows a "Demo data" banner and "Demo ratings" labels. Synthetic data is never presented as real.
- Each app has empty, loading, and error states.

## Non-goals (do not build)
- User accounts, login, saved server-side state.
- Geocoding or destination search.
- Foursquare, Google Places, Yelp, or any scraping.
- Census ACS pull or CHMv2 raster pipeline (replaced by Phoenix Shade Study layers).
- `.ics` export, shareable URLs, scenario mode, heat layer, PDF briefs.
- A third example app.
- Kiro Web or Kiro Crew work.
- Features that don't serve one of the 5 loop steps or the judging criteria.
