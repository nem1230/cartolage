import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Collection, ScoredItem } from '@cartolage/skeleton';
import type { PlaceItem } from '../adapters/place-item';
import { addStop, createItinerary } from '../scheduler/itinerary-state';

// Static rendering never runs effects or event handlers, so the only way to show
// a non-empty itinerary is to seed the lazy `useState` initializer for the collection.
const seed = vi.hoisted(() => ({ collection: null as unknown }));

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  const useState = ((initial: unknown) =>
    seed.collection !== null && typeof initial === 'function'
      ? actual.useState(seed.collection)
      : actual.useState(initial as never)) as typeof actual.useState;
  return { ...actual, useState };
});

const { ItineraryPanel } = await import('./ItineraryPanel');

function place(id: string, over: Partial<PlaceItem> = {}): PlaceItem {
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
    ...over,
  };
}

function scored(item: PlaceItem, rank: number): ScoredItem<PlaceItem> {
  return { item, id: item.id, score: 50, rank, contributions: [] };
}

function render(places: PlaceItem[]): string {
  return renderToStaticMarkup(
    createElement(ItineraryPanel, { selected: null, items: places.map((p, i) => scored(p, i + 1)) }),
  );
}

function seeded(places: PlaceItem[]): Collection<PlaceItem> {
  let c = createItinerary();
  for (const p of places) {
    const r = addStop(c, 'day-1', p);
    if (r.ok) c = r.value;
  }
  return c;
}

beforeEach(() => {
  seed.collection = null;
});

describe('ItineraryPanel empty state', () => {
  it('shows the empty-state text and a disabled export button', () => {
    const html = render([place('a')]);
    expect(html).toContain('No stops yet. Add places or press Auto-plan.');
    expect(html).toMatch(/<button type="button" disabled="">[^<]*<\/button>/);
  });

  it('labels the export button "Export JSON" in demo mode with no live note', () => {
    const html = render([place('a', { demoData: true })]);
    expect(html).toContain('>Export JSON</button>');
    expect(html).not.toContain('Tripadvisor terms allow storing only location IDs.');
  });

  it('labels the export button for live mode and shows the live note', () => {
    const html = render([place('a')]);
    expect(html).toContain('>Itinerary (Tripadvisor IDs and times)</button>');
    expect(html).toContain('Tripadvisor terms allow storing only location IDs.');
  });
});

describe('ItineraryPanel with stops', () => {
  it('no longer renders its own ranked list: Add and "In itinerary" come from the row action (Req 19.8)', () => {
    const a = place('a');
    const b = place('b');
    seed.collection = seeded([a]);
    const html = render([a, b]);
    expect(html).not.toContain('Ranked places');
    expect(html).not.toContain('detours-ranked');
    expect(html).not.toContain('In itinerary');
    expect(html).not.toMatch(/aria-label="Add Place [ab] · Attraction to /);
    // The Stop itself is still listed in its day.
    expect(html).toContain('data-stop-id="a"');
  });

  it('keeps the day choice for new places, labelled, next to the day controls', () => {
    const html = render([place('a')]);
    expect(html).toMatch(/<label class="detours-add-target">Add new places to[^<]*<select[^>]*>.*?<option value="day-1" selected="">Day 1<\/option>/);
  });

  it('enables the export button when stops exist', () => {
    const a = place('a', { demoData: true });
    seed.collection = seeded([a]);
    expect(render([a])).toContain('<button type="button">Export JSON</button>');
  });

  it('flags a Stop that runs past the end of day', () => {
    // Seven 90-minute visits from 09:00 end after 18:00.
    const many = Array.from({ length: 7 }, (_, i) => place(`s${i}`));
    seed.collection = seeded(many);
    const html = render(many);
    expect(html).toContain('Runs past end of day');
    expect(html.match(/Runs past end of day/g)).toHaveLength(1);
  });

  it('does not flag a day that fits', () => {
    const few = [place('a'), place('b')];
    seed.collection = seeded(few);
    expect(render(few)).not.toContain('Runs past end of day');
  });
});

describe('ItineraryPanel list structure', () => {
  /** Static markup without React's text-node separators, so interpolated text reads as written. */
  const plain = (html: string): string => html.replace(/<!-- -->/g, '');
  const three = (): PlaceItem[] => [
    place('a', { lngLat: [-112.07, 33.45] }),
    place('b', { lngLat: [-112.0, 33.45] }),
    place('c', { lngLat: [-111.9, 33.45] }),
  ];

  it('groups stops by day with a Day_Color class, and numbers each stop with its day', () => {
    const stops = three();
    seed.collection = seeded(stops);
    const html = plain(render(stops));
    expect(html).toContain('class="detours-day detours-day-0"');
    expect(html).toContain('class="detours-day detours-day-1"');
    expect(html).toContain('Day 1 · Stop 1');
    expect(html).toContain('Day 1 · Stop 2');
    expect(html).toContain('Day 1 · Stop 3');
  });

  it('shows one Travel_Chip between each pair of consecutive stops and none before the first', () => {
    const stops = three();
    seed.collection = seeded(stops);
    const html = plain(render(stops));
    const chips = [...html.matchAll(/Travel time from previous stop"><span[^>]*aria-hidden="true"[^>]*><svg[^>]*>.*?<\/svg><\/span>(\d+) min<\/div>/g)];
    expect(chips).toHaveLength(2);
    // The chip is rendered inside the later rows only: before the first row's main block there is none.
    const firstRow = html.slice(html.indexOf('data-stop-id="a"'), html.indexOf('data-stop-id="b"'));
    expect(firstRow).not.toContain('detours-travel-chip');
  });

  it('names the move buttons by direction and label, and disables them at the ends of the day', () => {
    const stops = three();
    seed.collection = seeded(stops);
    const html = plain(render(stops));
    const button = (label: string, dir: 'up' | 'down'): string => {
      const m = html.match(new RegExp(`<button[^>]*aria-label="Move ${label} · Attraction ${dir}"[^>]*>`));
      expect(m).not.toBeNull();
      return m?.[0] ?? '';
    };
    expect(button('Place a', 'up')).toContain('disabled=""');
    expect(button('Place a', 'down')).not.toContain('disabled=""');
    expect(button('Place b', 'up')).not.toContain('disabled=""');
    expect(button('Place b', 'down')).not.toContain('disabled=""');
    expect(button('Place c', 'up')).not.toContain('disabled=""');
    expect(button('Place c', 'down')).toContain('disabled=""');
  });

  it('offers a move-to-day select listing only the shown days with the current day selected', () => {
    const stops = three();
    seed.collection = seeded(stops);
    const html = plain(render(stops));
    const selects = html.match(/<select[^>]*aria-label="Move Place a · Attraction to day"[^>]*>.*?<\/select>/);
    expect(selects).not.toBeNull();
    const options = selects?.[0] ?? '';
    expect(options).toContain('<option value="day-1" selected="">Day 1</option>');
    expect(options).toContain('<option value="day-2">Day 2</option>');
    expect(options).not.toContain('day-3');
  });

  it('keeps the drag handle and Remove button names unchanged', () => {
    const stops = three();
    seed.collection = seeded(stops);
    const html = render(stops);
    expect(html).toContain('aria-label="Reorder Place a · Attraction"');
    expect(html).toContain('aria-label="Remove Place a · Attraction from itinerary"');
  });

  it('sets no themable inline styles', () => {
    const stops = three();
    seed.collection = seeded(stops);
    expect(render(stops)).not.toMatch(/style="[^"]*(color|background|padding|margin|font|border|display)/);
  });
});

describe('Detours stylesheet', () => {
  const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8');

  it('has no aria-label attribute selectors', () => {
    expect(css).not.toMatch(/\[aria-label/);
  });
});

describe('ItineraryPanel headings and trip preferences', () => {
  it('adds no heading that repeats the "Itinerary" card title, and keeps the region name', () => {
    const html = render([place('a')]);
    expect(html).not.toMatch(/<h[1-6][^>]*>Itinerary<\/h[1-6]>/);
    expect(html).toContain('aria-label="Itinerary"');
  });
  it('renders Trip preferences with the weight sliders between the day controls and Auto-plan', () => {
    const html = render([place('a')]);
    const at = (needle: string): number => {
      const i = html.indexOf(needle);
      expect({ needle, found: i >= 0 }).toEqual({ needle, found: true });
      return i;
    };
    const positions = [
      at('<legend>Days</legend>'),
      at('Add new places to'),
      at('<h3 class="cl-subheading detours-preferences-title">Trip preferences</h3>'),
      at('<p class="cl-hint">Preferences rank the places and guide Auto-plan.</p>'),
      at('aria-label="Trip preferences"'),
      at('class="cl-weight-input"'),
      at('Reset to defaults'),
      at('>Auto-plan</button>'),
    ];
    expect([...positions].sort((x, y) => x - y)).toEqual(positions);
    for (const label of ['Quality', 'Recent activity', 'Distance', 'Food interest', 'Attractions interest']) {
      expect(html).toContain(`${label}: <output`);
    }
  });
  it('shows no "Preferences changed" status or Update plan button on first render', () => {
    const a = place('a');
    seed.collection = seeded([a]);
    const html = render([a]);
    expect(html).toContain('<p role="status" aria-live="polite" class="detours-plan-status"></p>');
    expect(html).not.toContain('Update plan');
  });
});
describe('ItineraryPanel source', () => {
  const src = readFileSync(new URL('./ItineraryPanel.tsx', import.meta.url), 'utf8');

  it('never uses window.confirm', () => {
    expect(src).not.toMatch(/window\.confirm|\bconfirm\s*\(/);
  });

  it('imports from @cartolage/skeleton only (no deep paths or other apps)', () => {
    const specs = [...src.matchAll(/from\s+'(@cartolage\/[^']+)'/g)].map((m) => m[1]);
    expect(specs.length).toBeGreaterThan(0);
    expect(specs.every((s) => s === '@cartolage/skeleton')).toBe(true);
    expect(src).not.toMatch(/skeleton\/src/);
  });
});
