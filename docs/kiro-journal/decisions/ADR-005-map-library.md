# ADR-005: Map rendering uses MapLibre GL JS with OpenFreeMap tiles

**Date:** 2026-11-07   **Status:** accepted

## Context
Cartolage's `map/` module is shared by every app. It must work in a public open-source repo that judges can clone and run, render hundreds of tract polygons and place markers, and restyle them instantly when users move weight sliders.

## Options considered
| Library | Strengths | Why not |
|---|---|---|
| **MapLibre GL JS** | Open source, no token or billing, GPU vector rendering, data-driven styling, reads PMTiles, large ecosystem (fork of Mapbox GL) | Rules out Google Places content (see ADR-003) |
| Mapbox GL JS | Most polished vector maps | Proprietary license since v2, token required, billed per map load |
| Leaflet | Simplest to learn | Raster-first. Slower with many styled polygons. Vector tiles need plugins. |
| OpenLayers | Full-featured GIS | Steeper learning curve, more code for the same result |
| Google Maps JS | Would allow Google Places data | Key and billing per load, clunkier custom GeoJSON styling, vendor lock-in for an open template |
| deck.gl | Huge datasets, 3D | An overlay that usually sits on MapLibre, not a replacement |

## Decision
MapLibre GL JS for rendering. **OpenFreeMap** for basemap tiles (no key, attribution required, no SLA), with a self-hosted **Protomaps PMTiles** extract of the demo area as a fallback. Sunblock's data ships as PMTiles.

## Consequences
- Zero setup for judges: clone, install, run.
- Live restyling makes the weight sliders feel instant (Design score).
- **Trade-off:** Google Places can't be used (its terms forbid Places content "in conjunction with a non-Google map"), so Detours uses Foursquare (ADR-003).
- **Considered, deferred:** a swappable `MapRenderer` interface (MapLibre for Sunblock, Google Maps for Detours). It would be a strong versatility story, but it's about a week of extra work and two map integrations to maintain. Revisit as a stretch goal after Nov 22, or list it under "What's next."

## Kiro's role
Decided during planning (with Claude). Encoded in `tech.md` steering so Kiro never suggests Mapbox, Leaflet, or Google Maps for core rendering.
