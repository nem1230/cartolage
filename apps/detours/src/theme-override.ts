import type { ThemeOverridesByMode } from '@cartolage/skeleton';

/**
 * Detours per-Theme token overrides ("sunset coral" accent). `config.ts` passes this to `defineApp`
 * as `themeByMode`; `CategoryKey` and the contrast test resolve tokens from it with `resolveThemeTokens`.
 */
export const THEME_BY_MODE: ThemeOverridesByMode = {
  light: { color: { accent: '#a83506' } },
  night: { color: { accent: '#ff9466' } },
};
