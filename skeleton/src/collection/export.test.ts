import { describe, expect, it } from 'vitest';
import { exportCsv, exportJson, type CsvColumn } from './export';
import type { Collection } from './types';

interface Item {
  name: string;
  score: number;
}

const collection: Collection<Item> = {
  buckets: [
    { id: 'first', label: 'First', itemIds: ['b', 'a'] },
    { id: 'second', label: 'Second', itemIds: ['c'] },
  ],
  items: {
    a: { name: 'Alpha', score: 10 },
    b: { name: 'Say "hi", friend', score: 20 },
    c: { name: 'Gamma', score: 30 },
  },
};

const meta = { attributions: ['Source One', 'Source Two'] };

const columns: CsvColumn<Item>[] = [
  { header: 'name', value: (i) => i.name },
  { header: 'score', value: (i) => i.score },
];

describe('exportCsv', () => {
  it('matches the golden string (quoting, CRLF, attribution row)', () => {
    const expected = [
      'bucket,position,id,name,score',
      'first,1,b,"Say ""hi"", friend",20',
      'first,2,a,Alpha,10',
      'second,1,c,Gamma,30',
      '# Attribution: Source One; Source Two',
    ].join('\r\n');
    expect(exportCsv(collection, meta, columns)).toBe(expected);
  });

  it('uses CRLF only, never a bare LF', () => {
    const out = exportCsv(collection, meta, columns);
    expect(out.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
  });
});

describe('exportJson', () => {
  it('keeps bucket order, item order, and attributions', () => {
    const parsed: unknown = JSON.parse(exportJson(collection, meta));
    expect(parsed).toEqual({
      attributions: ['Source One', 'Source Two'],
      buckets: [
        {
          id: 'first',
          label: 'First',
          items: [
            { id: 'b', name: 'Say "hi", friend', score: 20 },
            { id: 'a', name: 'Alpha', score: 10 },
          ],
        },
        { id: 'second', label: 'Second', items: [{ id: 'c', name: 'Gamma', score: 30 }] },
      ],
    });
  });
});
