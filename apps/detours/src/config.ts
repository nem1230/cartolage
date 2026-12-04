import { defineApp } from '@cartolage/skeleton';
import type { LayerDef } from '@cartolage/skeleton';
import { createDetoursAdapter } from './adapters/detours-adapter';
import {
  CATEGORY_CODE,
  CATEGORY_LABEL,
  PHOENIX_CENTER,
  placeLabel,
  toPlaceItem,
} from './adapters/place-item';
import { categoryIcons } from './category-icons';
import { RADIUS_DEFAULT_MI } from './panels/RadiusControl';
import type { PlaceItem } from './adapters/place-item';
import { detoursMapOverlay } from './map-overlay';
import { DetoursControls } from './panels/DetoursControls';
import { ItineraryPanel } from './panels/ItineraryPanel';
import { hasLiveItems } from './panels/live-data';
import { LiveAttribution } from './panels/LiveAttribution';
import { PlacePanel } from './panels/PlacePanel';
import { PlaceRowAction } from './panels/PlaceRowAction';
import { detoursScoringModel } from './scoring-model';
import { THEME_BY_MODE } from './theme-override';

const adapter = createDetoursAdapter(detoursScoringModel);

/** Highest zoom at which places are grouped; the default view (zoom 12) shows every marker. */
export const PLACES_CLUSTER_MAX_ZOOM = 9;

/**
 * `category_code` (0 food, 1 attractions) is attached by the adapter. `categorical` colors each point
 * from the Okabe-Ito palette by that code, the same colors `CategoryKey` shows.
 */
export const placesLayer: LayerDef = {
  id: 'places',
  source: adapter.id,
  type: 'points',
  property: 'category_code',
  categorical: true,
  legend: {
    title: 'Places',
    format: (code) => (code === CATEGORY_CODE.food ? CATEGORY_LABEL.food : CATEGORY_LABEL.attractions),
  },
  // The registry reads `images` when it mounts the layer, which happens again after every Theme
  // switch, so the getter returns the icons of the Theme that is active at that moment.
  icon: {
    property: 'category_code',
    get images() {
      return categoryIcons();
    },
  },
  cluster: { maxZoom: PLACES_CLUSTER_MAX_ZOOM, radiusPx: 50 },
  visibleByDefault: true,
};

export const config = defineApp<PlaceItem>({
  id: 'detours',
  title: 'Detours',
  initialArea: { kind: 'radius', center: PHOENIX_CENTER, radius: RADIUS_DEFAULT_MI, unit: 'mi' },
  initialCenter: PHOENIX_CENTER,
  // At Phoenix, zoom 12 is about 32 m per px, so the 3 mi (4.8 km) live circle is about 300 px
  // across. At the default zoom 10 it was about 76 px, too small to see the places apart.
  initialZoom: 12,
  adapters: [adapter],
  layers: [placesLayer],
  scoring: detoursScoringModel,
  getItemId: (p) => p.id,
  getItemLabel: placeLabel,
  // Name and category only; no rating, review, or distance text.
  getItemTooltip: placeLabel,
  toItem: toPlaceItem,
  collection: { bucketLabels: ['Day 1', 'Day 2', 'Day 3'] },
  demoBannerText: 'Demo data: live Tripadvisor ratings unavailable.',
  themeByMode: THEME_BY_MODE,
  mapOverlay: detoursMapOverlay,
  controls: DetoursControls,
  rowActions: PlaceRowAction,
  panels: {
    place: { component: PlacePanel, title: 'Selected place' },
    itinerary: { component: ItineraryPanel, title: 'Itinerary' },
    // Shown only with live Tripadvisor data; in demo mode the map attribution credits the sources.
    attribution: { component: LiveAttribution, title: 'Data credits', visible: hasLiveItems },
  },
  // The itinerary leads; its "Trip preferences" block holds the weight sliders, so the built-in
  // Weights section is hidden.
  layout: {
    order: ['controls', 'itinerary', 'ranking', 'place', 'why', 'attribution'],
    hide: ['weights'],
    titles: { ranking: 'Places' },
    collapsed: ['why'],
  },
});

export default config;
