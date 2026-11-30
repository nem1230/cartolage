import { useState } from 'react';
import type { KeyboardEvent, ReactElement } from 'react';
import type { ScoredItem } from '../scoring/index.ts';

export interface RankedListProps<F> {
  items: ScoredItem<F>[];
  getLabel: (item: F) => string;
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** Called with the item id on hover/focus, and null when the highlight clears. */
  onHover?: (id: string | null) => void;
  /** Accessible name of the list. */
  ariaLabel?: string;
  emptyText?: string;
}

function optionDomId(listId: string, id: string): string {
  return `${listId}-${id}`;
}

let listCounter = 0;

export function RankedList<F>({
  items,
  getLabel,
  selectedId,
  onSelect,
  onHover,
  ariaLabel = 'Ranked list',
  emptyText = 'No items to rank.',
}: RankedListProps<F>): ReactElement {
  const [listId] = useState(() => `cl-ranked-${++listCounter}`);
  const [activeIndex, setActiveIndex] = useState(0);

  if (items.length === 0) {
    return (
      <p className="cl-empty" role="status" style={{ color: 'var(--cl-muted, inherit)' }}>
        {emptyText}
      </p>
    );
  }

  const selectedIndex = items.findIndex((it) => it.id === selectedId);
  const current = Math.min(
    Math.max(activeIndex, 0),
    items.length - 1,
  );
  const active = items[current];

  const moveTo = (index: number): void => {
    const next = Math.min(Math.max(index, 0), items.length - 1);
    setActiveIndex(next);
    const target = items[next];
    if (target) onHover?.(target.id);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLUListElement>): void => {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        moveTo(current + 1);
        break;
      case 'ArrowUp':
        e.preventDefault();
        moveTo(current - 1);
        break;
      case 'Home':
        e.preventDefault();
        moveTo(0);
        break;
      case 'End':
        e.preventDefault();
        moveTo(items.length - 1);
        break;
      case 'Enter':
      case ' ':
        e.preventDefault();
        if (active) onSelect(active.id);
        break;
      default:
        break;
    }
  };

  return (
    <ul
      className="cl-ranked-list"
      role="listbox"
      aria-label={ariaLabel}
      tabIndex={0}
      aria-activedescendant={active ? optionDomId(listId, active.id) : undefined}
      onKeyDown={onKeyDown}
      onFocus={() => {
        if (selectedIndex >= 0) setActiveIndex(selectedIndex);
      }}
      onBlur={() => onHover?.(null)}
      onMouseLeave={() => onHover?.(null)}
      style={{ listStyle: 'none', margin: 0, padding: 0 }}
    >
      {items.map((it, index) => {
        const selected = it.id === selectedId;
        const label = getLabel(it.item);
        return (
          <li
            key={it.id}
            id={optionDomId(listId, it.id)}
            className={`cl-ranked-item${selected ? ' cl-selected' : ''}${index === current ? ' cl-active' : ''}`}
            role="option"
            aria-selected={selected}
            aria-label={`Rank ${it.rank}, ${label}, score ${it.score.toFixed(1)}`}
            onClick={() => {
              setActiveIndex(index);
              onSelect(it.id);
            }}
            onMouseEnter={() => onHover?.(it.id)}
            style={{
              display: 'flex',
              gap: 'var(--cl-space-2, 8px)',
              padding: 'var(--cl-space-2, 8px)',
              cursor: 'pointer',
              color: 'var(--cl-text, inherit)',
              background: selected ? 'var(--cl-accent-soft, rgba(0,0,0,0.08))' : 'transparent',
              outline: index === current ? '2px solid var(--cl-accent, currentColor)' : 'none',
              outlineOffset: -2,
            }}
          >
            <span className="cl-rank" style={{ minWidth: '2em', fontVariantNumeric: 'tabular-nums' }}>
              {it.rank}
            </span>
            <span className="cl-label" style={{ flex: 1 }}>
              {label}
            </span>
            <span className="cl-score" style={{ fontVariantNumeric: 'tabular-nums' }}>
              {it.score.toFixed(1)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
