import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { defineApp } from '../config/define-app';
import type { AppConfig } from '../config/types';
import { TooltipView } from './Tooltip';
import {
  TOOLTIP_HIDE_DELAY_MS,
  clampTooltipPosition,
  createTooltipController,
  tooltipTextFor,
} from './tooltip-controller';
// Validates: Requirements 7.1, 7.3, 7.4, 7.5, 7.6, 7.7, 7.9
function manualTimers() {
  let next: (() => void) | null = null;
  let delay = 0;
  return {
    setTimer: (cb: () => void, ms: number) => {
      next = cb;
      delay = ms;
      return 1;
    },
    clearTimer: () => {
      next = null;
    },
    pending: () => next !== null,
    delay: () => delay,
    fire: () => {
      const cb = next;
      next = null;
      cb?.();
    },
  };
}
function setup() {
  const timers = manualTimers();
  const controller = createTooltipController({
    project: ([lng, lat]) => ({ x: lng, y: lat }),
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  });
  return { timers, controller };
}
describe('tooltipTextFor', () => {
  it('returns the callback result unchanged', () => {
    expect(tooltipTextFor((n: number) => `Item ${n}`, 7)).toBe('Item 7');
  });
  it('returns null without a callback, for an empty string, a non-string, or a throw', () => {
    expect(tooltipTextFor<number>(undefined, 1)).toBeNull();
    expect(tooltipTextFor(() => '', 1)).toBeNull();
    expect(tooltipTextFor((() => 5) as unknown as (n: number) => string, 1)).toBeNull();
    expect(
      tooltipTextFor(() => {
        throw new Error('boom');
      }, 1),
    ).toBeNull();
  });
});
describe('clampTooltipPosition', () => {
  const viewport = { width: 400, height: 300 };
  const size = { width: 100, height: 30 };
  it('sits below and right of the anchor when there is room', () => {
    expect(clampTooltipPosition({ x: 50, y: 50 }, size, viewport, 10, 4)).toEqual({ left: 60, top: 60 });
  });
  it('flips left and above at the right and bottom edges, staying inside', () => {
    const { left, top } = clampTooltipPosition({ x: 395, y: 295 }, size, viewport);
    expect(left).toBeGreaterThanOrEqual(0);
    expect(left + size.width).toBeLessThanOrEqual(viewport.width);
    expect(top).toBeGreaterThanOrEqual(0);
    expect(top + size.height).toBeLessThanOrEqual(viewport.height);
  });
  it('clamps an anchor outside the viewport', () => {
    const { left, top } = clampTooltipPosition({ x: -500, y: -500 }, size, viewport);
    expect(left).toBeGreaterThanOrEqual(0);
    expect(top).toBeGreaterThanOrEqual(0);
  });
});
describe('createTooltipController', () => {
  it('shows at most one tooltip: a new item replaces the old one', () => {
    const { controller } = setup();
    controller.showAtPoint('A', { x: 1, y: 1 }, 'a');
    controller.showAtPoint('B', { x: 2, y: 2 }, 'b');
    expect(controller.getContent()).toEqual({ itemId: 'b', text: 'B', anchor: { x: 2, y: 2 } });
  });
  it('shows text exactly as given and hides for empty text', () => {
    const { controller } = setup();
    controller.showAtPoint('  Spaced  ', { x: 0, y: 0 });
    expect(controller.getContent()?.text).toBe('  Spaced  ');
    controller.showAtPoint('', { x: 0, y: 0 });
    expect(controller.getContent()).toBeNull();
  });
  it('hides after a delay under 300 ms when the pointer leaves', () => {
    const { controller, timers } = setup();
    controller.showAtPoint('A', { x: 1, y: 1 }, 'a');
    controller.hide();
    expect(controller.getContent()).not.toBeNull();
    expect(timers.delay()).toBe(TOOLTIP_HIDE_DELAY_MS);
    expect(TOOLTIP_HIDE_DELAY_MS).toBeLessThan(300);
    timers.fire();
    expect(controller.getContent()).toBeNull();
  });
  it('re-showing before the delay ends cancels the hide', () => {
    const { controller, timers } = setup();
    controller.showAtPoint('A', { x: 1, y: 1 }, 'a');
    controller.hide();
    controller.showAtPoint('A', { x: 3, y: 3 }, 'a');
    expect(timers.pending()).toBe(false);
    expect(controller.getContent()?.anchor).toEqual({ x: 3, y: 3 });
  });
  it('stays visible with unchanged content while the pointer is over it', () => {
    const { controller, timers } = setup();
    controller.showAtPoint('A', { x: 1, y: 1 }, 'a');
    controller.hold();
    controller.hide();
    controller.showAtPoint('B', { x: 9, y: 9 }, 'b');
    expect(controller.getContent()?.text).toBe('A');
    expect(timers.pending()).toBe(false);
    controller.release();
    timers.fire();
    expect(controller.getContent()).toBeNull();
  });
  it('Esc hides until a different item is shown, and leaving resets it', () => {
    const { controller, timers } = setup();
    controller.showAtPoint('A', { x: 1, y: 1 }, 'a');
    controller.dismiss();
    expect(controller.getContent()).toBeNull();
    controller.showAtPoint('A', { x: 2, y: 2 }, 'a');
    expect(controller.getContent()).toBeNull();
    controller.showAtPoint('B', { x: 2, y: 2 }, 'b');
    expect(controller.getContent()?.itemId).toBe('b');
    controller.dismiss();
    controller.hide();
    controller.showAtPoint('B', { x: 2, y: 2 }, 'b');
    expect(controller.getContent()?.itemId).toBe('b');
    expect(timers.pending()).toBe(false);
  });
  it('projects a coordinate for showAtLngLat and hides when it cannot', () => {
    const { controller } = setup();
    controller.showAtLngLat('Pin', [10, 20], 'p');
    expect(controller.getContent()?.anchor).toEqual({ x: 10, y: 20 });
    const none = createTooltipController();
    none.showAtLngLat('Pin', [10, 20]);
    expect(none.getContent()).toBeNull();
  });
  it('notifies subscribers on change only', () => {
    const { controller } = setup();
    const listener = vi.fn();
    const off = controller.subscribe(listener);
    controller.showAtPoint('A', { x: 1, y: 1 }, 'a');
    controller.showAtPoint('A', { x: 1, y: 1 }, 'a');
    expect(listener).toHaveBeenCalledTimes(1);
    controller.hideNow();
    expect(listener).toHaveBeenCalledTimes(2);
    off();
    controller.showAtPoint('B', { x: 1, y: 1 }, 'b');
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
describe('TooltipView', () => {
  it('renders nothing when nothing is hovered', () => {
    expect(TooltipView({ content: null })).toBeNull();
  });
  it('renders a role=tooltip pill with the text, styled by class only', () => {
    const el = TooltipView({ content: { itemId: 'a', text: 'Hello', anchor: { x: 0, y: 0 } } }) as ReactElement<
      Record<string, unknown>
    >;
    expect(el.props.role).toBe('tooltip');
    expect(el.props.className).toBe('cl-tooltip');
    expect(el.props.style).toBeUndefined();
    // Task 9.3: the pill now holds the decorative cap ornament before the text span.
    const [cap, text] = el.props.children as [ReactElement<{ role: string }>, ReactElement<{ children: string }>];
    expect(cap.props.role).toBe('tooltipCap');
    expect(text.props.children).toBe('Hello');
  });
});
describe('tooltip CSS', () => {
  const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'shell.css'), 'utf8');
  const start = css.indexOf('.cl-tooltip {');
  const block = css.slice(start, css.indexOf('}', start));
  it('uses raised elevation, md type, and token colors', () => {
    expect(start).toBeGreaterThan(-1);
    expect(block).toContain('var(--cl-elevation-raised)');
    expect(block).toContain('var(--cl-font-size-md)');
    expect(block).toContain('var(--cl-color-surface)');
    expect(block).toContain('var(--cl-tooltip-x');
    expect(block).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });
});
describe('getItemTooltip config option', () => {
  const base = (extra: Partial<AppConfig<{ id: string }>>): AppConfig<{ id: string }> => ({
    id: 'sample',
    title: 'Sample',
    initialArea: { kind: 'radius', center: [10, 20], radius: 5, unit: 'km' },
    initialCenter: [10, 20],
    adapters: [{ id: 'things', label: 'Things', attribution: 'Invented', fixture: async () => ({ type: 'FeatureCollection', features: [] }) }],
    layers: [{ id: 'l', source: 'things', type: 'points', legend: { title: 'Things' } }],
    scoring: {
      id: 'm',
      factors: [{ id: 'f', label: 'F', value: () => 1, direction: 'higher-is-better', normalize: 'minmax', defaultWeight: 1 }],
    },
    getItemId: (t) => t.id,
    toItem: (f) => ({ id: String(f.properties?.id) }),
    collection: { bucketLabels: ['One'] },
    demoBannerText: 'Demo.',
    ...extra,
  });
  it('is optional and accepted by defineApp', () => {
    expect(() => defineApp(base({}))).not.toThrow();
    const config = defineApp(base({ getItemTooltip: (t) => `Thing ${t.id}` }));
    expect(tooltipTextFor(config.getItemTooltip, { id: '3' })).toBe('Thing 3');
    expect(tooltipTextFor(defineApp(base({})).getItemTooltip, { id: '3' })).toBeNull();
  });
});
