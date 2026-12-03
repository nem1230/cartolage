import {
  DATA_LAYER_METADATA_KEY,
  contrastRatio,
  distanceBetween,
  readableTextColor,
  resolveThemeTokens,
} from '@cartolage/skeleton';
import type {
  Collection,
  DesignTokens,
  LngLat,
  MapOverlayBuilder,
  MapOverlayContext,
  MapOverlaySpec,
  OrnamentImageItem,
  ShellTheme,
} from '@cartolage/skeleton';
import type { PlaceItem } from './adapters/place-item';
import { detoursMapImages, pinOutlineColor, routePatternImagePrefix, stopPinImagePrefix } from './map-images';
import { getPublishedItinerary, subscribeItinerary } from './itinerary-store';
import { getLiveCoverage, subscribeLiveCoverage, withLiveCoverage } from './live-coverage';
import { NO_TRANSITION, PIN_SETTLED_FRAME, createPinAnimator, pinFrameStyles } from './pin-animation';
import { PATTERN_SETTLED_FRAME, byGrowthFrame, createPatternGrowthAnimator } from './pattern-growth';
import { SETTLED_PIN, createPinRevealTracker } from './pin-drop';
import type { PinReveal } from './pin-drop';
import { THEME_BY_MODE } from './theme-override';

export const STOP_PINS_SOURCE_ID = 'detours-stop-pins';
export const ROUTE_LINES_SOURCE_ID = 'detours-route-lines';
export const ROUTE_LINE_LAYER_ID = 'detours-route-line';
export const ROUTE_LABEL_LAYER_ID = 'detours-route-label';
export const STOP_PIN_LAYER_ID = 'detours-stop-pin';
export const STOP_PIN_NUMBER_LAYER_ID = 'detours-stop-pin-number';
/** Themed route pattern, drawn above the solid line. Draws nothing until its image is registered. */
export const ROUTE_PATTERN_LAYER_ID = 'detours-route-pattern';
/** Themed pin image, drawn above the plain circle and below the number. Draws nothing until its image is registered. */
export const STOP_PIN_IMAGE_LAYER_ID = 'detours-stop-pin-image';

/** Route pattern line width in CSS px; equals the pattern image height so the pattern is not cropped. */
const ROUTE_PATTERN_WIDTH_PX = 10;

export { pinOutlineColor };

/** Days that can be shown (Okabe-Ito categorical indexes 0 to 2). */
export const MAX_DAYS = 3;

const LABEL_FONT = 'Noto Sans Regular';
const NUMBER_FONT = 'Noto Sans Bold';
/** Settled size of the plain circle and the pin number, in CSS px. */
const PIN_CIRCLE_RADIUS_PX = 12;
const PIN_NUMBER_SIZE_PX = 13;

export interface StopPinProperties {
  /** Place id of the stop. Identifies the pin across rebuilds (Pin_Drop). */
  id: string;
  /** 1-based day number. */
  day: number;
  /** 1-based position within the day. */
  n: number;
  /** Day_Color. */
  color: string;
  /** Number text color, readable on `color`. */
  textColor: string;
  /** True while the pin plays its Pin_Drop reveal animation. Always false under Reduced_Motion. */
  isNew: boolean;
  /** Milliseconds this pin waits before its reveal starts. 0 when `isNew` is false. */
  revealDelayMs: number;
  /**
   * Pin animation frame (see `pin-animation.ts`). Absent means settled, so pins built without an
   * animation draw in their final state.
   */
  frame?: number;
}

export interface RouteLineProperties {
  day: number;
  color: string;
  /** Straight-line total over consecutive stops, in miles (haversine). */
  miles: number;
  /** Text shown along the line, for example "2.3 mi". */
  label: string;
  /**
   * Pattern growth frame (see `pattern-growth.ts`). Absent means settled, so routes built without
   * an animation draw their static pattern.
   */
  growFrame?: number;
}

export type StopPinCollection = GeoJSON.FeatureCollection<GeoJSON.Point, StopPinProperties>;
export type RouteLineCollection = GeoJSON.FeatureCollection<GeoJSON.LineString, RouteLineProperties>;

/** Day_Color for a 0-based day index: the Okabe-Ito categorical color at that index. */
export function dayColor(tokens: DesignTokens, dayIndex: number): string {
  return tokens.categorical[dayIndex] ?? tokens.categorical[0];
}

const MIN_NUMBER_CONTRAST = 4.5;

/**
 * Pin number color on a Day_Color: the Theme's text or surface color, or black or white when neither
 * reaches 4.5:1 (mid-tones such as Okabe-Ito blue in Night).
 */
export function pinNumberColor(color: string, tokens: DesignTokens): string {
  const themed = readableTextColor(color, [tokens.color.text, tokens.color.surface]);
  if (contrastRatio(themed, color) >= MIN_NUMBER_CONTRAST) return themed;
  return readableTextColor(color, [tokens.color.text, tokens.color.surface, '#000000', '#ffffff']);
}

interface Stop {
  id: string;
  lngLat: LngLat;
}

/** Stops of each shown day (at most `MAX_DAYS`), in itinerary order. Unknown ids are skipped. */
function stopsByDay(collection: Collection<PlaceItem>): Stop[][] {
  return collection.buckets.slice(0, MAX_DAYS).map((bucket) =>
    bucket.itemIds.flatMap((id) => {
      const item = collection.items[id];
      return item === undefined ? [] : [{ id: item.id, lngLat: item.lngLat }];
    }),
  );
}

/** Ids of the shown stops in Pin_Drop order: Day 1 in list order, then Day 2, then Day 3. */
export function stopPinIds(collection: Collection<PlaceItem>): string[] {
  return stopsByDay(collection).flatMap((stops) => stops.map((s) => s.id));
}

/**
 * One numbered pin per stop, filled with its day's Day_Color. `reveals` (by place id) sets each
 * pin's `isNew` and `revealDelayMs`; without it every pin is settled. `frames` (by place id) sets
 * each pin's animation `frame`; without it pins carry no frame and draw settled. Every stop always
 * gets a pin: a waiting pin is drawn invisible by its frame, not left out.
 */
export function buildStopPins(
  collection: Collection<PlaceItem>,
  tokens: DesignTokens,
  reveals: ReadonlyMap<string, PinReveal> = new Map(),
  frames?: ReadonlyMap<string, number>,
): StopPinCollection {
  const features: StopPinCollection['features'] = [];
  stopsByDay(collection).forEach((stops, dayIndex) => {
    const color = dayColor(tokens, dayIndex);
    const textColor = pinNumberColor(color, tokens);
    stops.forEach(({ id, lngLat }, i) => {
      const reveal = reveals.get(id) ?? SETTLED_PIN;
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [lngLat[0], lngLat[1]] },
        properties: {
          id,
          day: dayIndex + 1,
          n: i + 1,
          color,
          textColor,
          isNew: reveal.isNew,
          revealDelayMs: reveal.revealDelayMs,
          ...(frames === undefined ? {} : { frame: frames.get(id) ?? PIN_SETTLED_FRAME }),
        },
      });
    });
  });
  return { type: 'FeatureCollection', features };
}

/** Straight-line miles along `stops` in order (haversine over consecutive stops). */
export function routeMiles(stops: readonly LngLat[]): number {
  let miles = 0;
  for (let i = 1; i < stops.length; i += 1) {
    miles += distanceBetween(stops[i - 1] as LngLat, stops[i] as LngLat, 'mi');
  }
  return miles;
}

/** One line per day with 2 or more stops: vertices are the stops' `[lng, lat]` in order. No routing call. */
export function buildRouteLines(
  collection: Collection<PlaceItem>,
  tokens: DesignTokens,
  growth?: ReadonlyMap<number, number>,
): RouteLineCollection {
  const features: RouteLineCollection['features'] = [];
  stopsByDay(collection).forEach((stops, dayIndex) => {
    if (stops.length < 2) return;
    const lngLats = stops.map((s) => s.lngLat);
    const miles = routeMiles(lngLats);
    features.push({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: lngLats.map((s) => [s[0], s[1]]) },
      properties: {
        day: dayIndex + 1,
        color: dayColor(tokens, dayIndex),
        miles,
        label: `${miles.toFixed(1)} mi`,
        ...(growth === undefined ? {} : { growFrame: growth.get(dayIndex + 1) ?? PATTERN_SETTLED_FRAME }),
      },
    });
  });
  return { type: 'FeatureCollection', features };
}

/**
 * The itinerary without the stops whose pin has not finished its animation. A Route_Line is drawn
 * from this, so a segment appears only after the pin it leads to (Req 26.10).
 */
function withSettledPinsOnly(
  collection: Collection<PlaceItem>,
  frames: ReadonlyMap<string, number>,
): Collection<PlaceItem> {
  return {
    ...collection,
    buckets: collection.buckets.map((bucket) => ({
      ...bucket,
      itemIds: bucket.itemIds.filter((id) => (frames.get(id) ?? PIN_SETTLED_FRAME) >= PIN_SETTLED_FRAME),
    })),
  };
}

/** Day numbers (1-based) that have a Route_Line once the pins in `frames` are settled. */
export function routeDays(collection: Collection<PlaceItem>, frames?: ReadonlyMap<string, number>): number[] {
  const routed = frames === undefined ? collection : withSettledPinsOnly(collection, frames);
  return stopsByDay(routed).flatMap((stops, dayIndex) => (stops.length < 2 ? [] : [dayIndex + 1]));
}

/** Image name for a layer expression: the Theme's id prefix followed by the feature's day number. */
const imageForDay = (prefix: string): ['image', ['concat', string, ['to-string', ['get', string]]]] => [
  'image',
  ['concat', prefix, ['to-string', ['get', 'day']]],
];

/** The Theme's pin and route images. A failure leaves the plain circle and the solid line. */
function themedImages(theme: ShellTheme, tokens: DesignTokens): OrnamentImageItem[] {
  try {
    return detoursMapImages(theme, tokens);
  } catch {
    return [];
  }
}

/**
 * Overlay for an itinerary: a solid route line per day (with mileage labels) and a plain circle per
 * stop, with the Theme's route pattern and pin image on top of them. The plain layers always draw,
 * so a missing image costs only the decoration. Pin numbers sit above everything.
 */
export function buildMapOverlay(
  collection: Collection<PlaceItem>,
  theme: ShellTheme,
  reveals?: ReadonlyMap<string, PinReveal>,
  frames?: ReadonlyMap<string, number>,
  growth?: ReadonlyMap<number, number>,
): MapOverlaySpec {
  const tokens = resolveThemeTokens(theme, { themeByMode: THEME_BY_MODE });
  const outline = pinOutlineColor(tokens, theme);
  const routed = frames === undefined ? collection : withSettledPinsOnly(collection, frames);
  return {
    sources: {
      [ROUTE_LINES_SOURCE_ID]: buildRouteLines(routed, tokens, growth),
      [STOP_PINS_SOURCE_ID]: buildStopPins(collection, tokens, reveals, frames),
    },
    images: themedImages(theme, tokens),
    layers: [
      {
        id: ROUTE_LINE_LAYER_ID,
        type: 'line',
        source: ROUTE_LINES_SOURCE_ID,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': ['get', 'color'], 'line-width': 4, 'line-opacity': 0.9 },
      },
      {
        id: ROUTE_PATTERN_LAYER_ID,
        type: 'line',
        source: ROUTE_LINES_SOURCE_ID,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-pattern': imageForDay(routePatternImagePrefix(theme)),
          // Without growth frames the pattern is the static one; with them it grows (Req 24.13).
          ...(growth === undefined
            ? { 'line-width': ROUTE_PATTERN_WIDTH_PX }
            : {
                'line-width': byGrowthFrame((g) => ROUTE_PATTERN_WIDTH_PX * g),
                'line-width-transition': NO_TRANSITION,
                'line-opacity': byGrowthFrame((g) => g),
                'line-opacity-transition': NO_TRANSITION,
              }),
        },
      },
      {
        id: ROUTE_LABEL_LAYER_ID,
        type: 'symbol',
        source: ROUTE_LINES_SOURCE_ID,
        metadata: { [DATA_LAYER_METADATA_KEY]: true },
        layout: {
          'symbol-placement': 'line-center',
          'text-field': ['get', 'label'],
          'text-font': [LABEL_FONT],
          'text-size': 12,
          'text-allow-overlap': true,
        },
        paint: {
          'text-color': tokens.color.text,
          'text-halo-color': tokens.color.surface,
          'text-halo-width': 2,
        },
      },
      {
        id: STOP_PIN_LAYER_ID,
        type: 'circle',
        source: STOP_PINS_SOURCE_ID,
        paint: {
          'circle-radius': pinFrameStyles.circleRadius(theme, PIN_CIRCLE_RADIUS_PX),
          'circle-radius-transition': NO_TRANSITION,
          'circle-opacity': pinFrameStyles.opacity(theme),
          'circle-opacity-transition': NO_TRANSITION,
          'circle-stroke-opacity': pinFrameStyles.opacity(theme),
          'circle-stroke-opacity-transition': NO_TRANSITION,
          'circle-color': ['get', 'color'],
          'circle-stroke-color': outline,
          'circle-stroke-width': 2,
        },
      },
      {
        id: STOP_PIN_IMAGE_LAYER_ID,
        type: 'symbol',
        source: STOP_PINS_SOURCE_ID,
        metadata: { [DATA_LAYER_METADATA_KEY]: true },
        layout: {
          'icon-image': imageForDay(stopPinImagePrefix(theme)),
          'icon-size': pinFrameStyles.iconSize(theme),
          'icon-rotate': pinFrameStyles.rotate(theme),
          'icon-offset': pinFrameStyles.iconOffset(theme),
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
        paint: { 'icon-opacity': pinFrameStyles.opacity(theme), 'icon-opacity-transition': NO_TRANSITION },
      },
      {
        id: STOP_PIN_NUMBER_LAYER_ID,
        type: 'symbol',
        source: STOP_PINS_SOURCE_ID,
        metadata: { [DATA_LAYER_METADATA_KEY]: true },
        layout: {
          'text-field': ['to-string', ['get', 'n']],
          'text-font': [NUMBER_FONT],
          'text-size': pinFrameStyles.textSize(theme, PIN_NUMBER_SIZE_PX),
          'text-rotate': pinFrameStyles.rotate(theme),
          'text-offset': pinFrameStyles.textOffset(theme, PIN_NUMBER_SIZE_PX),
          'text-allow-overlap': true,
          'text-ignore-placement': true,
        },
        paint: {
          'text-color': ['get', 'textColor'],
          'text-opacity': pinFrameStyles.opacity(theme),
          'text-opacity-transition': NO_TRANSITION,
        },
      },
    ],
  };
}

/**
 * Remembers which pins were already revealed. The overlay is rebuilt on every itinerary change,
 * theme switch, and `style.load`; this keeps those rebuilds from replaying or hiding pins.
 * `endDrop()` ends a running Pin_Drop at once (Req 20.5).
 */
export const pinRevealTracker = createPinRevealTracker();

/**
 * Drives the per-pin animation from the tracker's plan: it keeps the clock, and asks the overlay to
 * be built again at each frame change until every pin has settled. Use `pinAnimator.endDrop()` to
 * end a running Pin_Drop at once (Req 20.5); it also settles the tracker.
 */
export const pinAnimator = createPinAnimator({ tracker: pinRevealTracker });

/**
 * Drives the Route_Line pattern growth. A route's pattern grows once, after its segment is
 * published (that is, once the pins it joins have settled).
 */
export const patternGrowthAnimator = createPatternGrowthAnimator();

/** Rebuild on itinerary changes, on each animation frame change, and when the live coverage changes. */
function subscribeOverlayState(listener: () => void): () => void {
  const stopItinerary = subscribeItinerary(listener);
  const stopAnimation = pinAnimator.subscribe(listener);
  const stopGrowth = patternGrowthAnimator.subscribe(listener);
  const stopCoverage = subscribeLiveCoverage(listener);
  return () => {
    stopItinerary();
    stopAnimation();
    stopGrowth();
    stopCoverage();
  };
}

/**
 * `config.mapOverlay` for Detours. It reads the itinerary published by `ItineraryPanel` and the live
 * coverage circle (drawn only while the live search radius is capped), and its
 * `subscribe` makes the shell rebuild the overlay whenever that itinerary changes and while pins
 * animate in.
 */
export const detoursMapOverlay: MapOverlayBuilder<PlaceItem> = Object.assign(
  ({ theme }: MapOverlayContext<PlaceItem>): MapOverlaySpec => {
    const itinerary = getPublishedItinerary();
    const { reveals, frames } = pinAnimator.step(stopPinIds(itinerary));
    const growth = patternGrowthAnimator.step(routeDays(itinerary, frames));
    return withLiveCoverage(buildMapOverlay(itinerary, theme, reveals, frames, growth), getLiveCoverage(), theme);
  },
  { subscribe: subscribeOverlayState },
);
