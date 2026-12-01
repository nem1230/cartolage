import type { Contribution, ScoredItem, ScoringModel } from './types.ts';
import { ZeroWeightsError } from './types.ts';

export function defaultWeights<F>(model: ScoringModel<F>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const f of model.factors) out[f.id] = f.defaultWeight;
  return out;
}

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);

export function scoreItems<F>(
  items: readonly F[],
  model: ScoringModel<F>,
  weights: Record<string, number>,
  getId: (item: F) => string,
): ScoredItem<F>[] {
  // 1. Validate weights.
  let total = 0;
  for (const f of model.factors) {
    const w = weights[f.id] ?? 0;
    if (!Number.isFinite(w) || w < 0) {
      throw new ZeroWeightsError(`Invalid weight for factor "${f.id}": ${String(w)}.`);
    }
    total += w;
  }
  if (!(total > 0)) throw new ZeroWeightsError();

  // 2. Raw values (non-finite treated as missing) and per-factor min/max.
  const raws: (number | null)[][] = model.factors.map((f) =>
    items.map((it) => {
      const v = f.value(it);
      return v !== null && Number.isFinite(v) ? v : null;
    }),
  );
  const ranges = raws.map((col) => {
    let min = Infinity;
    let max = -Infinity;
    for (const v of col) {
      if (v === null) continue;
      if (v < min) min = v;
      if (v > max) max = v;
    }
    return { min, max };
  });

  // 3-5. Normalize, weight, sum.
  const scored: ScoredItem<F>[] = items.map((item, i) => {
    const norms: (number | null)[] = model.factors.map((f, j) => {
      const raw = raws[j]![i]!;
      if (raw === null) return null;
      const { min, max } = ranges[j]!;
      let n: number;
      if (f.normalize === 'minmax') {
        n = max === min ? 0.5 : (raw - min) / (max - min);
      } else {
        n = clamp01(raw);
      }
      if (f.direction === 'lower-is-better') n = 1 - n;
      return clamp01(n);
    });

    let presentSum = 0;
    model.factors.forEach((f, j) => {
      if (norms[j] !== null) presentSum += weights[f.id] ?? 0;
    });

    let score = 0;
    const contributions: Contribution[] = model.factors.map((f, j) => {
      const normalized = norms[j]!;
      const weight = weights[f.id] ?? 0;
      if (normalized === null) {
        return { factorId: f.id, raw: null, normalized: null, weight, effectiveWeight: 0, points: 0, missing: true };
      }
      const effectiveWeight = presentSum > 0 ? weight / presentSum : 0;
      const points = 100 * effectiveWeight * normalized;
      score += points;
      return { factorId: f.id, raw: raws[j]![i]!, normalized, weight, effectiveWeight, points, missing: false };
    });

    // Floating-point rounding can push the sum marginally outside [0, 100].
    score = Math.min(100, Math.max(0, score));
    return { item, id: getId(item), score, rank: 0, contributions };
  });

  // 6. Sort by score desc, id asc; assign ranks.
  scored.sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return scored.map((s, k) => ({ ...s, rank: k + 1 }));
}
