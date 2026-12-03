import type { ReactElement } from 'react';
import type { PanelProps } from '@cartolage/skeleton';
import type { PlaceItem } from '../adapters/place-item';
import { hasLiveItems } from './live-data';

/** Tripadvisor attribution footer; renders only when some Place in `items` is live data. */
export function LiveAttribution({ items }: PanelProps<PlaceItem>): ReactElement | null {
  if (!hasLiveItems({ items })) return null;
  return (
    <footer aria-label="Tripadvisor attribution" className="detours-attribution">
      <p>
        <a href="https://www.tripadvisor.com" target="_blank" rel="noopener noreferrer">
          Powered by Tripadvisor
        </a>
      </p>
      <p>Data from Tripadvisor (Terra)</p>
    </footer>
  );
}
