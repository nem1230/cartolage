import { useSyncExternalStore } from 'react';
import type { ReactElement } from 'react';
import type { RowActionProps } from '@cartolage/skeleton';
import { placeLabel } from '../adapters/place-item';
import type { PlaceItem } from '../adapters/place-item';
import { getAddTarget, getPublishedItinerary, requestAdd, subscribeAddTarget, subscribeItinerary } from '../itinerary-store';

/**
 * Row action for the ranked list (`config.rowActions`): "Add to Day N" for a place that is not in
 * the itinerary yet, and the text "In itinerary" once it is. Both follow the itinerary and the
 * add-target day published by `ItineraryPanel`.
 */
export function PlaceRowAction({ item }: RowActionProps<PlaceItem>): ReactElement {
  const inItinerary = useSyncExternalStore(
    subscribeItinerary,
    () => getPublishedItinerary().items[item.id] !== undefined,
    () => getPublishedItinerary().items[item.id] !== undefined,
  );
  const dayLabel = useSyncExternalStore(
    subscribeAddTarget,
    () => getAddTarget().dayLabel,
    () => getAddTarget().dayLabel,
  );

  if (inItinerary) {
    return (
      <span className="detours-row-action">
        <span className="detours-in-itinerary">In itinerary</span>
      </span>
    );
  }
  return (
    <span className="detours-row-action">
      <button type="button" aria-label={`Add ${placeLabel(item)} to ${dayLabel}`} onClick={() => requestAdd(item)}>
        {`Add to ${dayLabel}`}
      </button>
    </span>
  );
}
