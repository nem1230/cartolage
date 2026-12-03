import type { ReactElement, ReactNode } from 'react';
import { Card } from './Card';
import type { LayoutMode } from './layout-mode';
import { Ornament } from './ornament';

export interface PanelSectionProps {
  /** Stable id. Keys the Card's collapsed state and names the sheet heading. */
  id: string;
  title: string;
  layout: LayoutMode;
  /** The Card starts collapsed. Sheet sections do not collapse, so the sheet ignores it. */
  defaultCollapsed?: boolean;
  children?: ReactNode;
}

/**
 * One block of panel content. A collapsible Card in the `cards` layout; a titled section inside
 * the Bottom_Sheet in the `sheet` layout, so the sheet is the only container there.
 */
export function PanelSection({ id, title, layout, defaultCollapsed, children }: PanelSectionProps): ReactElement {
  if (layout === 'cards') {
    return (
      <Card id={id} title={title} defaultCollapsed={defaultCollapsed}>
        {children}
      </Card>
    );
  }
  const headingId = `cl-section-title-${id}`;
  return (
    <section className="cl-sheet-section" aria-labelledby={headingId} data-section-id={id}>
      <h2 id={headingId} className="cl-section-title">
        {title}
      </h2>
      <Ornament role="divider" className="cl-divider" />
      {children}
    </section>
  );
}
