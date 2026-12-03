import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CATEGORY_CODE } from '../adapters/place-item';
import { CategoryKey } from './CategoryKey';

const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'index.css'), 'utf8');

/** Categorical token indexes named by the swatch classes, in list order. */
function swatchIndexes(html: string): number[] {
  return [...html.matchAll(/<span aria-hidden="true" class="detours-key-swatch detours-key-swatch-(\d+)"/g)].map((m) =>
    Number(m[1]),
  );
}

describe('CategoryKey', () => {
  it('labels the list and lists Food before Attraction', () => {
    const html = renderToStaticMarkup(createElement(CategoryKey));
    expect(html).toContain('aria-label="Marker colors"');
    expect(html.indexOf('Food')).toBeGreaterThan(-1);
    expect(html.indexOf('Attraction')).toBeGreaterThan(html.indexOf('Food'));
  });

  it('uses the first two categorical colors, Food then Attraction', () => {
    const html = renderToStaticMarkup(createElement(CategoryKey));
    expect(swatchIndexes(html)).toEqual([CATEGORY_CODE.food, CATEGORY_CODE.attractions]);
    expect([CATEGORY_CODE.food, CATEGORY_CODE.attractions]).toEqual([0, 1]);
  });

  // The swatch color moved from an inline style to a class so it follows the Theme through the
  // `--cl-categorical-N` tokens (Req 6.10); both Themes are covered because the tokens are per Theme.
  it.each([0, 1])('colors swatch %i from the categorical token in the stylesheet', (index) => {
    expect(css).toMatch(
      new RegExp(`\\.detours-key-swatch-${index}\\s*\\{\\s*background-color:\\s*var\\(--cl-categorical-${index}\\);\\s*\\}`),
    );
  });

  it('sets no inline style', () => {
    expect(renderToStaticMarkup(createElement(CategoryKey))).not.toContain('style=');
  });
});
