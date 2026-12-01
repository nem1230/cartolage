# ADR-009: Detours uses live Tripadvisor ratings and reviews, with an OSM demo fallback

**Date:** 2026-11-29   **Status:** accepted. Supersedes ADR-003 (Foursquare) and the "fixture-only" Detours part of ADR-008.

## Context
Detours ranks places by quality and **recent reviews**. Real review data makes the impact story credible; synthetic ratings alone weaken it. The provider's terms must allow display next to a MapLibre map, and the app must stay up through Jan 29, 2027 without surprise costs.

## Options considered
| Provider | Real ratings + recent reviews | Terms vs our MapLibre map | Cost through judging | Verdict |
|---|---|---|---|---|
| Google Places | Yes | **Forbidden** ("must not use... in conjunction with a non-Google map") | Free tier, then paid | ❌ |
| Yelp | Up to 3 excerpts | — | **Paid after a 30-day trial** (from ~$229/month) | ❌ |
| Foursquare | Rating + dated tips (Premium fields) | No prohibition found | $18.75 per 1,000 calls, no free tier | Viable |
| **Tripadvisor Content API** | Rating, review count, **up to 5 most recent reviews** with dates | No prohibition found; attribution required | **First 5,000 calls/month free**, daily budget limit | ✅ Chosen |
| OSM + synthetic ratings | No | Fine | Free | Fallback only |

## Decision
- **Live mode:** Netlify Function calls Tripadvisor server-side (Nearby Search ≤ 10 per call from center + ring points → Location Details → Location Reviews for top picks). **Hard cap 80 calls per plan request.**
- **Key security:** Tripadvisor requires a domain or IP restriction on the key. The key is restricted to `cartolage-detours.netlify.app`, and the function sends a matching `Referer` header.
- **Caching:** Tripadvisor permits caching only `location_id`. No other Tripadvisor content is ever written to disk, fixtures, tests, logs, or browser storage.
- **Display:** Tripadvisor attribution, bubble rating images from the API, links to listings, and a `noindex` meta tag on the Detours page.
- **Cost control:** a small max daily budget at signup. Calls beyond it return 429.
- **Fallback:** on 429, errors, timeouts, or a missing key, Detours loads OSM places with seeded synthetic ratings and shows a "Demo data" banner. Judges always get a working app.

## Consequences
- Real review recency in the ranking, which strengthens Potential Impact and the demo video.
- ~70–80 calls per plan request means roughly 60 plan requests per month on the free tier. That's enough for development and judging, given the daily limit and fallback.
- A credit card is on file with Tripadvisor. Check usage on Dec 15 and Jan 4 (brief §16.3).
- Adds ~200 Kiro credits and a few hours to the Detours phase.
- **Open:** confirm Tripadvisor's Display Requirements page and API Master Terms before deploying. They were only partly reviewed (FAQ, caching policy, API security).

## Kiro's role
Provider research and decision made with Claude. Kiro builds the function, fallback, and tests through the `detours` spec.
