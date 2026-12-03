import { useShellStore } from '@cartolage/skeleton';
import type { StyleExpression } from './pin-animation';

/**
 * Pattern growth for the Route_Line pattern layer (Req 24.9, 24.13). MapLibre cannot play CSS
 * keyframes on layers and this MapLibre version has no `line-trim-offset`, so a route's pattern
 * grows through a short run of discrete frames, like the pin animation in `pin-animation.ts`.
 *
 * Each Route_Line feature carries a `growFrame`; the pattern layer picks `line-width` and
 * `line-opacity` from a table by frame. Frame 0 draws nothing, and each later frame draws a larger,
 * more opaque pattern. `PATTERN_SETTLED_FRAME` is the static pattern, identical to a route that
 * never animated. The run lasts `PATTERN_GROWTH_MS`, the `slow` motion token (600 ms), inside the
 * 1,000 ms bound.
 */

/** The `slow` motion token. */
export const PATTERN_GROWTH_MS = 600;
/** Time between frames. */
export const PATTERN_FRAME_MS = 100;
/** Frame of a pattern in its final state. */
export const PATTERN_SETTLED_FRAME = PATTERN_GROWTH_MS / PATTERN_FRAME_MS;
/** Shortest wait between rebuilds. */
const MIN_TICK_MS = 16;

/** Share of the settled pattern drawn at `frame`, from 0 (nothing) to 1 (settled). Out-of-range frames clamp. */
export function patternGrowth(frame: number): number {
  if (!(frame > 0)) return 0;
  if (frame >= PATTERN_SETTLED_FRAME) return 1;
  return Math.floor(frame) / PATTERN_SETTLED_FRAME;
}

/** Frame of a pattern `elapsedMs` after its route first appeared. */
export function patternFrameAt(elapsedMs: number): number {
  if (!(elapsedMs > 0)) return 0;
  return Math.min(PATTERN_SETTLED_FRAME, Math.floor(elapsedMs / PATTERN_FRAME_MS));
}

const FRAMES: readonly number[] = Array.from({ length: PATTERN_SETTLED_FRAME + 1 }, (_, i) => i);

/**
 * Expression that reads the feature's `growFrame` and returns `pick(growth)` for it. A feature with
 * no `growFrame` is settled, so routes built without animation draw their static pattern.
 */
export function byGrowthFrame(pick: (growth: number) => unknown): StyleExpression {
  const branches = FRAMES.flatMap((frame) => [frame, pick(patternGrowth(frame))]);
  return ['match', ['coalesce', ['get', 'growFrame'], PATTERN_SETTLED_FRAME], ...branches, pick(1)] as unknown as StyleExpression;
}

export interface PatternGrowthAnimator {
  /**
   * Growth frame per route day for the routes `days` now. A day that was not in the previous call
   * starts growing; a day that stays continues; a day that leaves is forgotten.
   */
  step(days: readonly number[]): ReadonlyMap<number, number>;
  /** Calls `listener` when a frame has changed and the overlay should be built again. */
  subscribe(listener: () => void): () => void;
  /** Forgets the running animation and cancels its timer. */
  reset(): void;
}

export interface PatternGrowthOptions {
  /** Clock in milliseconds. Defaults to `Date.now`. */
  now?: () => number;
  /** Reduced_Motion preference. Defaults to the shell store. */
  reducedMotion?: () => boolean;
}

export function createPatternGrowthAnimator(options: PatternGrowthOptions = {}): PatternGrowthAnimator {
  const now = options.now ?? (() => Date.now());
  const reducedMotion = options.reducedMotion ?? (() => useShellStore.getState().reducedMotion);
  const listeners = new Set<() => void>();
  const startedAt = new Map<number, number>();
  let timer: ReturnType<typeof setTimeout> | undefined;

  function cancelTimer(): void {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  }

  /** Waits for the next frame change of any growing route, then tells the listeners. */
  function schedule(): void {
    if (timer !== undefined || listeners.size === 0) return;
    let waitMs: number | undefined;
    for (const start of startedAt.values()) {
      const elapsedMs = now() - start;
      if (elapsedMs >= PATTERN_GROWTH_MS) continue;
      const change = PATTERN_FRAME_MS - (Math.max(0, elapsedMs) % PATTERN_FRAME_MS);
      waitMs = waitMs === undefined ? change : Math.min(waitMs, change);
    }
    if (waitMs === undefined) return;
    timer = setTimeout(() => {
      timer = undefined;
      for (const listener of [...listeners]) listener();
    }, Math.max(MIN_TICK_MS, waitMs));
  }

  return {
    step(days) {
      if (reducedMotion()) {
        startedAt.clear();
        cancelTimer();
        return new Map(days.map((day) => [day, PATTERN_SETTLED_FRAME] as const));
      }
      const current = new Set(days);
      for (const day of [...startedAt.keys()]) if (!current.has(day)) startedAt.delete(day);
      const frames = new Map<number, number>();
      for (const day of days) {
        if (!startedAt.has(day)) startedAt.set(day, now());
        frames.set(day, patternFrameAt(now() - (startedAt.get(day) as number)));
      }
      schedule();
      return frames;
    },
    subscribe(listener) {
      listeners.add(listener);
      schedule();
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) cancelTimer();
      };
    },
    reset() {
      startedAt.clear();
      cancelTimer();
    },
  };
}
