import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * ui-polish task 12.1 (Req 15.2, 15.3): the 25% canopy target stays out of new code. Its source is
 * now verified (`data/SOURCES.md`, the "Phoenix canopy target (25%)" row, verified Dec 2, 2026), but
 * the gate stays: new code takes the target as an input instead of hard-coding it. The City_Summary
 * takes a target as an optional input that defaults to absent; nothing here supplies one.
 *
 * Every source file is scanned, so a file added or changed by ui-polish is covered. Files that used
 * the value before ui-polish are listed below; this spec does not change them.
 */

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const SELF = 'apps/sunblock/src/canopy-target-gate.test.ts';

const SCAN_DIRS = ['apps/sunblock/src', 'apps/detours/src', 'skeleton/src', 'data/pipelines/sunblock'];
const SCAN_EXT = /\.(ts|tsx|mjs|js)$/;

/**
 * Pre-existing uses of the canopy target, repo-relative. Source and verification status:
 * `data/SOURCES.md` row "Phoenix canopy target (25%)" (verified).
 */
const ALLOWLIST: ReadonlySet<string> = new Set([
  'apps/sunblock/src/recommendation/canopy-gap.ts', // defines TARGET_CANOPY_PERCENTAGE
  'apps/sunblock/src/recommendation/recommend.test.ts', // imports it to test canopyGapOf
  'apps/sunblock/src/panels/about-facts.test.ts', // invented manifest fixture with value 25
  'data/pipelines/sunblock/build.mjs', // writes the constant into manifest.json
  'data/pipelines/sunblock/build-outputs.test.ts', // manifest fixture passes 25 to buildManifest
]);

const IMPORTS_TARGET_CONSTANT = /\bTARGET_CANOPY_PERCENTAGE\b/;
/** Numeric literal 25 that is not part of a larger number (0.25, 125, 25.5, 2500). */
const TWENTY_FIVE = /(?<![\d.])25(?![\d]|\.\d)/;
const TARGET_WORDS = /\b\w*(target|goal)\w*/i;
const CANOPY_25_PERCENT = /canopy[^\n]*(?<![\d.])25\s*%|(?<![\d.])25\s*%\s*(canopy|target|goal)/i;

/** Returns the reasons a source text uses the canopy target; empty when clean. */
function findCanopyTargetUses(text: string): string[] {
  const reasons: string[] = [];
  text.split('\n').forEach((line, i) => {
    const n = i + 1;
    if (IMPORTS_TARGET_CONSTANT.test(line)) reasons.push(`line ${n}: references TARGET_CANOPY_PERCENTAGE`);
    if (TARGET_WORDS.test(line) && TWENTY_FIVE.test(line)) reasons.push(`line ${n}: hard-codes 25 as a target`);
    if (CANOPY_25_PERCENT.test(line)) reasons.push(`line ${n}: hard-codes a 25% canopy figure`);
  });
  return reasons;
}

function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist') continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else if (SCAN_EXT.test(name)) out.push(p);
  }
  return out;
}

const files = SCAN_DIRS.flatMap((d) => walk(join(ROOT, d))).map((p) => relative(ROOT, p));

describe('canopy target gate', () => {
  it('flags the target constant and hard-coded 25 targets', () => {
    expect(findCanopyTargetUses("import { TARGET_CANOPY_PERCENTAGE } from './x';")).toHaveLength(1);
    expect(findCanopyTargetUses('const target = 25;')).toHaveLength(1);
    expect(findCanopyTargetUses('const canopyGoal: number = 25;')).toHaveLength(1);
    expect(findCanopyTargetUses('label: "25% canopy"')).toHaveLength(1);
  });

  it('ignores unrelated numbers', () => {
    expect(findCanopyTargetUses('const gap = 125;')).toEqual([]);
    expect(findCanopyTargetUses('const target = 0.25;')).toEqual([]);
    expect(findCanopyTargetUses('const padding = 25;')).toEqual([]);
    expect(findCanopyTargetUses('const target = undefined;')).toEqual([]);
  });

  it('scans source files', () => {
    expect(files.length).toBeGreaterThan(0);
    expect(files).toContain('apps/sunblock/src/recommendation/canopy-gap.ts');
  });

  it('allowlists only files that exist', () => {
    for (const f of ALLOWLIST) expect(existsSync(join(ROOT, f)), f).toBe(true);
  });

  it('keeps the target out of every file outside the allowlist', () => {
    const offenders = files
      .filter((f) => f !== SELF && !ALLOWLIST.has(f))
      .flatMap((f) => findCanopyTargetUses(readFileSync(join(ROOT, f), 'utf8')).map((r) => `${f}: ${r}`));
    expect(offenders).toEqual([]);
  });

  it('keeps one verified SOURCES.md row for the target, with its URL', () => {
    const rows = readFileSync(join(ROOT, 'data/SOURCES.md'), 'utf8')
      .split('\n')
      .filter((l) => /Phoenix canopy target \(25%\)/.test(l));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toContain('✅');
    expect(rows[0]).toContain('https://www.phoenix.gov/parks/parks/urban-forest');
    expect(rows[0]).toMatch(/Verified Dec 2, 2026/);
    expect(rows[0]).not.toMatch(/unverified/i);
    expect(rows[0]).not.toContain('⚠️');
    // No leftover row for the old, unverified wording.
    expect(readFileSync(join(ROOT, 'data/SOURCES.md'), 'utf8')).not.toMatch(/Master Plan, 25% canopy goal/);
  });
});
