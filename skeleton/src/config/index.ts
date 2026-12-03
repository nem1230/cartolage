export type {
  AppConfig,
  PanelProps,
  PanelSpec,
  PanelEntry,
  BuiltinSectionId,
  LayoutConfig,
} from './types';
export { ConfigError } from './types';
export { validateConfig, defineApp } from './define-app';
export { resolveItemLabel } from './item-label';
export {
  BUILTIN_SECTION_IDS,
  BUILTIN_SECTION_TITLES,
  isPanelSpec,
  resolvePanels,
  resolveSections,
} from './panel-layout';
export type { ResolvedPanel, ResolvedSection, BuiltinSection, AppPanelSection } from './panel-layout';
