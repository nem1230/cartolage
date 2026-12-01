export type RecommendationType =
  | 'Plant trees'
  | 'Rooftop solar'
  | 'Both'
  | 'Built shade'
  | 'Protect canopy';

export interface TractMetrics {
  canopyGap: number;
  solarOpportunity: number;
}

export function median(values: readonly number[]): number {
  if (values.length === 0) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

export function classifyTract(tract: TractMetrics, medians: TractMetrics): RecommendationType {
  if (tract.canopyGap === 0) return 'Protect canopy';
  const gapHigh = tract.canopyGap >= medians.canopyGap;
  const solarHigh = tract.solarOpportunity >= medians.solarOpportunity;
  if (gapHigh && solarHigh) return 'Both';
  if (gapHigh) return 'Plant trees';
  if (solarHigh) return 'Rooftop solar';
  return 'Built shade';
}

const MAX_REASON_LENGTH = 200;

function fmt(value: number): string {
  return Number.isFinite(value) ? value.toFixed(1) : 'n/a';
}

export function reasonFor(tract: TractMetrics, medians: TractMetrics): string {
  const gapSide = tract.canopyGap >= medians.canopyGap ? 'at or above' : 'below';
  const solarSide = tract.solarOpportunity >= medians.solarOpportunity ? 'at or above' : 'below';
  const reason =
    `Canopy gap ${fmt(tract.canopyGap)} pts is ${gapSide} the citywide median (${fmt(medians.canopyGap)}); ` +
    `solar opportunity ${fmt(tract.solarOpportunity)} is ${solarSide} the median (${fmt(medians.solarOpportunity)}).`;
  const clean = reason.replace(/[\r\n]+/g, ' ');
  return clean.length <= MAX_REASON_LENGTH ? clean : clean.slice(0, MAX_REASON_LENGTH);
}

export function recommendFor(
  tracts: readonly { id: string; canopyGap: number; solarOpportunity: number }[],
): Map<string, { type: RecommendationType; reason: string }> {
  const medians: TractMetrics = {
    canopyGap: median(tracts.map((t) => t.canopyGap)),
    solarOpportunity: median(tracts.map((t) => t.solarOpportunity)),
  };
  const result = new Map<string, { type: RecommendationType; reason: string }>();
  for (const tract of tracts) {
    result.set(tract.id, {
      type: classifyTract(tract, medians),
      reason: reasonFor(tract, medians),
    });
  }
  return result;
}
