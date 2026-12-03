import type { ThemeOverridesByMode } from '@cartolage/skeleton';

/**
 * Sunblock per-Theme token overrides ("shade teal" accent). `config.ts` passes this to `defineApp`
 * as `themeByMode`; the contrast test resolves tokens from it with `resolveThemeTokens`.
 */
export const THEME_BY_MODE: ThemeOverridesByMode = {
  light: { color: { accent: '#0f6c73' } },
  night: { color: { accent: '#5fd0cf' } },
};
