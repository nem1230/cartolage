import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { CSSProperties } from 'react';
import { placeLabel } from '../adapters/place-item';
import type { PlaceItem } from '../adapters/place-item';
import type { ScheduledStop } from '../scheduler/schedule';
import { ConflictIcon, TravelChipIcon } from './DetoursIcons';

export interface ItineraryDayOption {
  id: string;
  label: string;
}

export interface ItineraryRowProps {
  item: PlaceItem;
  /** Estimated times for this Stop; computed by the parent from the day's ordered Stops. */
  stop: ScheduledStop;
  onRemove: (id: string) => void;
  /** Id of the day this Stop is in. Selected in the move-to-day select. */
  dayId: string;
  /** 1-based day number, shown next to the Stop. */
  dayNumber: number;
  /** 1-based position in the day. Equals the number on the Stop's map pin. */
  stopNumber: number;
  /** First Stop of its day: the ↑ button is disabled. */
  isFirst: boolean;
  /** Last Stop of its day: the ↓ button is disabled. */
  isLast: boolean;
  /** Show the Travel_Chip above this row (every Stop but the first of a day). */
  showTravelChip: boolean;
  /** Days shown now (1 to 3), listed in the move-to-day select. */
  days: readonly ItineraryDayOption[];
  onMoveUp: (id: string) => void;
  onMoveDown: (id: string) => void;
  onMoveToDay: (id: string, dayId: string) => void;
}

/** Minutes from midnight to "HH:MM". */
export function formatMinutes(totalMin: number): string {
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function ItineraryRow({
  item,
  stop,
  onRemove,
  dayId,
  dayNumber,
  stopNumber,
  isFirst,
  isLast,
  showTravelChip,
  days,
  onMoveUp,
  onMoveDown,
  onMoveToDay,
}: ItineraryRowProps) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: item.id });

  // Computed drag geometry is the only inline style; everything themable is in index.css.
  const dragStyle: CSSProperties = { transform: CSS.Transform.toString(transform), transition };

  const label = placeLabel(item);

  return (
    <li
      ref={setNodeRef}
      style={dragStyle}
      className={isDragging ? 'detours-row is-dragging' : 'detours-row'}
      data-stop-id={item.id}
    >
      {showTravelChip ? (
        <div className="detours-travel-chip" role="note" aria-label="Travel time from previous stop">
          <TravelChipIcon />
          {stop.travelMinFromPrevious} min
        </div>
      ) : null}
      <div className="detours-row-main">
        <button
          type="button"
          ref={setActivatorNodeRef}
          className="detours-row-btn detours-grip"
          aria-label={`Reorder ${label}`}
          {...attributes}
          {...listeners}
        >
          <span aria-hidden="true">⋮⋮</span>
        </button>
        <span className="detours-stop-number" aria-hidden="true">
          {stopNumber}
        </span>
        <div className="detours-row-body">
          <div className="detours-row-label">{label}</div>
          <div className="detours-row-meta">
            Day {dayNumber} · Stop {stopNumber}
          </div>
          <div>
            Est. {formatMinutes(stop.startMin)}–{formatMinutes(stop.endMin)}
            {' · '}Est. travel from previous: {stop.travelMinFromPrevious} min
          </div>
          {stop.conflict ? (
            <div role="status" className="detours-conflict">
              <ConflictIcon />
              Runs past end of day
            </div>
          ) : null}
        </div>
        <div className="detours-row-actions">
          <button
            type="button"
            className="detours-row-btn detours-move-btn"
            aria-label={`Move ${label} up`}
            data-control="up"
            disabled={isFirst}
            onClick={() => onMoveUp(item.id)}
          >
            <span aria-hidden="true">↑</span>
          </button>
          <button
            type="button"
            className="detours-row-btn detours-move-btn"
            aria-label={`Move ${label} down`}
            data-control="down"
            disabled={isLast}
            onClick={() => onMoveDown(item.id)}
          >
            <span aria-hidden="true">↓</span>
          </button>
          <select
            className="detours-row-select"
            aria-label={`Move ${label} to day`}
            data-control="day"
            value={dayId}
            onChange={(e) => onMoveToDay(item.id, e.target.value)}
          >
            {days.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="detours-row-btn"
            aria-label={`Remove ${label} from itinerary`}
            onClick={() => onRemove(item.id)}
          >
            Remove
          </button>
        </div>
      </div>
    </li>
  );
}
