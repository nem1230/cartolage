import type { Collection } from './types';
import { formatCsv } from './csv';

export interface ExportMeta {
  attributions: string[];
}

export interface CsvColumn<T> {
  header: string;
  value: (item: T) => string | number;
}

export function exportJson<T>(c: Collection<T>, meta: ExportMeta): string {
  const out = {
    attributions: meta.attributions,
    buckets: c.buckets.map((b) => ({
      id: b.id,
      label: b.label,
      items: b.itemIds.map((id) => ({ id, ...(c.items[id] as object) })),
    })),
  };
  return JSON.stringify(out, null, 2);
}

export function exportCsv<T>(
  c: Collection<T>,
  meta: ExportMeta,
  columns: readonly CsvColumn<T>[],
): string {
  const rows: string[][] = [['bucket', 'position', 'id', ...columns.map((col) => col.header)]];
  for (const b of c.buckets) {
    b.itemIds.forEach((id, i) => {
      const item = c.items[id] as T;
      rows.push([b.id, String(i + 1), id, ...columns.map((col) => String(col.value(item)))]);
    });
  }
  rows.push([`# Attribution: ${meta.attributions.join('; ')}`]);
  return formatCsv(rows);
}
