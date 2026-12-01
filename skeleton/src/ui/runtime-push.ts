import type { Map as MapLibreMap } from 'maplibre-gl';
import type { LayerDef, LayerRegistry } from '../layers/index';
import type { ScoredItem } from '../scoring/index';

export interface Throttled<A extends unknown[]> {
  (...args: A): void;
  /** Drops any pending trailing call. */
  cancel(): void;
}

/**
 * Leading + trailing throttle. Calls `fn` immediately when idle. Otherwise it keeps the
 * latest arguments and applies them once, no earlier than `ms` after the last applied call.
 */
export function createLeadingTrailingThrottle<A extends unknown[]>(
  fn: (...args: A) => void,
  ms: number,
): Throttled<A> {
  let lastAppliedAt = Number.NEGATIVE_INFINITY;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending: A | null = null;

  const apply = (args: A): void => {
    lastAppliedAt = Date.now();
    fn(...args);
  };

  const throttled = ((...args: A): void => {
    const wait = lastAppliedAt + ms - Date.now();
    if (timer === null && wait <= 0) {
      apply(args);
      return;
    }
    pending = args;
    if (timer !== null) return;
    timer = setTimeout(() => {
      timer = null;
      const next = pending;
      pending = null;
      if (next !== null) apply(next);
    }, Math.max(0, wait));
  }) as Throttled<A>;

  throttled.cancel = (): void => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    pending = null;
  };
  return throttled;
}

export type RuntimePushArgs = [map: MapLibreMap, registry: LayerRegistry, values: Record<string, number>];

/** One throttle per runtime-value layer id. */
export type RuntimePushThrottles = Map<string, Throttled<RuntimePushArgs>>;

export const RUNTIME_PUSH_THROTTLE_MS = 100;

/**
 * Pushes `{ [item.id]: score }` to every `runtime-value` layer through its throttle.
 * Layers of any other type are never touched.
 */
export function pushRuntimeValues(
  layers: readonly LayerDef[],
  ranking: readonly Pick<ScoredItem<unknown>, 'id' | 'score'>[],
  registry: LayerRegistry,
  map: MapLibreMap,
  throttles: RuntimePushThrottles,
  ms: number = RUNTIME_PUSH_THROTTLE_MS,
): void {
  for (const def of layers) {
    if (def.type !== 'runtime-value') continue;
    const values: Record<string, number> = {};
    for (const s of ranking) values[s.id] = s.score;
    let throttled = throttles.get(def.id);
    if (throttled === undefined) {
      const layerId = def.id;
      throttled = createLeadingTrailingThrottle<RuntimePushArgs>(
        (m, r, v) => r.setRuntimeValues(m, layerId, v),
        ms,
      );
      throttles.set(def.id, throttled);
    }
    throttled(map, registry, values);
  }
}
