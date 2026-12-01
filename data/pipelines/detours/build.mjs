// Detours demo-data build script. Run by a human operator only:
//   node data/pipelines/detours/build.mjs
// Agents and automated tests never run main() against Overpass; tests call the exported
// functions directly with a mocked `fetchImpl`.
//
// Output: apps/detours/public/data/places.geojson. Places come from OpenStreetMap (ODbL).
// Ratings, review counts, and review dates are SYNTHETIC (seeded by osm_id) and flagged
// `demo_data: true`. No Tripadvisor content is used here.

import { fileURLToPath } from 'node:url';

export const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';
export const USER_AGENT = 'cartolage-detours-build/1.0 (demo data build; https://github.com/cartolage)';

/** [lng, lat] of Phoenix. */
export const PHOENIX_CENTER = [-112.074, 33.4484];
export const RADIUS_MI = 60;
export const METERS_PER_MILE = 1609.344;
export const MAX_PER_CATEGORY = 100;
export const REVIEW_WINDOW_DAYS = 730;
export const MAX_REVIEW_DATES = 5;

/** [osm key, osm value, category] */
export const TAG_CATEGORIES = [
  ['amenity', 'restaurant', 'food'],
  ['amenity', 'cafe', 'food'],
  ['tourism', 'museum', 'attractions'],
  ['tourism', 'gallery', 'attractions'],
  ['tourism', 'attraction', 'attractions'],
  ['tourism', 'viewpoint', 'attractions'],
  ['leisure', 'park', 'attractions'],
];

export const CATEGORIES = ['food', 'attractions'];

/** Overpass QL: named nodes within RADIUS_MI of Phoenix for the seven tags. */
export function buildOverpassQuery() {
  const [lng, lat] = PHOENIX_CENTER;
  const radiusM = Math.round(RADIUS_MI * METERS_PER_MILE);
  const clauses = TAG_CATEGORIES.map(
    ([key, value]) => `  node(32.58,-113.11,34.32,-111.03)["name"]["${key}"="${value}"];`,
  );
  return `[out:json][timeout:180];\n(\n${clauses.join('\n')}\n);\nout body;`;
}

/** 'food' | 'attractions' | null (null means the element is dropped). */
export function mapCategory(tags) {
  if (!tags || typeof tags !== 'object') return null;
  for (const [key, value, category] of TAG_CATEGORIES) {
    if (tags[key] === value) return category;
  }
  return null;
}

function isValidLngLat(lng, lat) {
  return (
    typeof lng === 'number' &&
    typeof lat === 'number' &&
    Number.isFinite(lng) &&
    Number.isFinite(lat) &&
    lng >= -180 &&
    lng <= 180 &&
    lat >= -90 &&
    lat <= 90
  );
}

/** xmur3 string hash: returns a function producing 32-bit seeds. */
function xmur3(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  };
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic PRNG in [0, 1) keyed by osm_id. */
export function seededRandom(osmId) {
  return mulberry32(xmur3(String(osmId))());
}

function isoDate(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

function syntheticRatings(osmId, now) {
  const rand = seededRandom(osmId);
  const rating = 1 + Math.round(rand() * 40) / 10; // one decimal, [1, 5]
  const numReviews = Math.floor(rand() * rand() * 2000); // skewed toward small counts
  const dateCount = Math.min(Math.floor(rand() * (MAX_REVIEW_DATES + 1)), numReviews);
  const nowMs = now.getTime();
  const dates = [];
  for (let i = 0; i < dateCount; i++) {
    const daysAgo = Math.floor(rand() * REVIEW_WINDOW_DAYS);
    dates.push(nowMs - daysAgo * 86_400_000);
  }
  dates.sort((a, b) => b - a);
  return { rating, numReviews, reviewDates: dates.map(isoDate) };
}

/**
 * Converts one Overpass element to a Place Feature (without `id`), or null when it has no
 * name, no mapped category, or invalid [lng, lat]. `index` is accepted for call-site symmetry.
 */
export function toPlaceFeature(element, now = new Date(), _index = 0) {
  if (!element || typeof element !== 'object') return null;
  const tags = element.tags;
  const name = typeof tags?.name === 'string' ? tags.name.trim() : '';
  if (name === '') return null;
  const category = mapCategory(tags);
  if (category === null) return null;
  const lng = element.lon;
  const lat = element.lat;
  if (!isValidLngLat(lng, lat)) return null;
  const osmId = element.id;
  if (osmId === undefined || osmId === null) return null;
  const { rating, numReviews, reviewDates } = syntheticRatings(osmId, now);
  return {
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [lng, lat] },
    properties: {
      name,
      category,
      rating,
      num_reviews: numReviews,
      review_dates: reviewDates,
      osm_id: osmId,
      demo_data: true,
    },
  };
}

/**
 * Builds the FeatureCollection: at most MAX_PER_CATEGORY Places per category in element order,
 * sequential positive integer Feature.id from 1.
 */
export function buildPlacesFile(elements, now) {
  const counts = { food: 0, attractions: 0 };
  const kept = [];
  (Array.isArray(elements) ? elements : []).forEach((element, index) => {
    const feature = toPlaceFeature(element, now, index);
    if (feature === null) return;
    const category = feature.properties.category;
    if (counts[category] >= MAX_PER_CATEGORY) return;
    counts[category] += 1;
    kept.push(feature);
  });
  const features = kept.map((feature, i) => ({
    type: 'Feature',
    id: i + 1,
    geometry: feature.geometry,
    properties: feature.properties,
  }));
  return { featureCollection: { type: 'FeatureCollection', features }, counts };
}

const DEFAULT_OUT_PATH = fileURLToPath(
  new URL('../../../apps/detours/public/data/places.geojson', import.meta.url),
);

async function defaultWriteFile(path, text) {
  const { mkdir, writeFile } = await import('node:fs/promises');
  const { dirname } = await import('node:path');
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, text, 'utf8');
}

function errorMessage(err) {
  return err instanceof Error ? err.message : String(err);
}

/**
 * Runs the build with one Overpass request. All side effects are injectable:
 * { fetchImpl, writeFile(path, text), now(), log(msg), outPath }.
 * Resolves to { exitCode, counts? }. On a network error or non-OK status it prints the
 * failure, resolves with a non-zero exitCode, and writes nothing.
 */
export async function main(deps = {}) {
  const {
    fetchImpl = fetch,
    writeFile = defaultWriteFile,
    now = () => new Date(),
    log = console.log,
    outPath = DEFAULT_OUT_PATH,
  } = deps;

  let response;
  try {
    response = await fetchImpl(OVERPASS_URL, {
      method: 'POST',
      headers: {
        'User-Agent': USER_AGENT,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ data: buildOverpassQuery() }).toString(),
    });
  } catch (err) {
    log(`Overpass request failed: network error: ${errorMessage(err)}`);
    return { exitCode: 1 };
  }
  if (!response.ok) {
    log(`Overpass request failed: HTTP ${response.status}`);
    return { exitCode: 1 };
  }

  let body;
  try {
    body = await response.json();
  } catch (err) {
    log(`Overpass response is not valid JSON: ${errorMessage(err)}`);
    return { exitCode: 1 };
  }
  if (!body || !Array.isArray(body.elements)) {
    log('Overpass response has no elements array.');
    return { exitCode: 1 };
  }

  const { featureCollection, counts } = buildPlacesFile(body.elements, now());
  await writeFile(outPath, JSON.stringify(featureCollection));
  for (const category of CATEGORIES) {
    log(`${category}: ${counts[category]}`);
  }
  return { exitCode: 0, counts };
}

const invokedDirectly =
  typeof process.argv[1] === 'string' && fileURLToPath(import.meta.url) === process.argv[1];
if (invokedDirectly) {
  main()
    .then((result) => {
      process.exitCode = result.exitCode;
    })
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    });
}
