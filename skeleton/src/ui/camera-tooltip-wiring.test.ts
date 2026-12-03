import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const UI_DIR = dirname(fileURLToPath(import.meta.url));
const read = (name: string): string => readFileSync(join(UI_DIR, name), 'utf8');

const shell = read('AppShell.tsx');
const side = read('SidePanel.tsx');
const list = read('RankedList.tsx');

/** Text from `const <name> = useCallback(` through the next top-level `useCallback(` or the end. */
function handlerBody(name: string): string {
  const start = shell.indexOf(`const ${name} = useCallback(`);
  if (start < 0) return '';
  const next = shell.indexOf('useCallback(', start + 30);
  return shell.slice(start, next < 0 ? undefined : next);
}

// Task 5.4. Validates: Requirements 7.2, 8.4, 8.5, 8.6, 8.7
describe('AppShell camera and tooltip wiring', () => {
  it('renders the Tooltip inside the map column and builds a controller that projects through the map', () => {
    expect(shell).toMatch(/<div className="cl-map-col">[\s\S]*<Tooltip controller=\{tooltip\} \/>[\s\S]*<\/div>\s*<SidePanel/);
    expect(shell).toContain('createTooltipController(');
    expect(shell).toContain('current.project(lngLat)');
  });

  it('moves the camera only from the ranked-list select handler (8.4, 8.5)', () => {
    expect(shell.match(/moveCameraForListSelection\(/g)).toHaveLength(1);
    expect(handlerBody('handleListSelect')).toContain('moveCameraForListSelection(');
    for (const name of ['handleSelect', 'handleClear', 'handleHover', 'handleHoverMove']) {
      expect(handlerBody(name)).not.toContain('moveCameraForListSelection');
    }
    // Reduced motion and layout come from the store and layout mode.
    const body = handlerBody('handleListSelect');
    expect(body).toContain('reducedMotion: state.reducedMotion');
    expect(body).toContain('sheetHeight: state.sheetHeight');
    expect(body).toContain('mode: view.layout');
  });

  it('passes the list handlers to SidePanel and the map pointer handler to MapShell', () => {
    expect(shell).toContain('onListSelect={handleListSelect}');
    expect(shell).toContain('onListFocus={handleListFocus}');
    expect(shell).toContain('onHoverMove={handleHoverMove}');
    expect(handlerBody('handleSelect')).toContain('select(String(id))');
  });

  it('shows the tooltip at the pointer on map hover and at the representative point on list focus (7.1, 7.2)', () => {
    expect(handlerBody('handleHoverMove')).toContain('tooltip.showAtPoint(');
    const focus = handlerBody('handleListFocus');
    expect(focus).toContain('representativePoint(feature.geometry)');
    expect(focus).toContain('tooltip.showAtLngLat(');
    expect(focus).toContain('tooltip.hide()');
    expect(shell).toContain('tooltipTextFor(cfg.getItemTooltip');
  });

  it('keeps the hover paint effect', () => {
    expect(shell).toContain('selectionOutline.hover(map, hoveredId)');
  });
});

describe('SidePanel and RankedList seams', () => {
  it('SidePanel select still stores the selection, then calls onListSelect', () => {
    expect(side).toMatch(/select\(id\);\s*onListSelect\?\.\(id\);/);
    expect(side).toContain('onFocusItem={onListFocus}');
  });

  it('RankedList reports focus on arrow moves and list focus, and clears it on blur', () => {
    expect(list).toMatch(/onHover\?\.\(target\.id\);\s*onFocusItem\?\.\(target\.id\);/);
    expect(list).toMatch(/onFocusItem\?\.\(focused\.id\)/);
    // The blur handler takes the event so it can ignore focus that stays inside the list (row actions).
    expect(list).toMatch(/onBlur=\{\([^)]*\) => \{[\s\S]*?onHover\?\.\(null\);\s*onFocusItem\?\.\(null\);/);
  });
});
