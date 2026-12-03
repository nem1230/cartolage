import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { defaultOrnaments } from '../ui/ornament/defaults';
import { decorateSvg } from '../ui/ornament/Ornament';
import { ORNAMENT_ACCENT_VAR, ORNAMENT_ROLES } from '../ui/ornament/types';

// Feature: ui-polish, Property 17: Skeleton default ornaments use no banned words
// **Validates: Requirements 22.1, 24.2**
//
// This file lives under skeleton/src/testing/ because the boundary test skips that directory;
// the banned word list below would otherwise trip it.

const THEMES = ['light', 'night'] as const;
const NUM_RUNS = 200;

/** Req 22.1 and 24.2 words, plus the extra words the boundary test bans. */
const BANNED_WORDS = [
  'tree',
  'trees',
  'canopy',
  'tract',
  'tracts',
  'solar',
  'restaurant',
  'restaurants',
  'review',
  'reviews',
  'tripadvisor',
  'itinerary',
  'itineraries',
  'sunblock',
  'detours',
  'nrel',
  'pvwatts',
  'overpass',
  'foursquare',
  'yelp',
] as const;

/** Whole-word, case-insensitive match, as in the boundary test (so "contract" is fine). */
const WHOLE_WORD = new RegExp(`\\b(?:${BANNED_WORDS.join('|')})\\b`, 'gi');

/**
 * Stricter pass for identifiers: split on non-letters and camelCase humps, then compare each
 * token. Catches `tree_1`, `canopyLeaf`, and `SunblockMark`, which `\b` would miss.
 */
function tokens(text: string): string[] {
  return text
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .split(/[^A-Za-z]+/)
    .filter((t) => t.length > 0)
    .map((t) => t.toLowerCase());
}

const BANNED_SET: ReadonlySet<string> = new Set(BANNED_WORDS);

/** Returns every banned word found in `text`, by either whole-word or token match. */
function findBannedWords(text: string): string[] {
  const found = new Set<string>();
  for (const m of text.matchAll(WHOLE_WORD)) found.add(m[0].toLowerCase());
  for (const t of tokens(text)) if (BANNED_SET.has(t)) found.add(t);
  return [...found];
}

const ORNAMENT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'ui', 'ornament');

/** Non-test files in the ornament directory: names and contents are default-ornament copy. */
const ornamentSources = readdirSync(ORNAMENT_DIR)
  .filter((name) => !/\.test\.tsx?$/.test(name))
  .map((name) => ({ name, text: readFileSync(join(ORNAMENT_DIR, name), 'utf8') }));

const themeArb = fc.constantFrom(...THEMES);
const roleArb = fc.constantFrom(...ORNAMENT_ROLES);

describe('Feature: ui-polish, Property 17: Skeleton default ornaments use no banned words', () => {
  it('every default asset (svg, comments, ids, classes, aria text, map size keys) has no banned word', () => {
    fc.assert(
      fc.property(themeArb, roleArb, (theme, role) => {
        const asset = defaultOrnaments[theme][role];
        const text = [role, ...Object.keys(asset), asset.svg, JSON.stringify(asset.mapSize ?? {})].join('\n');
        expect(findBannedWords(text), `${theme}/${role}`).toEqual([]);
        // The markup the Shell actually renders (decorated with aria attributes) is clean too.
        expect(findBannedWords(decorateSvg(asset.svg)), `${theme}/${role} decorated`).toEqual([]);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('every theme defines every role, so the scan above covers all assets', () => {
    for (const theme of THEMES) {
      expect(Object.keys(defaultOrnaments[theme]).sort()).toEqual([...ORNAMENT_ROLES].sort());
    }
  });

  it('ornament file names, identifiers, and comments have no banned word', () => {
    expect(ornamentSources.length).toBeGreaterThan(0);
    fc.assert(
      fc.property(fc.constantFrom(...ornamentSources), (source) => {
        expect(findBannedWords(source.name), source.name).toEqual([]);
        expect(findBannedWords(source.text), source.name).toEqual([]);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('the accent custom property name is generic', () => {
    expect(findBannedWords(ORNAMENT_ACCENT_VAR)).toEqual([]);
  });

  it('the scanner detects a banned word planted in an svg, in any case and position', () => {
    const wordArb = fc.constantFrom(...BANNED_WORDS);
    const caseArb = fc.constantFrom<(s: string) => string>(
      (s) => s,
      (s) => s.toUpperCase(),
      (s) => s[0]!.toUpperCase() + s.slice(1),
    );
    const sepArb = fc.constantFrom('-', '_', ' ', '"', ':');
    fc.assert(
      fc.property(themeArb, roleArb, wordArb, caseArb, sepArb, fc.nat(), (theme, role, word, fmt, sep, at) => {
        const svg = defaultOrnaments[theme][role].svg;
        const pos = at % (svg.length + 1);
        const planted = `${svg.slice(0, pos)}<!--${sep}${fmt(word)}${sep}-->${svg.slice(pos)}`;
        // Planting inside a tag would corrupt markup, but the scanner works on raw text.
        expect(findBannedWords(planted)).toContain(word);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('whole-word matching does not flag substrings such as "contract"', () => {
    expect(findBannedWords('contract subtract abstract')).toEqual([]);
  });
});
