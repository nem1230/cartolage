import { expect, test } from '../support/fixtures';
import { openApp, rankedOptions } from './app';
import { distanceMi, OUTLINE_SOURCE, PHOENIX_CENTER, placeCandidates } from './places';
import { sourceData, type LngLat } from '../support/map';

/** Largest and smallest distance (mi) from Phoenix to a vertex of the drawn radius outline. */
async function outlineRadiusMi(page: Parameters<typeof sourceData>[0]): Promise<{ min: number; max: number } | null> {
  const data = (await sourceData(page, OUTLINE_SOURCE)) as {
    features: { geometry: { type: string; coordinates: LngLat[][] } }[];
  } | null;
  const ring = data?.features[0]?.geometry.coordinates[0];
  if (ring === undefined) return null;
  const distances = ring.map((p) => distanceMi(PHOENIX_CENTER, p));
  return { min: Math.min(...distances), max: Math.max(...distances) };
}

test('changing the radius updates the outline and the list', async ({ page }) => {
  await openApp(page);
  const slider = page.getByRole('slider', { name: /^Search radius/ });
  await expect(slider).toHaveValue('25');

  const within = (radiusMi: number): number =>
    placeCandidates().filter((c) => distanceMi(PHOENIX_CENTER, c.lngLat) <= radiusMi).length;

  await expect(rankedOptions(page)).toHaveCount(within(25));
  await expect
    .poll(async () => (await outlineRadiusMi(page))?.max ?? 0)
    .toBeCloseTo(25, 0);

  await slider.focus();
  await slider.press('Home');
  await expect(slider).toHaveValue('5');
  await expect(page.getByText('5 mi', { exact: true })).toBeVisible();

  // The outline is a circle of the new radius.
  await expect.poll(async () => (await outlineRadiusMi(page))?.max ?? 0).toBeCloseTo(5, 0);
  const ring = (await outlineRadiusMi(page))!;
  expect(ring.min).toBeGreaterThan(4.9);
  expect(ring.max).toBeLessThan(5.1);

  // The list holds exactly the places inside 5 mi.
  expect(within(5)).toBeLessThan(within(25));
  await expect(rankedOptions(page)).toHaveCount(within(5));

  // A larger radius brings places back.
  await slider.press('End');
  await expect(slider).toHaveValue('60');
  await expect(rankedOptions(page)).toHaveCount(within(60));
  await expect.poll(async () => (await outlineRadiusMi(page))?.max ?? 0).toBeCloseTo(60, 0);
});
