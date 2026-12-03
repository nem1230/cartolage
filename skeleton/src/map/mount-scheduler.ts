/** Minimal structural map surface needed by the scheduler. */
export interface MountSchedulerMap {
  on(type: string, listener: () => void): unknown;
  off(type: string, listener: () => void): unknown;
}

export interface MountScheduler {
  /** Attempts now; if the map was not ready, retries on later map events. */
  run(): void;
  /** Removes every listener this scheduler registered. */
  dispose(): void;
}

/** Events after which a not-ready style may have become able to accept sources and layers. */
const RETRY_EVENTS = ['styledata', 'sourcedata', 'idle'] as const;
const STYLE_LOAD = 'style.load';

const NOT_READY_MESSAGE = 'Style is not done loading';

/** True only for the error MapLibre throws from addSource/addLayer while the style is loading. */
export function isStyleNotReadyError(e: unknown): boolean {
  return e instanceof Error && e.message.includes(NOT_READY_MESSAGE);
}

/**
 * Runs `attempt` until it reports success. `attempt` returns true on success and false when
 * MapLibre was not ready (callers catch `isStyleNotReadyError` and return false, rethrowing
 * anything else). `isStyleLoaded()` is deliberately not used as a gate.
 *
 * The `style.load` listener stays registered until `dispose()` so a later style swap
 * re-mounts; it always calls `attempt()` and re-arms the retry listeners if that fails.
 * The retry listeners are removed after the first success.
 */
export function createMountScheduler(
  map: MountSchedulerMap,
  attempt: () => boolean,
): MountScheduler {
  let styleLoadBound = false;
  let retryBound = false;

  const disarm = (): void => {
    if (!retryBound) return;
    retryBound = false;
    for (const type of RETRY_EVENTS) map.off(type, onRetryEvent);
  };

  const arm = (): void => {
    if (retryBound) return;
    retryBound = true;
    for (const type of RETRY_EVENTS) map.on(type, onRetryEvent);
  };

  const tryOnce = (): void => {
    if (attempt()) disarm();
    else arm();
  };

  function onRetryEvent(): void {
    tryOnce();
  }

  function onStyleLoad(): void {
    tryOnce();
  }

  return {
    run(): void {
      if (!styleLoadBound) {
        styleLoadBound = true;
        map.on(STYLE_LOAD, onStyleLoad);
      }
      tryOnce();
    },
    dispose(): void {
      disarm();
      if (styleLoadBound) {
        styleLoadBound = false;
        map.off(STYLE_LOAD, onStyleLoad);
      }
    },
  };
}
