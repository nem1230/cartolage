// Sunblock target-size audit (Req 13.4). The focus ring comes from the shell-wide `.cl-shell :focus-visible`
// rule, which the skeleton audit checks; here the panels' controls must sit inside that shell and be sized.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { declaredSize, parseRules, parseTags } from '@cartolage/skeleton/testing/static-scan';

const srcDir = dirname(fileURLToPath(import.meta.url));
const rules = parseRules(readFileSync(join(srcDir, 'index.css'), 'utf8'));
const panelsDir = join(srcDir, 'panels');
const panel = (name: string): string => readFileSync(join(panelsDir, name), 'utf8');

const CONTROLS: Array<{ name: string; selectors: string[] }> = [
  { name: 'shortlist buttons (drag handle, move, remove, add, export)', selectors: ['.sb-shortlist button'] },
  { name: 'shortlist selects (phase)', selectors: ['.sb-shortlist select'] },
  { name: 'About button', selectors: ['.sb-about button'] },
];

// Panel file -> the container class that sizes its controls.
const CONTAINERS: Record<string, string> = {
  'ShortlistPanel.tsx': 'sb-shortlist',
  'AboutDrawer.tsx': 'sb-about',
};

describe('Sunblock a11y audit', () => {
  it.each(CONTROLS.map((c) => [c.name, c.selectors] as const))('%s declares at least 24 x 24 CSS px', (_n, selectors) => {
    expect({ selectors, h: declaredSize(rules, [...selectors], 'height') >= 24 }).toEqual({ selectors, h: true });
    expect({ selectors, w: declaredSize(rules, [...selectors], 'width') >= 24 }).toEqual({ selectors, w: true });
  });

  it('puts every panel button, select, and input under a sized container class', () => {
    const withControls = readdirSync(panelsDir)
      .filter((f) => f.endsWith('.tsx') && !/\.test\./.test(f))
      .filter((f) => parseTags(panel(f)).some((t) => ['button', 'select', 'input', 'textarea'].includes(t.name)))
      .sort();
    expect(withControls).toEqual(Object.keys(CONTAINERS).sort());
    for (const [file, cls] of Object.entries(CONTAINERS)) expect(panel(file), file).toContain(`className="${cls}"`);
  });
});
