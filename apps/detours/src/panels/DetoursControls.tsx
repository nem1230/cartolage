import type { AreaQuery } from '@cartolage/skeleton';
import { CategoryKey } from './CategoryKey';
import { RadiusControl } from './RadiusControl';

export interface DetoursControlsProps {
  area: AreaQuery;
  setArea: (next: AreaQuery) => void;
}

/** The `config.controls` component: the radius slider, then the Category key. */
export function DetoursControls({ area, setArea }: DetoursControlsProps) {
  return (
    <>
      <RadiusControl area={area} setArea={setArea} />
      <CategoryKey />
    </>
  );
}
