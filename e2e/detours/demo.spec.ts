import { expect, test } from '../support/fixtures';
import { clickFeature, featureStateFlag, firstClickable } from '../support/map';
import { DEMO_BANNER, openApp, placeDetails, rankedOptions, rankedRow } from './app';
import { distanceMi, PHOENIX_CENTER, PLACES_SOURCE, placeCandidates, places } from './places';

test('falls back to demo data when the places function fails', async ({ page }) => {
  const { placesCalls } = await openApp(page);
  expect(placesCalls()).toBeGreaterThan(0);

  await expect(page.getByRole('status').filter({ hasText: DEMO_BANNER })).toBeVisible();
  await expect(page.getByText('Live data', { exact: true })).toHaveCount(0);

  // A selected place labels its rating as demo data and shows no Tripadvisor credit.
  await rankedOptions(page).first().click();
  await expect(placeDetails(page).getByText(/^Demo ratings: [\d.]+ of 5$/)).toBeVisible();
  await expect(placeDetails(page).getByText(/^Demo review dates:/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Powered by Tripadvisor' })).toHaveCount(0);
});

test('clicking a place pin selects it and shows its detail', async ({ page }) => {
  await openApp(page);

  const byId = new Map(places.map((p) => [p.id, p]));
  // Every pin inside the default 25 mi radius. The adapter drops the rest, so they are never drawn.
  const candidates = placeCandidates().filter((c) => distanceMi(PHOENIX_CENTER, c.lngLat) <= 25);
  // Another pin close by could take the click, so use a well separated one that has a unique name.
  const target = await firstClickable(page, candidates, { minNeighborPx: 40, accept: (id) => byId.has(id) });
  const place = byId.get(target.id)!;

  await expect(placeDetails(page).getByText('Select a place on the map')).toBeVisible();
  await clickFeature(page, PLACES_SOURCE, Number(place.id), target);

  await expect(placeDetails(page).getByRole('heading', { name: place.name, level: 3 })).toBeVisible();
  await expect(placeDetails(page).getByText(/^Demo ratings:/)).toBeVisible();
  await expect.poll(() => featureStateFlag(page, PLACES_SOURCE, Number(place.id), 'selected')).toBe(true);
  await expect(rankedRow(page, place.label)).toHaveAttribute('aria-selected', 'true');
});
