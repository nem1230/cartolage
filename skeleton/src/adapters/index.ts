export type { DataMode, FallbackSource, DataAdapter, LoadResult } from './types';
export { AdapterValidationError, AdapterFailureError, UnknownAdapterError } from './errors';
export { createAdapterRegistry } from './registry';
export type { AdapterRegistry } from './registry';
export { validateFeatureCollection } from './validate';
