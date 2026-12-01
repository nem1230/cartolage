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
      <p className="cl-empty" role="status" style={{ color: 'var(--cl-muted, inherit)' }}>
        {emptyText}
      </p>
    );
  }

  const labels = new Map(factors.map((f) => [f.id, f.label]));
  const total = selected.contributions.reduce((sum, c) => sum + c.points, 0);
  const title = getLabel ? getLabel(selected.item) : selected.id;
  const cell = { padding: 'var(--cl-space-1, 4px)', textAlign: 'right' as const };

  return (
    <section className="cl-why-panel" aria-label={`Why ${title} ranked ${selected.rank}`} style={{ color: 'var(--cl-text, inherit)' }}>
      <h3 style={{ margin: 0 }}>
        {title}: rank {selected.rank}, score {selected.score.toFixed(1)}
      </h3>
      <table className="cl-why-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
        <caption style={{ position: 'absolute', left: -9999 }}>Factor contributions to the score</caption>
        <thead>
          <tr>
            <th scope="col" style={{ ...cell, textAlign: 'left' }}>Factor</th>
            <th scope="col" style={cell}>Raw</th>
            <th scope="col" style={cell}>Normalized</th>
            <th scope="col" style={cell}>Weight</th>
            <th scope="col" style={cell}>Points</th>
          </tr>
        </thead>
        <tbody>
          {selected.contributions.map((c) => (
            <tr key={c.factorId}>
              <th scope="row" style={{ ...cell, textAlign: 'left', fontWeight: 'normal' }}>
                {labels.get(c.factorId) ?? c.factorId}
              </th>
              <td style={cell}>{fmt(c.raw, 2)}</td>
              <td style={cell}>{fmt(c.normalized, 2)}</td>
              <td style={cell}>{c.weight}</td>
              <td style={cell}>{c.missing ? NO_DATA : c.points.toFixed(1)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" colSpan={4} style={{ ...cell, textAlign: 'left' }}>Total score</th>
            <td style={{ ...cell, fontWeight: 'bold' }}>{total.toFixed(1)}</td>
          </tr>
        </tfoot>
      </table>
    </section>
  );
}
