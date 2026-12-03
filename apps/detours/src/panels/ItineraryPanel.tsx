import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, ReactElement } from 'react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import type { DragCancelEvent, DragEndEvent, DragStartEvent } from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { ShellWeightControls, defaultWeights, useShellStore } from '@cartolage/skeleton';
import type { Collection, DataMode, PanelProps } from '@cartolage/skeleton';
import { DETOURS_ATTRIBUTION } from '../adapters/detours-adapter';
import { placeLabel } from '../adapters/place-item';
import type { PlaceItem } from '../adapters/place-item';
import { publishAddTarget, publishItinerary, registerAddHandler } from '../itinerary-store';
import { pinAnimator } from '../map-overlay';
import { buildAutoPlan } from '../scheduler/auto-plan';
import { buildExportFile } from '../scheduler/export';
// The scoring model, not config.ts: config imports this panel.
import { detoursScoringModel } from '../scoring-model';
import {
  addStop,
  collapseToDays,
  createItinerary,
  locateStop,
  moveStop,
  moveStopBy,
  moveStopToDay,
  pruneOutOfRadius,
  removeStop,
  scheduleDay,
} from '../scheduler/itinerary-state';
import { DayHeaderIcon } from './DetoursIcons';
import { ItineraryRow } from './ItineraryRow';
import type { ItineraryDayOption } from './ItineraryRow';

type DayCount = 1 | 2 | 3;
type MoveControl = 'up' | 'down' | 'day';

const EMPTY_TEXT = 'No stops yet. Add places or press Auto-plan.';
const LIVE_NOTE = 'Tripadvisor terms allow storing only location IDs.';
const PLAN_STALE_TEXT = 'Preferences changed. Auto-plan again to update the itinerary.';

const DEFAULT_WEIGHTS = defaultWeights(detoursScoringModel);

/** Same weights by value; a factor missing from one side counts as its default weight. */
function sameWeights(a: Readonly<Record<string, number>>, b: Readonly<Record<string, number>>): boolean {
  const ids = new Set([...Object.keys(DEFAULT_WEIGHTS), ...Object.keys(a), ...Object.keys(b)]);
  for (const id of ids) {
    if ((a[id] ?? DEFAULT_WEIGHTS[id] ?? 0) !== (b[id] ?? DEFAULT_WEIGHTS[id] ?? 0)) return false;
  }
  return true;
}

interface DayListProps {
  bucketId: string;
  label: string;
  /** 1-based day number; selects the Day_Color class (`detours-day-0` to `detours-day-2`). */
  dayNumber: number;
  itemIds: string[];
  collection: Collection<PlaceItem>;
  noMore: boolean;
  days: readonly ItineraryDayOption[];
  onRemove: (id: string) => void;
  onMoveUp: (id: string) => void;
  onMoveDown: (id: string) => void;
  onMoveToDay: (id: string, dayId: string) => void;
}

function DayList({
  bucketId,
  label,
  dayNumber,
  itemIds,
  collection,
  noMore,
  days,
  onRemove,
  onMoveUp,
  onMoveDown,
  onMoveToDay,
}: DayListProps): ReactElement {
  const { setNodeRef } = useDroppable({ id: bucketId });
  const times = scheduleDay(collection, bucketId);
  return (
    <section aria-label={label} className={`detours-day detours-day-${dayNumber - 1}`}>
      <h3 className="cl-subheading detours-day-title">
        <DayHeaderIcon day={dayNumber} />
        {label}
      </h3>
      <SortableContext items={itemIds} strategy={verticalListSortingStrategy}>
        <ul ref={setNodeRef} className="detours-day-list">
          {itemIds.map((id, i) => {
            const item = collection.items[id];
            const stop = times[i];
            if (item === undefined || stop === undefined) return null;
            return (
              <ItineraryRow
                key={id}
                item={item}
                stop={stop}
                onRemove={onRemove}
                dayId={bucketId}
                dayNumber={dayNumber}
                stopNumber={i + 1}
                isFirst={i === 0}
                isLast={i === itemIds.length - 1}
                showTravelChip={i > 0}
                days={days}
                onMoveUp={onMoveUp}
                onMoveDown={onMoveDown}
                onMoveToDay={onMoveToDay}
              />
            );
          })}
        </ul>
      </SortableContext>
      {itemIds.length === 0 && <p className="detours-empty">{noMore ? 'No more places in this radius' : EMPTY_TEXT}</p>}
    </section>
  );
}

export function ItineraryPanel({ items }: PanelProps<PlaceItem>): ReactElement {
  const [collection, setCollection] = useState<Collection<PlaceItem>>(() => createItinerary());
  const [days, setDays] = useState<DayCount>(2);
  const [addDayId, setAddDayId] = useState<string>('day-1');
  const [announcement, setAnnouncement] = useState<string>('');
  const [notice, setNotice] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<boolean>(false);
  const [noMoreDays, setNoMoreDays] = useState<string[]>([]);
  /** True once the trip preferences differ from the ones the last Auto-plan used. */
  const [planStale, setPlanStale] = useState<boolean>(false);

  /** Shell weights the last Auto-plan ranked with; null before the first Auto-plan. */
  const lastPlanWeights = useRef<Readonly<Record<string, number>> | null>(null);
  const confirmRef = useRef<HTMLButtonElement | null>(null);
  const autoPlanRef = useRef<HTMLButtonElement | null>(null);
  const rootRef = useRef<HTMLElement | null>(null);
  /** Control to refocus after a button or select move re-renders the list. */
  const focusRequest = useRef<{ id: string; control: MoveControl } | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const shown = collection.buckets.slice(0, days);
  const shownIds = shown.map((b) => b.id);
  const dayOptions: ItineraryDayOption[] = shown.map((b) => ({ id: b.id, label: b.label }));
  const effectiveAddDayId = shownIds.includes(addDayId) ? addDayId : shownIds[0]!;
  const total = shown.reduce((n, b) => n + b.itemIds.length, 0);
  const dataMode: DataMode = items.length > 0 && items.every((s) => !s.item.demoData) ? 'live' : 'demo';
  // Only a plan with stops can be out of date.
  const showPlanStale = planStale && total > 0;

  // Publish the itinerary so the map overlay (Stop_Pins and Route_Lines) follows it.
  useEffect(() => {
    publishItinerary(collection);
  }, [collection]);

  // Tell the ranked-list row action which day it adds to, and let it ask this panel to add a place.
  const addDayLabel = shown.find((b) => b.id === effectiveAddDayId)?.label ?? effectiveAddDayId;
  useEffect(() => {
    publishAddTarget({ dayId: effectiveAddDayId, dayLabel: addDayLabel });
  }, [effectiveAddDayId, addDayLabel]);

  // Registered again after every render, so the handler always sees the latest itinerary.
  useEffect(() => registerAddHandler(handleAdd));

  // Drop Stops that are no longer among the ranked in-radius Places.
  useEffect(() => {
    const inRadiusIds = new Set(items.map((s) => s.id));
    const { collection: pruned, removedCount } = pruneOutOfRadius(collection, inRadiusIds);
    if (removedCount > 0) {
      setCollection(pruned);
      setNotice(`Removed ${removedCount} places outside the new radius`);
    }
  }, [items, collection]);

  // After a button or select move, keep focus on the control that was used. If that control is now
  // disabled (the Stop reached an end of its day), use the Stop's other enabled move control.
  useEffect(() => {
    const request = focusRequest.current;
    if (request === null) return;
    focusRequest.current = null;
    const at = locateStop(collection, request.id);
    const root = rootRef.current;
    if (at === null || root === null) return;
    const dayLength = collection.buckets.find((b) => b.id === at.bucketId)?.itemIds.length ?? 0;
    let control = request.control;
    if (control === 'up' && at.index === 0) control = dayLength > 1 ? 'down' : 'day';
    if (control === 'down' && at.index === dayLength - 1) control = dayLength > 1 ? 'up' : 'day';
    const row = Array.from(root.querySelectorAll<HTMLElement>('[data-stop-id]')).find(
      (el) => el.dataset['stopId'] === request.id,
    );
    row?.querySelector<HTMLElement>(`[data-control="${control}"]`)?.focus();
  }, [collection]);

  // Move focus into the confirm prompt when it opens.
  useEffect(() => {
    if (confirming) confirmRef.current?.focus();
  }, [confirming]);

  // Flag the plan as out of date when the trip preferences move away from the weights the last
  // Auto-plan used. Compared by value, so moving a slider back clears the flag.
  useEffect(
    () =>
      useShellStore.subscribe((state, prev) => {
        if (state.weights === prev.weights) return;
        const planned = lastPlanWeights.current;
        setPlanStale(planned !== null && !sameWeights(state.weights, planned));
      }),
    [],
  );

  function handleDaysChange(next: DayCount): void {
    setDays(next);
    setCollection((c) => collapseToDays(c, next));
    setNoMoreDays([]);
    setAnnouncement(`Showing ${next} ${next === 1 ? 'day' : 'days'}`);
  }

  function handleAdd(place: PlaceItem): void {
    const result = addStop(collection, effectiveAddDayId, place);
    if (!result.ok) {
      setNotice(`Could not add ${placeLabel(place)}.`);
      return;
    }
    const dayLabel = collection.buckets.find((b) => b.id === effectiveAddDayId)?.label ?? '';
    const position = result.value.buckets.find((b) => b.id === effectiveAddDayId)?.itemIds.length ?? 0;
    setNotice(null);
    setNoMoreDays((d) => d.filter((id) => id !== effectiveAddDayId));
    setCollection(result.value);
    setAnnouncement(`Added ${placeLabel(place)} to ${dayLabel}, position ${position}`);
  }

  function handleRemove(id: string): void {
    const place = collection.items[id];
    const result = removeStop(collection, id);
    if (!result.ok) return;
    setCollection(result.value);
    if (place !== undefined) setAnnouncement(`Removed ${placeLabel(place)} from the itinerary`);
  }

  /**
   * Builds and applies the plan. `endDrop()` runs when it completes, with stops, with none, or on
   * an error (which still propagates): it ends a Pin_Drop that is still running from an earlier
   * Auto-plan at once (Req 20.5). The pins of this plan are published after the next render, so
   * they are new to the tracker and play their own drop.
   */
  function runAutoPlan(): void {
    try {
      const plan = buildAutoPlan(
        items.map((s) => s.item),
        days,
      );
      let next = createItinerary();
      plan.forEach((dayPlaces, i) => {
        const bucketId = next.buckets[i]?.id;
        if (bucketId === undefined) return;
        for (const place of dayPlaces) {
          const result = addStop(next, bucketId, place);
          if (result.ok) next = result.value;
        }
      });
      setCollection(next);
      setNoMoreDays(plan.flatMap((dayPlaces, i) => (dayPlaces.length === 0 ? [next.buckets[i]!.id] : [])));
      lastPlanWeights.current = { ...useShellStore.getState().weights };
      setPlanStale(false);
      setNotice(null);
      setConfirming(false);
      setAnnouncement('Itinerary planned');
      autoPlanRef.current?.focus();
    } finally {
      pinAnimator.endDrop();
    }
  }

  function handleAutoPlan(): void {
    if (total > 0) setConfirming(true);
    else runAutoPlan();
  }

  function cancelConfirm(): void {
    setConfirming(false);
    autoPlanRef.current?.focus();
  }

  function handleConfirmKeyDown(e: KeyboardEvent<HTMLElement>): void {
    if (e.key === 'Escape') {
      e.stopPropagation();
      cancelConfirm();
    }
  }

  function labelFor(id: string): string {
    const place = collection.items[id];
    return place === undefined ? id : placeLabel(place);
  }

  /** Applies a ↑ / ↓ / move-to-day result: announce through the shared live region, keep focus. */
  function applyControlMove(id: string, control: MoveControl, result: ReturnType<typeof moveStopBy>): void {
    if (!result.ok) {
      setAnnouncement(`Could not move ${labelFor(id)}`);
      return;
    }
    if (result.value === collection) return; // The current day was chosen: nothing changes.
    const at = locateStop(result.value, id);
    const dest = result.value.buckets.find((b) => b.id === at?.bucketId);
    focusRequest.current = { id, control };
    setCollection(result.value);
    setAnnouncement(`Moved ${labelFor(id)} to ${dest?.label ?? ''}, position ${(at?.index ?? 0) + 1}`);
  }

  function handleMoveUp(id: string): void {
    applyControlMove(id, 'up', moveStopBy(collection, id, -1));
  }

  function handleMoveDown(id: string): void {
    applyControlMove(id, 'down', moveStopBy(collection, id, 1));
  }

  function handleMoveToDay(id: string, dayId: string): void {
    applyControlMove(id, 'day', moveStopToDay(collection, id, dayId));
  }

  function handleDragStart(event: DragStartEvent): void {
    setAnnouncement(`Picked up ${labelFor(String(event.active.id))}`);
  }

  function handleDragCancel(event: DragCancelEvent): void {
    setAnnouncement(`Cancelled moving ${labelFor(String(event.active.id))}`);
  }

  function handleDragEnd(event: DragEndEvent): void {
    const { active, over } = event;
    const activeId = String(active.id);
    if (over === null) {
      setAnnouncement(`Dropped ${labelFor(activeId)}; no change`);
      return;
    }
    const overId = String(over.id);
    if (activeId === overId) {
      setAnnouncement(`Dropped ${labelFor(activeId)}; no change`);
      return;
    }

    let toBucketId: string;
    let toIndex: number;
    const overBucket = shown.find((b) => b.id === overId);
    if (overBucket !== undefined) {
      toBucketId = overBucket.id;
      toIndex = overBucket.itemIds.filter((x) => x !== activeId).length;
    } else {
      const target = shown.find((b) => b.itemIds.includes(overId));
      if (target === undefined) return;
      toBucketId = target.id;
      toIndex = target.itemIds.indexOf(overId);
    }

    const result = moveStop(collection, activeId, toBucketId, toIndex);
    if (!result.ok) {
      setAnnouncement(`Could not move ${labelFor(activeId)}`);
      return;
    }
    const dest = result.value.buckets.find((b) => b.id === toBucketId);
    const position = (dest?.itemIds.indexOf(activeId) ?? 0) + 1;
    setCollection(result.value);
    setAnnouncement(`Moved ${labelFor(activeId)} to ${dest?.label ?? ''}, position ${position}`);
  }

  function handleExport(): void {
    const json = buildExportFile(collection, days, dataMode, [DETOURS_ATTRIBUTION]);
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'detours-itinerary.json';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section aria-label="Itinerary" className="detours-itinerary" ref={rootRef}>
      <fieldset>
        <legend>Days</legend>
        {([1, 2, 3] as const).map((n) => (
          <label key={n} className="detours-day-choice">
            <input
              type="radio"
              name="detours-days"
              value={n}
              checked={days === n}
              onChange={() => handleDaysChange(n)}
            />{' '}
            {n}
          </label>
        ))}
      </fieldset>

      <label className="detours-add-target">
        Add new places to{' '}
        <select value={effectiveAddDayId} onChange={(e) => setAddDayId(e.target.value)}>
          {shown.map((b) => (
            <option key={b.id} value={b.id}>
              {b.label}
            </option>
          ))}
        </select>
      </label>

      <div className="detours-preferences">
        <h3 className="cl-subheading detours-preferences-title">Trip preferences</h3>
        <p className="cl-hint">Preferences rank the places and guide Auto-plan.</p>
        <ShellWeightControls scoring={detoursScoringModel} title="Trip preferences" />
      </div>

      <div className="detours-toolbar">
        <button type="button" ref={autoPlanRef} onClick={handleAutoPlan} disabled={items.length === 0 || confirming}>
          Auto-plan
        </button>
      </div>

      <div className="detours-plan-stale">
        <p role="status" aria-live="polite" className="detours-plan-status">
          {showPlanStale ? PLAN_STALE_TEXT : ''}
        </p>
        {showPlanStale && (
          <button type="button" onClick={handleAutoPlan} disabled={items.length === 0 || confirming}>
            Update plan
          </button>
        )}
      </div>

      {confirming && (
        <div role="alertdialog" aria-label="Replace itinerary" className="detours-confirm" onKeyDown={handleConfirmKeyDown}>
          <p>Auto-plan replaces the current stops. Continue?</p>
          <button type="button" ref={confirmRef} onClick={runAutoPlan}>
            Confirm
          </button>{' '}
          <button type="button" onClick={cancelConfirm}>
            Cancel
          </button>
        </div>
      )}

      {notice !== null && <p role="status">{notice}</p>}
      <p aria-live="polite" role="status" className="detours-live">
        {announcement}
      </p>

      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
      >
        {shown.map((b, i) => (
          <DayList
            key={b.id}
            bucketId={b.id}
            label={b.label}
            dayNumber={i + 1}
            itemIds={b.itemIds}
            collection={collection}
            noMore={noMoreDays.includes(b.id)}
            days={dayOptions}
            onRemove={handleRemove}
            onMoveUp={handleMoveUp}
            onMoveDown={handleMoveDown}
            onMoveToDay={handleMoveToDay}
          />
        ))}
      </DndContext>

      <div>
        <button type="button" onClick={handleExport} disabled={total === 0}>
          {dataMode === 'live' ? 'Itinerary (Tripadvisor IDs and times)' : 'Export JSON'}
        </button>
        {dataMode === 'live' && <p>{LIVE_NOTE}</p>}
      </div>
    </section>
  );
}
