# ADR-002: Demo city is Phoenix, Arizona

**Date:** 2026-11-07   **Status:** proposed (accept once the CHMv2 or USGS canopy check passes)

## Context
Sunblock needs one demo city where every layer (demographics, tree canopy, rooftop solar inputs) is confirmed available with usable licenses, and where the trees-versus-solar story is strong. The brief's rule: *pick the city with the best confirmed data, not the best story.*

## Options considered
| City | Canopy data found | Solar story | Notes |
|---|---|---|---|
| **Phoenix** | City publishes **tract-level canopy %** (2022, plantable-area method) plus tract layers for % BIPOC, per capita income, % no vehicle, and Tree Equity Score, as GeoJSON via ArcGIS REST. National open canopy layers also cover it. | Strongest in the US: very high solar resource | Extreme heat makes shade life-or-death (see below). City has an active **Shade Phoenix Plan**. |
| Los Angeles | County LiDAR canopy viewer exists (via LMU CURes), but **I couldn't confirm a download or license** | Strong | Larger and more complex area to process |
| Houston | HARC LiDAR canopy density image service exists; license and tract aggregation unclear | Moderate | Humid climate weakens the solar story |
| Atlanta | City page lists canopy studies, but **no downloadable data found** | Moderate | Famous canopy, harder data path |

## Decision
**Phoenix, AZ** (City of Phoenix census tracts). Use Phoenix for **Detours** too, for one cohesive demo story (Phoenix plus a 30–60 mile radius reaches the Sonoran Desert and surrounding towns).

## Why Phoenix makes Sunblock's case
- **Heat is a mortality issue there.** Maricopa County's heat-related deaths rose from 61 (2014) to 645 (2023), and nearly two-thirds of them occurred in Phoenix. 2024 was the county's hottest summer on record, with 113 days above 100°F (American Forests, Tree Equity Score "Phoenix shade" story).
- **The city is already investing.** The Shade Phoenix Plan (2024) commits over $60M to shade over five years and prioritizes lower-income communities, so a planning tool like Sunblock has a real audience.
- **Desert nuance makes the recommendations smarter.** In Phoenix, trees need water and shade structures are a real alternative. Sunblock's recommendation types could include **"built shade"** alongside *plant trees / rooftop solar / both / protect canopy*. That's a thoughtful detail judges will notice.

## Data plan for Phoenix
1. **Tracts:** 2024 Census cartographic boundary file (Arizona), filtered to tracts intersecting the City of Phoenix boundary.
2. **Demographics:** ACS 2020–2024 5-year estimates, with margins of error.
3. **Canopy (primary):** Meta/WRI CHMv2 (CC BY 4.0), with canopy % per tract computed over plantable area (tract area minus Microsoft building footprints). This matches the city's own method.
4. **Canopy (validation):** Compare your tract canopy % with the city's `TREE_PCT_N`. **Log the correlation** in `docs/kiro-journal/experiments/`. It's a strong credibility point ("our open-data pipeline matches the city's own study, r = …").
5. **Solar:** PVWatts baseline × roof area × (1 − tree shade on roofs). See ADR-004.

## Positioning note (affects the pitch)
Tree Equity Score now includes **shade data** (UCLA Luskin: % shade at noon, 3 pm, 6 pm, from trees vs buildings), and Maricopa County has a TES Analyzer. Sunblock must not pitch itself as "the first to map shade inequity." Its differentiation is:
1. **Solar opportunity** next to canopy, with the **trade-off between them** made explicit
2. **Adjustable, explainable weights**
3. An **actionable, exportable shortlist** grouped into phases
4. **Open-source and reproducible.** Anyone can rerun the pipeline for their own city.

## Kiro's role
Research done before Kiro credits were available (with Claude). The pipeline will be specced in Kiro (`sunblock-data-pipeline`) and run via Kiro CLI with the `data-wrangler` agent.

## Open checks before accepting
- [ ] CHMv2: confirm resolution and imagery dates over Phoenix (observation-date GeoJSON)
- [ ] USGS enhanced TCC: confirm Phoenix coverage and resolution (fallback)
- [ ] Download the City of Phoenix boundary (city GIS open data) and record its license
