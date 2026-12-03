import type { ReactElement } from 'react';
import type { ScoredItem } from '../scoring/index.ts';

export interface WhyPanelProps<F> {
  selected: ScoredItem<F> | null;
  /** Model factors, used only for labels. */
  factors: ReadonlyArray<{ id: string; label: string }>;
  getLabel?: (item: F) => string;
  emptyText?: string;
}

const NO_DATA = 'no data';

function fmt(value: number | null, digits: number): string {
  return value === null ? NO_DATA : value.toFixed(digits);
}

export function WhyPanel<F>({
  selected,
  factors,
  getLabel,
  emptyText = 'Select an item to see why it ranked here.',
}: WhyPanelProps<F>): ReactElement {
  if (selected === null) {
    return (
      <p className="cl-empty" role="status">
        {emptyText}
      </p>
    );
  }

  const labels = new Map(factors.map((f) => [f.id, f.label]));
  const total = selected.contributions.reduce((sum, c) => sum + c.points, 0);
  const title = getLabel ? getLabel(selected.item) : selected.id;

  return (
    <section className="cl-why-panel" aria-label={`Why ${title} ranked ${selected.rank}`}>
      <h3 className="cl-subheading cl-why-title">
        {title}: rank {selected.rank}, score {selected.score.toFixed(1)}
      </h3>
      <table className="cl-why-table">
        <caption className="cl-visually-hidden">Factor contributions to the score</caption>
        <thead>
          <tr>
            <th scope="col" className="cl-why-factor">Factor</th>
            <th scope="col">Raw</th>
            <th scope="col">Normalized</th>
            <th scope="col">Weight</th>
            <th scope="col">Points</th>
          </tr>
        </thead>
        <tbody>
          {selected.contributions.map((c) => (
            <tr key={c.factorId}>
              <th scope="row" className="cl-why-factor">
                {labels.get(c.factorId) ?? c.factorId}
              </th>
              <td>{fmt(c.raw, 2)}</td>
              <td>{fmt(c.normalized, 2)}</td>
              <td>{c.weight}</td>
              <td>{c.missing ? NO_DATA : c.points.toFixed(1)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" colSpan={4} className="cl-why-factor">Total score</th>
            <td className="cl-why-total">{total.toFixed(1)}</td>
          </tr>
        </tfoot>
      </table>
    </section>
  );
}
