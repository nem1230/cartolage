import type { ReactElement } from 'react';
import { defaultWeights } from '../scoring/index';
import type { ScoringModel } from '../scoring/index';
import { useShellStore } from './store';
import { WeightSliders } from './WeightSliders';

export interface ShellWeightControlsProps<F> {
  /** The model whose factors get sliders; use the same model as `config.scoring`. */
  scoring: ScoringModel<F>;
  /** Accessible name of the slider group. Defaults to "Weights". */
  title?: string;
}

/**
 * The shell's weight sliders, connected to the shell store, for use inside an app panel. Moving a
 * slider re-ranks exactly as the built-in Weights section does; "Reset to defaults" restores the
 * model's default weights.
 */
export function ShellWeightControls<F>({ scoring, title }: ShellWeightControlsProps<F>): ReactElement {
  const weights = useShellStore((s) => s.weights);
  const zeroWeights = useShellStore((s) => s.zeroWeights);
  const setWeight = useShellStore((s) => s.setWeight);
  const resetWeights = useShellStore((s) => s.resetWeights);
  const defaults = defaultWeights(scoring);
  return (
    <WeightSliders
      factors={scoring.factors.map((f) => ({ id: f.id, label: f.label }))}
      weights={weights}
      defaults={defaults}
      zeroWeights={zeroWeights}
      onChange={setWeight}
      onReset={() => resetWeights(defaults)}
      label={title}
    />
  );
}
