/**
 * The ranked-list row action (Req 19.8). Static rendering shows the markup for each store state;
 * the click test calls the component with `useSyncExternalStore` replaced by a plain read, since
 * the workspace has no DOM to dispatch a click into.
 */
import { createElement, isValidElement } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { placeLabel } from '../adapters/place-item';
import type { PlaceItem } from '../adapters/place-item';
import {
  getAddTarget,
  publishAddTarget,
  publishItinerary,
  registerAddHandler,
  requestAdd,
  subscribeAddTarget,
  subscribeItinerary,
} from '../itinerary-store';
import { addStop, createItinerary } from '../scheduler/itinerary-state';

const hook = vi.hoisted(() => ({ passthrough: false, subscribed: [] as unknown[] }));

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  const useSyncExternalStore = ((
    subscribe: Parameters<typeof actual.useSyncExternalStore>[0],
    getSnapshot: () => unknown,
    getServerSnapshot?: () => unknown,
  ) => {
    hook.subscribed.push(subscribe);
    if (hook.passthrough) return getSnapshot();
    return actual.useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  }) as unknown as typeof actual.useSyncExternalStore;
  return { ...actual, useSyncExternalStore };
});

const { PlaceRowAction } = await import('./PlaceRowAction');

function place(id: string): PlaceItem {
  return {
    id,
    name: `Place ${id}`,
    category: 'attractions',
    lngLat: [-112.07, 33.45],
    rating: 4.5,
    numReviews: 50,
    reviewDates: null,
    distanceMi: 1,
    bayesianRating: 4.4,
    recencyValue: null,
    demoData: false,
  };
}

const render = (p: PlaceItem, selected = false): string =>
  renderToStaticMarkup(createElement(PlaceRowAction, { item: p, selected }));

function findButton(node: ReactNode): ReactElement<Record<string, unknown>> | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const hit = findButton(child as ReactNode);
      if (hit !== null) return hit;
    }
    return null;
  }
  if (!isValidElement<Record<string, unknown>>(node)) return null;
  if (node.type === 'button') return node;
  return findButton(node.props.children as ReactNode);
}

beforeEach(() => {
  publishItinerary(createItinerary());
  publishAddTarget({ dayId: 'day-1', dayLabel: 'Day 1' });
  hook.passthrough = false;
  hook.subscribed.length = 0;
});

afterEach(() => {
  hook.passthrough = false;
});

describe('PlaceRowAction', () => {
  it('offers "Add to Day 1" with an accessible name that has the place and the day', () => {
    const html = render(place('b'));
    expect(html).toContain('>Add to Day 1</button>');
    expect(html).toContain(`aria-label="Add ${placeLabel(place('b'))} to Day 1"`);
    expect(html).toContain('type="button"');
    expect(html).not.toContain('disabled');
    expect(html).not.toContain('In itinerary');
  });

  it('shows an aria-disabled "In itinerary" button, not an Add button, for a place that is already a Stop', () => {
    const added = addStop(createItinerary(), 'day-1', place('a'));
    if (!added.ok) throw new Error('setup failed');
    publishItinerary(added.value);
    const html = render(place('a'));
    // Same element type as the Add button, so keyboard focus is not lost when the place is added.
    expect(html).toContain('>In itinerary</button>');
    expect(html).toContain('aria-disabled="true"');
    expect(html).toContain(`aria-label="In itinerary: ${placeLabel(place('a'))}"`);
    expect(html).not.toContain('Add to Day');
    // Another place in the same list still has its button.
    expect(render(place('b'))).toContain('>Add to Day 1</button>');
  });

  it('follows the add-target day', () => {
    publishAddTarget({ dayId: 'day-2', dayLabel: 'Day 2' });
    const html = render(place('b'));
    expect(html).toContain('>Add to Day 2</button>');
    expect(html).toContain(`aria-label="Add ${placeLabel(place('b'))} to Day 2"`);
  });

  it('subscribes to the itinerary and to the add target, so both update live', () => {
    render(place('b'));
    expect(hook.subscribed).toContain(subscribeItinerary);
    expect(hook.subscribed).toContain(subscribeAddTarget);
  });

  it('asks the registered handler to add the place when the button is clicked', () => {
    hook.passthrough = true;
    const handler = vi.fn<(p: PlaceItem) => void>();
    const unregister = registerAddHandler(handler);
    const p = place('b');
    const tree = (PlaceRowAction as unknown as (props: { item: PlaceItem; selected: boolean }) => ReactElement)({
      item: p,
      selected: false,
    });
    const button = findButton(tree);
    expect(button).not.toBeNull();
    (button?.props.onClick as () => void)();
    expect(handler).toHaveBeenCalledExactlyOnceWith(p);
    unregister();
  });
});

describe('add-target and add-request store', () => {
  it('starts at Day 1 and ignores a repeat of the same day', () => {
    const listener = vi.fn();
    const stop = subscribeAddTarget(listener);
    expect(getAddTarget()).toEqual({ dayId: 'day-1', dayLabel: 'Day 1' });
    publishAddTarget({ dayId: 'day-1', dayLabel: 'Day 1' });
    expect(listener).not.toHaveBeenCalled();
    publishAddTarget({ dayId: 'day-3', dayLabel: 'Day 3' });
    expect(listener).toHaveBeenCalledOnce();
    expect(getAddTarget().dayLabel).toBe('Day 3');
    stop();
    publishAddTarget({ dayId: 'day-2', dayLabel: 'Day 2' });
    expect(listener).toHaveBeenCalledOnce();
  });

  it('requestAdd does nothing without a registered handler, and after the handler is unregistered', () => {
    expect(() => requestAdd(place('a'))).not.toThrow();
    const handler = vi.fn();
    const unregister = registerAddHandler(handler);
    requestAdd(place('a'));
    expect(handler).toHaveBeenCalledOnce();
    unregister();
    requestAdd(place('a'));
    expect(handler).toHaveBeenCalledOnce();
  });

  it('an older cleanup does not remove a newer registration', () => {
    const first = vi.fn();
    const second = vi.fn();
    const stopFirst = registerAddHandler(first);
    const stopSecond = registerAddHandler(second);
    stopFirst();
    requestAdd(place('a'));
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledOnce();
    stopSecond();
  });
});
