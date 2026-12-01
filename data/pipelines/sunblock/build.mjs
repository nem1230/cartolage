// Sunblock data build script. Run by a human operator only:
//   node data/pipelines/sunblock/build.mjs
// Agents and automated tests never run main() against live services; tests call the exported
// functions directly with a mocked `fetchImpl`.

import { fileURLToPath } from 'node:url';
import { booleanPointInPolygon } from '@turf/boolean-point-in-polygon';
import { pointOnFeature } from '@turf/point-on-feature';

export const BASE_URL =
  'https://maps.phoenix.gov/pub/rest/services/Public/Shade_Study_Data_CMO_OHR/MapServer';

// Phoenix Tree and Shade Master Plan citywide canopy goal (%). An assumed target, not a per-tract measurement.
export const TARGET_CANOPY_PERCENTAGE = 25;

export const ASSUMPTIONS = {
  canopyShadeFactor: 0.5,
};

export const MISSING_VALUE_RULE =
  'A Tract with no containing feature in a layer, or with a null or non-numeric source value, carries null for that field.';

// Every field name the script expects, by layer. If the city renames a field, edit it here.
// tractId is null for every layer: no field is shared across layers, so layers 2/4/5 are joined to
// the layer 1 polygons by geometry. Layer 1 `OBJECTID` is read directly, not via FIELD_MAP.
export const FIELD_MAP = {
  1: { canopyPct: 'TREE_PCT_N', tractId: null },
  2: { sfrSharePct: 'NEW_SFABVE', tractId: null },
  4: { bipocPct: 'QMINORITY', tractId: null },
  5: { incomePerCapita: 'PERCAP', tractId: null },
};

export const LAYER_IDS = [1, 2, 4, 5];

export class MissingFieldError extends Error {
  constructor(layerId, category, fieldName, discoveredFields) {
    super(
      `Layer ${layerId} is missing the ${category} field "${fieldName}". ` +
        `Layer ${layerId} returned: ${discoveredFields.join(', ')}`,
    );
    this.name = 'MissingFieldError';
    this.layerId = layerId;
    this.category = category;
    this.fieldName = fieldName;
    this.discoveredFields = discoveredFields;
  }
}

export class ExceededTransferLimitError extends Error {
  constructor(layerId) {
    super(`Layer ${layerId} feature query exceeded the server transfer limit (exceededTransferLimit).`);
    this.name = 'ExceededTransferLimitError';
    this.layerId = layerId;
  }
}

export class LayerRequestError extends Error {
  /** @param requestType 'field discovery' | 'feature query' */
  constructor(layerId, requestType, reason) {
    super(`Layer ${layerId} ${requestType} failed: ${reason}`);
    this.name = 'LayerRequestError';
    this.layerId = layerId;
    this.requestType = requestType;
    this.reason = reason;
  }
}

export function buildFieldsUrl(baseUrl, layerId) {
  return `${baseUrl}/${layerId}?f=pjson`;
}

export function buildQueryUrl(baseUrl, layerId) {
  return `${baseUrl}/${layerId}/query?where=1%3D1&outFields=*&outSR=4326&f=geojson`;
}

async function requestJson(url, layerId, requestType, fetchImpl) {
  let response;
  try {
    response = await fetchImpl(url);
  } catch (err) {
    throw new LayerRequestError(layerId, requestType, `network error: ${errorMessage(err)}`);
  }
  if (!response.ok) {
    throw new LayerRequestError(layerId, requestType, `HTTP ${response.status}`);
  }
  try {
    return await response.json();
  } catch (err) {
    throw new LayerRequestError(layerId, requestType, `response is not valid JSON: ${errorMessage(err)}`);
  }
}

function errorMessage(err) {
  return err instanceof Error ? err.message : String(err);
}

/** Requests `?f=pjson` for one layer and returns its field names. */
export async function discoverLayerFields(baseUrl, layerId, fetchImpl = fetch) {
  const body = await requestJson(buildFieldsUrl(baseUrl, layerId), layerId, 'field discovery', fetchImpl);
  if (body === null || typeof body !== 'object' || !Array.isArray(body.fields)) {
    throw new LayerRequestError(layerId, 'field discovery', 'response has no "fields" array');
  }
  const fields = body.fields
    .map((f) => (f !== null && typeof f === 'object' ? f.name : undefined))
    .filter((name) => typeof name === 'string');
  return { layerId, fields };
}

/**
 * Checks that every required field exists in the discovered list.
 * `requiredFieldNames` maps a category (for example `canopyPct`) to a field name; null/undefined
 * entries (such as `tractId: null`) are not required.
 * Throws MissingFieldError for the first missing field.
 */
export function validateFieldMap(layerId, discoveredFields, requiredFieldNames) {
  for (const [category, fieldName] of Object.entries(requiredFieldNames)) {
    if (fieldName === null || fieldName === undefined) continue;
    if (!discoveredFields.includes(fieldName)) {
      throw new MissingFieldError(layerId, category, fieldName, discoveredFields);
    }
  }
}

/** Formats every layer's discovered fields so the operator can edit FIELD_MAP (Requirement 1.7). */
export function formatFieldListing(discoveries) {
  return discoveries.map((d) => `Layer ${d.layerId} fields: ${d.fields.join(', ')}`).join('\n');
}

/** Queries all features of one layer as GeoJSON. Stops if the server truncated the response. */
export async function queryLayerFeatures(baseUrl, layerId, fetchImpl = fetch) {
  const body = await requestJson(buildQueryUrl(baseUrl, layerId), layerId, 'feature query', fetchImpl);
  if (body === null || typeof body !== 'object') {
    throw new LayerRequestError(layerId, 'feature query', 'response is not a JSON object');
  }
  const truncated =
    body.exceededTransferLimit === true ||
    (body.properties !== null &&
      typeof body.properties === 'object' &&
      body.properties.exceededTransferLimit === true);
  if (truncated) throw new ExceededTransferLimitError(layerId);
  if (!Array.isArray(body.features)) {
    throw new LayerRequestError(layerId, 'feature query', 'response has no "features" array');
  }
  return body.features;
}

/** One representative point (guaranteed on the polygon's surface) per Tract polygon, aligned with layer1Features. */
export function computeTractPoints(layer1Features) {
  return layer1Features.map((feature) => pointOnFeature(feature));
}

/**
 * Joins one layer (2, 4, or 5) to the layer 1 Tracts. For each Tract i, matches[i] is the FIRST feature, in
 * the layer's response order, whose Polygon or MultiPolygon contains Tract i's point (boundary counts as
 * inside), or null. Features with null geometry are skipped.
 * `objectIdAgreement` counts Tracts whose matched OBJECTID equals the Tract's OBJECTID; it is a
 * diagnostic and never stops the build.
 * Returns { matches: (Feature | null)[], objectIdAgreement: number }.
 */
export function joinTractsToLayer(layer1Features, tractPoints, layerFeatures) {
  const candidates = layerFeatures.filter(
    (f) => f !== null && typeof f === 'object' && f.geometry,
  );
  let objectIdAgreement = 0;
  const matches = tractPoints.map((point, i) => {
    const match = candidates.find((f) => booleanPointInPolygon(point, f)) ?? null;
    if (match !== null) {
      const matchedId = match.properties?.OBJECTID;
      if (matchedId !== undefined && matchedId === layer1Features[i]?.properties?.OBJECTID) {
        objectIdAgreement += 1;
      }
    }
    return match;
  });
  return { matches, objectIdAgreement };
}

export class NaNFieldError extends Error {
  constructor(tractId, field) {
    super(`Tract ${tractId} has a missing or non-numeric value for "${field}".`);
    this.name = 'NaNFieldError';
    this.tractId = tractId;
    this.field = field;
  }
}

export class DuplicateTractIdError extends Error {
  constructor(tractId) {
    super(`Duplicate tract_id "${tractId}" in layer 1.`);
    this.name = 'DuplicateTractIdError';
    this.tractId = tractId;
  }
}

export class InvalidObjectIdError extends Error {
  constructor(value) {
    super(`tract_id "${String(value)}" is not a canonical base-10 integer OBJECTID.`);
    this.name = 'InvalidObjectIdError';
    this.value = value;
  }
}

export class InvalidFeatureIdError extends Error {
  constructor(id) {
    super(`Feature id ${String(id)} is not a unique positive integer.`);
    this.name = 'InvalidFeatureIdError';
    this.id = id;
  }
}

export class PvwattsCallError extends Error {
  constructor(reason) {
    super(`PVWatts call failed: ${reason}`);
    this.name = 'PvwattsCallError';
    this.reason = reason;
  }
}

/**
 * Relative 0-100 solar opportunity index (not an energy estimate):
 * sfrSharePct * (1 - canopyShadeFactor * canopyFraction).
 * Returns null when sfrSharePct or canopyFraction is null (never NaN, never 0).
 */
export function computeSolarOpportunity({ sfrSharePct, canopyFraction, canopyShadeFactor }) {
  if (sfrSharePct === null || sfrSharePct === undefined) return null;
  if (canopyFraction === null || canopyFraction === undefined) return null;
  return sfrSharePct * (1 - canopyShadeFactor * canopyFraction);
}

/** Clamps finite values to [0, 100]. null/undefined give null. NaN passes through so validateNoNaN can report it. */
export function clampPercent(value) {
  if (value === null || value === undefined) return null;
  if (Number.isNaN(value)) return value;
  return Math.min(100, Math.max(0, value));
}

/** The value if it is a finite number, otherwise null (null, undefined, strings, NaN, Infinity). */
export function toNullableNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/**
 * One record per layer 1 polygon. `matchesByLayer` maps layer id (2, 4, 5) to the `matches` array from
 * joinTractsToLayer (first containing feature per Tract, or null). `tractPoints` is accepted for
 * alignment with the join and is not otherwise used. A missing match or a null or non-numeric source
 * value gives null for that field; no field is defaulted to 0. Non-null percentages are clamped to
 * [0, 100] before solar_opportunity is computed.
 * Returns { tracts, joinObjectIdAgreement: { layer2, layer4, layer5 }, missingCounts }.
 */
export function buildTracts({
  layer1Features,
  tractPoints,
  matchesByLayer,
  fieldMap = FIELD_MAP,
  canopyShadeFactor,
}) {
  const agreement = { 2: 0, 4: 0, 5: 0 };
  const readJoined = (layerId, index, field) => {
    const match = matchesByLayer[layerId]?.[index] ?? null;
    if (match === null) return null;
    const matchedId = match.properties?.OBJECTID;
    if (matchedId !== undefined && matchedId === layer1Features[index]?.properties?.OBJECTID) {
      agreement[layerId] += 1;
    }
    return toNullableNumber(match.properties?.[field]);
  };

  const tracts = layer1Features.map((feature, index) => {
    const props = feature.properties ?? {};
    const canopyPct = clampPercent(toNullableNumber(props[fieldMap[1].canopyPct]));
    const sfrSharePct = clampPercent(readJoined(2, index, fieldMap[2].sfrSharePct));
    const bipocPct = clampPercent(readJoined(4, index, fieldMap[4].bipocPct));
    const incomePerCapita = readJoined(5, index, fieldMap[5].incomePerCapita);

    return {
      tract_id: props.OBJECTID === undefined || props.OBJECTID === null ? null : String(props.OBJECTID),
      canopy_pct: canopyPct,
      income_per_capita: incomePerCapita,
      bipoc_pct: bipocPct,
      sfr_share_pct: sfrSharePct,
      solar_opportunity: computeSolarOpportunity({
        sfrSharePct,
        canopyFraction: canopyPct === null ? null : canopyPct / 100,
        canopyShadeFactor,
      }),
      geometry: feature.geometry,
    };
  });

  const missingCounts = {};
  for (const field of NUMERIC_TRACT_FIELDS) {
    missingCounts[field] = tracts.filter((t) => t[field] === null).length;
  }
  return {
    tracts,
    joinObjectIdAgreement: { layer2: agreement[2], layer4: agreement[4], layer5: agreement[5] },
    missingCounts,
  };
}

const NUMERIC_TRACT_FIELDS = [
  'canopy_pct',
  'income_per_capita',
  'bipoc_pct',
  'sfr_share_pct',
  'solar_opportunity',
];

/**
 * Throws NaNFieldError for NaN (or any non-finite or non-number, non-null value) in a numeric field,
 * for a null tract_id, and for a null Feature.id once ids are assigned. A null in any other field passes.
 */
export function validateNoNaN(tracts) {
  for (const tract of tracts) {
    if (tract.tract_id === null || tract.tract_id === undefined) {
      throw new NaNFieldError(tract.tract_id, 'tract_id');
    }
    if ('id' in tract && (tract.id === null || tract.id === undefined)) {
      throw new NaNFieldError(tract.tract_id, 'id');
    }
    for (const field of NUMERIC_TRACT_FIELDS) {
      const value = tract[field];
      if (value === null) continue;
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new NaNFieldError(tract.tract_id, field);
      }
    }
  }
}

export function validateNoDuplicateIds(tracts) {
  const seen = new Set();
  for (const tract of tracts) {
    if (seen.has(tract.tract_id)) throw new DuplicateTractIdError(tract.tract_id);
    seen.add(tract.tract_id);
  }
}

function isCanonicalIntegerString(value) {
  if (typeof value !== 'string') return false;
  const n = Number(value);
  return Number.isSafeInteger(n) && String(n) === value;
}

/** Sorts a copy numerically by tract_id and assigns ids 1..N. */
export function assignFeatureIds(tracts) {
  for (const tract of tracts) {
    if (!isCanonicalIntegerString(tract.tract_id)) throw new InvalidObjectIdError(tract.tract_id);
  }
  return [...tracts]
    .sort((a, b) => Number(a.tract_id) - Number(b.tract_id))
    .map((tract, index) => ({ ...tract, id: index + 1 }));
}

export function validateFeatureIds(tracts) {
  const seen = new Set();
  for (const tract of tracts) {
    const { id } = tract;
    if (typeof id !== 'number' || !Number.isInteger(id) || id <= 0 || seen.has(id)) {
      throw new InvalidFeatureIdError(id);
    }
    seen.add(id);
  }
}

export const PVWATTS_URL = 'https://developer.nlr.gov/api/pvwatts/v8.json';

export const TARGET_CANOPY_SOURCE =
  'Phoenix Tree and Shade Master Plan citywide canopy goal (assumed target, not a per-tract measurement)';

/** `sources` is { layer1, layer2, layer4, layer5, pvwatts }, each { url, retrievedAt }. */
export function buildManifest({
  sources,
  canopyShadeFactor,
  targetCanopyPercentage,
  kWhPerKw,
  tractCount,
  joinObjectIdAgreement,
  missingCounts,
}) {
  return {
    sources,
    assumptions: {
      canopyShadeFactor,
      targetCanopyPercentage: { value: targetCanopyPercentage, source: TARGET_CANOPY_SOURCE },
      kWhPerKw: { value: kWhPerKw, unit: 'kWh/kW/year' },
    },
    tractCount,
    joinObjectIdAgreement: {
      layer2: joinObjectIdAgreement.layer2,
      layer4: joinObjectIdAgreement.layer4,
      layer5: joinObjectIdAgreement.layer5,
    },
    missingCounts: Object.fromEntries(
      NUMERIC_TRACT_FIELDS.map((field) => [field, missingCounts[field]]),
    ),
    missingValueRule: MISSING_VALUE_RULE,
  };
}

/** One PVWatts v8 call for Phoenix. Returns { kWhPerKw }. Any failure throws PvwattsCallError. */
export async function fetchPvwatts({ apiKey, fetchImpl = fetch }) {
  const params = new URLSearchParams({
    api_key: apiKey,
    lat: '33.4484',
    lon: '-112.0740',
    system_capacity: '1',
    tilt: '20',
    azimuth: '180',
    losses: '14',
    array_type: '1',
    module_type: '0',
  });
  let response;
  try {
    response = await fetchImpl(`${PVWATTS_URL}?${params.toString()}`);
  } catch (err) {
    throw new PvwattsCallError(`network error: ${errorMessage(err)}`);
  }
  if (!response.ok) throw new PvwattsCallError(`HTTP ${response.status}`);
  let body;
  try {
    body = await response.json();
  } catch (err) {
    throw new PvwattsCallError(`response is not valid JSON: ${errorMessage(err)}`);
  }
  const value = body?.outputs?.ac_annual;
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new PvwattsCallError('response has no numeric outputs.ac_annual');
  }
  // system_capacity is 1 kW, so annual AC output (kWh) equals kWh per kW.
  return { kWhPerKw: value };
}

const DEFAULT_OUT_DIR = fileURLToPath(new URL('../../../apps/sunblock/public/data/', import.meta.url));

async function defaultWriteFile(path, text) {
  const { mkdir, writeFile } = await import('node:fs/promises');
  const { dirname } = await import('node:path');
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, text, 'utf8');
}

/**
 * Orchestrates the build. All side effects are injectable:
 * { fetchImpl, writeFile(path, text), env, now(), log(msg), outDir }.
 * Throws on any failure and writes neither file in that case.
 */
export async function main(deps = {}) {
  const {
    fetchImpl = fetch,
    writeFile = defaultWriteFile,
    env = process.env,
    now = () => new Date(),
    log = console.log,
    outDir = DEFAULT_OUT_DIR,
  } = deps;
  const retrievedAt = now().toISOString();

  // 1-2. Discover and validate fields for every layer. No feature query runs if any field is missing.
  const discoveries = [];
  for (const layerId of LAYER_IDS) {
    discoveries.push(await discoverLayerFields(BASE_URL, layerId, fetchImpl));
  }
  for (const d of discoveries) {
    try {
      validateFieldMap(d.layerId, d.fields, FIELD_MAP[d.layerId]);
    } catch (err) {
      log(formatFieldListing(discoveries));
      throw err;
    }
  }

  // 3. Query features.
  const features = {};
  for (const layerId of LAYER_IDS) {
    features[layerId] = await queryLayerFeatures(BASE_URL, layerId, fetchImpl);
  }

  // 4. Join layers 2, 4, 5 to the layer 1 Tracts: one point per Tract, reused for every layer.
  const tractPoints = computeTractPoints(features[1]);
  const matchesByLayer = {};
  for (const layerId of [2, 4, 5]) {
    matchesByLayer[layerId] = joinTractsToLayer(features[1], tractPoints, features[layerId]).matches;
  }

  // 5. PVWatts (context only).
  const { kWhPerKw } = await fetchPvwatts({ apiKey: env.NREL_API_KEY || 'DEMO_KEY', fetchImpl });

  // 6-7. Build, validate.
  const built = buildTracts({
    layer1Features: features[1],
    tractPoints,
    matchesByLayer,
    fieldMap: FIELD_MAP,
    canopyShadeFactor: ASSUMPTIONS.canopyShadeFactor,
  });
  validateNoNaN(built.tracts);
  validateNoDuplicateIds(built.tracts);

  // 8. Ids.
  const withIds = assignFeatureIds(built.tracts);
  validateFeatureIds(withIds);
  validateNoNaN(withIds); // a null Feature.id stops the run before anything is written

  // 9. Write.
  const sourceFor = (layerId) => ({ url: `${BASE_URL}/${layerId}`, retrievedAt });
  const manifest = buildManifest({
    sources: {
      layer1: sourceFor(1),
      layer2: sourceFor(2),
      layer4: sourceFor(4),
      layer5: sourceFor(5),
      pvwatts: { url: PVWATTS_URL, retrievedAt },
    },
    canopyShadeFactor: ASSUMPTIONS.canopyShadeFactor,
    targetCanopyPercentage: TARGET_CANOPY_PERCENTAGE,
    kWhPerKw,
    tractCount: withIds.length,
    joinObjectIdAgreement: built.joinObjectIdAgreement,
    missingCounts: built.missingCounts,
  });
  const collection = {
    type: 'FeatureCollection',
    features: withIds.map(({ id, geometry, ...properties }) => ({
      type: 'Feature',
      id,
      properties,
      geometry,
    })),
  };
  const base = outDir.endsWith('/') ? outDir : `${outDir}/`;
  await writeFile(`${base}tracts.geojson`, JSON.stringify(collection));
  await writeFile(`${base}manifest.json`, `${JSON.stringify(manifest, null, 2)}\n`);

  log(`Built ${withIds.length} tracts.`);
  for (const layerKey of ['layer2', 'layer4', 'layer5']) {
    log(
      `joinObjectIdAgreement ${layerKey}: ${manifest.joinObjectIdAgreement[layerKey]} of ${withIds.length}`,
    );
  }
  for (const field of NUMERIC_TRACT_FIELDS) {
    log(`missingCounts ${field}: ${manifest.missingCounts[field]}`);
  }
  return { collection, manifest };
}

const invokedDirectly =
  typeof process.argv[1] === 'string' && fileURLToPath(import.meta.url) === process.argv[1];
if (invokedDirectly) {
  main().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}
