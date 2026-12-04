import { expect, test } from '../support/fixtures';
import { DEMO_BANNER, openApp, RADIUS_BANNER, rankedOptions } from './app';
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
  await expect(slider).toHaveValue('3');
  await expect(slider).toHaveAttribute('min', '3');
  await expect(slider).toHaveAttribute('max', '10');

  const within = (radiusMi: number): number =>
    placeCandidates().filter((c) => distanceMi(PHOENIX_CENTER, c.lngLat) <= radiusMi).length;

  // The default is the largest live radius: the list holds exactly the places inside 3 mi.
  await expect(rankedOptions(page)).toHaveCount(within(3));
  await expect.poll(async () => (await outlineRadiusMi(page))?.max ?? 0).toBeCloseTo(3, 0);
  const ring = (await outlineRadiusMi(page))!;
  expect(ring.min).toBeGreaterThan(2.9);
  expect(ring.max).toBeLessThan(3.1);

  // A larger radius brings more places in, and the outline follows.
  await slider.focus();
  await slider.press('End');
  await expect(slider).toHaveValue('10');
  await expect(page.getByText('10 mi', { exact: true })).toBeVisible();
  expect(within(3)).toBeLessThan(within(10));
  await expect(rankedOptions(page)).toHaveCount(within(10));
  await expect.poll(async () => (await outlineRadiusMi(page))?.max ?? 0).toBeCloseTo(10, 0);

  // One step back down.
  await slider.press('ArrowLeft');
  await expect(slider).toHaveValue('9');
  await expect(rankedOptions(page)).toHaveCount(within(9));
});

test('over 3 mi the banner explains the live limit and no live request is made', async ({ page }) => {
  const { placesCalls } = await openApp(page);
  // At 3 mi the live request was made, failed, and the usual demo banner shows.
  await expect(page.getByRole('status').filter({ hasText: DEMO_BANNER })).toBeVisible();
  const callsAtLimit = placesCalls();
  expect(callsAtLimit).toBeGreaterThan(0);

  const slider = page.getByRole('slider', { name: /^Search radius/ });
  await slider.focus();
  await slider.press('ArrowRight');
  await expect(slider).toHaveValue('4');
  await expect(page.getByRole('status').filter({ hasText: RADIUS_BANNER })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: DEMO_BANNER })).toHaveCount(0);
  expect(placesCalls()).toBe(callsAtLimit);

  // Back to 3 mi: the live request is tried again and the usual demo banner returns.
  await slider.press('ArrowLeft');
  await expect(slider).toHaveValue('3');
  await expect(page.getByRole('status').filter({ hasText: DEMO_BANNER })).toBeVisible();
  await expect.poll(placesCalls).toBeGreaterThan(callsAtLimit);
});
