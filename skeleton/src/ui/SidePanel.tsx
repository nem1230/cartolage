import type { ReactElement } from 'react';
import type { DataMode } from '../adapters/index';
import type { AreaQuery } from '../area/index';
import { resolveItemLabel } from '../config/item-label';
import type { AppConfig } from '../config/types';
import { resolveActiveLayerId } from '../layers/active-layer';
import { defaultWeights } from '../scoring/index';
import type { ScoredItem } from '../scoring/index';
import { DataModeBanner } from './DataModeBanner';
import { LayerPicker } from './LayerPicker';
import { RankedList } from './RankedList';
import { ThemeToggle } from './ThemeToggle';
import { WeightSliders } from './WeightSliders';
import { WhyPanel } from './WhyPanel';
import { useShellStore } from './store';

export interface SidePanelProps<F> {
  config: AppConfig<F>;
  /** Ranked items, best first. */
  items: ScoredItem<F>[];
  dataMode: DataMode;
  /** Area shown to the optional `config.controls` component. */
  area: AreaQuery;
  setArea: (next: AreaQuery) => void;
}

export function SidePanel<F>({
  config,
  items,
  dataMode,
  area,
  setArea,
}: SidePanelProps<F>): ReactElement {
  const Controls = config.controls;
  const weights = useShellStore((s) => s.weights);
  const zeroWeights = useShellStore((s) => s.zeroWeights);
  const selectedId = useShellStore((s) => s.selectedId);
  const theme = useShellStore((s) => s.theme);
  const setWeight = useShellStore((s) => s.setWeight);
  const resetWeights = useShellStore((s) => s.resetWeights);
  const select = useShellStore((s) => s.select);
  const hover = useShellStore((s) => s.hover);
  const setTheme = useShellStore((s) => s.setTheme);
  const activeLayerId = useShellStore((s) => s.activeLayerId);
  const setActiveLayer = useShellStore((s) => s.setActiveLayer);

  const defaults = defaultWeights(config.scoring);
  const factors = config.scoring.factors.map((f) => ({ id: f.id, label: f.label }));
  const selected = items.find((it) => it.id === selectedId) ?? null;
  const getLabel = resolveItemLabel(config);

  const layerOptions = config.layers.map((d) => ({ id: d.id, label: d.legend.title }));
  const activeId = resolveActiveLayerId(config.layers, activeLayerId);

  const panels = Object.entries(config.panels ?? {});

  return (
    <div className="cl-side-panel">
      <header className="cl-side-header">
        <h1 className="cl-title">{config.title}</h1>
        <ThemeToggle theme={theme} onChange={setTheme} />
      </header>
      <DataModeBanner dataMode={dataMode} demoBannerText={config.demoBannerText} />
      {Controls !== undefined ? <Controls area={area} setArea={setArea} /> : null}
      <LayerPicker layers={layerOptions} activeId={activeId} onChange={setActiveLayer} />
      <WeightSliders
        factors={factors}
        weights={weights}
        defaults={defaults}
        zeroWeights={zeroWeights}
        onChange={setWeight}
        onReset={() => resetWeights(defaults)}
      />
      <RankedList
        items={items}
        getLabel={getLabel}
        selectedId={selectedId}
        onSelect={select}
        onHover={hover}
      />
      <WhyPanel selected={selected} factors={factors} getLabel={getLabel} />
      {panels.map(([name, Panel]) => (
        <section key={name} className="cl-app-panel" aria-label={name}>
          <Panel selected={selected} items={items} />
        </section>
      ))}
    </div>
  );
}
