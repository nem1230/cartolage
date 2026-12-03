import { useCallback, useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import type { ReactElement, Ref } from 'react';
import { Ornament } from './ornament';
import { clampTooltipPosition } from './tooltip-controller';
import type { TooltipContent, TooltipController } from './tooltip-controller';

export interface TooltipViewProps {
  /** What to show. `null` renders nothing: the tooltip is hidden when nothing is hovered. */
  content: TooltipContent | null;
  elementRef?: Ref<HTMLDivElement>;
  onPointerEnter?: () => void;
  onPointerLeave?: () => void;
}

/**
 * Presentational tooltip: a `role="tooltip"` pill, or nothing. Position comes from the
 * `--cl-tooltip-x` and `--cl-tooltip-y` custom properties, set by `Tooltip`.
 */
export function TooltipView({
  content,
  elementRef,
  onPointerEnter,
  onPointerLeave,
}: TooltipViewProps): ReactElement | null {
  if (content === null) return null;
  return (
    <div
      ref={elementRef}
      role="tooltip"
      className="cl-tooltip"
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
    >
      <Ornament role="tooltipCap" className="cl-tooltip-cap" />
      <span className="cl-tooltip-text">{content.text}</span>
    </div>
  );
}

export interface TooltipProps {
  controller: TooltipController;
}

/**
 * Renders the controller's tooltip inside the nearest positioned ancestor (the map area), clamped
 * to that ancestor. Esc hides it without moving focus.
 */
export function Tooltip({ controller }: TooltipProps): ReactElement | null {
  const content = useSyncExternalStore(controller.subscribe, controller.getContent, controller.getContent);
  const ref = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (el === null || content === null) return;
    const parent = el.offsetParent;
    const viewport = {
      width: parent instanceof HTMLElement ? parent.clientWidth : globalThis.innerWidth,
      height: parent instanceof HTMLElement ? parent.clientHeight : globalThis.innerHeight,
    };
    const { left, top } = clampTooltipPosition(
      content.anchor,
      { width: el.offsetWidth, height: el.offsetHeight },
      viewport,
    );
    el.style.setProperty('--cl-tooltip-x', `${left}px`);
    el.style.setProperty('--cl-tooltip-y', `${top}px`);
  }, [content]);

  const visible = content !== null;
  useEffect(() => {
    if (!visible) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') controller.dismiss();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [visible, controller]);

  const hold = useCallback(() => controller.hold(), [controller]);
  const release = useCallback(() => controller.release(), [controller]);
  return <TooltipView content={content} elementRef={ref} onPointerEnter={hold} onPointerLeave={release} />;
}
