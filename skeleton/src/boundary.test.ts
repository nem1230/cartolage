import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Validates: Requirements 8.8

const SRC_DIR = dirname(fileURLToPath(import.meta.url));
const SELF = fileURLToPath(import.meta.url);
const TESTING_DIR = join(SRC_DIR, 'testing') + sep;

// Whole-word matches so words such as "contract" do not trip "tract".
const BANNED_WORDS =
  /\b(tracts?|canopy|solar|restaurants?|reviews?|itinerar(?:y|ies)|tripadvisor|nrel|pvwatts|overpass|foursquare|yelp)\b/gi;

const BANNED_IMPORT_PATHS = [/apps\//, /@cartolage\/sunblock/, /@cartolage\/detours/];

function listFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    return entry.isDirectory() ? listFiles(full) : [full];
  });
}

function scan(): string[] {
  const violations: string[] = [];
  const files = listFiles(SRC_DIR).filter((f) => f !== SELF && !f.startsWith(TESTING_DIR));
  for (const file of files) {
    const rel = relative(SRC_DIR, file);
    const lines = readFileSync(file, 'utf8').split('\n');
    lines.forEach((line, i) => {
      const where = `${rel}:${i + 1}`;
      const isImport = /\b(?:import|export)\b.*\bfrom\b|\bimport\s*\(|\brequire\s*\(/.test(line);
      if (isImport && BANNED_IMPORT_PATHS.some((re) => re.test(line))) {
        violations.push(`${where} banned import path: ${line.trim()}`);
      }
      for (const m of line.matchAll(BANNED_WORDS)) {
        violations.push(`${where} banned word "${m[0]}"`);
      }
    });
  }
  return violations;
}

describe('skeleton boundary', () => {
  it('scans at least one source file', () => {
    const files = listFiles(SRC_DIR).filter((f) => f !== SELF && !f.startsWith(TESTING_DIR));
    expect(files.length).toBeGreaterThan(0);
  });

  it('contains no app imports and no domain vocabulary', () => {
    expect(scan()).toEqual([]);
  });
});
