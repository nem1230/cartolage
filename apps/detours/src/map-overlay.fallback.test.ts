import { describe, expect, it, vi } from 'vitest';

// If the themed images cannot be generated, the overlay still has its plain layers (Req 26.6).
vi.mock('./map-images', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./map-images')>();
  return {
    ...actual,
    detoursMapImages: () => {
      throw new Error('raster failure');
    },
  };
});

const { ROUTE_LINE_LAYER_ID, STOP_PIN_LAYER_ID, STOP_PIN_NUMBER_LAYER_ID, buildMapOverlay } = await import(
  './map-overlay'
);
const { createItinerary } = await import('./scheduler/itinerary-state');

describe('map overlay when themed images fail to generate', () => {
  it.each(['light', 'night'] as const)('has no images but keeps the plain line, circle, and number in the %s Theme', (theme) => {
    const spec = buildMapOverlay(createItinerary(), theme);
    expect(spec.images).toEqual([]);
    const ids = spec.layers.map((l) => l.id);
    for (const id of [ROUTE_LINE_LAYER_ID, STOP_PIN_LAYER_ID, STOP_PIN_NUMBER_LAYER_ID]) expect(ids).toContain(id);
  });
});
