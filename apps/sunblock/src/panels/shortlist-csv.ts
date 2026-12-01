import { exportCsv } from '@cartolage/skeleton';
import type { Collection, CsvColumn, ScoredItem } from '@cartolage/skeleton';
import type { TractItem } from '../adapters/tract-item';
import { tractLabel } from '../adapters/tract-item';

/**
 * Builds the shortlist CSV. `priority_score` and `rank` come from the live
 * ranking passed in (current weights at export time), never from the adapter's
 * default-weight `priority_score`.
 */
export function buildShortlistCsv(
  collection: Collection<TractItem>,
  items: readonly ScoredItem<TractItem>[],
  attribution: string,
): string {
  const scored = new Map<string, ScoredItem<TractItem>>();
  for (const s of items) scored.set(s.id, s);

  const phaseById = new Map<string, string>();
  for (const b of collection.buckets) {
    for (const id of b.itemIds) phaseById.set(id, b.label);
  }

  const cell = (v: string | number | null | undefined): string | number =>
    v === null || v === undefined || (typeof v === 'number' && !Number.isFinite(v)) ? '' : v;

  const columns: CsvColumn<TractItem>[] = [
    { header: 'tract_id', value: (t) => cell(t.tract_id) },
    { header: 'label', value: (t) => cell(tractLabel(t)) },
    { header: 'priority_score', value: (t) => cell(scored.get(t.id)?.score) },
    { header: 'rank', value: (t) => cell(scored.get(t.id)?.rank) },
    { header: 'recommendation_type', value: (t) => cell(t.recommendation_type) },
    { header: 'phase', value: (t) => cell(phaseById.get(t.id)) },
  ];

  return exportCsv(collection, { attributions: [attribution] }, columns);
}
