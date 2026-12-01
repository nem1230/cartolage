import type { Collection, CollectionError, Result } from './types';

type CollectionResult<T> = Result<Collection<T>, CollectionError>;

function fail<T>(error: CollectionError): CollectionResult<T> {
  return { ok: false, error };
}

function hasItem<T>(c: Collection<T>, id: string): boolean {
  return Object.prototype.hasOwnProperty.call(c.items, id);
}

export function createCollection<T>(buckets: { id: string; label: string }[]): Collection<T> {
  return {
    buckets: buckets.map((b) => ({ id: b.id, label: b.label, itemIds: [] })),
    items: {},
  };
}

export function addItem<T>(
  c: Collection<T>,
  bucketId: string,
  id: string,
  item: T,
): CollectionResult<T> {
  if (!c.buckets.some((b) => b.id === bucketId)) {
    return fail({ code: 'UNKNOWN_BUCKET', bucketId });
  }
  if (hasItem(c, id)) return fail({ code: 'DUPLICATE_ITEM', itemId: id });
  return {
    ok: true,
    value: {
      buckets: c.buckets.map((b) =>
        b.id === bucketId ? { ...b, itemIds: [...b.itemIds, id] } : { ...b, itemIds: [...b.itemIds] },
      ),
      items: { ...c.items, [id]: item },
    },
  };
}

export function removeItem<T>(c: Collection<T>, id: string): CollectionResult<T> {
  if (!hasItem(c, id)) return fail({ code: 'UNKNOWN_ITEM', itemId: id });
  const items = { ...c.items };
  delete items[id];
  return {
    ok: true,
    value: {
      buckets: c.buckets.map((b) => ({ ...b, itemIds: b.itemIds.filter((x) => x !== id) })),
      items,
    },
  };
}

/**
 * Move an item to `toBucketId` at `toIndex`, the final index in the destination
 * bucket after the item is removed from its source. Valid range: 0..len.
 * Same-bucket reorder uses the same function.
 */
export function moveItem<T>(
  c: Collection<T>,
  id: string,
  toBucketId: string,
  toIndex: number,
): CollectionResult<T> {
  if (!hasItem(c, id)) return fail({ code: 'UNKNOWN_ITEM', itemId: id });
  const dest = c.buckets.find((b) => b.id === toBucketId);
  if (dest === undefined) return fail({ code: 'UNKNOWN_BUCKET', bucketId: toBucketId });

  const destLen = dest.itemIds.filter((x) => x !== id).length;
  if (!Number.isInteger(toIndex) || toIndex < 0 || toIndex > destLen) {
    return fail({ code: 'INDEX_OUT_OF_RANGE', index: toIndex, max: destLen });
  }

  const buckets = c.buckets.map((b) => {
    const without = b.itemIds.filter((x) => x !== id);
    if (b.id !== toBucketId) return { ...b, itemIds: without };
    return {
      ...b,
      itemIds: [...without.slice(0, toIndex), id, ...without.slice(toIndex)],
    };
  });
  return { ok: true, value: { buckets, items: { ...c.items } } };
}
