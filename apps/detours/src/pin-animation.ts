import { useShellStore } from '@cartolage/skeleton';
import type { MapOverlaySpec, ShellTheme } from '@cartolage/skeleton';
import { PIN_ANIMATION_MS, SETTLED_PIN, createPinRevealTracker } from './pin-drop';
import type { PinReveal, PinRevealTracker } from './pin-drop';

/**
 * Per-pin animation for Pin_Drop (Req 26.10, 26.11). `pin-drop.ts` decides when each pin is
 * revealed; this module decides what each pin looks like at a given moment and rebuilds the
 * overlay as time passes.
 *
 * MapLibre cannot play CSS keyframes on map layers, and paint transitions do not interpolate
 * data-driven values, so the animation is a short run of discrete keyframes. Each pin carries a
 * `frame` number; the layer styles pick scale, opacity, rotation, and rise from a table by frame.
 * - Frame 0: waiting for its reveal step. Drawn at scale 0 and opacity 0.
 * - Frames 1 to `PIN_ANIMATION_FRAMES`: the animation, `PIN_FRAME_MS` apart. Together they last
 *   `PIN_ANIMATION_MS` (the `base` motion token, 250 ms, inside the 400 ms bound).
 * - `PIN_SETTLED_FRAME`: the final state, identical to a pin that never animated.
 * The 80 ms stagger between reveals is a delay, not a duration.
 *
 * Night: the pin rises from below its spot and rattles, rotating at most `PIN_RATTLE_MAX_DEG`.
 * Light: the pin blooms open (grows past full size and settles back).
 */

/** Time between keyframes: the `base` token divided into five equal steps. */
export const PIN_FRAME_MS = 50;
/** Keyframes in one pin animation. */
export const PIN_ANIMATION_FRAMES = PIN_ANIMATION_MS / PIN_FRAME_MS;
/** Frame of a pin that waits for its reveal step. */
export const PIN_HIDDEN_FRAME = 0;
/** Frame of a pin in its final state. */
export const PIN_SETTLED_FRAME = PIN_ANIMATION_FRAMES + 1;
/** Largest rotation of the night rattle, in degrees (Req 26.10). */
export const PIN_RATTLE_MAX_DEG = 10;
/** Shortest wait between rebuilds, so a burst of reveal steps does not rebuild the overlay every millisecond. */
const MIN_TICK_MS = 16;

/** How one pin looks at one frame. Numbers only, so a table can drive a layer expression. */
export interface PinKeyframe {
  /** Size multiplier. 1 is the settled size. */
  scale: number;
  /** 0 to 1. */
  opacity: number;
  /** Rotation in degrees, clockwise. */
  tiltDeg: number;
  /** Pixels the pin sits below its spot, so it rises as this falls to 0. */
  risePx: number;
}

const SETTLED_KEYFRAME: PinKeyframe = { scale: 1, opacity: 1, tiltDeg: 0, risePx: 0 };

/** Keyframes for frames 1 to `PIN_ANIMATION_FRAMES`. */
const ANIMATION_KEYFRAMES: Record<ShellTheme, readonly PinKeyframe[]> = {
  // Rises from the ground while rattling left and right with a shrinking swing.
  night: [
    { scale: 0.6, opacity: 0.4, tiltDeg: 8, risePx: 14 },
    { scale: 0.75, opacity: 0.7, tiltDeg: -8, risePx: 9 },
    { scale: 0.9, opacity: 1, tiltDeg: 5, risePx: 4 },
    { scale: 1, opacity: 1, tiltDeg: -3, risePx: 1 },
    { scale: 1, opacity: 1, tiltDeg: 1, risePx: 0 },
  ],
  // Opens from a bud, overshoots, and settles.
  light: [
    { scale: 0.2, opacity: 0.5, tiltDeg: 0, risePx: 0 },
    { scale: 0.55, opacity: 0.8, tiltDeg: 0, risePx: 0 },
    { scale: 0.9, opacity: 1, tiltDeg: 0, risePx: 0 },
    { scale: 1.15, opacity: 1, tiltDeg: 0, risePx: 0 },
    { scale: 1.05, opacity: 1, tiltDeg: 0, risePx: 0 },
  ],
};

/** Starting pose for waiting pins: invisible, and below its spot at night. */
function hiddenKeyframe(theme: ShellTheme): PinKeyframe {
  return { scale: 0, opacity: 0, tiltDeg: 0, risePx: theme === 'night' ? 16 : 0 };
}

/** The look of a pin at `frame` (0 to `PIN_SETTLED_FRAME`; out-of-range frames clamp). */
export function pinKeyframe(theme: ShellTheme, frame: number): PinKeyframe {
  if (!(frame > PIN_HIDDEN_FRAME)) return hiddenKeyframe(theme);
  if (frame >= PIN_SETTLED_FRAME) return SETTLED_KEYFRAME;
  return ANIMATION_KEYFRAMES[theme][Math.floor(frame) - 1] ?? SETTLED_KEYFRAME;
}

/**
 * Frame of a pin `elapsedMs` after the reveal started, when its reveal step is `delayMs` in.
 * Waiting pins are at frame 0; a pin that has run `PIN_ANIMATION_MS` is settled.
 */
export function pinFrameAt(elapsedMs: number, delayMs: number): number {
  const runMs = elapsedMs - delayMs;
  if (runMs < 0) return PIN_HIDDEN_FRAME;
  return Math.min(PIN_SETTLED_FRAME, 1 + Math.floor(runMs / PIN_FRAME_MS));
}

/** Milliseconds until the pin's frame changes next, or undefined once it is settled. */
function nextChangeMs(elapsedMs: number, delayMs: number): number | undefined {
  if (elapsedMs < delayMs) return delayMs - elapsedMs;
  const runMs = elapsedMs - delayMs;
  if (runMs >= PIN_ANIMATION_MS) return undefined;
  return PIN_FRAME_MS - (runMs % PIN_FRAME_MS);
}

// ---------------------------------------------------------------------------------------------
// Layer expressions
// ---------------------------------------------------------------------------------------------

/** A MapLibre expression, typed from the overlay spec so the app needs no map library types. */
type LayerSpec = MapOverlaySpec['layers'][number];
type CirclePaint = NonNullable<Extract<LayerSpec, { type: 'circle' }>['paint']>;
export type StyleExpression = Extract<NonNullable<CirclePaint['circle-radius']>, readonly unknown[]>;

const FRAMES: readonly number[] = Array.from({ length: PIN_SETTLED_FRAME }, (_, i) => i);

/**
 * Expression that reads the feature's `frame` and returns `pick(keyframe)` for it. A feature with
 * no `frame` is settled, so pins built without animation draw in their final state.
 */
export function byPinFrame(theme: ShellTheme, pick: (keyframe: PinKeyframe) => unknown): StyleExpression {
  const branches = FRAMES.flatMap((frame) => [frame, pick(pinKeyframe(theme, frame))]);
  return [
    'match',
    ['coalesce', ['get', 'frame'], PIN_SETTLED_FRAME],
    ...branches,
    pick(SETTLED_KEYFRAME),
  ] as unknown as StyleExpression;
}

/** Wraps a pair as a constant array for `icon-offset` and `text-offset`. */
const literalPair = (x: number, y: number): unknown => ['literal', [x, y]];

/** Transition that applies a changed value at once; the frames carry the timing. */
export const NO_TRANSITION = { duration: 0, delay: 0 } as const;

// ---------------------------------------------------------------------------------------------
// Overlay clock
// ---------------------------------------------------------------------------------------------

/** What the overlay needs to draw the pins at one moment. */
export interface PinAnimationState {
  /** `isNew` and `revealDelayMs` per pin, current as of now. */
  reveals: ReadonlyMap<string, PinReveal>;
  /** Frame per pin. */
  frames: ReadonlyMap<string, number>;
}

export interface PinAnimator {
  /**
   * State for the pins `keys` (itinerary order) now. Calling again with the same pins continues the
   * same animation; a change in the pins plans the new ones through the tracker.
   */
  step(keys: readonly string[]): PinAnimationState;
  /** Calls `listener` when the animation has moved on and the overlay should be built again. */
  subscribe(listener: () => void): () => void;
  /** Ends the Pin_Drop at once (Req 20.5): every pin settles and listeners are told. */
  endDrop(): void;
  /** Forgets the running animation and cancels its timer. */
  reset(): void;
}

export interface PinAnimatorOptions {
  /** Plans reveals. Defaults to a new tracker that uses `now` and `reducedMotion`. */
  tracker?: PinRevealTracker;
  /** Clock in milliseconds. Defaults to `Date.now`. */
  now?: () => number;
  /** Reduced_Motion preference. Defaults to the shell store. */
  reducedMotion?: () => boolean;
}

interface Snapshot {
  keys: readonly string[];
  reveals: ReadonlyMap<string, PinReveal>;
  atMs: number;
}

function sameKeys(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((key, i) => key === b[i]);
}

export function createPinAnimator(options: PinAnimatorOptions = {}): PinAnimator {
  const now = options.now ?? (() => Date.now());
  const reducedMotion = options.reducedMotion ?? (() => useShellStore.getState().reducedMotion);
  const tracker = options.tracker ?? createPinRevealTracker({ now, reducedMotion });
  const listeners = new Set<() => void>();
  let snapshot: Snapshot | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function cancelTimer(): void {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  }

  function notify(): void {
    for (const listener of [...listeners]) listener();
  }

  /** Waits for the next frame change of any pin, then tells the listeners. */
  function schedule(): void {
    if (timer !== undefined || listeners.size === 0 || snapshot === null) return;
    const elapsedMs = now() - snapshot.atMs;
    let waitMs: number | undefined;
    for (const reveal of snapshot.reveals.values()) {
      if (!reveal.isNew) continue;
      const change = nextChangeMs(elapsedMs, reveal.revealDelayMs);
      if (change !== undefined) waitMs = waitMs === undefined ? change : Math.min(waitMs, change);
    }
    if (waitMs === undefined) return;
    timer = setTimeout(() => {
      timer = undefined;
      notify();
    }, Math.max(MIN_TICK_MS, waitMs));
  }

  return {
    step(keys) {
      if (reducedMotion()) {
        // Everything at once, no motion. This also ends a drop that was running.
        snapshot = null;
        cancelTimer();
        const reveals = tracker.reveal(keys);
        return { reveals, frames: new Map(keys.map((key) => [key, PIN_SETTLED_FRAME] as const)) };
      }
      if (snapshot === null || !sameKeys(snapshot.keys, keys)) {
        snapshot = { keys: [...keys], reveals: tracker.reveal(keys), atMs: now() };
      }
      const elapsedMs = now() - snapshot.atMs;
      const reveals = new Map<string, PinReveal>();
      const frames = new Map<string, number>();
      for (const key of keys) {
        const planned = snapshot.reveals.get(key) ?? SETTLED_PIN;
        const frame = planned.isNew ? pinFrameAt(elapsedMs, planned.revealDelayMs) : PIN_SETTLED_FRAME;
        frames.set(key, frame);
        reveals.set(
          key,
          frame >= PIN_SETTLED_FRAME
            ? SETTLED_PIN
            : { isNew: true, revealDelayMs: Math.max(0, planned.revealDelayMs - elapsedMs) },
        );
      }
      schedule();
      return { reveals, frames };
    },
    subscribe(listener) {
      listeners.add(listener);
      schedule();
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) cancelTimer();
      };
    },
    endDrop() {
      tracker.endDrop();
      snapshot = null;
      cancelTimer();
      notify();
    },
    reset() {
      tracker.reset();
      snapshot = null;
      cancelTimer();
    },
  };
}

/** Keyframe tables for tests and for the layer builders in `map-overlay.ts`. */
export const pinFrameStyles = {
  /** Plain circle radius, in px, for a settled radius of `radiusPx`. */
  circleRadius: (theme: ShellTheme, radiusPx: number): StyleExpression =>
    byPinFrame(theme, (k) => radiusPx * k.scale),
  opacity: (theme: ShellTheme): StyleExpression => byPinFrame(theme, (k) => k.opacity),
  iconSize: (theme: ShellTheme): StyleExpression => byPinFrame(theme, (k) => k.scale),
  rotate: (theme: ShellTheme): StyleExpression => byPinFrame(theme, (k) => k.tiltDeg),
  iconOffset: (theme: ShellTheme): StyleExpression => byPinFrame(theme, (k) => literalPair(0, k.risePx)),
  textSize: (theme: ShellTheme, sizePx: number): StyleExpression => byPinFrame(theme, (k) => sizePx * k.scale),
  /** Text offset is in ems of the text size. */
  textOffset: (theme: ShellTheme, sizePx: number): StyleExpression =>
    byPinFrame(theme, (k) => literalPair(0, k.risePx / sizePx)),
} as const;
