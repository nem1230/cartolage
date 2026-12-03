import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { registeredLayersArb } from '../testing/light-mode-layers';
import {
  createMountDriver,
  loadedMountEventSequenceArb,
  mountEventSequenceArb,
} from '../testing/mount-events';
import type { MountDriver, MountEvent } from '../testing/mount-events';

// Feature: light-mode-layers-invisible, Properties 1 and 2 over random event orderings
// **Validates: Requirements 2.1, 2.2, 3.1, 3.2, 3.3, 3.4**

function run(driver: MountDriver, events: readonly MountEvent[]): void {
  for (const e of events) driver.apply(e);
}

const visibilityMap = (d: MountDriver): Record<string, unknown> =>
  Object.fromEntries(
    d.rig.ids.map((id) => [id, d.rig.map.getLayer(id) === undefined ? 'absent' : d.rig.map.getLayoutProperty(id, 'visibility')]),
  );

describe('mount scheduler properties', () => {
  it('once the map is loaded and data was delivered, each registered layer appears exactly once', () => {
    fc.assert(
      fc.property(registeredLayersArb, mountEventSequenceArb, (specs, events) => {
        const d = createMountDriver(specs, 'scheduler');
        run(d, events);
        d.apply({ kind: 'setStyleLoaded', loaded: true }); // tiles finish
        if (d.dataDelivered()) {
          const present = d.rig.map.layerIds();
          for (const id of d.rig.ids) expect(present.filter((p) => p === id)).toHaveLength(1);
          expect(d.rig.map.getSource('areas')).toBeDefined();
        }
        d.dispose();
      }),
    );
  });

  it('addLayer never succeeds twice for the same id within one style generation', () => {
    fc.assert(
      fc.property(registeredLayersArb, mountEventSequenceArb, (specs, events) => {
        const d = createMountDriver(specs, 'scheduler');
        run(d, events);
        d.apply({ kind: 'setStyleLoaded', loaded: true });
        for (const count of d.successfulAdds.values()) expect(count).toBe(1);
        d.dispose();
      }),
    );
  });

  it('when isStyleLoaded() stays true, the final state equals the legacy gating', () => {
    fc.assert(
      fc.property(registeredLayersArb, loadedMountEventSequenceArb, (specs, events) => {
        const fixed = createMountDriver(specs, 'scheduler');
        const legacy = createMountDriver(specs, 'legacy');
        run(fixed, events);
        run(legacy, events);
        expect(fixed.rig.map.layerIds()).toEqual(legacy.rig.map.layerIds());
        expect(visibilityMap(fixed)).toEqual(visibilityMap(legacy));
        fixed.dispose();
        legacy.dispose();
      }),
    );
  });

  it('for any registered layers and pick order exactly one data layer is visible, the active one', () => {
    fc.assert(
      fc.property(registeredLayersArb, mountEventSequenceArb, (specs, events) => {
        const d = createMountDriver(specs, 'scheduler');
        run(d, events);
        d.apply({ kind: 'setStyleLoaded', loaded: true });
        if (d.dataDelivered()) {
          expect(d.visibleDataLayers()).toEqual([d.expectedActiveId()]);
        } else {
          expect(d.visibleDataLayers()).toEqual([]);
        }
        d.dispose();
      }),
    );
  });

  it('example: data after style.load while loading mounts once tiles finish', () => {
    const specs = [
      { id: 'one', visibleByDefault: undefined },
      { id: 'two', visibleByDefault: undefined },
    ];
    const d = createMountDriver(specs, 'scheduler');
    run(d, [{ kind: 'setStyleLoaded', loaded: false }, { kind: 'style.load' }, { kind: 'deliverData' }]);
    expect(d.rig.map.layerIds()).toEqual([]);
    d.apply({ kind: 'setStyleLoaded', loaded: true });
    expect(d.rig.map.layerIds()).toEqual(expect.arrayContaining(['one', 'two']));
    d.dispose();
  });
});
