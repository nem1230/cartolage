import type { AppConfig } from './types';

/** Returns the item label function: `getItemLabel` when set, otherwise `getItemId`. */
export function resolveItemLabel<F>(
  config: Pick<AppConfig<F>, 'getItemId' | 'getItemLabel'>,
): (item: F) => string {
  return config.getItemLabel ?? config.getItemId;
}
