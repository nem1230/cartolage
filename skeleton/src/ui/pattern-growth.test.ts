// Pattern growth for the divider ornament (Req 24.9, 24.13): token duration within 1,000 ms,
// transform and opacity only, end state kept, and no animation under reduced motion.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { lightTokens } from './tokens';

const here = dirname(fileURLToPath(import.meta.url));
const css = readFileSync(join(here, 'shell.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const MAX_GROWTH_MS = 1000;

function block(source: string, header: RegExp): string {
  const start = source.search(header);
  expect(start).toBeGreaterThanOrEqual(0);
  const open = source.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    if (source[i] === '}') depth -= 1;
    if (depth === 0) return source.slice(open + 1, i);
  }
  throw new Error('unbalanced block');
}

describe('divider pattern growth', () => {
  it('grows the divider pattern with the slow token, which is within 1,000 ms', () => {
    const rule = block(css, /\.cl-divider > svg\s*\{\s*transform-origin/);
    expect(rule).toMatch(/animation:\s*cl-pattern-grow var\(--cl-motion-slow\) ease-out both;/);
    expect(Number.parseInt(lightTokens.motion.slow, 10)).toBeLessThanOrEqual(MAX_GROWTH_MS);
  });

  it('animates transform and opacity only, from nothing to the full pattern', () => {
    const keyframes = block(css, /@keyframes cl-pattern-grow/);
    const props = [...keyframes.matchAll(/([a-z-]+)\s*:/g)].map((m) => m[1]);
    expect(new Set(props)).toEqual(new Set(['transform', 'opacity']));
    expect(block(keyframes, /from/)).toMatch(/scaleX\(0\)/);
    expect(block(keyframes, /to/)).toMatch(/scaleX\(1\)[\s\S]*opacity:\s*1/);
  });

  it('switches the growth off under reduced motion so the end state shows', () => {
    const reduced = css.split('@media (prefers-reduced-motion: reduce)').slice(1).join('\n');
    expect(reduced).toMatch(/\.cl-divider > svg\s*\{\s*animation:\s*none;/);
  });
});
