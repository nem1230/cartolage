import type { ReactElement } from 'react';
import type { PanelProps } from '@cartolage/skeleton';
import type { PlaceItem } from '../adapters/place-item';
import { CATEGORY_LABEL } from '../adapters/place-item';

const NO_RECENT = 'No recent review data';

function reviewDatesText(dates: string[] | null): string {
  if (dates === null) return NO_RECENT;
  if (dates.length === 0) return 'No reviews yet';
  return dates.join(', ');
}

/** Details for the selected Place, with live (Tripadvisor) or demo (OSM) attribution. */
export function PlacePanel({ selected }: PanelProps<PlaceItem>): ReactElement {
  if (selected === null) {
    return (
      <section aria-label="Place details">
        <p>Select a place on the map or in the ranked list to see its details.</p>
      </section>
    );
  }

  const place = selected.item;
  const live = !place.demoData;

  return (
    <section aria-label="Place details" aria-live="polite">
      <h3>{place.name}</h3>
      <p>{CATEGORY_LABEL[place.category]}</p>

      {live ? (
        <>
          {place.ratingImageUrl !== undefined && (
            <img src={place.ratingImageUrl} alt={`Rated ${place.rating} of 5`} />
          )}
          {place.webUrl !== undefined && (
            <p>
              <a href={place.webUrl} target="_blank" rel="noopener noreferrer">
                View on Tripadvisor
              </a>
            </p>
          )}
          <p>{place.numReviews} reviews</p>
          <p>Recent review dates: {reviewDatesText(place.reviewDates)}</p>
        </>
      ) : (
        <>
          <p>Demo ratings: {place.rating} of 5</p>
          <p>{place.numReviews} reviews</p>
          <p>Demo review dates: {reviewDatesText(place.reviewDates)}</p>
        </>
      )}

      {place.numReviews < 5 && <p>Limited reviews</p>}
      {place.recencyValue === null && <p>Recency: {NO_RECENT}</p>}

      {live ? (
        <>
          <p>
            <a href="https://www.tripadvisor.com" target="_blank" rel="noopener noreferrer">
              Powered by Tripadvisor
            </a>
          </p>
          <p>Data from Tripadvisor (Terra)</p>
        </>
      ) : (
        <p>© OpenStreetMap contributors</p>
      )}
    </section>
  );
}
