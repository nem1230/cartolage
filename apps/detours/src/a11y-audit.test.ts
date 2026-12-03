// Detours focus ring and target-size audit (Req 13.2, 13.4, 19.9, 19.12). Reads the stylesheet and
// the panel sources from disk. The shared scan helpers come from the skeleton testing export.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { declaredSize, parseRules, parseTags } from '@cartolage/skeleton/testing/static-scan';

const srcDir = dirname(fileURLToPath(import.meta.url));
const rules = parseRules(readFileSync(join(srcDir, 'index.css'), 'utf8'));
const panel = (name: string): string => readFileSync(join(srcDir, 'panels', name), 'utf8');

/** Each control kind the app renders, with the selectors that size it. */
const CONTROLS: Array<{ name: string; selectors: string[] }> = [
  { name: 'itinerary buttons (move, grip, add, remove, auto-plan, export)', selectors: ['.detours-itinerary button'] },
  { name: 'itinerary selects (move-to-day, add-to-day)', selectors: ['.detours-itinerary select'] },
  { name: 'confirm buttons', selectors: ['.detours-confirm button'] },
  { name: 'ranked-list row action button', selectors: ['.detours-row-action button'] },
  { name: 'radius slider', selectors: [".radius-control input[type='range']"] },
  { name: 'day radio label', selectors: ['.detours-day-choice'] },
];

describe('Detours a11y audit', () => {
  it.each(CONTROLS.map((c) => [c.name, c.selectors] as const))('%s declares at least 24 x 24 CSS px', (_n, selectors) => {
    expect({ selectors, h: declaredSize(rules, [...selectors], 'height') >= 24 }).toEqual({ selectors, h: true });
    expect({ selectors, w: declaredSize(rules, [...selectors], 'width') >= 24 }).toEqual({ selectors, w: true });
  });

  it('gives each control kind it renders an explicit :focus-visible ring', () => {
    const ring = rules
      .filter((r) => r.selectors.some((s) => s.includes(':focus-visible')))
      .flatMap((r) => r.selectors);
    for (const needed of [
      '.radius-control input:focus-visible',
      '.detours-itinerary button:focus-visible',
      '.detours-itinerary input:focus-visible',
      '.detours-itinerary select:focus-visible',
      '.detours-itinerary a:focus-visible',
      '.detours-confirm button:focus-visible',
      '.detours-row-action button:focus-visible',
      '.detours-attribution a:focus-visible',
    ]) {
      expect(ring).toContain(needed);
    }
  });

  // A control is sized and ringed by its container class, so each panel that renders one must carry
  // that class (or be rendered by the panel that does).
  it('renders every button, select, and input inside a covered container', () => {
    const itinerary = panel('ItineraryPanel.tsx');
    expect(itinerary).toContain('className="detours-itinerary"');
    expect(itinerary).toContain('className="detours-confirm"');
    expect(itinerary).toContain("from './ItineraryRow'");
    expect(panel('RadiusControl.tsx')).toContain('className="radius-control"');
    const controlFiles = ['ItineraryPanel.tsx', 'ItineraryRow.tsx', 'RadiusControl.tsx', 'DetoursControls.tsx', 'PlacePanel.tsx', 'LiveAttribution.tsx', 'CategoryKey.tsx'];
    const withControls = controlFiles.filter((f) => parseTags(panel(f)).some((t) => ['button', 'select', 'input', 'textarea'].includes(t.name)));
    expect(withControls.sort()).toEqual(['ItineraryPanel.tsx', 'ItineraryRow.tsx', 'RadiusControl.tsx']);
  });

  it('sizes the row-action button through its own container class', () => {
    expect(panel('PlaceRowAction.tsx')).toContain('className="detours-row-action"');
  });

  it('leaves inline links as the only unsized interactive elements', () => {
    // PlacePanel and LiveAttribution render only text links (WCAG 2.5.8 inline exception).
    for (const f of ['PlacePanel.tsx', 'LiveAttribution.tsx']) {
      const tags = parseTags(panel(f)).filter((t) => ['button', 'select', 'input'].includes(t.name));
      expect(tags, f).toEqual([]);
    }
  });
});
