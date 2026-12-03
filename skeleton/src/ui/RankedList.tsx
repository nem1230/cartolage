import { useEffect, useRef, useState } from 'react';
import type { ComponentType, FocusEvent, KeyboardEvent, MouseEvent, ReactElement } from 'react';
import type { ScoredItem } from '../scoring/index.ts';
import { prefersReducedMotion, scrollIntoViewIfPresent } from './scroll-into-view';

/** Class of the element that wraps a row's actions. Clicks and keys inside it never act on the row. */
const ROW_ACTIONS_CLASS = 'cl-row-actions';

/**
 * Props of a row-action component. The component is rendered at the end of every ranked-list row,
 * after the score, for the item shown in that row.
 *
 * The shell does not interpret what the component renders. It only guarantees that a click inside
 * the actions never selects the row, that keys pressed on a control inside them never reach the
 * list's own key handling, and that moving focus into or between those controls is not treated as
 * the list losing focus. Render native controls (a button, a link) so they are reachable with Tab
 * and work with Enter and Space.
 */
export interface RowActionProps<F> {
  /** The item the row shows. */
  item: F;
  /** True when the row is the selected one. */
  selected: boolean;
}

export interface RankedListProps<F> {
  items: ScoredItem<F>[];
  getLabel: (item: F) => string;
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** Called with the item id on hover/focus, and null when the highlight clears. */
  onHover?: (id: string | null) => void;
  /**
   * Focus landed on an item (arrow keys or the list receiving focus), or `null`
   * when the list loses focus. Unlike `onHover`, a plain mouse pass over a row does not call it.
   */
  onFocusItem?: (id: string | null) => void;
  /** Accessible name of the list. */
  ariaLabel?: string;
  emptyText?: string;
  /**
   * Optional component rendered at the end of every row, inside `.cl-row-actions`. Omit it and the
   * rows render exactly as they do without this option.
   */
  rowActions?: ComponentType<RowActionProps<F>>;
}

/** True when `target` is an element inside a row's actions. */
function isInsideRowActions(target: EventTarget | null): boolean {
  const el = target as { closest?: (selector: string) => unknown } | null;
  return typeof el?.closest === 'function' && el.closest(`.${ROW_ACTIONS_CLASS}`) !== null;
}

/** True when `node` is the list element or a descendant of it. */
function isWithin(list: EventTarget, node: EventTarget | null): boolean {
  const parent = list as { contains?: (other: unknown) => boolean };
  return node !== null && typeof parent.contains === 'function' && parent.contains(node);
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
  onFocusItem,
  ariaLabel = 'Ranked list',
  emptyText = 'No items to rank.',
  rowActions: RowActions,
}: RankedListProps<F>): ReactElement {
  const [listId] = useState(() => `cl-ranked-${++listCounter}`);
  const [activeIndex, setActiveIndex] = useState(0);
  const selectedItemRef = useRef<HTMLLIElement | null>(null);

  // Keep the selected row visible inside the bounded list. Runs on selection
  // changes only and never moves focus or changes selection.
  useEffect(() => {
    scrollIntoViewIfPresent(
      selectedItemRef.current,
      prefersReducedMotion(typeof window === 'undefined' ? undefined : window),
    );
  }, [selectedId]);

  if (items.length === 0) {
    return (
      <p className="cl-empty" role="status">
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
    if (target) {
      onHover?.(target.id);
      onFocusItem?.(target.id);
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLUListElement>): void => {
    // Keys pressed on a control inside a row's actions bubble here; they belong to that control.
    if (e.target !== e.currentTarget) return;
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
      onFocus={(e: FocusEvent<HTMLUListElement>) => {
        // Focus arriving on a control inside a row's actions is not the list receiving focus.
        if (e.target !== e.currentTarget) return;
        if (selectedIndex >= 0) setActiveIndex(selectedIndex);
        const focused = items[selectedIndex >= 0 ? selectedIndex : current];
        if (focused) onFocusItem?.(focused.id);
      }}
      onBlur={(e: FocusEvent<HTMLUListElement>) => {
        // Focus moving between the list and the controls in its rows keeps the highlight.
        if (isWithin(e.currentTarget, e.relatedTarget)) return;
        onHover?.(null);
        onFocusItem?.(null);
      }}
      onMouseLeave={() => onHover?.(null)}
    >
      {items.map((it, index) => {
        const selected = it.id === selectedId;
        const label = getLabel(it.item);
        return (
          <li
            key={it.id}
            ref={selected ? selectedItemRef : undefined}
            id={optionDomId(listId, it.id)}
            className={`cl-ranked-item${selected ? ' cl-selected' : ''}${index === current ? ' cl-active' : ''}`}
            role="option"
            aria-selected={selected}
            aria-label={`Rank ${it.rank}, ${label}, score ${it.score.toFixed(1)}`}
            onClick={(e: MouseEvent<HTMLLIElement>) => {
              // A click on a row action belongs to that action, not to the row.
              if (isInsideRowActions(e.target)) return;
              setActiveIndex(index);
              onSelect(it.id);
            }}
            onMouseEnter={() => onHover?.(it.id)}
          >
            <span className="cl-rank">{it.rank}</span>
            <span className="cl-label">{label}</span>
            <span className="cl-score">{it.score.toFixed(1)}</span>
            {RowActions !== undefined ? (
              <span className={ROW_ACTIONS_CLASS}>
                <RowActions item={it.item} selected={selected} />
              </span>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
