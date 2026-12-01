# Kiro Log

## Nov 29, 2026
- Credits before: Unknown (session start)
- Credits after: Unknown (session ongoing)
- Steering changes: Added `.kiro/steering/sprint-scope.md` with detailed sprint scope for Nov 29 – Dec 3, 2026, overriding PROJECT_CONTEXT.md. Includes MVP requirements for skeleton, Sunblock, and Detours apps, data pipeline specifications, and explicit rules about what NOT to build.

---

- 2026-11-29 18:39: Setup + steering + skeleton spec: 30 credits (Sonnet 5.5).
- 2026-12-01: Built skeleton-core: area, adapter, scoring, layer, config, map, and UI modules plus Sunblock smoke screen. 132 credits used thus far.

---
- 2026-12-01: Caught that the generated pipeline assumed parcel-level data when the city layers are tract-level aggregates. That would have made the solar layer flat. Requirements 1 and 2 now read the parcel count from a field on layer 2's tract feature, take Tract polygons from layer 1, and keep field names in one FIELD_MAP.

---
- 2026-12-01: Join-direction bug fix. Real data exposed that matching each source polygon to a tract dropped values when shapes didn't line up exactly. Switched to a tract-to-source lookup with an OBJECTID agreement check. Tract 94 (layer 1 OBJECTID 94) now correctly reports income_per_capita from layer 5 OBJECTID 94. All 14 group-13 tasks completed: build.mjs rewritten (computeTractPoints + joinTractsToLayer), app types made null-aware, tests passing (224 tests, RP-SB1–RP-SB4 pass, build-join.test.ts confirms offset layers work).
- 2026-12-01: Validation showed the city's income and demographic layers number their tracts differently from the canopy layer. Only 181 of 378 IDs line up. A naive ID join would have silently attached the wrong neighborhood's income to roughly half the tracts. The location-based join plus a recorded agreement check caught and avoided this.
- 2026-12-01: Total tokens used is now 486.

- 2026-12-01: Mid-sprint we found Tripadvisor had retired the Content API we'd designed against. We re-targeted to Terra, which cut the call plan from 69 to 12 calls per request, and added a daily call cap because Terra bills per place.