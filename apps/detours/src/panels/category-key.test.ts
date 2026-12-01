import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { lightTokens, nightMapTokens, useShellStore } from '@cartolage/skeleton';
import { CATEGORY_PALETTE } from '../adapters/place-item';
import { CategoryKey } from './CategoryKey';

function swatchColors(html: string): string[] {
  const out: string[] = [];
  const re = /<span aria-hidden="true" style="([^"]*)"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const bg = /background-color:([^;"]+)/.exec(m[1] ?? '');
    out.push(bg?.[1] ?? '');
  }
  return out;
}

afterEach(() => {
  useShellStore.setState({ theme: 'light' });
});

describe('CategoryKey', () => {
  it('labels the list and lists Food before Attraction', () => {
    const html = renderToStaticMarkup(createElement(CategoryKey));
    expect(html).toContain('aria-label="Marker colors"');
    expect(html.indexOf('Food')).toBeGreaterThan(-1);
    expect(html.indexOf('Attraction')).toBeGreaterThan(html.indexOf('Food'));
  });

  it('uses the light palette colors for the swatches', () => {
    useShellStore.setState({ theme: 'light' });
    const palette = lightTokens.palettes[CATEGORY_PALETTE];
    const html = renderToStaticMarkup(createElement(CategoryKey));
    expect(swatchColors(html)).toEqual([palette[0], palette[1]]);
  });

  it('uses the night palette colors for the swatches', () => {
    useShellStore.setState({ theme: 'night' });
    const palette = nightMapTokens.palettes[CATEGORY_PALETTE];
    const html = renderToStaticMarkup(createElement(CategoryKey));
    expect(swatchColors(html)).toEqual([palette[0], palette[1]]);
  });

  it('differs between themes only if the palettes differ', () => {
    const light = lightTokens.palettes[CATEGORY_PALETTE];
    const night = nightMapTokens.palettes[CATEGORY_PALETTE];
    useShellStore.setState({ theme: 'light' });
    const lightColors = swatchColors(renderToStaticMarkup(createElement(CategoryKey)));
    useShellStore.setState({ theme: 'night' });
    const nightColors = swatchColors(renderToStaticMarkup(createElement(CategoryKey)));
    const palettesDiffer = light[0] !== night[0] || light[1] !== night[1];
    expect(lightColors.join() !== nightColors.join()).toBe(palettesDiffer);
  });
});
