import { describe, expect, it } from 'vitest';
import { addItem, createCollection } from '@cartolage/skeleton';
import type { Collection, ScoredItem } from '@cartolage/skeleton';
import type { TractItem } from '../adapters/tract-item';
import { buildShortlistCsv } from './shortlist-csv';

const ATTRIBUTION = 'Invented Attribution Co.';

function tract(id: string, tractId: string, rec: TractItem['recommendation_type']): TractItem {
  return {
    id,
    tract_id: tractId,
    canopy_pct: 10,
    income_per_capita: 20000,
    bipoc_pct: 50,
    sfr_share_pct: 40,
    solar_opportunity: 30,
    recommendation_type: rec,
  };
}

function scored(item: TractItem, score: number, rank: number): ScoredItem<TractItem> {
  return { item, id: item.id, score, rank, contributions: [] };
}

function buildCollection(a: TractItem, b: TractItem): Collection<TractItem> {
  let c = createCollection<TractItem>([
    { id: 'p1', label: 'Phase 1' },
    { id: 'p2', label: 'Phase 2' },
  ]);
  const r1 = addItem(c, 'p1', a.id, a);
  if (!r1.ok) throw new Error('setup');
  c = r1.value;
  const r2 = addItem(c, 'p2', b.id, b);
  if (!r2.ok) throw new Error('setup');
  return r2.value;
}

describe('buildShortlistCsv', () => {
  const a = tract('1', '17', 'Plant trees');
  const b = tract('2', '42', 'Both');
  const collection = buildCollection(a, b);

  it('matches the golden CSV', () => {
    const csv = buildShortlistCsv(collection, [scored(a, 80, 1), scored(b, 55.5, 2)], ATTRIBUTION);
    expect(csv).toBe(
      [
        'bucket,position,id,tract_id,label,priority_score,rank,recommendation_type,phase',
        'p1,1,1,17,Tract area 17,80,1,Plant trees,Phase 1',
        'p2,1,2,42,Tract area 42,55.5,2,Both,Phase 2',
        '# Attribution: Invented Attribution Co.',
      ].join('\r\n'),
    );
  });

  it('uses the passed ranking for score and rank', () => {
    const csv = buildShortlistCsv(collection, [scored(a, 10, 2), scored(b, 90, 1)], ATTRIBUTION);
    const lines = csv.split('\r\n');
    expect(lines[1]).toBe('p1,1,1,17,Tract area 17,10,2,Plant trees,Phase 1');
    expect(lines[2]).toBe('p2,1,2,42,Tract area 42,90,1,Both,Phase 2');
  });

  it('writes empty fields and the Not enough data text, never null/undefined/NaN', () => {
    const nd: TractItem = {
      ...tract('3', '55', 'Not enough data'),
      canopy_pct: null,
      income_per_capita: null,
      bipoc_pct: null,
      solar_opportunity: null,
    };
    const c = buildCollection(nd, b);
    const csv = buildShortlistCsv(c, [scored(nd, Number.NaN, 1), scored(b, 55.5, 2)], ATTRIBUTION);
    const lines = csv.split('\r\n');
    expect(lines[1]).toBe('p1,1,3,55,Tract area 55,,1,Not enough data,Phase 1');
    expect(lines[2]).toBe('p2,1,2,42,Tract area 42,55.5,2,Both,Phase 2');
    expect(csv).not.toMatch(/null|undefined|NaN/);

    // Tract absent from the ranking: score and rank cells are empty.
    const csv2 = buildShortlistCsv(c, [scored(b, 55.5, 2)], ATTRIBUTION);
    expect(csv2.split('\r\n')[1]).toBe('p1,1,3,55,Tract area 55,,,Not enough data,Phase 1');
    expect(csv2).not.toMatch(/null|undefined|NaN/);
  });

  it('ignores the adapter priority_score on the item', () => {
    const withDefault = { ...a, priority_score: 99 };
    const c = buildCollection(withDefault, b);
    const csv = buildShortlistCsv(c, [scored(withDefault, 12, 3), scored(b, 5, 4)], ATTRIBUTION);
    expect(csv.split('\r\n')[1]).toContain(',12,3,');
  });
});

describe('duplicate add', () => {
  it('returns an error and leaves the collection unchanged', () => {
    const a = tract('1', '17', 'Plant trees');
    const c = buildCollection(a, tract('2', '42', 'Both'));
    const before = JSON.stringify(c);
    const result = addItem(c, 'p2', a.id, a);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('DUPLICATE_ITEM');
    expect(JSON.stringify(c)).toBe(before);
  });
});
