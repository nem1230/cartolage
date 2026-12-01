# ADR-003: Places provider for Detours is Foursquare (live) + FSQ OS Places (fixtures)

**Date:** 2026-11-07   **Status:** proposed (accept after reading Foursquare's display and attribution terms)

## Context
Detours ranks places by quality **and review recency**, then builds an itinerary on a Cartolage map. The skeleton renders with **MapLibre + OpenFreeMap** (open source, no keys). The provider must supply ratings and dated reviews, and its terms must allow showing results on our map.

## Options considered
| Option | Ratings + dated reviews? | Works on our MapLibre map? | Cost at demo scale | Verdict |
|---|---|---|---|---|
| **Google Places API (New)** | Yes (`rating`, `userRatingCount`, `reviews[].publishTime`) | **No.** Service Specific Terms, Places API §14.2: *"Customer must not use Google Maps Content from the Places API in conjunction with a non-Google map."* | 1,000 free/month, then $35–40 per 1,000 | ❌ Would force Detours onto Google Maps and break the shared skeleton |
| **Foursquare Places API** | Yes: `rating` (0–10), `stats.total_ratings`, `tips[]` with `created_at`, plus `hours`, `price`, `popularity` (all Premium fields) | Not found to be prohibited, but **verify** in the Visual Crediting Policy and Usage Guidelines | Premium: $18.75 per 1,000 calls, no free tier | ✅ Recommended |
| **Yelp Fusion** | Yes | — | Paid plans | ❌ Not evaluated further |
| **OSM / Overpass only** | No ratings | Yes | Free | Backup and "hidden gems" layer only |
| **FSQ OS Places** (open dataset, Apache 2.0) | No ratings | Yes | Free | ✅ Fixture/demo mode base |

## Decision
- **Live mode:** Foursquare Places API, requesting `fsq_place_id, name, categories, latitude, longitude, distance, rating, stats, tips, hours, price, popularity` through the Netlify proxy.
- **Fixture mode (default for judges):** FSQ OS Places POIs for Phoenix + radius, with **synthetic ratings and tips that are clearly labeled as demo data** in the UI. This avoids storing Foursquare API content, which the terms generally don't allow (only IDs).
- **Recency score:** computed from `tips[].created_at` (exponential decay, e.g., 180-day half-life) blended with `rating`. If a place has no tips, fall back to the rating with a "limited recent reviews" badge.

## Cost estimate
One itinerary build ≈ 6–8 category searches (food, attractions, art, nature, nightlife, coffee…) ≈ **8 Premium calls ≈ $0.15**. 100 test builds during development plus judge traffic ≈ **under $20**. Set a hard monthly cap in the proxy (e.g., 1,500 calls) and an alert.

## Consequences
- Ratings are on a 0–10 scale. Normalize in the scoring model, not the UI.
- The terms on storing content mean no server-side cache beyond request de-duplication within a session. The proxy should still rate-limit.
- **Good write-up material:** reading API terms changed the architecture. We rejected the most obvious provider because its terms conflict with the open-source map stack the skeleton is built on.

## Kiro's role
Research done before Kiro credits were available (with Claude). The proxy, adapter, and fixture generator are good candidates to **delegate to Kiro Web** (experiment E3).

## Open checks before accepting
- [ ] Read Foursquare's **Visual Crediting Policy** and **Usage Guidelines** (attribution, map display, storage)
- [ ] Confirm your account's free allowance (the pricing page conflicts: 500 vs "up to 10,000" Pro calls)
- [ ] Download the FSQ OS Places extract for the Phoenix area and log it in `data/SOURCES.md`
