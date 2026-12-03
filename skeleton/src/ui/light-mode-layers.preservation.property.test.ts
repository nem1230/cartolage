import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { resolveActiveLayerId } from '../layers/active-layer';
import {
  createLayersRig,
  LAYERS_SOURCE_ID,
  layersFixtureData,
  loadedEventSequenceArb,
  pickSequenceArb,
  registeredLayersArb,
  newSelectionOutline,
} from '../testing/light-mode-layers';
import type { LayersRig, RegisteredLayerSpec } from '../testing/light-mode-layers';
import { legacyApplyPickedLayerEffect, legacyMountEffect } from './mount-gating.legacy';
import type { LegacyMountState } from './mount-gating.legacy';

// Preservation for light-mode-layers-invisible, observed on UNFIXED code with isStyleLoaded() true throughout
// (so NOT isBugCondition). Feature: light-mode-layers-invisible, Property 2: Preservation
// **Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6**

const result = { adapterId: LAYERS_SOURCE_ID, data: layersFixtureData };

function start(specs: readonly RegisteredLayerSpec[]): { rig: LayersRig; state: LegacyMountState; stop: () => void } {
  const rig = createLayersRig(specs);
  const state: LegacyMountState = {
    results: [result],
    layerRegistry: rig.registry,
    selectionOutline: newSelectionOutline(),
    activeLayerId: null,
    selectedId: null,
  };
  const stop = legacyMountEffect(rig.asMap, () => state);
  return { rig, state, stop };
}

const visibleIds = (rig: LayersRig): string[] =>
  rig.ids.filter((id) => rig.map.getLayoutProperty(id, 'visibility') !== 'none');

const visibilityMap = (rig: LayersRig): Record<string, unknown> =>
  Object.fromEntries(rig.ids.map((id) => [id, rig.map.getLayoutProperty(id, 'visibility')]));

describe('light-mode-layers preservation (unfixed gating, style already loaded)', () => {
  it('3.2 / 3.3 / 3.4: mounts each source and layer once with exactly one visible layer (the resolved default)', () => {
    fc.assert(
      fc.property(registeredLayersArb, (specs) => {
        const { rig, stop } = start(specs);
        stop();
        expect(rig.addSourceCalls.get(LAYERS_SOURCE_ID)).toBe(1);
        for (const id of rig.ids) expect(rig.addLayerCalls.get(id)).toBe(1);
        expect(rig.map.layerIds()).toEqual(expect.arrayContaining(rig.ids));
        const expected = resolveActiveLayerId(rig.registry.list(), null);
        expect(visibleIds(rig)).toEqual([expected]);
      }),
    );
  });

  it('3.1: resetStyle() then style.load with data present re-mounts everything with the same visibility', () => {
    fc.assert(
      fc.property(registeredLayersArb, (specs) => {
        const { rig, stop } = start(specs);
        const before = visibilityMap(rig);
        rig.map.resetStyle();
        const after = visibilityMap(rig);
        stop();
        expect(rig.map.layerIds()).toEqual(expect.arrayContaining(rig.ids));
        expect(after).toEqual(before);
        expect(rig.addSourceCalls.get(LAYERS_SOURCE_ID)).toBe(2);
        for (const id of rig.ids) expect(rig.addLayerCalls.get(id)).toBe(2);
      }),
    );
  });

  it('3.2: repeated mount adds each source and layer once and updates through setData', () => {
    fc.assert(
      fc.property(registeredLayersArb, fc.integer({ min: 1, max: 4 }), (specs, repeats) => {
        const { rig, state, stop } = start(specs);
        const sourceAdds = rig.addSourceCalls.get(LAYERS_SOURCE_ID);
        const layerAdds = new Map(rig.addLayerCalls);
        const setDataBefore = rig.setDataCalls.get(LAYERS_SOURCE_ID) ?? 0;
        stop();
        for (let i = 0; i < repeats; i++) {
          const again = legacyMountEffect(rig.asMap, () => state);
          again();
        }
        expect(rig.addSourceCalls.get(LAYERS_SOURCE_ID)).toBe(sourceAdds);
        expect(rig.addLayerCalls).toEqual(layerAdds);
        expect(rig.setDataCalls.get(LAYERS_SOURCE_ID)).toBe(setDataBefore + repeats);
        expect(rig.map.listenerCount('style.load')).toBe(0);
      }),
    );
  });

  it('3.3 / 3.4: for any pick order exactly one layer is visible, and it is the last pick', () => {
    fc.assert(
      fc.property(registeredLayersArb, pickSequenceArb, (specs, picks) => {
        const { rig, state, stop } = start(specs);
        let active = resolveActiveLayerId(rig.registry.list(), null);
        for (const n of picks) {
          active = rig.ids[n % rig.ids.length] as string;
          state.activeLayerId = active;
          legacyApplyPickedLayerEffect(rig.asMap, rig.registry, active);
          expect(visibleIds(rig)).toEqual([active]);
        }
        stop();
        expect(visibleIds(rig)).toEqual([active]);
      }),
    );
  });

  it('3.4: visibleByDefault:false layers are hidden unless they are the active layer', () => {
    fc.assert(
      fc.property(registeredLayersArb, pickSequenceArb, (specs, picks) => {
        const { rig, state, stop } = start(specs);
        let active = resolveActiveLayerId(rig.registry.list(), null);
        for (const n of picks) {
          active = rig.ids[n % rig.ids.length] as string;
          state.activeLayerId = active;
          legacyApplyPickedLayerEffect(rig.asMap, rig.registry, active);
        }
        stop();
        for (const s of specs) {
          if (s.visibleByDefault === false && s.id !== active) {
            expect(rig.map.getLayoutProperty(s.id, 'visibility')).toBe('none');
          }
        }
      }),
    );
  });

  it('3.1-3.4: any event sequence with the style loaded ends with all layers present once per generation and one visible layer', () => {
    fc.assert(
      fc.property(registeredLayersArb, loadedEventSequenceArb, (specs, events) => {
        const { rig, state, stop: firstStop } = start(specs);
        let stop = firstStop;
        let generations = 1;
        let active = resolveActiveLayerId(rig.registry.list(), null);
        for (const e of events) {
          switch (e.kind) {
            case 'resetStyle':
              rig.map.resetStyle();
              generations++;
              break;
            case 'remount':
              stop();
              stop = legacyMountEffect(rig.asMap, () => state);
              break;
            case 'pick':
              active = rig.ids[e.index % rig.ids.length] as string;
              state.activeLayerId = active;
              legacyApplyPickedLayerEffect(rig.asMap, rig.registry, active);
              break;
            default:
              rig.map.fire(e.kind, { type: e.kind });
          }
        }
        stop();
        expect(rig.map.layerIds()).toEqual(expect.arrayContaining(rig.ids));
        expect(new Set(rig.map.layerIds()).size).toBe(rig.map.layerIds().length);
        expect(visibleIds(rig)).toEqual([active]);
        // style.load events re-run mount against an already mounted style: never a second add within a generation.
        expect(rig.addSourceCalls.get(LAYERS_SOURCE_ID)).toBe(generations);
        for (const id of rig.ids) expect(rig.addLayerCalls.get(id)).toBe(generations);
      }),
    );
  });

  it('3.5: legend class colors equal the colors used in the map fill expression', () => {
    fc.assert(
      fc.property(registeredLayersArb, (specs) => {
        const rig = createLayersRig(specs);
        rig.registry.mount(rig.asMap, LAYERS_SOURCE_ID, layersFixtureData);
        for (const id of rig.ids) {
          const paint = rig.map.getLayer(id)?.paint as Record<string, unknown>;
          const used = new Set(JSON.stringify(paint['fill-color']).match(/"(#[0-9a-fA-F]{3,8}|rgba?\([^"]*\))"/g)?.map((s) => s.slice(1, -1)));
          const legend = rig.registry.legend(id, layersFixtureData);
          const numeric = legend.classes.filter((c) => !c.noData);
          expect(numeric.length).toBeGreaterThan(0);
          for (const c of numeric) expect(used.has(c.color)).toBe(true);
        }
      }),
    );
  });
});
