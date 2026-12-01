import type { DeepPartial, DesignTokens } from '@cartolage/skeleton';

/** Detours theme override. `config.ts` passes this to `defineApp` as `theme`; `CategoryKey` merges the same value. */
export const THEME_OVERRIDE: DeepPartial<DesignTokens> | undefined = undefined;
