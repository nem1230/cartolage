// Motion audit (Req 10.4, 12.1, 12.2, 12.5, 24.9): CSS durations come from tokens only, and
// reduced motion switches every transition and animation off. Reads CSS from disk.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '..', '..', '..');

function listCss(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist') continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...listCss(full));
    else if (name.endsWith('.css')) out.push(full);
  }
  return out;
}

const cssFiles = [
  ...listCss(join(repoRoot, 'skeleton', 'src')),
  ...listCss(join(repoRoot, 'apps', 'sunblock', 'src')),
  ...listCss(join(repoRoot, 'apps', 'detours', 'src')),
];

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

/** Declarations whose property is a transition or animation timing property. */
const TIMING_DECL = /(^|[;{\s])(transition(?:-duration|-delay)?|animation(?:-duration|-delay)?)\s*:\s*([^;}]*)/g;
const LITERAL_TIME = /(?<![\w-])-?\d*\.?\d+(?:ms|s)\b/g;

describe('motion audit: CSS files', () => {
  it('finds the skeleton and both app stylesheets', () => {
    const rel = cssFiles.map((f) => relative(repoRoot, f));
    expect(rel).toContain(join('skeleton', 'src', 'ui', 'shell.css'));
    expect(rel).toContain(join('apps', 'sunblock', 'src', 'index.css'));
    expect(rel).toContain(join('apps', 'detours', 'src', 'index.css'));
  });

  it('uses no literal durations in transitions or animations (80ms stagger delay and zero allowed)', () => {
    const violations: string[] = [];
    for (const file of cssFiles) {
      const css = stripComments(readFileSync(file, 'utf8'));
      for (const m of css.matchAll(TIMING_DECL)) {
        const prop = m[2] ?? '';
        const value = m[3] ?? '';
        for (const t of value.matchAll(LITERAL_TIME)) {
          const literal = t[0];
          const isZero = /^0*\.?0+(ms|s)$/.test(literal);
          const isStaggerDelay = literal === '80ms' && prop.endsWith('delay');
          if (!isZero && !isStaggerDelay) violations.push(`${relative(repoRoot, file)}: ${prop}: ${value.trim()}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it('references only fast, base, or slow motion tokens', () => {
    const bad: string[] = [];
    for (const file of cssFiles) {
      const css = stripComments(readFileSync(file, 'utf8'));
      for (const m of css.matchAll(/var\(--cl-motion-([\w-]+)/g)) {
        if (!['fast', 'base', 'slow'].includes(m[1] ?? '')) bad.push(`${relative(repoRoot, file)}: ${m[0]}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('keeps every @keyframes animation switched off under reduced motion in its stylesheet', () => {
    for (const file of cssFiles) {
      const css = stripComments(readFileSync(file, 'utf8'));
      if (!/@keyframes/.test(css)) continue;
      const reduced = css.split('@media (prefers-reduced-motion: reduce)').slice(1).join('\n');
      expect(reduced, relative(repoRoot, file)).toMatch(/animation:\s*none/);
    }
  });

  it.each([
    ['skeleton/src/ui/shell.css'],
    ['apps/sunblock/src/index.css'],
    ['apps/detours/src/index.css'],
  ])('%s has a reduced-motion block that turns transitions and animations off', (path) => {
    const css = stripComments(readFileSync(join(repoRoot, path), 'utf8'));
    const start = css.indexOf('@media (prefers-reduced-motion: reduce)');
    expect(start).toBeGreaterThanOrEqual(0);
    const blocks = css.split('@media (prefers-reduced-motion: reduce)').slice(1).join('\n');
    expect(blocks).toMatch(/transition:\s*none/);
    expect(blocks).toMatch(/animation:\s*none/);
    // A catch-all selector (not one component) so new animations are covered by default.
    expect(blocks).toMatch(/\*::after\s*\{|\*\s*::after\s*\{/);
  });

  it('shimmer and loader have static end states under reduced motion', () => {
    const css = stripComments(readFileSync(join(repoRoot, 'skeleton/src/ui/shell.css'), 'utf8'));
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.cl-skeleton-row \{[^}]*background-image: none[^}]*animation: none/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.cl-loader > svg \{[^}]*animation: none[^}]*transform: none/);
  });
});

describe('motion audit: live preference change (Req 12.5)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('flips reducedMotion on change events and keeps other store state', async () => {
    let onChange: ((event: { matches: boolean }) => void) | undefined;
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener: (_type: string, listener: (event: { matches: boolean }) => void) => {
        onChange = listener;
      },
    }));
    vi.resetModules();
    const { useShellStore } = await import('./store');
    const before = useShellStore.getState();
    expect(before.reducedMotion).toBe(false);
    useShellStore.getState().cycleSheet();
    const sheetHeight = useShellStore.getState().sheetHeight;
    onChange?.({ matches: true });
    expect(useShellStore.getState().reducedMotion).toBe(true);
    expect(useShellStore.getState().sheetHeight).toBe(sheetHeight);
    onChange?.({ matches: false });
    expect(useShellStore.getState().reducedMotion).toBe(false);
    expect(useShellStore.getState().sheetHeight).toBe(sheetHeight);
  });
});
