import { useState } from 'react';
import type { ReactElement } from 'react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import type { DragEndEvent } from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { addItem, createCollection, moveItem, removeItem } from '@cartolage/skeleton';
import type { Collection, PanelProps } from '@cartolage/skeleton';
import { SUNBLOCK_ATTRIBUTION } from '../adapters/sunblock-adapter';
import { tractLabel } from '../adapters/tract-item';
import type { TractItem } from '../adapters/tract-item';
import type { PhaseNumber } from '../ornaments';
import { PhaseIcon } from './PhaseIcon';
import { buildShortlistCsv } from './shortlist-csv';

const PHASES = [
  { id: 'phase-1', label: 'Phase 1' },
  { id: 'phase-2', label: 'Phase 2' },
  { id: 'phase-3', label: 'Phase 3' },
];

type Move = { bucketId: string; index: number };

interface RowProps {
  tract: TractItem;
  bucketIndex: number;
  position: number;
  bucketLength: number;
  onRemove: (id: string) => void;
  onMove: (id: string, to: Move) => void;
}

function ShortlistRow({
  tract,
  bucketIndex,
  position,
  bucketLength,
  onRemove,
  onMove,
}: RowProps): ReactElement {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: tract.id,
  });
  const label = tractLabel(tract);
  const bucketId = PHASES[bucketIndex]?.id ?? PHASES[0]!.id;

  return (
    <li
      ref={setNodeRef}
      // Computed drag geometry is the only inline style; the rest is in index.css.
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={isDragging ? 'sb-shortlist-row is-dragging' : 'sb-shortlist-row'}
    >
      <button
        type="button"
        aria-label={`Drag ${label}. Press space to lift, arrow keys to move, space to drop.`}
        {...attributes}
        {...listeners}
      >
        ⠿
      </button>
      <span className="sb-shortlist-label">{label}</span>
      <button
        type="button"
        aria-label={`Move ${label} up`}
        disabled={position === 0}
        onClick={() => onMove(tract.id, { bucketId, index: position - 1 })}
      >
        ↑
      </button>
      <button
        type="button"
        aria-label={`Move ${label} down`}
        disabled={position >= bucketLength - 1}
        onClick={() => onMove(tract.id, { bucketId, index: position + 1 })}
      >
        ↓
      </button>
      <select
        aria-label={`Move ${label} to phase`}
        value={bucketId}
        onChange={(e) => {
          const target = e.target.value;
          onMove(tract.id, { bucketId: target, index: Number.MAX_SAFE_INTEGER });
        }}
      >
        {PHASES.map((p) => (
          <option key={p.id} value={p.id}>
            {p.label}
          </option>
        ))}
      </select>
      <button type="button" aria-label={`Remove ${label} from shortlist`} onClick={() => onRemove(tract.id)}>
        Remove
      </button>
    </li>
  );
}

function BucketList(props: {
  bucketId: string;
  label: string;
  itemIds: string[];
  items: Record<string, TractItem>;
  bucketIndex: number;
  onRemove: (id: string) => void;
  onMove: (id: string, to: Move) => void;
}): ReactElement {
  const { setNodeRef } = useDroppable({ id: props.bucketId });
  return (
    <section aria-label={props.label}>
      <h3 className="cl-subheading sb-phase-heading">
        <PhaseIcon phase={Math.min(props.bucketIndex + 1, 3) as PhaseNumber} />
        {props.label}
      </h3>
      <SortableContext items={props.itemIds} strategy={verticalListSortingStrategy}>
        <ul ref={setNodeRef} className="sb-shortlist-list">
          {props.itemIds.map((id, position) => {
            const tract = props.items[id];
            if (tract === undefined) return null;
            return (
              <ShortlistRow
                key={id}
                tract={tract}
                bucketIndex={props.bucketIndex}
                position={position}
                bucketLength={props.itemIds.length}
                onRemove={props.onRemove}
                onMove={props.onMove}
              />
            );
          })}
        </ul>
        {props.itemIds.length === 0 && <p>No tracts in this phase.</p>}
      </SortableContext>
    </section>
  );
}

export function ShortlistPanel({ selected, items }: PanelProps<TractItem>): ReactElement {
  const [collection, setCollection] = useState<Collection<TractItem>>(() =>
    createCollection<TractItem>(PHASES),
  );
  const [phaseId, setPhaseId] = useState<string>(PHASES[0]!.id);
  const [error, setError] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function handleAdd(): void {
    if (selected === null) return;
    const result = addItem(collection, phaseId, selected.id, selected.item);
    if (!result.ok) {
      setError(
        result.error.code === 'DUPLICATE_ITEM'
          ? `${tractLabel(selected.item)} is already in the shortlist.`
          : 'Could not add this tract to the shortlist.',
      );
      return;
    }
    setError(null);
    setCollection(result.value);
  }

  function handleRemove(id: string): void {
    const result = removeItem(collection, id);
    if (result.ok) {
      setError(null);
      setCollection(result.value);
    }
  }

  function handleMove(id: string, to: Move): void {
    const dest = collection.buckets.find((b) => b.id === to.bucketId);
    if (dest === undefined) return;
    const destLen = dest.itemIds.filter((x) => x !== id).length;
    const index = Math.max(0, Math.min(to.index, destLen));
    const result = moveItem(collection, id, to.bucketId, index);
    if (result.ok) setCollection(result.value);
  }

  function handleDragEnd(event: DragEndEvent): void {
    const { active, over } = event;
    if (over === null) return;
    const activeId = String(active.id);
    const overId = String(over.id);
    if (activeId === overId) return;

    const overBucket = collection.buckets.find((b) => b.id === overId);
    if (overBucket !== undefined) {
      handleMove(activeId, { bucketId: overBucket.id, index: Number.MAX_SAFE_INTEGER });
      return;
    }
    const target = collection.buckets.find((b) => b.itemIds.includes(overId));
    if (target === undefined) return;
    handleMove(activeId, { bucketId: target.id, index: target.itemIds.indexOf(overId) });
  }

  function handleExport(): void {
    const csv = buildShortlistCsv(collection, items, SUNBLOCK_ATTRIBUTION);
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sunblock-shortlist.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  const total = Object.keys(collection.items).length;

  return (
    <section aria-label="Shortlist" className="sb-shortlist">
      <div className="sb-shortlist-toolbar">
        <label>
          Phase{' '}
          <select value={phaseId} onChange={(e) => setPhaseId(e.target.value)}>
            {PHASES.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        <button type="button" onClick={handleAdd} disabled={selected === null}>
          Add selected tract
        </button>
      </div>
      {selected === null && <p>Select a tract to add it to the shortlist.</p>}
      {error !== null && <p role="alert">{error}</p>}
      <DndContext sensors={sensors} collisionDetection={closestCorners} onDragEnd={handleDragEnd}>
        {collection.buckets.map((b, i) => (
          <BucketList
            key={b.id}
            bucketId={b.id}
            label={b.label}
            itemIds={b.itemIds}
            items={collection.items}
            bucketIndex={i}
            onRemove={handleRemove}
            onMove={handleMove}
          />
        ))}
      </DndContext>
      <button type="button" onClick={handleExport} disabled={total === 0}>
        Export CSV
      </button>
    </section>
  );
}
