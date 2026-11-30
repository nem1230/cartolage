# Data Sources

Every dataset and API used by Cartolage, Sunblock, and Detours. **Rule (see `.kiro/steering/data-sources.md`):** nothing gets used in code until it has a row here with its license, retrieval date, and transformations.

**Status key:** ✅ confirmed (license and access checked) · ⚠️ usable but has an open question · ❌ rejected (see notes) · 🔜 not yet retrieved

*Research date: 2026-11-07. Updated 2026-11-29 for the sprint re-scope (ADR-008): rows marked **SPRINT** are what the MVP actually uses. Re-check anything marked ⚠️ before relying on it.*

---

## Shared (Cartolage)

| Source | Use | License / terms | Access | Status | Notes |
|---|---|---|---|---|---|
| **OpenFreeMap** | Basemap vector tiles for both apps | MIT project. Map data © OpenStreetMap contributors (ODbL). **Attribution required** (MapLibre adds it automatically). Commercial use allowed. | Public instance at openfreemap.org: no API key, no registration, no stated limit on map views. Styles include Positron, Bright, Liberty, Dark, Fiord. | ✅ | **No SLA.** Plan a fallback (e.g., self-hosted Protomaps PMTiles extract of the demo city) in case it's down during judging. Show OpenFreeMap / OpenMapTiles / OpenStreetMap credits in the demo video. |
| **Nominatim (OSM)** | Geocoding a typed destination (Detours) | OSM data, ODbL. Credit OpenStreetMap contributors. | Public instance: **max 1 request/second**, descriptive User-Agent required (no UA → 403), **no bulk geocoding, no autocomplete**, cache results. | ⚠️ | Fine for a single geocode on submit. Don't use it for as-you-type suggestions. **Read the official usage policy before shipping** (I only verified a secondary summary). |

## Sunblock (App A): equity planning

| Source | Use | License / terms | Access | Status | Notes |
|---|---|---|---|---|---|
| **Census ACS 5-year, 2020–2024** | Tract demographics: income, poverty, race/ethnicity, tenure, age | US federal data (public domain) | Census Data API (free key: api.census.gov/data/key_signup.html). Released **Jan 29, 2026**. Tract level for all tables. | ✅ | Candidate tables: B19013 (median household income), B17001 (poverty), B03002 (race by Hispanic origin), B25003 (tenure), B01001 (age). **Pull the margin-of-error columns too** and show them in the "why this tract" panel. |
| **Census Cartographic Boundary Files 2024, census tracts (1:500,000)** | Tract polygons. The join key is GEOID. | Public domain | census.gov: 2024 cartographic boundary files (shapefile/KML, per state) | ✅ | Generalized for display, which suits a web map. ACS 2020–2024 uses 2020-vintage tracts, so GEOIDs match. |
| **SPRINT · City of Phoenix Shade Study layers** (1 tree canopy, 2 SFR parcels, 4 % BIPOC, 5 per capita income) | **Primary Sunblock data for the MVP** (ADR-008): tract canopy %, demographics, residential roof proxy | "© City Manager's Office, Office of Heat Response and Mitigation, City of Phoenix." **No explicit open license.** Canopy is **derived from Google Environmental Insights Explorer (2022)**. | ArcGIS REST: `maps.phoenix.gov/pub/rest/services/Public/Shade_Study_Data_CMO_OHR/MapServer/1`, which supports GeoJSON queries (max 2,000 records). Field: `TREE_PCT_N`. | ⚠️ | Great methodology: canopy as a share of **plantable** area (building footprints removed). Because of the Google EIE origin and missing license, originally planned for validation only. **For the 5-day sprint it is the primary source**, used with attribution as public city data, and the license gap is disclosed in the About drawer and write-up. Swap to CC0/CC BY canopy sources is future work. Same service also has tract layers for Tree Equity Score, % BIPOC, per capita income, and % no vehicle. |
| **Meta / WRI High Resolution Canopy Height Maps v2 (CHMv2)** | Primary canopy layer: compute % canopy per tract from high-res canopy height | **CC BY 4.0** (attribution required) | AWS Open Data: `s3://dataforgood-fb-data/forests/v2/global/dinov3_global_chm_v2_ml3/` (us-east-1, `--no-sign-request`). GeoTIFFs plus GeoJSON observation dates. | ⚠️ | Global, high resolution, open license, so it's the best choice for a primary layer. Open questions: exact resolution and imagery dates for Phoenix (check the observation-date GeoJSON). Canopy % = pixels with height ≥ ~3 m ÷ plantable area. Heavier processing: run it in the CLI pipeline with the `data-wrangler` agent. |
| **USGS Enhanced National-Scale Urban Tree Canopy Cover (2025 release)** | Fallback canopy layer | **CC0 1.0** (public domain) | DOI 10.5066/P13LECKC | ⚠️ | Built from NLCD TCC plus high-res land cover for 71 urban areas, adding ~13% more city-level canopy than native NLCD. Check the resolution and whether Phoenix is covered before choosing between it and CHMv2. |
| **USFS / NLCD Tree Canopy Cover, v2023.5** | Second fallback; canopy change over time (stretch) | US federal data. **License not stated on the download page**, so verify it. | data.fs.usda.gov raster gateway. Annual 1985–2023, 30 m, CONUS. | ⚠️ | 30 m is coarse for city blocks and tends to undercount urban canopy (which is why the USGS enhanced product exists). |
| **Tree Equity Score (American Forests)** | **Positioning and comparison only** | "© 2026 American Forests. All Rights Reserved." **Reuse terms not found.** | treeequityscore.org. Block group scores, downloads for some states. Also includes **new shade data** (UCLA Luskin: % shade at noon, 3 pm, 6 pm, split by trees vs buildings, for 100+ urban areas). | ⚠️ | **Don't ingest or redistribute** until you've read the Data Download tab's terms yourself. Important for positioning: TES now covers shade as well as canopy, so Sunblock's differentiation must be **solar opportunity + the tree/solar trade-off + adjustable weights + an actionable shortlist** (see ADR-002). |
| **NREL PVWatts API v8** | Baseline solar production (kWh per kW per year) for the city | Federal API, free key | `developer.nrel.gov/api/pvwatts/v8.json`. Required: `system_capacity`, `module_type`, `losses`, `array_type`, `tilt`, `azimuth`, `lat`/`lon`. Default dataset NSRDB 2020 TMY. **≤ 1,000 requests/hour.** | ✅ | Docs now refer to "NLR" in places where "NREL" used to appear, which suggests the lab was renamed, but the endpoint still lives at developer.nrel.gov. Key signup is on the same developer site. You only need a handful of calls (a grid of points across the city), so rate limits don't matter. |
| **Microsoft Global ML Building Footprints** | Roof area per tract (solar), plantable area (canopy %) | **CDLA Permissive 2.0** | github.com/microsoft/globalmlbuildingfootprints. `dataset-links.csv` → gzipped line-delimited GeoJSON by quadkey, EPSG:4326. Some buildings have height estimates (-1 = none). Refreshed Aug 13, 2026. | ✅ | Same source the Phoenix shade study used, so your plantable-area math can match theirs. |
| **Google Solar API** | Per-building rooftop solar with tree/building shading | Google Maps Platform terms. **No bulk downloads**, re-fetch every 30 days for ongoing use. | Building Insights: 10,000 free calls/month, then $10 per 1,000. Data Layers: 1,000 free calls/month, then **$75 per 1,000**. | ❌ for MVP | Per-building only, so tract-level coverage isn't feasible (Phoenix has hundreds of thousands of buildings), and it can't be cached. Possible stretch: a "drill into one block" view using a few Building Insights calls. See ADR-004. |
| **CDC/ATSDR Social Vulnerability Index 2022** | Optional extra need factor | US federal data | Released May 2024. Available via the ATSDR Data & Documentation Download page and interactive map. | ⚠️ | Optional. Confirm the download still works before using it. |

## Detours (App B): travel itinerary

| Source | Use | License / terms | Access | Status | Notes |
|---|---|---|---|---|---|
| **SPRINT · Tripadvisor Content API** (ADR-009) | **Detours live mode**: rating, num_reviews, up to 5 most recent reviews with dates, location details | Tripadvisor API Master Terms. **Only `location_id` may be cached**; all other content must not be stored. Attribution required (Tripadvisor logo and bubble rating images from the API results). Key must be restricted by domain (sent as Referer header) or IP. | `https://api.content.tripadvisor.com/api/v1`: Nearby Search (≤ 10 results per call), Location Details, Location Reviews. **First 5,000 calls/month free**; credit card required; a max daily budget is set at signup and calls past it return 429. | ⚠️ | Called only from a Netlify Function, capped at 80 calls per plan request. Falls back to OSM demo data on any error. **Before deploying:** read the Display Requirements page and API Master Terms in full. |
| **Foursquare Places API** *(not used: superseded by Tripadvisor, ADR-009)* | Live mode: place search, **rating, tips (dated reviews), hours, price, popularity** | Foursquare developer terms. Generally only `fsq_place_id` (and photo/address IDs) may be stored long-term. | **Pro fields** (name, categories, lat/lng, distance): first 500 calls/month free, then $15 per 1,000. **Premium fields** (`rating` 0–10, `stats`, `tips` with `created_at`, `hours`, `price`, `popularity`, `photos`): **$18.75 per 1,000, no free tier**. | ⚠️ (recommended) | `tips[].created_at` makes the **review-recency score** possible. Requesting any premium field bills the call as Premium. Demo-scale cost is a few dollars (see ADR-003). **Before building:** read the Visual Crediting Policy and Usage Guidelines (attribution and display rules) and confirm that showing results on a non-Foursquare map is allowed. Note: the pricing page also mentions "up to 10,000 free calls on Pro endpoints," which conflicts with the table. Check your account. |
| **FSQ OS Places** (Foursquare open dataset) | **Fixture/demo mode** POIs for the demo city | **Apache 2.0** (commercial use allowed) | Places Portal (Iceberg catalog), Hugging Face, Snowflake. Refreshed monthly. 100M+ POIs. | ✅ | Has name, address, lat/lng, category, website. **No ratings or reviews.** For fixture mode, pair it with **clearly labeled synthetic ratings and tips** so judges can always use the app without live calls. |
| **SPRINT · OpenStreetMap / Overpass** | **Detours POIs for the MVP** (one build-time query, committed as a fixture) | ODbL, attribution required ("© OpenStreetMap contributors") | Overpass API at overpass-api.de (fair use: one query, descriptive User-Agent) | ✅ | No ratings in OSM. The build script adds **seeded synthetic ratings and review dates**, every feature has `demo_data: true`, and the UI labels them "Demo ratings". |
| **Google Places API (New)** | — | **Service Specific Terms (last modified Oct 15, 2026), Places API §14.2: "Customer must not use Google Maps Content from the Places API in conjunction with a non-Google map."** Only place IDs may be stored, and lat/lng for at most 30 days. | Ratings are an Enterprise SKU ($35 per 1,000 Nearby Search). Reviews are Enterprise + Atmosphere ($40 per 1,000), 1,000 free per month. | ❌ | **Disqualified by architecture:** Cartolage renders with MapLibre + OpenFreeMap, which is a non-Google map. Using Google Places would mean rendering Detours on Google Maps, breaking the shared skeleton. See ADR-003. |
| **Yelp Fusion API** | — | Moved to paid plans | — | ❌ | Not evaluated further, given cost and a viable alternative. |

---

## Retrieval log

Add a row every time you download or refresh data.

| Date | Source | Area / query | Output file | Rows / size | Checksum | Notes |
|---|---|---|---|---|---|---|
| | | | | | | |

## Required attributions (show in-app, in exports, README, and video)

- Map tiles: OpenFreeMap © OpenMapTiles, data © OpenStreetMap contributors
- Canopy: Meta & World Resources Institute, High Resolution Canopy Height Maps v2 (CC BY 4.0) *(or the USGS/USFS source actually used)*
- Demographics: US Census Bureau, American Community Survey 2020–2024 5-year estimates
- Solar: NREL PVWatts / NSRDB
- Buildings: Microsoft Global ML Building Footprints (CDLA Permissive 2.0)
- Places: Tripadvisor (logo and bubble ratings, per its Display Requirements); OpenStreetMap contributors (demo fallback)
