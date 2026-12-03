import { describe, expect, it } from 'vitest';
import { contrastRatio, isUsableSvg, readableTextColor, resolveMapOverlay, resolveThemeTokens } from '@cartolage/skeleton';
import type { ScoredItem, ShellTheme } from '@cartolage/skeleton';
import type { PlaceItem } from './adapters/place-item';
import {
  IMAGE_DAYS,
  detoursMapImages,
  pinOutlineColor,
  routePatternImageId,
  routePatternImages,
  stopPinImageId,
  stopPinImages,
} from './map-images';
import {
  ROUTE_LINE_LAYER_ID,
  ROUTE_PATTERN_LAYER_ID,
  STOP_PIN_IMAGE_LAYER_ID,
  STOP_PIN_LAYER_ID,
  STOP_PIN_NUMBER_LAYER_ID,
  buildMapOverlay,
  detoursMapOverlay,
} from './map-overlay';
import { createItinerary } from './scheduler/itinerary-state';
import { THEME_BY_MODE } from './theme-override';

const THEMES: readonly ShellTheme[] = ['light', 'night'];
const tokensFor = (theme: ShellTheme) => resolveThemeTokens(theme, { themeByMode: THEME_BY_MODE });

describe('stop pin images', () => {
  it.each(THEMES)('has one pin image per Day_Color in the %s Theme, with stable ids', (theme) => {
    const pins = stopPinImages(theme);
    expect(pins.map((p) => p.id)).toEqual(IMAGE_DAYS.map((d) => stopPinImageId(theme, d)));
    expect(new Set(pins.map((p) => p.svg)).size).toBe(3);
    for (const p of pins) expect(isUsableSvg(p.svg)).toBe(true);
  });

  it.each(THEMES)('bakes the Day_Color and the 3:1 outline into each %s pin and leaves no color to replace', (theme) => {
    const tokens = tokensFor(theme);
    const outline = pinOutlineColor(tokens, theme);
    const background = tokens.basemapOverrides[theme]['background']?.['background-color'] as string;
    expect(contrastRatio(outline, background)).toBeGreaterThanOrEqual(3);
    stopPinImages(theme).forEach((p, i) => {
      expect(p.svg).toContain(tokens.categorical[i] as string);
      expect(p.svg).toContain(outline);
      expect(p.svg).not.toMatch(/currentColor|var\(|<text|<script|\sstyle=/i);
      // The number is drawn by the map on the Day_Color fill with the readable text color.
      const text = readableTextColor(tokens.categorical[i] as string, [tokens.color.text, tokens.color.surface]);
      expect(contrastRatio(text, tokens.categorical[i] as string)).toBeGreaterThanOrEqual(4.5);
    });
  });

  it('draws a different pin silhouette in each Theme', () => {
    const night = stopPinImages('night').map((p) => p.svg.replace(/#[0-9a-f]{6}/gi, ''));
    const light = stopPinImages('light').map((p) => p.svg.replace(/#[0-9a-f]{6}/gi, ''));
    expect(night[0]).not.toBe(light[0]);
  });
});

describe('route pattern images', () => {
  it.each(THEMES)('has exactly one pattern per Day_Color in the %s Theme', (theme) => {
    const routes = routePatternImages(theme);
    expect(routes.map((r) => r.id)).toEqual(IMAGE_DAYS.map((d) => routePatternImageId(theme, d)));
    expect(new Set(routes.map((r) => r.svg)).size).toBe(3);
  });

  it('has six route images in all, with unique ids', () => {
    const all = THEMES.flatMap((t) => routePatternImages(t));
    expect(all).toHaveLength(6);
    expect(new Set(all.map((r) => r.id)).size).toBe(6);
    expect(detoursMapImages('night')).toHaveLength(6);
  });
});

describe('map overlay with themed images', () => {
  const empty = createItinerary();

  it.each(THEMES)('registers the %s Theme images and points its layers at them', (theme) => {
    const spec = buildMapOverlay(empty, theme);
    const ids = new Set((spec.images ?? []).map((i) => i.id));
    expect(ids.size).toBe(6);
    for (const d of IMAGE_DAYS) {
      expect(ids.has(stopPinImageId(theme, d))).toBe(true);
      expect(ids.has(routePatternImageId(theme, d))).toBe(true);
    }
    const layer = (id: string) => spec.layers.find((l) => l.id === id);
    const pattern = JSON.stringify(layer(ROUTE_PATTERN_LAYER_ID));
    const pin = JSON.stringify(layer(STOP_PIN_IMAGE_LAYER_ID));
    expect(pattern).toContain(`detours-route-${theme}-`);
    expect(pin).toContain(`detours-pin-${theme}-`);
  });

  it('keeps the plain solid line and numbered circle, with the themed layers above them', () => {
    const order = buildMapOverlay(empty, 'night').layers.map((l) => l.id);
    expect(order.indexOf(ROUTE_LINE_LAYER_ID)).toBeLessThan(order.indexOf(ROUTE_PATTERN_LAYER_ID));
    expect(order.indexOf(STOP_PIN_LAYER_ID)).toBeLessThan(order.indexOf(STOP_PIN_IMAGE_LAYER_ID));
    expect(order.indexOf(STOP_PIN_IMAGE_LAYER_ID)).toBeLessThan(order.indexOf(STOP_PIN_NUMBER_LAYER_ID));
    const spec = buildMapOverlay(empty, 'night');
    expect(spec.layers.find((l) => l.id === ROUTE_LINE_LAYER_ID)).toMatchObject({
      paint: { 'line-color': ['get', 'color'] },
    });
    expect(spec.layers.find((l) => l.id === STOP_PIN_LAYER_ID)).toMatchObject({ type: 'circle' });
  });

  it('keeps every image and layer through the skeleton sanitizer', () => {
    for (const theme of THEMES) {
      const spec = resolveMapOverlay(detoursMapOverlay, { theme, items: [] as ScoredItem<PlaceItem>[] });
      expect(spec.images).toHaveLength(6);
      expect(spec.layers).toHaveLength(6);
    }
  });

  it('uses other image ids after a Theme switch, so the old Theme images are not reused', () => {
    const light = new Set((buildMapOverlay(empty, 'light').images ?? []).map((i) => i.id));
    const night = (buildMapOverlay(empty, 'night').images ?? []).map((i) => i.id);
    expect(night.every((id) => !light.has(id))).toBe(true);
  });
});
