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
import type { Collection, DataMode, PanelProps } from '@cartolage/skeleton';
import { DETOURS_ATTRIBUTION } from '../adapters/detours-adapter';
import { placeLabel } from '../adapters/place-item';
import type { PlaceItem } from '../adapters/place-item';
import { buildAutoPlan } from '../scheduler/auto-plan';
import { buildExportFile } from '../scheduler/export';
import {
  addStop,
  collapseToDays,
  createItinerary,
  moveStop,
  pruneOutOfRadius,
  removeStop,
  scheduleDay,
} from '../scheduler/itinerary-state';
import { ItineraryRow } from './ItineraryRow';

type DayCount = 1 | 2 | 3;

const EMPTY_TEXT = 'No stops yet. Add places or press Auto-plan.';
const LIVE_NOTE = 'Tripadvisor terms allow storing only location IDs.';

interface DayListProps {
  bucketId: string;
  label: string;
  itemIds: string[];
  collection: Collection<PlaceItem>;
  noMore: boolean;
  onRemove: (id: string) => void;
}

function DayList({ bucketId, label, itemIds, collection, noMore, onRemove }: DayListProps): ReactElement {
  const { setNodeRef } = useDroppable({ id: bucketId });
  const times = scheduleDay(collection, bucketId);
  return (
    <section aria-label={label}>
      <h4>{label}</h4>
      <SortableContext items={itemIds} strategy={verticalListSortingStrategy}>
        <ul ref={setNodeRef} style={{ margin: 0, padding: 0, minHeight: 24 }}>
          {itemIds.map((id, i) => {
            const item = collection.items[id];
            const stop = times[i];
            if (item === undefined || stop === undefined) return null;
            return <ItineraryRow key={id} item={item} stop={stop} onRemove={onRemove} />;
          })}
        </ul>
      </SortableContext>
      {itemIds.length === 0 && <p>{noMore ? 'No more places in this radius' : EMPTY_TEXT}</p>}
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

  const confirmRef = useRef<HTMLButtonElement | null>(null);
  const autoPlanRef = useRef<HTMLButtonElement | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const shown = collection.buckets.slice(0, days);
  const shownIds = shown.map((b) => b.id);
  const effectiveAddDayId = shownIds.includes(addDayId) ? addDayId : shownIds[0]!;
  const total = shown.reduce((n, b) => n + b.itemIds.length, 0);
  const dataMode: DataMode = items.length > 0 && items.every((s) => !s.item.demoData) ? 'live' : 'demo';

  // Drop Stops that are no longer among the ranked in-radius Places.
  useEffect(() => {
    const inRadiusIds = new Set(items.map((s) => s.id));
    const { collection: pruned, removedCount } = pruneOutOfRadius(collection, inRadiusIds);
    if (removedCount > 0) {
      setCollection(pruned);
      setNotice(`Removed ${removedCount} places outside the new radius`);
    }
  }, [items, collection]);

  // Move focus into the confirm prompt when it opens.
  useEffect(() => {
    if (confirming) confirmRef.current?.focus();
  }, [confirming]);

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

  function runAutoPlan(): void {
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
    setNotice(null);
    setConfirming(false);
    setAnnouncement('Itinerary planned');
    autoPlanRef.current?.focus();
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
    <section aria-label="Itinerary">
      <h3>Itinerary</h3>

      <fieldset>
        <legend>Days</legend>
        {([1, 2, 3] as const).map((n) => (
          <label key={n} style={{ marginRight: '0.75rem' }}>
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

      <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
        <button type="button" ref={autoPlanRef} onClick={handleAutoPlan} disabled={items.length === 0 || confirming}>
          Auto-plan
        </button>
      </div>

      {confirming && (
        <div role="alertdialog" aria-label="Replace itinerary" onKeyDown={handleConfirmKeyDown}>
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
      <p aria-live="polite" role="status" style={{ minHeight: '1.2em' }}>
        {announcement}
      </p>

      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
      >
        {shown.map((b) => (
          <DayList
            key={b.id}
            bucketId={b.id}
            label={b.label}
            itemIds={b.itemIds}
            collection={collection}
            noMore={noMoreDays.includes(b.id)}
            onRemove={handleRemove}
          />
        ))}
      </DndContext>

      <div>
        <button type="button" onClick={handleExport} disabled={total === 0}>
          {dataMode === 'live' ? 'Itinerary (Tripadvisor IDs and times)' : 'Export JSON'}
        </button>
        {dataMode === 'live' && <p>{LIVE_NOTE}</p>}
      </div>

      <h4>Ranked places</h4>
      <label>
        Add to{' '}
        <select value={effectiveAddDayId} onChange={(e) => setAddDayId(e.target.value)}>
          {shown.map((b) => (
            <option key={b.id} value={b.id}>
              {b.label}
            </option>
          ))}
        </select>
      </label>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {items.map((s) => {
          const present = collection.items[s.item.id] !== undefined;
          const label = placeLabel(s.item);
          return (
            <li key={s.id} style={{ display: 'flex', gap: '0.5rem', padding: '0.2rem 0' }}>
              <span style={{ flex: 1 }}>{label}</span>
              {present && <span>In itinerary</span>}
              <button
                type="button"
                aria-label={`Add ${label} to itinerary`}
                disabled={present}
                onClick={() => handleAdd(s.item)}
              >
                Add
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
