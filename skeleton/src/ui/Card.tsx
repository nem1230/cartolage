import type { ReactElement, ReactNode } from 'react';
import { Ornament } from './ornament';
import { isCardCollapsed, useShellStore } from './store';

export interface CardViewProps {
  /** Stable id. Keys the collapsed state and names the body element. */
  id: string;
  title: string;
  collapsed: boolean;
  onToggle: () => void;
  className?: string;
  children?: ReactNode;
}

/**
 * Presentational card: a header with a collapse button, and a body that stays mounted while hidden.
 * The button is never replaced, so focus stays on it after a toggle.
 */
export function CardView({ id, title, collapsed, onToggle, className, children }: CardViewProps): ReactElement {
  const bodyId = `cl-card-body-${id}`;
  const classes = [
    'cl-card',
    collapsed ? 'cl-card-collapsed' : '',
    className ?? '',
  ]
    .filter((c) => c !== '')
    .join(' ');
  return (
    <section className={classes} data-card-id={id}>
      <header className="cl-card-header">
        <h2 className="cl-card-title">{title}</h2>
        <button
          type="button"
          className="cl-button cl-card-toggle"
          aria-expanded={!collapsed}
          aria-controls={bodyId}
          aria-label={`Toggle ${title}`}
          onClick={onToggle}
        >
          <svg className="cl-card-chevron" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path
              d="M6 9l6 6 6-6"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      </header>
      <Ornament role="divider" className="cl-divider" />
      <div id={bodyId} className="cl-card-body" hidden={collapsed}>
        {children}
      </div>
    </section>
  );
}

export interface CardProps {
  id: string;
  title: string;
  /** Start collapsed until the user toggles the Card. Defaults to expanded. */
  defaultCollapsed?: boolean;
  className?: string;
  children?: ReactNode;
}

/** Floating, collapsible panel. Its state lives in the shell store by `id`; `defaultCollapsed` applies until the first toggle. */
export function Card({ id, title, defaultCollapsed = false, className, children }: CardProps): ReactElement {
  const collapsed = useShellStore((s) => isCardCollapsed(s.cardCollapsed, id, defaultCollapsed));
  const toggleCard = useShellStore((s) => s.toggleCard);
  return (
    <CardView
      id={id}
      title={title}
      collapsed={collapsed}
      onToggle={() => toggleCard(id, defaultCollapsed)}
      className={className}
    >
      {children}
    </CardView>
  );
}
