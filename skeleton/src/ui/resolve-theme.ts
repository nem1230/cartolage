import type { ShellTheme } from './store';
import { lightTokens, mergeTokens, nightMapTokens } from './tokens';
import type { DeepPartial, DesignTokens } from './tokens';

/** Per-Theme token overrides. Each entry applies to that Theme only. */
export interface ThemeOverridesByMode {
  light?: DeepPartial<DesignTokens>;
  night?: DeepPartial<DesignTokens>;
}

/** The theme-related slice of an app config. */
export interface ThemeConfig {
  /** Applied to both Themes. */
  theme?: DeepPartial<DesignTokens>;
  /** Applied to one Theme, after `theme`. */
  themeByMode?: ThemeOverridesByMode;
}

/**
 * Resolves the tokens for one Theme: the skeleton default for that Theme, then `config.theme`,
 * then `config.themeByMode[theme]`. Pure; inputs are not mutated.
 */
export function resolveThemeTokens(theme: ShellTheme, config?: ThemeConfig): DesignTokens {
  const base = theme === 'night' ? nightMapTokens : lightTokens;
  return mergeTokens(mergeTokens(base, config?.theme), config?.themeByMode?.[theme]);
}
