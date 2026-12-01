import { describe, it, expect } from 'vitest';
import type { Collection, LngLat } from '@cartolage/skeleton';
import type { Category, PlaceItem } from '../adapters/place-item';
import { OSM_ATTRIBUTION, TRIPADVISOR_ATTRIBUTIONS, buildExportFile } from './export';
import { addStop, createItinerary } from './itinerary-state';

interface ParsedStop {
  id: string;
  [key: string]: unknown;
}
interface ParsedExport {
  attributions: string[];
  buckets: { id: string; label: string; items: ParsedStop[] }[];
}

const place = (id: string, category: Category, lngLat: LngLat): PlaceItem => ({
  id,
  name: `Invented Spot ${id}`,
  category,
  lngLat,
  rating: 3.5,
  numReviews: 42,
  reviewDates: ['2026-01-15'],
  distanceMi: 1.25,
  bayesianRating: 3.6,
  recencyValue: 0.5,
  demoData: true,
});

function build(layout: Record<string, PlaceItem[]>): Collection<PlaceItem> {
  let c = createItinerary();
  for (const [bucketId, places] of Object.entries(layout)) {
    for (const p of places) {
      const r = addStop(c, bucketId, p);
      if (!r.ok) throw new Error('setup failed');
      c = r.value;
    }
  }
  return c;
}

const sample = (): Collection<PlaceItem> =>
  build({
    'day-1': [
      place('p1', 'food', [-112.01, 33.41]),
      place('p2', 'attractions', [-111.91, 33.51]),
    ],
    'day-2': [place('p3', 'food', [-112.11, 33.31])],
  });

const parse = (s: string): ParsedExport => JSON.parse(s) as ParsedExport;

const SCHEDULE_KEYS = ['category', 'conflict', 'endTime', 'id', 'startTime', 'travelMinFromPrevious'];

describe('buildExportFile', () => {
  it('demo mode has the exact key list, demo_data true, and the OSM attribution', () => {
    const out = parse(buildExportFile(sample(), 2, 'demo', ['Adapter A', 'Adapter B']));
    const stops = out.buckets.flatMap((b) => b.items);
    expect(stops).toHaveLength(3);
    for (const s of stops) {
      expect(Object.keys(s).sort()).toEqual([...SCHEDULE_KEYS, 'demo_data', 'name'].sort());
      expect(s.demo_data).toBe(true);
      expect(s.startTime).toMatch(/^\d{2}:\d{2}$/);
      expect(s.endTime).toMatch(/^\d{2}:\d{2}$/);
    }
    expect(stops[0]?.name).toBe('Invented Spot p1');
    expect(stops[0]?.startTime).toBe('09:00');
    expect(out.attributions).toContain(OSM_ATTRIBUTION);
    expect(out.attributions).toEqual(expect.arrayContaining(['Adapter A', 'Adapter B']));
  });

  it('live mode has only the allowed keys and no place content anywhere in the string', () => {
    const text = buildExportFile(sample(), 2, 'live', ['Adapter A', 'Adapter B']);
    const out = parse(text);
    const stops = out.buckets.flatMap((b) => b.items);
    expect(stops).toHaveLength(3);
    for (const s of stops) {
      expect(Object.keys(s).sort()).toEqual(SCHEDULE_KEYS);
    }
    expect(stops.map((s) => s.id)).toEqual(['p1', 'p2', 'p3']);

    for (const forbidden of [
      'name',
      'rating',
      'review',
      'lngLat',
      'coordinates',
      'url',
      'demo_data',
      'Invented Spot',
      '-112.01',
      '33.41',
    ]) {
      expect(text.toLowerCase()).not.toContain(forbidden.toLowerCase());
    }

    for (const a of TRIPADVISOR_ATTRIBUTIONS) expect(out.attributions).toContain(a);
    expect(out.attributions).toContain('Powered by Tripadvisor');
    expect(out.attributions).toContain('Data from Tripadvisor (Terra)');
    expect(out.attributions).toEqual(expect.arrayContaining(['Adapter A', 'Adapter B']));
    expect(out.attributions).not.toContain(OSM_ATTRIBUTION);
  });

  it.each([1, 2, 3] as const)('has one bucket per shown day (%i)', (days) => {
    const out = parse(buildExportFile(sample(), days, 'demo', []));
    expect(out.buckets.map((b) => b.id)).toEqual(['day-1', 'day-2', 'day-3'].slice(0, days));
  });

  it('an empty itinerary yields empty buckets', () => {
    const out = parse(buildExportFile(createItinerary(), 3, 'live', []));
    expect(out.buckets).toHaveLength(3);
    for (const b of out.buckets) expect(b.items).toEqual([]);
  });
});
