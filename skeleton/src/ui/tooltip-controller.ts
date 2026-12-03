import type { LngLat } from '../area/index';

/** A position in CSS px, relative to the top-left corner of the map area. */
export interface ScreenPoint {
  x: number;
  y: number;
}

export interface TooltipSize {
  width: number;
  height: number;
}

/** What is on screen: the item it describes, its text, and where it is anchored. */
export interface TooltipContent {
  /** Identity of the hovered or focused item. Esc hides the tooltip until this changes. */
  itemId: string;
  text: string;
  anchor: ScreenPoint;
}

/** Gap (px) between the anchor and the tooltip box. */
export const TOOLTIP_OFFSET_PX = 12;
/** Smallest gap (px) between the tooltip box and the viewport edge. */
export const TOOLTIP_EDGE_MARGIN_PX = 4;
/** Time (ms) the tooltip stays after the pointer leaves, so the pointer can reach it. Under 300. */
export const TOOLTIP_HIDE_DELAY_MS = 150;

/**
 * The tooltip text for an item, or `null` when there is none: no callback, an empty string, a
 * non-string result, or a callback that throws. A non-empty result is returned unchanged.
 */
export function tooltipTextFor<F>(
  getItemTooltip: ((item: F) => string) | undefined,
  item: F,
): string | null {
  if (typeof getItemTooltip !== 'function') return null;
  try {
    const text: unknown = getItemTooltip(item);
    return typeof text === 'string' && text !== '' ? text : null;
  } catch {
    return null;
  }
}

/**
 * Top-left position of a tooltip box of `size` placed beside `anchor` and kept inside `viewport`.
 * It sits below and to the right of the anchor, flips to the left or above when that would overflow,
 * then clamps. Per axis:
 * - A box that fits with the margin on both sides stays at least `marginPx` from each edge.
 * - A box that fits the viewport but not with the margins is centered, so it stays fully inside.
 * - A box larger than the viewport sits at the margin and overflows the far edge.
 */
export function clampTooltipPosition(
  anchor: ScreenPoint,
  size: TooltipSize,
  viewport: TooltipSize,
  offsetPx: number = TOOLTIP_OFFSET_PX,
  marginPx: number = TOOLTIP_EDGE_MARGIN_PX,
): { left: number; top: number } {
  const place = (anchorAt: number, extent: number, limit: number): number => {
    let pos = anchorAt + offsetPx;
    if (pos + extent > limit - marginPx) pos = anchorAt - offsetPx - extent;
    const slack = limit - extent;
    if (slack < 0) return marginPx;
    // The margin shrinks to half the slack when the box does not fit with both margins, so the box
    // is centered then, and the result is continuous in the viewport size.
    const margin = Math.min(marginPx, slack / 2);
    return Math.max(margin, Math.min(pos, slack - margin));
  };
  return {
    left: place(anchor.x, size.width, viewport.width),
    top: place(anchor.y, size.height, viewport.height),
  };
}

export interface TooltipControllerOptions {
  /** Converts a map coordinate to a screen point. Required for `showAtLngLat`. */
  project?: (lngLat: LngLat) => ScreenPoint | null;
  hideDelayMs?: number;
  setTimer?: (callback: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

/**
 * Owns the one tooltip. At most one is visible at a time. Hover shows, leaving hides after a short
 * delay, Esc hides until the item changes, and the pointer over the tooltip keeps it open.
 * `itemId` defaults to the text when the caller has no item id.
 */
export interface TooltipController {
  /** Shows `text` beside a pointer position. Empty text hides. */
  showAtPoint(text: string, screen: ScreenPoint, itemId?: string): void;
  /** Shows `text` beside a map coordinate (a feature's representative point). */
  showAtLngLat(text: string, lngLat: LngLat, itemId?: string): void;
  /** The pointer or focus left the item. Hides after `hideDelayMs` unless the pointer is on the tooltip. */
  hide(): void;
  /** Hides at once and clears any pending delay. */
  hideNow(): void;
  /** Esc: hides without moving focus, and ignores the same item until another is shown. */
  dismiss(): void;
  /** The pointer entered the tooltip. */
  hold(): void;
  /** The pointer left the tooltip. */
  release(): void;
  getContent(): TooltipContent | null;
  subscribe(listener: () => void): () => void;
}

export function createTooltipController(options: TooltipControllerOptions = {}): TooltipController {
  const delayMs = options.hideDelayMs ?? TOOLTIP_HIDE_DELAY_MS;
  const setTimer = options.setTimer ?? ((cb: () => void, ms: number) => setTimeout(cb, ms));
  const clearTimer =
    options.clearTimer ?? ((handle: unknown) => clearTimeout(handle as ReturnType<typeof setTimeout>));
  const listeners = new Set<() => void>();
  let content: TooltipContent | null = null;
  let dismissedId: string | null = null;
  let held = false;
  let timer: unknown = null;

  const notify = (): void => {
    for (const listener of [...listeners]) listener();
  };
  const cancelTimer = (): void => {
    if (timer !== null) clearTimer(timer);
    timer = null;
  };
  const clear = (): void => {
    cancelTimer();
    held = false;
    dismissedId = null;
    if (content !== null) {
      content = null;
      notify();
    }
  };
  const scheduleHide = (): void => {
    cancelTimer();
    timer = setTimer(() => {
      timer = null;
      clear();
    }, delayMs);
  };

  const show = (text: string, anchor: ScreenPoint, itemId: string): void => {
    if (text === '') {
      clear();
      return;
    }
    // While the pointer is on the tooltip its content stays as it is.
    if (held) return;
    cancelTimer();
    if (dismissedId !== null && dismissedId !== itemId) dismissedId = null;
    if (dismissedId === itemId) return;
    const same =
      content !== null &&
      content.itemId === itemId &&
      content.text === text &&
      content.anchor.x === anchor.x &&
      content.anchor.y === anchor.y;
    if (same) return;
    content = { itemId, text, anchor: { x: anchor.x, y: anchor.y } };
    notify();
  };

  return {
    showAtPoint(text, screen, itemId) {
      show(text, screen, itemId ?? text);
    },
    showAtLngLat(text, lngLat, itemId) {
      let screen: ScreenPoint | null = null;
      try {
        screen = options.project?.(lngLat) ?? null;
      } catch {
        screen = null;
      }
      if (screen === null) clear();
      else show(text, screen, itemId ?? text);
    },
    hide() {
      if (held || content === null) {
        if (content === null) dismissedId = null;
        return;
      }
      scheduleHide();
    },
    hideNow: clear,
    dismiss() {
      if (content === null) return;
      cancelTimer();
      held = false;
      dismissedId = content.itemId;
      content = null;
      notify();
    },
    hold() {
      held = true;
      cancelTimer();
    },
    release() {
      held = false;
      if (content !== null) scheduleHide();
    },
    getContent: () => content,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
