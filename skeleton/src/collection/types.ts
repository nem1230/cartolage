export interface Bucket {
  id: string;
  label: string;
  itemIds: string[];
}

export interface Collection<T> {
  buckets: Bucket[];
  items: Record<string, T>;
}

export type CollectionError =
  | { code: 'DUPLICATE_ITEM'; itemId: string }
  | { code: 'UNKNOWN_ITEM'; itemId: string }
  | { code: 'UNKNOWN_BUCKET'; bucketId: string }
  | { code: 'INDEX_OUT_OF_RANGE'; index: number; max: number };

export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };
