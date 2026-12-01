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
