# Detours

Detours ranks restaurants and attractions around downtown Phoenix and builds a 1–3 day itinerary. It is built on the Cartolage skeleton. See the [root README](../../README.md) for the whole project.

## What it does

- **Ranked places.** The score combines quality, recent review activity, distance, and food and attractions interest.
  - Quality is a Bayesian rating: a place with few reviews is pulled toward its category's average, so a 5.0 from three reviewers counts for less than a 5.0 from hundreds.
  - Recent activity decays with a 180-day half-life.
  - A "Why ranked" table shows each factor's points.
- **Radius.** The slider runs 3–10 mi and opens at 3. Live Tripadvisor data covers 3 mi or less. Above 3 mi the app uses demo data and says so in a banner.
- **Itinerary.**
  - Pick 1–3 days and press Auto-plan to fill each day between 09:00 and 18:00, or add places one at a time with "Add to Day N".
  - Stops can be reordered by drag and drop, by keyboard (Space, arrow keys, Space), or with move buttons.
  - Stops that run past the end of the day are flagged. The itinerary exports as JSON.
- **Live data with a labeled fallback.** If the live function fails, hits a limit, has no key, or the radius is over 3 mi, the app loads demo data. It shows "Demo data: live Tripadvisor ratings unavailable." and labels every rating "Demo ratings".

## Run it

From the repo root:

```sh
pnpm install
pnpm --filter detours dev                    # demo data (no function running)
pnpm dlx netlify-cli dev --cwd apps/detours  # with the live places function
pnpm --filter detours build                  # production build into apps/detours/dist
```

Live mode needs `TRIPADVISOR_API_KEY` and, for a domain-restricted key, `TRIPADVISOR_REFERER`. Both are server-side only, read by the Netlify Function in `netlify/functions/places/`. Never prefix them with `VITE_`.

## Data

- **Tripadvisor Terra API (live mode):** ratings, review counts, recent review dates, bubble rating images, and listing links. It is called only from the Netlify Function. Only `location_id` may be cached; no other Tripadvisor content is stored anywhere. The app shows Tripadvisor attribution wherever this data appears.
- **OpenStreetMap via Overpass (demo mode):** `public/data/places.geojson`, built by `node data/pipelines/detours/build.mjs`. © OpenStreetMap contributors (ODbL). Ratings and review dates in this file are seeded synthetic values, marked `demo_data: true`.
- **Basemap:** OpenFreeMap © OpenMapTiles, data © OpenStreetMap contributors.

Full terms are in [data/SOURCES.md](../../data/SOURCES.md).
