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
  it('marks an added Place "In itinerary" with a disabled add button, and enables others', () => {
    const a = place('a');
    const b = place('b');
    seed.collection = seeded([a]);
    const html = render([a, b]);
    expect(html).toContain('In itinerary');
    expect(html).toMatch(/aria-label="Add Place a · Attraction to itinerary" disabled=""/);
    expect(html).not.toMatch(/aria-label="Add Place b · Attraction to itinerary" disabled=""/);
    expect(html).toContain('aria-label="Add Place b · Attraction to itinerary"');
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
