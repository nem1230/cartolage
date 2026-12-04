import type { ReactElement, ReactNode } from 'react';
import type { DataMode } from '../adapters/index';
import type { AreaQuery } from '../area/index';
import { resolveItemLabel } from '../config/item-label';
import { resolveSections } from '../config/panel-layout';
import type { ResolvedSection } from '../config/panel-layout';
import type { AppConfig } from '../config/types';
import { defaultWeights } from '../scoring/index';
import type { ScoredItem } from '../scoring/index';
import { BottomSheet } from './BottomSheet';
import { DataModeBanner } from './DataModeBanner';
import { useLayoutMode } from './layout-mode';
import { Ornament } from './ornament';
import { PanelSection } from './PanelSection';
import { RankedList } from './RankedList';
import { ThemeToggle } from './ThemeToggle';
import { WeightSliders } from './WeightSliders';
import { WhyPanel } from './WhyPanel';
import { useShellStore } from './store';

/** Accessible name of the panel region (floating Cards or the Bottom_Sheet). */
const PANELS_LABEL = 'Controls and results';

export interface SidePanelProps<F> {
  config: AppConfig<F>;
  /** Ranked items, best first. */
  items: ScoredItem<F>[];
  dataMode: DataMode;
  /** Banner text from the adapters (`dataLabel`), replacing the default for `dataMode`. */
  dataLabel?: string;
  /** True before the first load has finished; the banner then says it is loading. */
  dataLoading?: boolean;
  /** Area shown to the optional `config.controls` component. */
  area: AreaQuery;
  setArea: (next: AreaQuery) => void;
  /** Load, error, or empty status shown above the ranked list. */
  status?: ReactNode;
  /** Replace the ranked list with `status` alone (first load, when the skeleton stands in for it). */
  hideList?: boolean;
  /** Called after the ranked list selects an item (not on map clicks). The shell moves the camera here. */
  onListSelect?: (id: string) => void;
  /** Called when keyboard focus lands on a ranked-list item, and with `null` when the list loses focus. */
  onListFocus?: (id: string | null) => void;
}

/**
 * All panel content. At 768 CSS px and wider it is a stack of floating Cards over the map;
 * below that it is one Bottom_Sheet. Both layouts render the same content from the same stores.
 */
export function SidePanel<F>({
  config,
  items,
  dataMode,
  dataLabel,
  dataLoading = false,
  area,
  setArea,
  status,
  hideList = false,
  onListSelect,
  onListFocus,
}: SidePanelProps<F>): ReactElement {
  const layout = useLayoutMode();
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

  const defaults = defaultWeights(config.scoring);
  const factors = config.scoring.factors.map((f) => ({ id: f.id, label: f.label }));
  const selected = items.find((it) => it.id === selectedId) ?? null;
  const getLabel = resolveItemLabel(config);

  const panelProps = { selected, items };

  const header = (
    <header className={layout === 'cards' ? 'cl-card cl-brand-card' : 'cl-side-header'}>
      <div className="cl-side-header-row">
        <div className="cl-brand">
          <Ornament role="brandMark" className="cl-brand-mark" />
          <h1 className="cl-title">{config.title}</h1>
        </div>
        <ThemeToggle theme={theme} onChange={setTheme} />
      </div>
      <DataModeBanner
        dataMode={dataMode}
        loading={dataLoading}
        demoBannerText={config.demoBannerText}
        {...(dataLabel === undefined ? {} : { label: dataLabel })}
      />
    </header>
  );

  /** One section, framed the same way in both layouts. `null` when it has nothing to show. */
  const renderSection = (section: ResolvedSection<F>): ReactElement | null => {
    const frame = {
      id: section.cardId,
      title: section.title,
      layout,
      defaultCollapsed: section.defaultCollapsed,
    };
    if (section.kind === 'panel') {
      if (section.visible !== undefined && !section.visible(panelProps)) return null;
      const Panel = section.component;
      const name = section.title;
      return (
        <PanelSection key={section.cardId} {...frame}>
          <section className="cl-app-panel" aria-label={name}>
            <Panel selected={selected} items={items} />
          </section>
        </PanelSection>
      );
    }
    switch (section.id) {
      case 'controls':
        return Controls === undefined ? null : (
          <PanelSection key={section.cardId} {...frame}>
            <Controls area={area} setArea={setArea} />
          </PanelSection>
        );
      case 'weights':
        return (
          <PanelSection key={section.cardId} {...frame}>
            <WeightSliders
              factors={factors}
              weights={weights}
              defaults={defaults}
              zeroWeights={zeroWeights}
              onChange={setWeight}
              onReset={() => resetWeights(defaults)}
            />
          </PanelSection>
        );
      case 'ranking':
        return (
          <PanelSection key={section.cardId} {...frame}>
            {status}
            {hideList ? null : (
              <RankedList
                items={items}
                getLabel={getLabel}
                selectedId={selectedId}
                onSelect={(id) => {
                  select(id);
                  onListSelect?.(id);
                }}
                onHover={hover}
                onFocusItem={onListFocus}
                rowActions={config.rowActions}
              />
            )}
          </PanelSection>
        );
      case 'why':
        return (
          <PanelSection key={section.cardId} {...frame}>
            <WhyPanel selected={selected} factors={factors} getLabel={getLabel} />
          </PanelSection>
        );
    }
  };

  // Same sections, same order, in both layouts (`config.layout`, else the default order).
  const sections = <>{resolveSections(config).map(renderSection)}</>;

  if (layout === 'sheet') {
    return (
      <BottomSheet label={PANELS_LABEL}>
        {header}
        {sections}
      </BottomSheet>
    );
  }
  return (
    <aside className="cl-panels" aria-label={PANELS_LABEL}>
      {header}
      {sections}
    </aside>
  );
}
