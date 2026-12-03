import type { ReactElement, ReactNode } from 'react';
import { useShellStore } from './store';
import type { SheetHeight } from './store';

export interface BottomSheetViewProps {
  height: SheetHeight;
  onCycle: () => void;
  /** Accessible name of the sheet region. */
  label?: string;
  className?: string;
  children?: ReactNode;
}

/**
 * Presentational bottom sheet. Height is a CSS class only (`cl-sheet-peek|half|full`).
 * The handle button is never replaced, so focus stays on it after a change, and the
 * height name is in the button's name and in a polite live region.
 */
export function BottomSheetView({
  height,
  onCycle,
  label = 'Panels',
  className,
  children,
}: BottomSheetViewProps): ReactElement {
  const classes = ['cl-sheet', `cl-sheet-${height}`, className ?? ''].filter((c) => c !== '').join(' ');
  return (
    <section className={classes} aria-label={label} data-sheet-height={height}>
      <button
        type="button"
        className="cl-button cl-sheet-handle"
        aria-label={`Panel height: ${height}. Activate to change.`}
        onClick={onCycle}
      >
        <span className="cl-sheet-grip" aria-hidden="true" />
      </button>
      <span role="status" aria-live="polite" className="cl-visually-hidden">
        {`Panel height: ${height}`}
      </span>
      <div className="cl-sheet-body">{children}</div>
    </section>
  );
}

export interface BottomSheetProps {
  label?: string;
  className?: string;
  children?: ReactNode;
}

/** Single panel container for narrow viewports. Opens at `peek`; height lives in the shell store. */
export function BottomSheet({ label, className, children }: BottomSheetProps): ReactElement {
  const height = useShellStore((s) => s.sheetHeight);
  const cycleSheet = useShellStore((s) => s.cycleSheet);
  return (
    <BottomSheetView height={height} onCycle={cycleSheet} label={label} className={className}>
      {children}
    </BottomSheetView>
  );
}
