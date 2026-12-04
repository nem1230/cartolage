/** Local `vite preview` servers that `playwright.demo.config.ts` starts when no URL is given. */
export const LOCAL_HOST = '127.0.0.1';
export const LOCAL_SUNBLOCK_PORT = 4183;
export const LOCAL_DETOURS_PORT = 4184;

const envUrl = (name: string): string | undefined => {
  const value = process.env[name]?.trim();
  return value === undefined || value === '' ? undefined : value;
};

const sunblockEnv = envUrl('DEMO_SUNBLOCK_URL');
const detoursEnv = envUrl('DEMO_DETOURS_URL');

export const SUNBLOCK_URL = sunblockEnv ?? `http://${LOCAL_HOST}:${LOCAL_SUNBLOCK_PORT}`;
export const DETOURS_URL = detoursEnv ?? `http://${LOCAL_HOST}:${LOCAL_DETOURS_PORT}`;

/** True when the app runs on the local preview server rather than a URL from the environment. */
export const SUNBLOCK_IS_LOCAL = sunblockEnv === undefined;
export const DETOURS_IS_LOCAL = detoursEnv === undefined;
