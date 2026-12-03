// Build-time flags the skeleton reads through `import.meta.env`. The apps build with Vite, which
// replaces them; the skeleton's own tsconfig does not load the Vite client types.
interface ImportMetaEnv {
  /** '1' only for the end-to-end build; enables the test-only map hook. Never set in production. */
  readonly VITE_E2E?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
