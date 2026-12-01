import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { arbPopulatedCollection } from '../testing/collection';
import type { ExportItem } from '../testing/collection';
import { exportCsv, exportJson, parseCsv } from './index';
import type { CsvColumn } from './index';

const columns: CsvColumn<ExportItem>[] = [
  { header: 'name', value: (i) => i.name },
  { header: 'note', value: (i) => i.note },
];

const arbAttributions = fc.array(fc.string({ maxLength: 20 }), { maxLength: 5 });

describe('exports', () => {
  // Feature: skeleton-core, Property 16: Exports preserve order and attribution
  it('Property 16: JSON export preserves bucket/item order and attributions', () => {
    // **Validates: Requirements 6.8, 6.9**
    fc.assert(
      fc.property(arbPopulatedCollection, arbAttributions, (c, attributions) => {
        const parsed = JSON.parse(exportJson(c, { attributions })) as {
          attributions: string[];
          buckets: { id: string; label: string; items: ({ id: string } & ExportItem)[] }[];
        };
        expect(parsed.attributions).toEqual(attributions);
        expect(parsed.buckets.map((b) => b.id)).toEqual(c.buckets.map((b) => b.id));
        expect(parsed.buckets.map((b) => b.label)).toEqual(c.buckets.map((b) => b.label));
        c.buckets.forEach((b, bi) => {
          const items = parsed.buckets[bi]?.items ?? [];
          expect(items.map((it) => it.id)).toEqual(b.itemIds);
          items.forEach((it) => {
            const orig = c.items[it.id];
            expect(it.name).toBe(orig?.name);
            expect(it.note).toBe(orig?.note);
          });
        });
      }),
      { numRuns: 200 },
    );
  });

  // Feature: skeleton-core, Property 16: Exports preserve order and attribution
  it('Property 16: CSV export round-trips rows, order, and trailing attribution row', () => {
    // **Validates: Requirements 6.8, 6.9**
    fc.assert(
      fc.property(arbPopulatedCollection, arbAttributions, (c, attributions) => {
        const rows = parseCsv(exportCsv(c, { attributions }, columns));

        const expected: string[][] = [['bucket', 'position', 'id', 'name', 'note']];
        for (const b of c.buckets) {
          b.itemIds.forEach((id, i) => {
            const item = c.items[id];
            expected.push([b.id, String(i + 1), id, item?.name ?? '', item?.note ?? '']);
          });
        }
        expect(rows.slice(0, -1)).toEqual(expected);

        const last = rows[rows.length - 1];
        expect(last).toEqual([`# Attribution: ${attributions.join('; ')}`]);
      }),
      { numRuns: 200 },
    );
  });
});
