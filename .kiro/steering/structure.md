---
inclusion: always
---
# Structure

## Layout
```
.kiro/                     NEVER gitignore. steering/, specs/, hooks/, agents/, settings/
skeleton/                  @cartolage/skeleton (the template)
  src/
    map/                   MapLibre wrapper: basemap, camera, layer mounting, hover/select, attribution
    area/                  AreaQuery, radius/bbox/polygon filters, haversine, unit conversion
    adapters/              DataAdapter contract, registry, validation, fallback/fixture mode
    layers/                Layer registry (choropleth, points, outline, ...) + legends
    scoring/               Weighted, normalized, explainable scoring engine
    collection/            Ordered collection with buckets: add, remove, reorder, move, export
    ui/                    Shell, side panel, ranked list, why-panel, weight sliders, tokens
    config/                defineApp() + config validation
    testing/               Shared fast-check generators, adapter contract test kit
    index.ts               Public API. Apps import only from '@cartolage/skeleton'
apps/
  sunblock/
    src/config.ts          defineApp() for Sunblock
    src/adapters/ src/panels/ src/recommendation/
    public/data/           tracts.geojson, manifest.json (built by pipeline)
  detours/
    src/config.ts          defineApp() for Detours
    src/adapters/ src/panels/ src/scheduler/
    netlify/functions/places/  places.ts (Tripadvisor proxy, server-side only) + its helper modules and tests
    netlify.toml
    public/data/           places.geojson (OSM demo fallback, built by pipeline)
data/
  pipelines/sunblock/      build.mjs
  pipelines/detours/       build.mjs
  fixtures/                small test fixtures (invented data only)
  SOURCES.md               every source: URL, license, retrieval date, transformations
docs/
  kickoff/                 PROJECT_CONTEXT.md, SPRINT_PLAN.md
  kiro-journal/            KIRO_LOG.md, decisions/ (ADRs), auto/, pbt-catches.md
scripts/                   repo tooling only
```

## Dependency rules
- One-way: `apps/* → skeleton`. **`skeleton/` never imports from `apps/`**, by path or package name.
- Apps never import from each other.
- Apps import only the skeleton's public entry (`@cartolage/skeleton`), never deep paths like `skeleton/src/...`.
- `data/pipelines/*` are standalone Node scripts. They write into `apps/<app>/public/data/` and are not imported by app or skeleton code.
- Netlify Functions are server code: no React, no browser APIs, no imports from `src/` UI modules.

## Skeleton rules
- The skeleton knows nothing about trees, canopy, tracts, solar, restaurants, reviews, Tripadvisor, or itineraries. No such names in `skeleton/`.
- If an app needs something the skeleton lacks, add a generic extension point (config option, slot, callback) to the skeleton. Never add an app-specific branch.
- Minimize skeleton edits during app phases; count them (`git diff --stat -- skeleton/`).
- Public API changes go through `skeleton/src/index.ts`.

## App rules
- An app is mostly config (`src/config.ts`): adapters, layers, scoring model, collection buckets, panels, theme.
- App-specific logic lives in the app: Sunblock `recommendation/`, Detours `scheduler/` and the Tripadvisor adapter.

## Naming
- Files: `kebab-case.ts`; React components: `PascalCase.tsx`.
- Tests sit next to code: `foo.test.ts`, `foo.property.test.ts`.
- Units in names when not typed: `radiusMi`, `distanceKm`, `durationMin`.
- Coordinate tuples: `LngLat`; never `latLng` for `[lng, lat]` values.
