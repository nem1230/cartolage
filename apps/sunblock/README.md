# Sunblock

Sunblock ranks the 378 City of Phoenix census tracts for tree planting and rooftop solar. It is built on the Cartolage skeleton. See the [root README](../../README.md) for the whole project.

## What it does

- **Priority score (0–100).** Four factors, each with a default weight of 1: per-capita income (lower scores higher), % people of color, canopy gap, and solar opportunity.
- **Score breakdown.** Clicking a tract shows each factor's points, a comparison with the city average, and a "Why ranked" table with raw, normalized, weight and points values.
- **Live weights.** Moving a weight slider re-ranks the list and recolors the map at once. "Reset to defaults" restores the weights.
- **One recommendation per tract:** Plant trees, Rooftop solar, Both, Protect existing canopy, or Built shade.
- **Shortlist.** Tracts can be grouped into Phases 1–3, reordered by keyboard or drag, and exported as CSV with attribution.
- **About the data.** A drawer lists the sources, the solar assumptions, and the data's limitations, including the City of Phoenix license gap.

## Run it

From the repo root:

```sh
pnpm install
pnpm --filter sunblock dev       # dev server
pnpm --filter sunblock build     # production build into apps/sunblock/dist
```

No keys are needed. The app reads prebuilt files from `public/data/`.

## Data

`public/data/tracts.geojson` and `manifest.json` are built by `node data/pipelines/sunblock/build.mjs`:

- **City of Phoenix Shade Study:** ArcGIS layers 1 (tree canopy), 2 (single-family residential share), 4 (% people of color) and 5 (per-capita income). © City Manager's Office, Office of Heat Response and Mitigation, City of Phoenix. These layers have no explicit open license and are used with attribution as public city data.
- **PVWatts v8 (NREL, now NLR):** one baseline solar value for the city.
- **Basemap:** OpenFreeMap © OpenMapTiles, data © OpenStreetMap contributors.

The data is a snapshot (the banner shows the build date), not a live feed. The solar layer is a relative 0–100 index. Full terms are in [data/SOURCES.md](../../data/SOURCES.md).
