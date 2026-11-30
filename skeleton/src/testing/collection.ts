import fc from 'fast-check';
import { addItem, createCollection } from '../collection/collection';
import type { Collection } from '../collection/types';

export type CollectionOp =
  | { kind: 'add'; bucketId: string; id: string; value: string }
  | { kind: 'remove'; id: string }
  | { kind: 'move'; id: string; toBucketId: string; toIndex: number };

/** Small pools so duplicates and unknown ids/buckets occur often. `z` / `nope` are never valid. */
const ID_POOL = ['a', 'b', 'c', 'd', 'e', 'z'] as const;
const BUCKET_POOL = ['b1', 'b2', 'b3', 'nope'] as const;

/** Buckets that exist in collections built by tests (the pool minus the unknown one). */
export const COLLECTION_BUCKETS: { id: string; label: string }[] = [
  { id: 'b1', label: 'Bucket 1' },
  { id: 'b2', label: 'Bucket 2' },
  { id: 'b3', label: 'Bucket 3' },
];

const arbId = fc.constantFrom(...ID_POOL);
const arbBucketId = fc.constantFrom(...BUCKET_POOL);

const arbOp: fc.Arbitrary<CollectionOp> = fc.oneof(
  fc.record({
    kind: fc.constant('add' as const),
    bucketId: arbBucketId,
    id: arbId,
    value: fc.string({ maxLength: 8 }),
  }),
  fc.record({ kind: fc.constant('remove' as const), id: arbId }),
  fc.record({
    kind: fc.constant('move' as const),
    id: arbId,
    toBucketId: arbBucketId,
    toIndex: fc.integer({ min: -2, max: 7 }),
  }),
);

export const arbCollectionOps: fc.Arbitrary<CollectionOp[]> = fc.array(arbOp, {
  minLength: 0,
  maxLength: 40,
});

export interface ExportItem {
  name: string;
  note: string;
}

/** Text containing characters that need CSV quoting: commas, quotes, CR, LF. */
const arbTrickyText: fc.Arbitrary<string> = fc
  .array(
    fc.oneof(
      fc.constantFrom(',', '"', '\n', '\r', '\r\n', ' ', '""', '#', ';'),
      fc.string({ maxLength: 4 }),
    ),
    { maxLength: 6 },
  )
  .map((parts) => parts.join(''));

/** A populated collection (unique ids, items spread across `COLLECTION_BUCKETS`). */
export const arbPopulatedCollection: fc.Arbitrary<Collection<ExportItem>> = fc
  .uniqueArray(
    fc.record({
      id: fc.stringMatching(/^[a-z0-9]{1,6}$/),
      bucketIndex: fc.integer({ min: 0, max: COLLECTION_BUCKETS.length - 1 }),
      name: arbTrickyText,
      note: arbTrickyText,
    }),
    { selector: (e) => e.id, maxLength: 15 },
  )
  .map((entries) => {
    let c = createCollection<ExportItem>(COLLECTION_BUCKETS);
    for (const e of entries) {
      const bucket = COLLECTION_BUCKETS[e.bucketIndex];
      if (bucket === undefined) continue;
      const r = addItem(c, bucket.id, e.id, { name: e.name, note: e.note });
      if (r.ok) c = r.value;
    }
    return c;
  });
