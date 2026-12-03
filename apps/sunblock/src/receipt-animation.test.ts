// Score_Receipt assemble (night) and grow (light) animation (Req 25.10, 25.11, 12.1). Scans index.css.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('./index.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const tractCard = readFileSync(new URL('./panels/TractCard.tsx', import.meta.url), 'utf8');

const TOKEN_MS: Record<string, number> = { fast: 150, base: 250, slow: 600 };
const MAX_TOTAL_MS = 600;
/** The model has four factors; the last rule covers any further segment. */
const SEGMENT_COUNT = 8;

interface Rule {
  selectors: string[];
  body: string;
}

function rules(): Rule[] {
  const out: Rule[] = [];
  const outsideMedia = css.split('@media')[0] ?? '';
  for (const m of outsideMedia.matchAll(/([^{}@]+)\{([^{}]*)\}/g)) {
    out.push({ selectors: (m[1] ?? '').split(',').map((s) => s.trim()), body: m[2] ?? '' });
  }
  return out;
}

function tokenMs(expr: string): number {
  const m = /var\(--cl-motion-(fast|base|slow)\)/.exec(expr);
  return TOKEN_MS[m?.[1] ?? ''] ?? Number.NaN;
}

/** Evaluates `var(--cl-motion-X)` or `calc(var(--cl-motion-X) * n)` against the token values. */
function delayMs(value: string): number {
  const calc = /^calc\(\s*(var\(--cl-motion-\w+\))\s*\*\s*([\d.]+)\s*\)$/.exec(value.trim());
  if (calc) return tokenMs(calc[1] ?? '') * Number(calc[2]);
  return 0;
}

const themed = (theme: string, pseudo = ''): string => `.cl-shell[data-theme='${theme}'] .sb-receipt-seg${pseudo}`;

/** Longest delay applying to the segment at 1-based `position` under `theme`. */
function delayFor(theme: string, position: number): number {
  let delay = 0;
  for (const rule of rules()) {
    const value = /animation-delay:\s*([^;]+);/.exec(rule.body)?.[1];
    if (value === undefined) continue;
    for (const sel of rule.selectors) {
      const m = /^\.cl-shell\[data-theme='(\w+)'\] \.sb-receipt-seg:nth-child\((?:(\d+)|n \+ (\d+))\)$/.exec(sel);
      if (m?.[1] !== theme) continue;
      const exact = m[2] !== undefined && Number(m[2]) === position;
      const from = m[3] !== undefined && position >= Number(m[3]);
      if (exact || from) delay = delayMs(value);
    }
  }
  return delay;
}

function animationRule(theme: string): Rule {
  const rule = rules().find((r) => r.selectors.includes(themed(theme)) && /animation:/.test(r.body));
  if (!rule) throw new Error(`no animation rule for ${theme}`);
  return rule;
}

describe('Score_Receipt animation CSS', () => {
  it.each([
    ['night', 'sb-receipt-assemble'],
    ['light', 'sb-receipt-grow'],
  ])('defines keyframes and a %s-scoped animation using %s', (theme, name) => {
    expect(css).toMatch(new RegExp(`@keyframes ${name}\\b`));
    const body = animationRule(theme).body;
    expect(body).toMatch(new RegExp(`animation:\\s*${name}\\b`));
  });

  it('animates transform and opacity only, with from-keyframes that end on the static state', () => {
    const frames = [...css.matchAll(/@keyframes sb-receipt-[\w-]+\s*\{([\s\S]*?\})\s*\}/g)].map((m) => m[1] ?? '');
    expect(frames.length).toBeGreaterThanOrEqual(3);
    for (const frame of frames) {
      expect(frame).toMatch(/^\s*from\s*\{/);
      expect(frame).not.toMatch(/\bto\s*\{/);
      const props = [...frame.matchAll(/([\w-]+)\s*:/g)].map((m) => m[1]);
      for (const p of props) expect(['opacity', 'transform']).toContain(p);
    }
  });

  it.each(['night', 'light'])('uses token durations only (no literals) for %s', (theme) => {
    const body = animationRule(theme).body;
    expect(body).toMatch(/var\(--cl-motion-(base|slow)\)/);
    expect(body).toMatch(/\bboth\b/);
    expect(body).not.toMatch(/(?<![\w-])\d*\.?\d+m?s\b/);
    for (const m of css.matchAll(/animation-delay:\s*([^;]+);/g)) {
      expect(m[1]).toMatch(/^calc\(var\(--cl-motion-fast\) \* [\d.]+\)$/);
    }
  });

  it.each(['night', 'light'])('finishes every %s segment within 600 ms (delay + duration)', (theme) => {
    const duration = tokenMs(animationRule(theme).body);
    expect(duration).toBeLessThanOrEqual(MAX_TOTAL_MS);
    for (let position = 1; position <= SEGMENT_COUNT; position += 1) {
      expect(delayFor(theme, position) + duration, `${theme} segment ${position}`).toBeLessThanOrEqual(MAX_TOTAL_MS);
    }
    expect(delayFor(theme, 2)).toBeGreaterThan(delayFor(theme, 1));
  });

  it('turns animation off under reduced motion so the from-keyframes end state shows at once', () => {
    const reduced = css.split('@media (prefers-reduced-motion: reduce)').slice(1).join('\n');
    expect(reduced).toMatch(/animation:\s*none/);
  });

  it('keeps width as the only inline style on segments and replays per tract', () => {
    expect(tractCard).toContain('style={{ width: percent(seg.widthFraction) }}');
    expect(tractCard.match(/style=\{\{/g)).toHaveLength(3);
    expect(tractCard).toMatch(/<div key=\{tract\.id\} className="sb-receipt-bar"/);
  });
});
