# ADR-004: Solar opportunity is a tract-level model built from PVWatts, building footprints, and canopy

**Date:** 2026-11-07   **Status:** accepted

## Context
Sunblock needs a solar layer that **varies meaningfully between neighborhoods**. Raw irradiance barely changes across a single city, so mapping it would look flat and mean little.

## Options considered
| Option | Pros | Cons |
|---|---|---|
| Raw irradiance (NSRDB) | Simple | Nearly uniform across one city, so it tells planners nothing |
| **Google Solar API** | Per-building flux that already accounts for tree and building shade | Per building only, no bulk download, must re-fetch every 30 days. Data Layers costs $75 per 1,000 after 1,000 free per month. Infeasible for every building in Phoenix. |
| **Modeled tract-level opportunity** (chosen) | Open data, reproducible, cheap, varies by neighborhood, easy to explain | It's an estimate, so we must label it honestly |

## Decision
```
solar_opportunity(tract) = usable_roof_area(tract) × kWh_per_kW(city) × kW_per_m² × (1 − roof_shade_fraction(tract))
```
- **usable_roof_area:** Microsoft building footprints within the tract × a usable fraction (start at ~0.5 for flat/low-slope Phoenix roofs, documented as an assumption)
- **kWh_per_kW:** PVWatts v8 at a few points across the city (expect near-identical values, which itself proves the point that irradiance is flat)
- **kW_per_m²:** a standard panel density assumption (documented)
- **roof_shade_fraction:** share of footprint area overlapped by canopy pixels from CHMv2 (trees over roofs)

Report the result as **estimated annual MWh per tract** and **per household**, and normalize it in the scoring engine.

## Consequences
- The **trade-off is now computed, not hand-waved**: more canopy over roofs means less solar opportunity. Sunblock's recommendation logic can use it directly ("plant on the street side, keep roofs clear").
- The "About the data" drawer must state the assumptions (usable fraction, panel density) and that results are estimates.
- **PBT properties:** opportunity ≥ 0. More shade never increases opportunity. Zero roof area means zero opportunity.
- **Stretch:** a "drill into a block" view using a handful of Google Solar Building Insights calls (10,000 free per month), displayed **without** combining Google content with the MapLibre map, or skipped entirely. Check the Solar API terms on map display before attempting it.

## Kiro's role
Formula drafted during research (with Claude). Implementation via the `sunblock-data-pipeline` spec. The properties above become PBT tasks.
