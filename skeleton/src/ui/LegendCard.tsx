import type { ReactElement } from 'react';
import type { Legend } from '../layers/types';
import type { LayerChipModel } from './legend-card-model';
import { steppedBarSegments } from './legend-card-model';
import { OrnamentView } from './ornament/Ornament';
import type { OrnamentAsset } from './ornament/types';

/** Accessible name of the chip group. Same name the radio LayerPicker's legend had. */
export const LAYER_CHIPS_LABEL = 'Map layer';
/** Shown instead of the bar when the active layer has no legend classes. */
export const LEGEND_EMPTY_TEXT = 'No legend for this layer.';

export interface LegendCardProps {
  /** One chip per registered layer, in registration order. */
  chips: readonly LayerChipModel[];
  /** The active layer's legend. */
  legend: Legend;
  onSelect: (layerId: string) => void;
  /**
   * The Theme's resolved `legendSegment` ornament. When given, each segment gets that decorative
   * shape beside its swatch. It changes shape only: colors, order, count, and labels are the same.
   */
  ornament?: OrnamentAsset;
}

/**
 * Floating legend: the active layer's classes as a stepped bar (one block per class, "No data"
 * last, each with a visible label), then one toggle chip per layer. Presentational, so it can
 * be inspected without rendering.
 */
export function LegendCard({ chips, legend, onSelect, ornament }: LegendCardProps): ReactElement | null {
  if (chips.length === 0) return null;
  const segments = steppedBarSegments(legend);
  return (
    <section className="cl-card cl-legend-card" aria-labelledby="cl-legend-title">
      <h2 id="cl-legend-title" className="cl-card-title cl-legend-title">
        {legend.title}
      </h2>
      {segments.length === 0 ? (
        <p className="cl-empty cl-legend-empty">{LEGEND_EMPTY_TEXT}</p>
      ) : (
        <ol className="cl-legend-bar">
          {segments.map((seg) => (
            <li
              key={seg.index}
              className={seg.noData ? 'cl-legend-segment cl-legend-segment-nodata' : 'cl-legend-segment'}
            >
              <div className="cl-legend-swatch-row">
                <svg
                  className="cl-legend-swatch"
                  viewBox="0 0 24 12"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                  focusable="false"
                >
                  <rect width="24" height="12" fill={seg.color} />
                </svg>
                {ornament === undefined ? null : (
                  <OrnamentView asset={ornament} role="legendSegment" className="cl-legend-joint" />
                )}
              </div>
              <span className="cl-legend-label">{seg.label}</span>
            </li>
          ))}
        </ol>
      )}
      <div className="cl-chips" role="group" aria-label={LAYER_CHIPS_LABEL}>
        {chips.map((chip) => (
          <button
            key={chip.id}
            type="button"
            className={chip.pressed ? 'cl-chip cl-chip-active' : 'cl-chip'}
            aria-pressed={chip.pressed}
            data-layer-id={chip.id}
            onClick={() => onSelect(chip.id)}
          >
            {chip.pressed ? (
              <svg className="cl-chip-check" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <path
                  d="M5 12l5 5 9-10"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            ) : null}
            {chip.label}
          </button>
        ))}
      </div>
    </section>
  );
}
