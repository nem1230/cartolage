import type { PanelProps } from '@cartolage/skeleton';
import type { PlaceItem } from '../adapters/place-item';

/** True when some ranked Place is live Tripadvisor data. Demo (OSM) items never count. */
export function hasLiveItems({ items }: Pick<PanelProps<PlaceItem>, 'items'>): boolean {
  return items.some((s) => s.item.demoData === false);
}
