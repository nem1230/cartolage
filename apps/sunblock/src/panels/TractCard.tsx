import type { ReactElement } from 'react';
import type { ScoredItem } from '@cartolage/skeleton';
import type { TractItem } from '../adapters/tract-item';
import { tractLabel } from '../adapters/tract-item';
import { sunblockScoringModel } from '../scoring-model';
import { RecommendationBadge } from './RecommendationBadge';
import { ZERO_POINTS_TEXT, buildReceipt, formatPoints, rowText } from './score-receipt';
import { buildComparisonBars, relationText } from './tract-comparison';

const FACTOR_LABELS = new Map(sunblockScoringModel.factors.map((f) => [f.id, f.label]));
const labelOf = (factorId: string): string => FACTOR_LABELS.get(factorId) ?? factorId;

/** Number of `sb-receipt-color-N` classes in index.css. */
const COLOR_CLASS_COUNT = 8;
const colorClass = (index: number): string => `sb-receipt-color-${index % COLOR_CLASS_COUNT}`;

/** Width as a percentage of the bar. Computed geometry, not a themable value. */
const percent = (fraction: number): string => `${(fraction * 100).toFixed(3)}%`;

export interface TractCardProps {
  selected: ScoredItem<TractItem>;
  /** All loaded tracts; the city average is taken over these. */
  items: readonly ScoredItem<TractItem>[];
}

/** Score_Receipt (badge, reason, score, stacked bar, factor rows) followed by comparison bars. */
export function TractCard({ selected, items }: TractCardProps): ReactElement {
  const tract = selected.item;
  const receipt = buildReceipt(selected.score, selected.contributions, labelOf);
  const bars = buildComparisonBars(
    tract,
    items.map((s) => s.item),
  );
  const segmentIndex = new Map(receipt.segments.map((s, i) => [s.factorId, i]));

  return (
    <div className="sb-tract-card">
      <h3 className="cl-subheading sb-tract-card-title">{tractLabel(tract)}</h3>

      <section className="sb-receipt" aria-label="Score receipt">
        <RecommendationBadge type={tract.recommendation_type} />
        <p className="sb-receipt-reason">{tract.recommendation_reason ?? ''}</p>
        <p className="sb-receipt-score">
          <span className="sb-receipt-score-label">Priority score</span>{' '}
          <span className="sb-receipt-score-value">{formatPoints(receipt.score)}</span>
          <span className="sb-receipt-score-max"> out of 100</span>
        </p>

        {receipt.isZero ? (
          <p className="sb-receipt-zero">{ZERO_POINTS_TEXT}</p>
        ) : (
          <div key={tract.id} className="sb-receipt-bar" aria-hidden="true">
            {receipt.segments.map((seg, i) => (
              <span
                key={seg.factorId}
                className={`sb-receipt-seg ${colorClass(i)}`}
                data-factor={seg.factorId}
                style={{ width: percent(seg.widthFraction) }}
              />
            ))}
          </div>
        )}

        <ul className="sb-receipt-rows">
          {receipt.rows.map((row) => {
            const index = segmentIndex.get(row.factorId);
            return (
              <li key={row.factorId} className={`sb-receipt-row sb-receipt-row-${row.status}`}>
                {index === undefined ? (
                  <span className="sb-receipt-swatch sb-receipt-swatch-none" aria-hidden="true" />
                ) : (
                  <span className={`sb-receipt-swatch ${colorClass(index)}`} aria-hidden="true" />
                )}
                <span className="sb-receipt-row-label">{row.label}</span>
                <span className="sb-receipt-row-value">{rowText(row)}</span>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="sb-compare" aria-label="Compared with the city average">
        <h3 className="cl-subheading sb-compare-title">Compared with the city average</h3>
        <ul className="sb-compare-list">
          {bars.map((bar) => (
            <li key={bar.id} className="sb-compare-item">
              <span className="sb-compare-label">{bar.label}</span>
              <div className="sb-compare-line">
                <span className="sb-compare-name">This tract</span>
                <span className="sb-compare-track" aria-hidden="true">
                  <span
                    className="sb-compare-fill sb-compare-fill-tract"
                    style={{ width: percent(bar.tractFraction) }}
                  />
                </span>
                <span className="sb-compare-value">{bar.tractText}</span>
              </div>
              <div className="sb-compare-line">
                <span className="sb-compare-name">City average</span>
                <span className="sb-compare-track" aria-hidden="true">
                  <span
                    className="sb-compare-fill sb-compare-fill-city"
                    style={{ width: percent(bar.cityFraction) }}
                  />
                </span>
                <span className="sb-compare-value">{bar.cityText}</span>
              </div>
              {bar.relation === 'no-data' ? null : (
                <span className="sb-compare-relation">{relationText(bar.relation)}</span>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
