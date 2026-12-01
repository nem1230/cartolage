import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { CSSProperties } from 'react';
import { placeLabel } from '../adapters/place-item';
import type { PlaceItem } from '../adapters/place-item';
import type { ScheduledStop } from '../scheduler/schedule';

export interface ItineraryRowProps {
  item: PlaceItem;
  /** Estimated times for this Stop; computed by the parent from the day's ordered Stops. */
  stop: ScheduledStop;
  onRemove: (id: string) => void;
}

/** Minutes from midnight to "HH:MM". */
export function formatMinutes(totalMin: number): string {
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

const FOCUS_CSS = `
.detours-row-btn:focus-visible { outline: 3px solid var(--cl-color-accent); outline-offset: 2px; }
`;

export function ItineraryRow({ item, stop, onRemove }: ItineraryRowProps) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: item.id });

  const style: CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.6 : 1,
    display: 'flex',
    alignItems: 'flex-start',
    gap: '0.5rem',
    listStyle: 'none',
    padding: '0.4rem 0',
  };

  const label = placeLabel(item);

  return (
    <li ref={setNodeRef} style={style}>
      <style>{FOCUS_CSS}</style>
      <button
        type="button"
        ref={setActivatorNodeRef}
        className="detours-row-btn"
        aria-label={`Reorder ${label}`}
        style={{ cursor: 'grab', touchAction: 'none' }}
        {...attributes}
        {...listeners}
      >
        <span aria-hidden="true">⋮⋮</span>
      </button>
      <div style={{ flex: 1 }}>
        <div>{label}</div>
        <div>
          Est. {formatMinutes(stop.startMin)}–{formatMinutes(stop.endMin)}
          {' · '}Est. travel from previous: {stop.travelMinFromPrevious} min
        </div>
        {stop.conflict ? <div role="status">Runs past end of day</div> : null}
      </div>
      <button
        type="button"
        className="detours-row-btn"
        aria-label={`Remove ${label} from itinerary`}
        onClick={() => onRemove(item.id)}
      >
        Remove
      </button>
    </li>
  );
}
