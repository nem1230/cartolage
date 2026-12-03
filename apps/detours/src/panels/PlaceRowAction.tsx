import { useSyncExternalStore } from 'react';
import type { ReactElement } from 'react';
import type { RowActionProps } from '@cartolage/skeleton';
import { placeLabel } from '../adapters/place-item';
import type { PlaceItem } from '../adapters/place-item';
import { getAddTarget, getPublishedItinerary, requestAdd, subscribeAddTarget, subscribeItinerary } from '../itinerary-store';

/**
 * Row action for the ranked list (`config.rowActions`): the "Add to Day N" button for a place that is
 * not in the itinerary yet, and an `aria-disabled` "In itinerary" button once it is. It is the same
 * place in the row, so keyboard focus survives the add. Both follow the itinerary and the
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
    // Still a button, so focus stays where the user pressed "Add". It is aria-disabled rather than
    // disabled because a disabled button cannot keep focus.
    return (
      <span className="detours-row-action">
        <button
          type="button"
          className="detours-in-itinerary"
          aria-disabled="true"
          aria-label={`In itinerary: ${placeLabel(item)}`}
        >
          In itinerary
        </button>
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
