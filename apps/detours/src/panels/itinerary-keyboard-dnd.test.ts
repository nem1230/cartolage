/**
 * Keyboard drag-and-drop for the itinerary (Requirements 13.6, 19.x).
 *
 * The workspace has no DOM (no jsdom, happy-dom, or Testing Library), and none may be added. So
 * this file renders the real `ItineraryPanel` with `react-dom/server`, captures what the panel
 * passes to dnd-kit (`DndContext` props, the row props) and records the panel's state setters.
 * It then drives the panel's real handlers with the same `active`/`over` ids and keyboard codes
 * that the dnd-kit KeyboardSensor produces. Not covered: real key events, focus movement, and
 * the KeyboardSensor's own listener (see the report for this task).
 */
import { createElement } from 'react';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { KeyboardSensor, PointerSensor, closestCorners } from '@dnd-kit/core';
import type { DndContextProps, DragCancelEvent, DragEndEvent, DragStartEvent } from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import type { Collection, ScoredItem } from '@cartolage/skeleton';
import { placeLabel } from '../adapters/place-item';
import type { PlaceItem } from '../adapters/place-item';
import { addStop, createItinerary, moveStop, moveStopBy, moveStopToDay } from '../scheduler/itinerary-state';
import type { ItineraryRowProps } from './ItineraryRow';

interface SetterCall {
  kind: 'collection' | 'announcement';
  value: unknown;
}

const seed = vi.hoisted(() => ({
  collection: null as unknown,
  calls: [] as SetterCall[],
  dnd: [] as unknown[],
  rows: [] as unknown[],
}));

// Static rendering never runs handlers, so seed the lazy collection state, and record the
// values the panel hands to its collection and announcement setters instead of applying them.
vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  const useState = ((initial: unknown) => {
    const isCollection = typeof initial === 'function';
    const init = seed.collection !== null && isCollection ? seed.collection : initial;
    const [value, set] = actual.useState(init as never);
    const kind = isCollection ? 'collection' : initial === '' ? 'announcement' : null;
    if (kind === null) return [value, set];
    return [
      value,
      (next: unknown) => {
        seed.calls.push({ kind, value: next });
      },
    ];
  }) as unknown as typeof actual.useState;
  return { ...actual, useState };
});

vi.mock('@dnd-kit/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@dnd-kit/core')>();
  const { createElement: h } = await import('react');
  return {
    ...actual,
    DndContext: (props: DndContextProps) => {
      seed.dnd.push(props);
      return h(actual.DndContext, props);
    },
  };
});

vi.mock('./ItineraryRow', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./ItineraryRow')>();
  const { createElement: h } = await import('react');
  return {
    ...actual,
    ItineraryRow: (props: ItineraryRowProps) => {
      seed.rows.push(props);
      return h(actual.ItineraryRow, props);
    },
  };
});

const { ItineraryPanel } = await import('./ItineraryPanel');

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

const LABEL = (id: string): string => placeLabel(place(id));

/** Day 1: a, b, c. Day 2: d, e. */
function twoDayPlan(): Collection<PlaceItem> {
  let c = createItinerary();
  for (const [day, id] of [
    ['day-1', 'a'],
    ['day-1', 'b'],
    ['day-1', 'c'],
    ['day-2', 'd'],
    ['day-2', 'e'],
  ] as const) {
    const r = addStop(c, day, place(id));
    if (r.ok) c = r.value;
  }
  return c;
}

function ranked(places: PlaceItem[]): ScoredItem<PlaceItem>[] {
  return places.map((p, i) => ({ item: p, id: p.id, score: 50, rank: i + 1, contributions: [] }));
}

function renderPanel(c: Collection<PlaceItem>): string {
  seed.collection = c;
  seed.calls.length = 0;
  seed.dnd.length = 0;
  seed.rows.length = 0;
  const el: ReactElement = createElement(ItineraryPanel, {
    selected: null,
    items: ranked(['a', 'b', 'c', 'd', 'e'].map(place)),
  });
  const html = renderToStaticMarkup(el);
  seed.calls.length = 0; // Nothing runs during render; start from a clean record.
  return html;
}

function mount(c: Collection<PlaceItem> = twoDayPlan()): DndContextProps {
  renderPanel(c);
  return seed.dnd[seed.dnd.length - 1] as DndContextProps;
}

function rowFor(id: string): ItineraryRowProps {
  const row = (seed.rows as ItineraryRowProps[]).find((r) => r.item.id === id);
  if (row === undefined) throw new Error(`no row for ${id}`);
  return row;
}

const dragEnd = (activeId: string, overId: string | null): DragEndEvent =>
  ({ active: { id: activeId }, over: overId === null ? null : { id: overId } }) as unknown as DragEndEvent;

const lastOf = (kind: SetterCall['kind']): unknown => seed.calls.filter((c) => c.kind === kind).at(-1)?.value;
const collectionCalls = (): SetterCall[] => seed.calls.filter((c) => c.kind === 'collection');

function expectOk(r: ReturnType<typeof moveStop>): Collection<PlaceItem> {
  if (!r.ok) throw new Error('expected an ok move');
  return r.value;
}

beforeEach(() => {
  seed.collection = null;
  seed.calls.length = 0;
  seed.dnd.length = 0;
  seed.rows.length = 0;
});

describe('KeyboardSensor setup', () => {
  it('configures PointerSensor and KeyboardSensor with sortableKeyboardCoordinates and closestCorners', () => {
    const props = mount();
    const sensors = props.sensors ?? [];
    expect(sensors.map((s) => s.sensor)).toEqual([PointerSensor, KeyboardSensor]);
    expect(sensors[1]?.options).toMatchObject({ coordinateGetter: sortableKeyboardCoordinates });
    expect(props.collisionDetection).toBe(closestCorners);
  });

  it('keeps dnd-kit focus restoration on, so focus returns to the handle after a keyboard drop or cancel', () => {
    const props = mount();
    expect(props.accessibility?.restoreFocus).not.toBe(false);
  });

  it('wires start, end, and cancel handlers', () => {
    const props = mount();
    expect(typeof props.onDragStart).toBe('function');
    expect(typeof props.onDragEnd).toBe('function');
    expect(typeof props.onDragCancel).toBe('function');
  });

  it('lifts a focused handle with Space or Enter and ignores other keys, as the KeyboardSensor activator does', () => {
    const activator = KeyboardSensor.activators[0];
    expect(activator?.eventName).toBe('onKeyDown');
    const handle = {};
    const context = { active: { activatorNode: { current: handle } } } as never;
    const press = (code: string, target: object): { handled: boolean; activated: number; prevented: number } => {
      let activated = 0;
      let prevented = 0;
      const event = {
        nativeEvent: { code },
        target,
        preventDefault: () => {
          prevented += 1;
        },
      } as never;
      const handled = activator?.handler(event, { onActivation: () => (activated += 1) }, context) as boolean;
      return { handled, activated, prevented };
    };
    expect(press('Space', handle)).toEqual({ handled: true, activated: 1, prevented: 1 });
    expect(press('Enter', handle)).toEqual({ handled: true, activated: 1, prevented: 1 });
    expect(press('ArrowDown', handle).handled).toBe(false);
    expect(press('Escape', handle).handled).toBe(false);
    // A key pressed on another control inside the row (↑, ↓, select) must not lift the Stop.
    expect(press('Space', {}).handled).toBe(false);
  });
});

describe('handle markup', () => {
  it('renders a focusable button with an accessible name and the sortable role description', () => {
    const html = renderPanel(twoDayPlan());
    const grip = html.match(/<button[^>]*aria-label="Reorder Place a · Attraction"[^>]*>/)?.[0] ?? '';
    expect(grip).not.toBe('');
    expect(grip).toContain('type="button"');
    expect(grip).toContain('role="button"');
    expect(grip).toContain('aria-roledescription="sortable"');
    expect(grip).toContain('tabindex="0"');
    expect(grip).toContain('aria-disabled="false"');
    expect(grip).not.toMatch(/\sdisabled=/);
  });

  it('names every handle by its Stop', () => {
    const html = renderPanel(twoDayPlan());
    for (const id of ['a', 'b', 'c', 'd', 'e']) {
      expect(html).toContain(`aria-label="Reorder ${LABEL(id)}"`);
    }
  });
});

describe('pick up', () => {
  it('announces the lifted Stop through the shared live region', () => {
    const props = mount();
    props.onDragStart?.({ active: { id: 'b' } } as unknown as DragStartEvent);
    expect(lastOf('announcement')).toBe(`Picked up ${LABEL('b')}`);
    expect(collectionCalls()).toHaveLength(0);
  });
});

describe('arrow move and drop within a day', () => {
  it('Arrow Down then drop (over the next Stop) equals moveStop and the ↓ button', () => {
    const start = twoDayPlan();
    const props = mount(start);
    props.onDragEnd?.(dragEnd('a', 'b'));
    const dropped = lastOf('collection');
    expect(dropped).toEqual(expectOk(moveStop(start, 'a', 'day-1', 1)));
    expect((dropped as Collection<PlaceItem>).buckets[0]?.itemIds).toEqual(['b', 'a', 'c']);
    expect(lastOf('announcement')).toBe(`Moved ${LABEL('a')} to Day 1, position 2`);

    const dragAnnouncement = lastOf('announcement');
    seed.calls.length = 0;
    rowFor('a').onMoveDown('a');
    expect(lastOf('collection')).toEqual(dropped);
    expect(lastOf('announcement')).toBe(dragAnnouncement);
  });

  it('two Arrow Downs then drop equals two ↓ presses', () => {
    const start = twoDayPlan();
    const props = mount(start);
    props.onDragEnd?.(dragEnd('a', 'c'));
    const dropped = lastOf('collection') as Collection<PlaceItem>;
    expect(dropped.buckets[0]?.itemIds).toEqual(['b', 'c', 'a']);
    const twice = expectOk(moveStopBy(expectOk(moveStopBy(start, 'a', 1)), 'a', 1));
    expect(dropped).toEqual(twice);
  });

  it('Arrow Up then drop (over the previous Stop) equals the ↑ button', () => {
    const start = twoDayPlan();
    const props = mount(start);
    props.onDragEnd?.(dragEnd('c', 'b'));
    const dropped = lastOf('collection') as Collection<PlaceItem>;
    expect(dropped.buckets[0]?.itemIds).toEqual(['a', 'c', 'b']);
    expect(dropped).toEqual(expectOk(moveStop(start, 'c', 'day-1', 1)));
    const announcement = lastOf('announcement');

    seed.calls.length = 0;
    rowFor('c').onMoveUp('c');
    expect(lastOf('collection')).toEqual(dropped);
    expect(lastOf('announcement')).toBe(announcement);
  });

  it('dropping a lifted Stop back on itself changes nothing', () => {
    const props = mount();
    props.onDragEnd?.(dragEnd('b', 'b'));
    expect(collectionCalls()).toHaveLength(0);
    expect(lastOf('announcement')).toBe(`Dropped ${LABEL('b')}; no change`);
  });

  it('dropping with no target changes nothing', () => {
    const props = mount();
    props.onDragEnd?.(dragEnd('b', null));
    expect(collectionCalls()).toHaveLength(0);
    expect(lastOf('announcement')).toBe(`Dropped ${LABEL('b')}; no change`);
  });

  it('ignores a drop over an id that is neither a Stop nor a day', () => {
    const props = mount();
    props.onDragEnd?.(dragEnd('b', 'not-a-stop'));
    expect(collectionCalls()).toHaveLength(0);
  });
});

describe('arrow move and drop between days', () => {
  it('Arrow Down into the next day (over a Stop there) places the Stop before it, as moveStop', () => {
    const start = twoDayPlan();
    const props = mount(start);
    props.onDragEnd?.(dragEnd('c', 'd'));
    const dropped = lastOf('collection') as Collection<PlaceItem>;
    expect(dropped).toEqual(expectOk(moveStop(start, 'c', 'day-2', 0)));
    expect(dropped.buckets[0]?.itemIds).toEqual(['a', 'b']);
    expect(dropped.buckets[1]?.itemIds).toEqual(['c', 'd', 'e']);
    expect(lastOf('announcement')).toBe(`Moved ${LABEL('c')} to Day 2, position 1`);
  });

  it('Arrow Up into the previous day places the Stop before the Stop it landed on', () => {
    const start = twoDayPlan();
    const props = mount(start);
    props.onDragEnd?.(dragEnd('e', 'b'));
    const dropped = lastOf('collection') as Collection<PlaceItem>;
    expect(dropped).toEqual(expectOk(moveStop(start, 'e', 'day-1', 1)));
    expect(dropped.buckets[0]?.itemIds).toEqual(['a', 'e', 'b', 'c']);
    expect(dropped.buckets[1]?.itemIds).toEqual(['d']);
  });

  it('a drop on the day itself appends the Stop and equals the move-to-day select', () => {
    const start = twoDayPlan();
    const props = mount(start);
    props.onDragEnd?.(dragEnd('a', 'day-2'));
    const dropped = lastOf('collection') as Collection<PlaceItem>;
    expect(dropped.buckets[1]?.itemIds).toEqual(['d', 'e', 'a']);
    expect(dropped).toEqual(expectOk(moveStopToDay(start, 'a', 'day-2')));
    const announcement = lastOf('announcement');

    seed.calls.length = 0;
    rowFor('a').onMoveToDay('a', 'day-2');
    expect(lastOf('collection')).toEqual(dropped);
    expect(lastOf('announcement')).toBe(announcement);
    expect(announcement).toBe(`Moved ${LABEL('a')} to Day 2, position 3`);
  });

  it('a drop on an empty day moves the Stop into it', () => {
    let start = createItinerary();
    for (const id of ['a', 'b']) {
      const r = addStop(start, 'day-1', place(id));
      if (r.ok) start = r.value;
    }
    const props = mount(start);
    props.onDragEnd?.(dragEnd('a', 'day-2'));
    const dropped = lastOf('collection') as Collection<PlaceItem>;
    expect(dropped.buckets.map((b) => b.itemIds)).toEqual([['b'], ['a'], []]);
  });

  it('every drop onto another Stop keeps all Stops once and puts the dragged Stop in the target day', () => {
    const start = twoDayPlan();
    const ids = ['a', 'b', 'c', 'd', 'e'];
    for (const active of ids) {
      for (const over of ids) {
        if (active === over) continue;
        const props = mount(start);
        props.onDragEnd?.(dragEnd(active, over));
        const dropped = lastOf('collection') as Collection<PlaceItem>;
        const all = dropped.buckets.flatMap((b) => b.itemIds);
        expect([...all].sort()).toEqual(ids);
        const overBucket = start.buckets.find((b) => b.itemIds.includes(over))?.id;
        expect(dropped.buckets.find((b) => b.itemIds.includes(active))?.id).toBe(overBucket);
      }
    }
  });
});

describe('Escape cancels', () => {
  it('leaves the plan unchanged and announces the cancel', () => {
    const props = mount();
    props.onDragStart?.({ active: { id: 'b' } } as unknown as DragStartEvent);
    props.onDragCancel?.({ active: { id: 'b' } } as unknown as DragCancelEvent);
    expect(collectionCalls()).toHaveLength(0);
    expect(lastOf('announcement')).toBe(`Cancelled moving ${LABEL('b')}`);
  });
});

describe('non-drag alternatives', () => {
  it('↑ on the first Stop and ↓ on the last Stop of a day fail with an announcement and no change', () => {
    mount();
    rowFor('a').onMoveUp('a');
    expect(collectionCalls()).toHaveLength(0);
    expect(lastOf('announcement')).toBe(`Could not move ${LABEL('a')}`);

    seed.calls.length = 0;
    rowFor('c').onMoveDown('c');
    expect(collectionCalls()).toHaveLength(0);
    expect(lastOf('announcement')).toBe(`Could not move ${LABEL('c')}`);
  });

  it('choosing the current day in the select changes nothing', () => {
    mount();
    rowFor('b').onMoveToDay('b', 'day-1');
    expect(collectionCalls()).toHaveLength(0);
  });

  it('offers the buttons and the select for every Stop, with first and last flags matching the day', () => {
    mount();
    expect(rowFor('a')).toMatchObject({ isFirst: true, isLast: false, dayId: 'day-1' });
    expect(rowFor('c')).toMatchObject({ isFirst: false, isLast: true, dayId: 'day-1' });
    expect(rowFor('d')).toMatchObject({ isFirst: true, isLast: false, dayId: 'day-2' });
    expect(rowFor('a').days.map((d) => d.id)).toEqual(['day-1', 'day-2']);
  });
});
