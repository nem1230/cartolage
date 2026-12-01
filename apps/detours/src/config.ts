import { defineApp } from '@cartolage/skeleton';
import type { LayerDef } from '@cartolage/skeleton';
import { createDetoursAdapter } from './adapters/detours-adapter';
import { CATEGORY_PALETTE, PHOENIX_CENTER, placeLabel, toPlaceItem } from './adapters/place-item';
import type { PlaceItem } from './adapters/place-item';
import { DetoursControls } from './panels/DetoursControls';
import { ItineraryPanel } from './panels/ItineraryPanel';
import { LiveAttribution } from './panels/LiveAttribution';
import { PlacePanel } from './panels/PlacePanel';
import { detoursScoringModel } from './scoring-model';
import { THEME_OVERRIDE } from './theme-override';

const adapter = createDetoursAdapter(detoursScoringModel);

/** `category_code` (0 food, 1 attractions) is attached by the adapter; classes: 2 gives one color per Category. */
export const placesLayer: LayerDef = {
  id: 'places',
  source: adapter.id,
  type: 'points',
  property: 'category_code',
  palette: CATEGORY_PALETTE,
  legend: { title: 'Places', classes: 2 },
  visibleByDefault: true,
};

export const config = defineApp<PlaceItem>({
  id: 'detours',
  title: 'Detours',
  initialArea: { kind: 'radius', center: PHOENIX_CENTER, radius: 25, unit: 'mi' },
  initialCenter: PHOENIX_CENTER,
  adapters: [adapter],
  layers: [placesLayer],
  scoring: detoursScoringModel,
  getItemId: (p) => p.id,
  getItemLabel: placeLabel,
  toItem: toPlaceItem,
  collection: { bucketLabels: ['Day 1', 'Day 2', 'Day 3'] },
  demoBannerText: 'Demo data: live Tripadvisor ratings unavailable.',
  ...(THEME_OVERRIDE !== undefined ? { theme: THEME_OVERRIDE } : {}),
  controls: DetoursControls,
  panels: { place: PlacePanel, itinerary: ItineraryPanel, attribution: LiveAttribution },
});

export default config;
