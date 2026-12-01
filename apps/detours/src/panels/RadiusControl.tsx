import type { AreaQuery } from '@cartolage/skeleton';
import { PHOENIX_CENTER } from '../adapters/place-item';

export const RADIUS_MIN_MI = 5;
export const RADIUS_MAX_MI = 60;
export const RADIUS_STEP_MI = 5;
export const RADIUS_DEFAULT_MI = 25;

export interface RadiusControlProps {
  area: AreaQuery;
  setArea: (next: AreaQuery) => void;
}

export function RadiusControl({ area, setArea }: RadiusControlProps) {
  const radiusMi = area.kind === 'radius' ? area.radius : RADIUS_DEFAULT_MI;
  const text = `${radiusMi} mi`;

  return (
    <div className="radius-control">
      <label htmlFor="detours-radius">
        Search radius: <output htmlFor="detours-radius">{text}</output>
      </label>
      <input
        id="detours-radius"
        type="range"
        min={RADIUS_MIN_MI}
        max={RADIUS_MAX_MI}
        step={RADIUS_STEP_MI}
        value={radiusMi}
        aria-valuetext={text}
        onChange={(e) =>
          setArea({ kind: 'radius', center: PHOENIX_CENTER, radius: Number(e.target.value), unit: 'mi' })
        }
      />
    </div>
  );
}
