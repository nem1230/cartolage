/**
 * `ItineraryPanel` interactions that need handlers and effects: adding a place through the
 * row-action channel (Req 19.8) and ending the Pin_Drop when Auto-plan completes (Req 20.5).
 *
 * The workspace has no DOM, so this file replaces `useState`, `useRef` and `useEffect` with a small
 * in-memory runtime (slots per call; effects run after each render when their deps changed and
 * their cleanups run first), calls the real `ItineraryPanel` function, and clicks by calling the
 * `onClick` it put on the element tree. dnd-kit hooks are replaced by plain values. The itinerary
 * store, `pinAnimator`, and `buildAutoPlan` (unless a test replaces it) are the real ones.
 * Not covered: real events, focus movement, and the browser's repaint between steps.
 */
import { createElement, isValidElement } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ShellWeightControls, defaultWeights, useShellStore } from '@cartolage/skeleton';
import type { Collection, ScoredItem } from '@cartolage/skeleton';
import { placeLabel } from '../adapters/place-item';
import { detoursScoringModel } from '../scoring-model';
import type { PlaceItem } from '../adapters/place-item';
import { getAddTarget, getPublishedItinerary, publishAddTarget, publishItinerary, requestAdd } from '../itinerary-store';
import { addStop, createItinerary } from '../scheduler/itinerary-state';

interface Slot {
  value?: unknown;
  deps?: readonly unknown[];
  cleanup?: (() => void) | undefined;
  ran?: boolean;
}
interface Effect {
  slot: Slot;
  fn: () => void | (() => void);
  deps: readonly unknown[] | undefined;
}

const rt = vi.hoisted(() => ({
  slots: [] as unknown[],
  cursor: 0,
  effects: [] as unknown[],
  initialCollection: null as unknown,
  autoPlan: null as null | ((...args: unknown[]) => unknown),
}));

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  const slotAt = (): Slot => {
    const i = rt.cursor++;
    rt.slots[i] ??= {};
    return rt.slots[i] as Slot;
  };
  return {
    ...actual,
    useState: ((initial: unknown) => {
      const slot = slotAt();
      if (!('value' in slot)) {
        slot.value =
          typeof initial === 'function'
            ? (rt.initialCollection ?? (initial as () => unknown)())
            : initial;
      }
      return [
        slot.value,
        (next: unknown) => {
          slot.value = typeof next === 'function' ? (next as (v: unknown) => unknown)(slot.value) : next;
        },
      ];
    }) as unknown as typeof actual.useState,
    useRef: ((initial: unknown) => {
      const slot = slotAt();
      slot.value ??= { current: initial };
      return slot.value;
    }) as unknown as typeof actual.useRef,
    useEffect: ((fn: () => void | (() => void), deps?: readonly unknown[]) => {
      rt.effects.push({ slot: slotAt(), fn, deps } satisfies Effect);
    }) as unknown as typeof actual.useEffect,
  };
});

vi.mock('@dnd-kit/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@dnd-kit/core')>();
  return {
    ...actual,
    useSensor: (sensor: unknown, options: unknown) => ({ sensor, options }),
    useSensors: (...sensors: unknown[]) => sensors,
  };
});

vi.mock('../scheduler/auto-plan', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../scheduler/auto-plan')>();
  return {
    ...actual,
    buildAutoPlan: (...args: Parameters<typeof actual.buildAutoPlan>) =>
      rt.autoPlan !== null ? rt.autoPlan(...args) : actual.buildAutoPlan(...args),
  };
});

const { ItineraryPanel } = await import('./ItineraryPanel');
const { PlaceRowAction } = await import('./PlaceRowAction');
const { pinAnimator } = await import('../map-overlay');

type Props = Record<string, unknown>;

function place(id: string, lngLat: [number, number] = [-112.07, 33.45]): PlaceItem {
  return {
    id,
    name: `Place ${id}`,
    category: 'attractions',
    lngLat,
    rating: 4.5,
    numReviews: 50,
    reviewDates: null,
    distanceMi: 1,
    bayesianRating: 4.4,
    recencyValue: null,
    demoData: false,
  };
}

const PLACES = ['a', 'b', 'c', 'd', 'e'].map((id, i) => place(id, [-112.07 + i * 0.01, 33.45]));

function ranked(places: PlaceItem[]): ScoredItem<PlaceItem>[] {
  return places.map((p, i) => ({ item: p, id: p.id, score: 50, rank: i + 1, contributions: [] }));
}

function findAll(node: ReactNode, pred: (el: ReactElement<Props>) => boolean, out: ReactElement<Props>[] = []) {
  if (Array.isArray(node)) {
    for (const child of node) findAll(child as ReactNode, pred, out);
  } else if (isValidElement<Props>(node)) {
    if (pred(node)) out.push(node);
    findAll(node.props.children as ReactNode, pred, out);
  }
  return out;
}

function textOf(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map((n) => textOf(n as ReactNode)).join('');
  if (isValidElement<Props>(node)) return textOf(node.props.children as ReactNode);
  return '';
}

/** Mounts the panel: renders, then runs the effects whose deps changed, like a commit. */
function mount(items: PlaceItem[] = PLACES) {
  const scored = ranked(items);
  const render = (): ReactElement<Props> => {
    rt.cursor = 0;
    rt.effects.length = 0;
    const tree = (ItineraryPanel as unknown as (p: unknown) => ReactElement<Props>)({ selected: null, items: scored });
    for (const { slot, fn, deps } of rt.effects as Effect[]) {
      const changed =
        !slot.ran || deps === undefined || slot.deps === undefined || deps.some((d, i) => !Object.is(d, slot.deps?.[i]));
      if (!changed) continue;
      slot.cleanup?.();
      slot.cleanup = fn() ?? undefined;
      slot.deps = deps;
      slot.ran = true;
    }
    return tree;
  };
  const unmount = (): void => {
    for (const slot of rt.slots as Slot[]) {
      slot.cleanup?.();
      slot.cleanup = undefined;
    }
  };
  return { render, unmount };
}

const button = (tree: ReactElement<Props>, text: string): ReactElement<Props> | undefined =>
  findAll(tree, (el) => el.type === 'button' && textOf(el.props.children as ReactNode).trim() === text)[0];
const click = (el: ReactElement<Props> | undefined): void => {
  if (el === undefined) throw new Error('no such button');
  (el.props.onClick as (e?: unknown) => void)({});
};
const announcement = (tree: ReactElement<Props>): string =>
  textOf(findAll(tree, (el) => el.type === 'p' && el.props.className === 'detours-live')[0]?.props.children as ReactNode);
const stopIds = (): string[][] => getPublishedItinerary().buckets.map((b) => b.itemIds);
const hasDialog = (tree: ReactElement<Props>): boolean => findAll(tree, (el) => el.props.role === 'alertdialog').length > 0;

function seeded(ids: string[]): Collection<PlaceItem> {
  let c = createItinerary();
  for (const id of ids) {
    const p = PLACES.find((x) => x.id === id) as PlaceItem;
    const r = addStop(c, 'day-1', p);
    if (r.ok) c = r.value;
  }
  return c;
}

let mounted: ReturnType<typeof mount> | null = null;
const wasReducedMotion = useShellStore.getState().reducedMotion;

beforeEach(() => {
  rt.slots.length = 0;
  rt.cursor = 0;
  rt.effects.length = 0;
  rt.initialCollection = null;
  rt.autoPlan = null;
  publishItinerary(createItinerary());
  publishAddTarget({ dayId: 'day-1', dayLabel: 'Day 1' });
  useShellStore.setState({ reducedMotion: false });
  pinAnimator.reset();
  mounted = null;
});

afterEach(() => {
  mounted?.unmount();
  vi.restoreAllMocks();
  pinAnimator.reset();
  useShellStore.setState({ reducedMotion: wasReducedMotion });
});

describe('adding a place through the row-action channel (Req 19.8)', () => {
  it('adds the requested place to the chosen day with the same announcement as before', () => {
    mounted = mount();
    mounted.render();
    const a = PLACES[0] as PlaceItem;
    requestAdd(a);
    const tree = mounted.render();
    expect(stopIds()).toEqual([['a'], [], []]);
    expect(announcement(tree)).toBe(`Added ${placeLabel(a)} to Day 1, position 1`);
    const b = PLACES[1] as PlaceItem;
    requestAdd(b);
    expect(announcement(mounted.render())).toBe(`Added ${placeLabel(b)} to Day 1, position 2`);
    expect(stopIds()).toEqual([['a', 'b'], [], []]);
  });

  it('does not add a place twice, and the action then shows an aria-disabled "In itinerary" button', () => {
    mounted = mount();
    mounted.render();
    const a = PLACES[0] as PlaceItem;
    requestAdd(a);
    mounted.render();
    const html = renderToStaticMarkup(createElement(PlaceRowAction, { item: a, selected: false }));
    expect(html).toContain('In itinerary');
    expect(html).toContain('aria-disabled="true"');
    expect(html).not.toContain('Add to Day');
    requestAdd(a);
    const tree = mounted.render();
    expect(stopIds().flat()).toEqual(['a']);
    expect(announcement(tree)).not.toContain('Added Place a · Attraction to Day 1, position 2');
  });

  it('adds to the day picked in the "Add new places to" select, and the action label follows it', () => {
    mounted = mount();
    let tree = mounted.render();
    const select = findAll(
      tree,
      (el) => el.type === 'select' && el.props.value === 'day-1' && el.props['aria-label'] === undefined,
    )[0];
    expect(select).toBeDefined();
    (select?.props.onChange as (e: unknown) => void)({ target: { value: 'day-2' } });
    tree = mounted.render();
    expect(getAddTarget()).toEqual({ dayId: 'day-2', dayLabel: 'Day 2' });
    const b = PLACES[1] as PlaceItem;
    expect(renderToStaticMarkup(createElement(PlaceRowAction, { item: b, selected: false }))).toContain(
      '>Add to Day 2</button>',
    );
    requestAdd(b);
    tree = mounted.render();
    expect(stopIds()).toEqual([[], ['b'], []]);
    expect(announcement(tree)).toBe(`Added ${placeLabel(b)} to Day 2, position 1`);
  });

  it('is a no-op once the panel has unmounted (its handler is unregistered)', () => {
    mounted = mount();
    mounted.render();
    mounted.unmount();
    requestAdd(PLACES[0] as PlaceItem);
    expect(stopIds()).toEqual([[], [], []]);
  });

  it('no longer renders the ranked list or its Add markup', () => {
    mounted = mount();
    const tree = mounted.render();
    expect(findAll(tree, (el) => /^h[1-6]$/.test(String(el.type)) && textOf(el.props.children as ReactNode) === 'Ranked places')).toHaveLength(0);
    expect(findAll(tree, (el) => String(el.props.className ?? '').includes('detours-ranked'))).toHaveLength(0);
    expect(button(tree, 'Add')).toBeUndefined();
  });
});

describe('Auto-plan ends the Pin_Drop (Req 20.5)', () => {
  it('calls endDrop exactly once after an Auto-plan that builds stops', () => {
    const spy = vi.spyOn(pinAnimator, 'endDrop');
    mounted = mount();
    const tree = mounted.render();
    click(button(tree, 'Auto-plan'));
    expect(spy).toHaveBeenCalledTimes(1);
    const after = mounted.render();
    expect(announcement(after)).toBe('Itinerary planned');
    expect(stopIds().flat().length).toBeGreaterThan(0);
  });

  it('calls endDrop when the plan has no stops', () => {
    rt.autoPlan = () => [[], []];
    const spy = vi.spyOn(pinAnimator, 'endDrop');
    mounted = mount();
    click(button(mounted.render(), 'Auto-plan'));
    expect(spy).toHaveBeenCalledTimes(1);
    expect(stopIds().flat()).toEqual([]);
  });

  it('calls endDrop when buildAutoPlan throws, and the error still surfaces', () => {
    rt.autoPlan = () => {
      throw new Error('plan failed');
    };
    const spy = vi.spyOn(pinAnimator, 'endDrop');
    mounted = mount();
    const tree = mounted.render();
    expect(() => click(button(tree, 'Auto-plan'))).toThrow('plan failed');
    expect(spy).toHaveBeenCalledTimes(1);
    // Nothing was applied.
    expect(announcement(mounted.render())).toBe('');
  });

  it('does not call endDrop when the confirm dialog opens, or when it is cancelled', () => {
    rt.initialCollection = seeded(['a']);
    const spy = vi.spyOn(pinAnimator, 'endDrop');
    mounted = mount();
    click(button(mounted.render(), 'Auto-plan'));
    const open = mounted.render();
    expect(hasDialog(open)).toBe(true);
    expect(spy).not.toHaveBeenCalled();
    click(button(open, 'Cancel'));
    expect(hasDialog(mounted.render())).toBe(false);
    expect(spy).not.toHaveBeenCalled();
    expect(stopIds()[0]).toEqual(['a']);
  });

  it('calls endDrop once after Confirm replaces existing stops', () => {
    rt.initialCollection = seeded(['a']);
    const spy = vi.spyOn(pinAnimator, 'endDrop');
    mounted = mount();
    click(button(mounted.render(), 'Auto-plan'));
    const open = mounted.render();
    expect(spy).not.toHaveBeenCalled();
    click(button(open, 'Confirm'));
    expect(spy).toHaveBeenCalledTimes(1);
    const after = mounted.render();
    expect(hasDialog(after)).toBe(false);
    expect(announcement(after)).toBe('Itinerary planned');
  });

  it('ends a drop that is still running, but the new plan\'s own pins still drop afterwards', () => {
    const earlier = ['old-1', 'old-2', 'old-3'];
    const during = pinAnimator.step(earlier);
    expect(during.reveals.get('old-3')?.isNew).toBe(true);
    const notified = vi.fn();
    const stop = pinAnimator.subscribe(notified);

    mounted = mount();
    click(button(mounted.render(), 'Auto-plan'));

    expect(notified).toHaveBeenCalledTimes(1);
    const settled = pinAnimator.step(earlier);
    expect([...settled.reveals.values()].every((r) => !r.isNew)).toBe(true);
    // The new plan's pins reach the animator only after the panel renders and publishes, which is
    // after endDrop() ran, so they are new to it and play their own drop.
    const next = pinAnimator.step([...earlier, 'fresh-pin']);
    expect(next.reveals.get('fresh-pin')?.isNew).toBe(true);
    stop();
  });
});

describe('trip preferences and the "Preferences changed" status', () => {
  const defaults = defaultWeights(detoursScoringModel);
  const saved = {
    weights: useShellStore.getState().weights,
    lastValidWeights: useShellStore.getState().lastValidWeights,
    zeroWeights: useShellStore.getState().zeroWeights,
  };
  const status = (tree: ReactElement<Props>): string =>
    textOf(findAll(tree, (el) => el.type === 'p' && el.props.className === 'detours-plan-status')[0]?.props.children as ReactNode);
  const STALE = 'Preferences changed. Auto-plan again to update the itinerary.';

  beforeEach(() => {
    useShellStore.getState().resetWeights(defaults);
  });
  afterEach(() => {
    useShellStore.setState(saved);
  });

  it('places the Trip preferences sliders after the day controls and before Auto-plan', () => {
    mounted = mount();
    const tree = mounted.render();
    const order = findAll(
      tree,
      (el) =>
        el.type === 'fieldset' ||
        (el.type === 'label' && el.props.className === 'detours-add-target') ||
        el.type === ShellWeightControls ||
        (el.type === 'button' && textOf(el.props.children as ReactNode).trim() === 'Auto-plan'),
    ).map((el) => (el.type === ShellWeightControls ? 'preferences' : String(el.type)));
    expect(order).toEqual(['fieldset', 'label', 'preferences', 'button']);
    const controls = findAll(tree, (el) => el.type === ShellWeightControls)[0];
    expect(controls?.props).toEqual({ scoring: detoursScoringModel, title: 'Trip preferences' });
    const heading = findAll(tree, (el) => el.type === 'h3' && textOf(el.props.children as ReactNode) === 'Trip preferences');
    expect(heading).toHaveLength(1);
  });

  it('shows no status before the first Auto-plan, even when the weights change', () => {
    mounted = mount();
    mounted.render();
    useShellStore.getState().setWeight('food-interest', 5);
    const tree = mounted.render();
    expect(status(tree)).toBe('');
    expect(button(tree, 'Update plan')).toBeUndefined();
  });

  it('shows the status and Update plan after an Auto-plan followed by a weight change, and clears it when the weight returns', () => {
    mounted = mount();
    click(button(mounted.render(), 'Auto-plan'));
    let tree = mounted.render();
    expect(stopIds().flat().length).toBeGreaterThan(0);
    expect(status(tree)).toBe('');
    expect(button(tree, 'Update plan')).toBeUndefined();

    useShellStore.getState().setWeight('food-interest', 5);
    tree = mounted.render();
    expect(status(tree)).toBe(STALE);
    expect(button(tree, 'Update plan')).toBeDefined();
    const live = findAll(tree, (el) => el.props.className === 'detours-plan-status')[0];
    expect(live?.props).toMatchObject({ role: 'status', 'aria-live': 'polite' });

    // Compared by value: the planned weight again means the plan is current.
    useShellStore.getState().setWeight('food-interest', defaults['food-interest'] ?? 0);
    tree = mounted.render();
    expect(status(tree)).toBe('');
    expect(button(tree, 'Update plan')).toBeUndefined();
  });

  it('Update plan opens the replace confirm dialog, and Confirm re-plans and clears the status', () => {
    const spy = vi.spyOn(pinAnimator, 'endDrop');
    mounted = mount();
    click(button(mounted.render(), 'Auto-plan'));
    expect(spy).toHaveBeenCalledTimes(1);
    useShellStore.getState().setWeight('attractions-interest', 0.25);
    click(button(mounted.render(), 'Update plan'));
    const open = mounted.render();
    expect(hasDialog(open)).toBe(true);
    expect(spy).toHaveBeenCalledTimes(1); // Nothing replaced yet.
    click(button(open, 'Confirm'));
    expect(spy).toHaveBeenCalledTimes(2);
    const after = mounted.render();
    expect(hasDialog(after)).toBe(false);
    expect(status(after)).toBe('');
    expect(button(after, 'Update plan')).toBeUndefined();
    expect(announcement(after)).toBe('Itinerary planned');
  });

  it('shows no status when the last Auto-plan left no stops', () => {
    rt.autoPlan = () => [[], []];
    mounted = mount();
    click(button(mounted.render(), 'Auto-plan'));
    useShellStore.getState().setWeight('food-interest', 5);
    const tree = mounted.render();
    expect(stopIds().flat()).toEqual([]);
    expect(status(tree)).toBe('');
    expect(button(tree, 'Update plan')).toBeUndefined();
  });
});
