export const UNAVAILABLE = 'unavailable';

export interface AboutRow {
  id: string;
  label: string;
  value: string;
}

interface SourceEntry {
  url?: unknown;
  retrievedAt?: unknown;
}

const SOURCE_LABELS: ReadonlyArray<readonly [string, string]> = [
  ['layer1', 'Shade Study layer 1 (tree canopy)'],
  ['layer2', 'Shade Study layer 2 (single-family residential share)'],
  ['layer4', 'Shade Study layer 4 (% people of color)'],
  ['layer5', 'Shade Study layer 5 (per-capita income)'],
  ['pvwatts', 'NREL PVWatts v8'],
];

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

function str(v: unknown): string | null {
  return typeof v === 'string' && v.length > 0 ? v : null;
}

function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/**
 * Turns the build manifest (or null when it failed to load) into display rows.
 * A missing value yields `unavailable` for that row only.
 */
export function buildAboutRows(manifest: unknown): AboutRow[] {
  const root = isRecord(manifest) ? manifest : {};
  const sources = isRecord(root.sources) ? root.sources : {};
  const assumptions = isRecord(root.assumptions) ? root.assumptions : {};
  const rows: AboutRow[] = [];

  for (const [key, label] of SOURCE_LABELS) {
    const entry: SourceEntry = isRecord(sources[key]) ? (sources[key] as SourceEntry) : {};
    rows.push({ id: `${key}-url`, label: `${label}: source URL`, value: str(entry.url) ?? UNAVAILABLE });
    rows.push({
      id: `${key}-date`,
      label: `${label}: retrieval date`,
      value: str(entry.retrievedAt) ?? UNAVAILABLE,
    });
  }

  const shade = num(assumptions.canopyShadeFactor);
  rows.push({
    id: 'canopy-shading-factor',
    label: 'Canopy shading factor (reduces solar opportunity, unitless 0-1)',
    value: shade === null ? UNAVAILABLE : String(shade),
  });

  const target = isRecord(assumptions.targetCanopyPercentage) ? assumptions.targetCanopyPercentage : {};
  const targetValue = num(target.value);
  const targetSource = str(target.source);
  rows.push({
    id: 'target-canopy',
    label: 'Target canopy',
    value: targetValue === null ? UNAVAILABLE : `assumed target canopy: ${targetValue}%`,
  });
  rows.push({
    id: 'target-canopy-source',
    label: 'Target canopy source',
    value: targetSource ?? UNAVAILABLE,
  });

  const kwh = isRecord(assumptions.kWhPerKw) ? assumptions.kWhPerKw : {};
  const kwhValue = num(kwh.value);
  rows.push({
    id: 'kwh-per-kw',
    label: 'Citywide solar context',
    value:
      kwhValue === null
        ? UNAVAILABLE
        : `each kW of rooftop panels produces about ${Math.round(kwhValue).toLocaleString('en-US')} kWh per year in Phoenix`,
  });

  return rows;
}

export interface FactorWeightInput {
  id: string;
  label: string;
  defaultWeight: number;
}

/** One row per scoring factor: its label and default weight. */
export function buildFactorRows(factors: ReadonlyArray<FactorWeightInput>): AboutRow[] {
  return factors.map((f) => ({ id: f.id, label: f.label, value: `default weight ${f.defaultWeight}` }));
}
