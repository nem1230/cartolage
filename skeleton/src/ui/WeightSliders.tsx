import type { ReactElement } from 'react';

export interface WeightSliderFactor {
  id: string;
  label: string;
}

export interface WeightSlidersProps {
  factors: readonly WeightSliderFactor[];
  /** Current weights by factor id. Missing ids fall back to `defaults`. */
  weights: Readonly<Record<string, number>>;
  defaults: Readonly<Record<string, number>>;
  /** True when every weight is 0; the previous ranking stays visible. */
  zeroWeights: boolean;
  onChange: (id: string, value: number) => void;
  onReset: () => void;
}

export function WeightSliders(props: WeightSlidersProps): ReactElement {
  const { factors, weights, defaults, zeroWeights, onChange, onReset } = props;

  const valueOf = (id: string): number => weights[id] ?? defaults[id] ?? 0;
  const max = Math.max(1, ...factors.map((f) => Math.max(valueOf(f.id), defaults[f.id] ?? 0)));
  const step = max / 100;

  return (
    <section className="cl-weight-sliders" aria-label="Weights" style={{ display: 'grid', gap: 8 }}>
      {factors.map((f) => {
        const inputId = `cl-weight-${f.id}`;
        const value = valueOf(f.id);
        return (
          <div key={f.id} className="cl-weight-row" style={{ display: 'grid', gap: 2 }}>
            <label htmlFor={inputId} style={{ color: 'var(--cl-color-text, inherit)' }}>
              {f.label}: <output htmlFor={inputId}>{Number(value.toFixed(2))}</output>
            </label>
            <input
              id={inputId}
              className="cl-weight-input"
              type="range"
              min={0}
              max={max}
              step={step}
              value={value}
              onChange={(e) => onChange(f.id, Number(e.currentTarget.value))}
            />
          </div>
        );
      })}
      <button type="button" className="cl-button cl-weight-reset" onClick={onReset}>
        Reset to defaults
      </button>
      {zeroWeights ? (
        <p className="cl-weight-message" role="alert" style={{ margin: 0 }}>
          Set at least one weight above 0 to rank. Showing the previous ranking.
        </p>
      ) : null}
    </section>
  );
}
