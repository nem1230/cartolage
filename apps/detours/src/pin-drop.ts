import { useShellStore } from '@cartolage/skeleton';

/**
 * Pin_Drop reveal logic (Requirement 20, 26.10). Logic only: this module decides which Stop_Pins
 * are new and how long each waits before it is revealed. It draws nothing; the per-pin animation
 * reads `isNew` and `revealDelayMs` from the overlay features.
 *
 * Timing model
 * - New pins in itinerary order get delays 0, step, 2 * step, ... The step is 80 ms (Req 20.1:
 *   80 ms +/- 20 ms). The 80 ms is a delay between reveals, not a transition duration.
 * - Each pin's animation lasts `PIN_ANIMATION_MS` (the `base` motion token, within the 400 ms
 *   bound of Req 26.10).
 * - Total cap: the whole sequence (last delay + one pin animation) stays within
 *   `PIN_DROP_MAX_TOTAL_MS` (2,000 ms, Req 26.10). A plan of up to 3 days has at most 18 Stops from
 *   Auto-plan, which fits at the full 80 ms step. A larger batch (many manual adds at once)
 *   compresses the step so the sequence still ends in time, rather than running long.
 * - Reduced_Motion: every pin is revealed at once, delay 0, `isNew` false (no animation flag).
 *
 * Persistence
 * - The overlay is rebuilt on every itinerary change, theme switch, and `style.load`. The tracker
 *   remembers when each pin was first seen, so a rebuild with the same pins returns the same
 *   answer (idempotent) and a rebuild after the sequence ended never replays or hides a pin.
 * - A rebuild during the sequence keeps the original schedule: pins still waiting keep their
 *   remaining delay, finished pins stay settled. A pin whose animation is in flight restarts it.
 */

/** Gap between one pin reveal and the next (Req 20.1). */
export const PIN_DROP_STAGGER_MS = 80;
/** One pin's animation: the `base` motion token (250 ms), inside the 400 ms bound (Req 26.10). */
export const PIN_ANIMATION_MS = 250;
/** Whole-sequence bound (Req 26.10). */
export const PIN_DROP_MAX_TOTAL_MS = 2000;

/** What the overlay needs for one pin. */
export interface PinReveal {
  /** True while the pin should play its reveal animation; false once it is settled. */
  isNew: boolean;
  /** Milliseconds to wait before this pin's reveal starts. 0 when settled. */
  revealDelayMs: number;
}

export const SETTLED_PIN: PinReveal = Object.freeze({ isNew: false, revealDelayMs: 0 });

/** When a pin was first seen and how long its reveal waits from then. */
export interface PinTiming {
  startedAtMs: number;
  delayMs: number;
  /** False for pins first seen under Reduced_Motion: they are never animated. */
  animate: boolean;
}

/** Delay between reveals for a batch of `newCount` pins: 80 ms, compressed only to honor the total cap. */
export function staggerStepMs(newCount: number): number {
  if (newCount <= 1) return PIN_DROP_STAGGER_MS;
  const room = PIN_DROP_MAX_TOTAL_MS - PIN_ANIMATION_MS;
  return Math.min(PIN_DROP_STAGGER_MS, Math.floor(room / (newCount - 1)));
}

/** True when `timing` has run its course at `nowMs`. */
function isSettled(timing: PinTiming, nowMs: number): boolean {
  return !timing.animate || nowMs - timing.startedAtMs >= timing.delayMs + PIN_ANIMATION_MS;
}

export interface PinRevealPlan {
  /** One entry per key in `keys`. */
  reveals: ReadonlyMap<string, PinReveal>;
  /** Timings to remember for the next call. Keys no longer present are dropped. */
  timings: ReadonlyMap<string, PinTiming>;
}

/**
 * Pure planner. `keys` are the current pins in itinerary order (Day 1 stops in list order, then
 * Day 2, then Day 3). `previous` holds the timings from earlier calls. Pins not in `previous`
 * are new and are staggered in `keys` order; pins already known are not re-animated, so removing
 * or moving a stop does not replay the others.
 */
export function planPinReveal(input: {
  keys: readonly string[];
  previous: ReadonlyMap<string, PinTiming>;
  nowMs: number;
  reducedMotion: boolean;
}): PinRevealPlan {
  const { keys, previous, nowMs, reducedMotion } = input;
  const unique = [...new Set(keys)];
  const newKeys = unique.filter((key) => !previous.has(key));
  const step = staggerStepMs(newKeys.length);

  const timings = new Map<string, PinTiming>();
  const reveals = new Map<string, PinReveal>();
  const newIndex = new Map(newKeys.map((key, i) => [key, i] as const));

  for (const key of unique) {
    const known = previous.get(key);
    const index = newIndex.get(key);
    const timing: PinTiming =
      known ?? { startedAtMs: nowMs, delayMs: (index ?? 0) * step, animate: !reducedMotion };
    timings.set(key, timing);

    if (reducedMotion || isSettled(timing, nowMs)) {
      reveals.set(key, SETTLED_PIN);
    } else {
      const elapsedMs = nowMs - timing.startedAtMs;
      reveals.set(key, { isNew: true, revealDelayMs: Math.max(0, timing.delayMs - elapsedMs) });
    }
  }
  return { reveals, timings };
}

export interface PinRevealTracker {
  /** Reveal state for the current pins. Calling again with the same pins gives the same answer. */
  reveal(keys: readonly string[]): ReadonlyMap<string, PinReveal>;
  /** Ends the Pin_Drop at once (Req 20.5): every known pin is settled. */
  endDrop(): void;
  /** Forgets every pin, so the next batch is all new. */
  reset(): void;
}

export interface PinRevealTrackerOptions {
  /** Clock in milliseconds. Defaults to `Date.now`. */
  now?: () => number;
  /** Reduced_Motion preference. Defaults to the shell store, which tracks `prefers-reduced-motion`. */
  reducedMotion?: () => boolean;
}

export function createPinRevealTracker(options: PinRevealTrackerOptions = {}): PinRevealTracker {
  const now = options.now ?? (() => Date.now());
  const reducedMotion = options.reducedMotion ?? (() => useShellStore.getState().reducedMotion);
  let timings: ReadonlyMap<string, PinTiming> = new Map();

  return {
    reveal(keys) {
      const plan = planPinReveal({ keys, previous: timings, nowMs: now(), reducedMotion: reducedMotion() });
      timings = plan.timings;
      return plan.reveals;
    },
    endDrop() {
      timings = new Map([...timings].map(([key, t]) => [key, { ...t, animate: false }] as const));
    },
    reset() {
      timings = new Map();
    },
  };
}
