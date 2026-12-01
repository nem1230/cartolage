import type { ReactElement } from 'react';

export interface LayerPickerProps {
  /** Options in registration order. */
  layers: readonly { id: string; label: string }[];
  activeId: string | null;
  onChange: (id: string) => void;
}

/**
 * Picks the one visible map layer. Native radios in one named group give
 * Tab into/out of the group and arrow-key selection.
 */
export function LayerPicker({ layers, activeId, onChange }: LayerPickerProps): ReactElement | null {
  if (layers.length === 0) return null;
  return (
    <fieldset className="cl-layer-picker">
      <legend>Map layer</legend>
      {layers.map(({ id, label }) => (
        <label key={id} className="cl-layer-option">
          <input
            type="radio"
            name="cl-layer-picker"
            value={id}
            checked={id === activeId}
            onChange={() => onChange(id)}
          />{' '}
          {label}
        </label>
      ))}
    </fieldset>
  );
}
