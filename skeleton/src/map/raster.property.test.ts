import fc from 'fast-check';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { describe, expect, it } from 'vitest';
import { createFakeMap } from '../testing/fake-map';
import { attachMapOrnaments, MAP_ORNAMENT_ROLES, ornamentImageId } from './raster';
import type { MapOrnamentSource, RasterEnvironment } from './raster';

// Feature: ui-polish, Property 20: Theme switch leaves no stale image ids referenced
// **Validates: Requirements 24.7, 26.12**

const NUM_RUNS = 150;

type Theme = 'light' | 'night';
const THEMES: readonly Theme[] = ['light', 'night'];

type Event =
  | { kind: 'theme'; theme: Theme }
  | { kind: 'reset' }
  | { kind: 'replay' }
  | { kind: 'finishOne'; pick: number; fail: boolean }
  | { kind: 'settle'; failMask: boolean[] };

const eventArb: fc.Arbitrary<Event> = fc.oneof(
  { weight: 3, arbitrary: fc.constantFrom(...THEMES).map((theme): Event => ({ kind: 'theme', theme })) },
  { weight: 3, arbitrary: fc.constant<Event>({ kind: 'reset' }) },
  { weight: 2, arbitrary: fc.constant<Event>({ kind: 'replay' }) },
  {
    weight: 3,
    arbitrary: fc.record({ pick: fc.nat(8), fail: fc.boolean() }).map((e): Event => ({ kind: 'finishOne', ...e })),
  },
  {
    weight: 3,
    arbitrary: fc
      .array(fc.boolean(), { minLength: 0, maxLength: MAP_ORNAMENT_ROLES.length })
      .map((failMask): Event => ({ kind: 'settle', failMask })),
  },
);

const eventsArb = fc.array(eventArb, { minLength: 1, maxLength: 30 });

const idsFor = (theme: Theme): string[] => MAP_ORNAMENT_ROLES.map((role) => ornamentImageId(theme, role));
const allOrnamentIds = new Set(THEMES.flatMap(idsFor));

const drain = async (): Promise<void> => {
  for (let i = 0; i < 30; i += 1) await Promise.resolve();
};
const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

interface Pending {
  resolve: () => void;
  reject: (error: Error) => void;
}

/** A raster environment whose image loads stay pending until the test finishes them. */
function manualEnv(): { env: RasterEnvironment; pending: Pending[] } {
  const pending: Pending[] = [];
  const env: RasterEnvironment = {
    loadImage() {
      return new Promise<CanvasImageSource>((resolve, reject) => {
        pending.push({
          resolve: () => resolve({} as CanvasImageSource),
          reject: (error) => reject(error),
        });
      });
    },
    createCanvas(width, height) {
      return {
        getContext: () =>
          ({
            drawImage: () => undefined,
            getImageData: () => ({ width, height, data: new Uint8ClampedArray(0) }),
          }) as unknown as CanvasRenderingContext2D,
      };
    },
  };
  return { env, pending };
}

function finish(pending: Pending[], index: number, fail: boolean): void {
  const [item] = pending.splice(index, 1);
  if (item === undefined) return;
  if (fail) item.reject(new Error('decode failed'));
  else item.resolve();
}

describe('Property 20: Theme switch leaves no stale image ids referenced', () => {
  it('after any sequence of theme switches and style.load events the map holds only the loaded theme ids', async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown): void => {
      unhandled.push(reason);
    };
    process.on('unhandledRejection', onUnhandled);
    try {
      await fc.assert(
        fc.asyncProperty(eventsArb, async (events) => {
          const map = createFakeMap();
          const addFailures: unknown[] = [];
          const realAddImage = map.addImage;
          map.addImage = (id, data, options) => {
            try {
              return realAddImage(id, data, options);
            } catch (error) {
              addFailures.push(error);
              throw error;
            }
          };

          const { env, pending } = manualEnv();
          const source: MapOrnamentSource = { theme: 'light', color: '#222222', accentColor: '#118844', env };
          const detach = attachMapOrnaments(map as unknown as MapLibreMap, () => source);

          // The theme in force at the most recent style.load. Images may only come from this theme.
          let loadedTheme: Theme | undefined;
          const checkInvariants = (): void => {
            const ids = map.imageIds();
            const allowed = new Set(loadedTheme === undefined ? [] : idsFor(loadedTheme));
            for (const id of ids) {
              expect(allOrnamentIds.has(id)).toBe(true);
              expect(allowed.has(id)).toBe(true); // no id from another theme
            }
            expect(new Set(ids).size).toBe(ids.length);
            expect(addFailures).toEqual([]); // no duplicate-image error
            expect(map.errors).toEqual([]);
          };

          for (const event of events) {
            switch (event.kind) {
              case 'theme':
                source.theme = event.theme;
                break;
              case 'reset':
                loadedTheme = source.theme;
                map.resetStyle();
                break;
              case 'replay':
                loadedTheme = source.theme;
                map.replayStyleLoad();
                break;
              case 'finishOne':
                finish(pending, event.pick % Math.max(1, pending.length), event.fail);
                break;
              case 'settle': {
                let i = 0;
                while (pending.length > 0) {
                  finish(pending, 0, event.failMask[i % Math.max(1, event.failMask.length)] ?? false);
                  i += 1;
                }
                await flush();
                break;
              }
            }
            await drain();
            checkInvariants();
          }

          // Finally let every image load succeed: exactly the loaded theme's ids remain.
          if (loadedTheme !== undefined) {
            loadedTheme = source.theme;
            map.replayStyleLoad();
            await drain();
            while (pending.length > 0) finish(pending, 0, false);
            await flush();
            expect(map.imageIds().sort()).toEqual(idsFor(loadedTheme).sort());
            checkInvariants();
          }

          detach();
          expect(map.imageIds()).toEqual([]);
          expect(map.listenerCount('style.load')).toBe(0);
        }),
        { numRuns: NUM_RUNS },
      );
    } finally {
      await flush();
      process.off('unhandledRejection', onUnhandled);
    }
    expect(unhandled).toEqual([]);
  });
});
