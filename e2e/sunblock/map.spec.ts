import type { Page } from '@playwright/test';
import { expect, test } from '../support/fixtures';
import {
  clickAt,
  clickFeature,
  featureStateFlag,
  firstClickable,
  sourceData,
  type LngLat,
} from '../support/map';
import { openApp, rankedList, rankedRow } from './app';
import { EXPECTED_BANNER } from './manifest';
import { emptyCandidates, TRACTS_SOURCE, tractCandidates, tracts } from './tracts';

const PHOENIX: LngLat = [-112.074, 33.4484];

/** Clicks a tract on the map. Returns its feature id and label. */
async function clickATract(page: Page): Promise<{ id: string; label: string }> {
  const target = await firstClickable(page, tractCandidates(), { minSizePx: 30 });
  await clickFeature(page, TRACTS_SOURCE, Number(target.id), target);
  const tract = tracts.find((t) => t.id === target.id)!;
  return { id: tract.id, label: tract.label };
}

test('map and legend render', async ({ page }) => {
  await openApp(page);

  await expect(page.getByRole('region', { name: 'Map' })).toBeVisible();
  const data = (await sourceData(page, TRACTS_SOURCE)) as { features: unknown[] } | null;
  expect(data?.features.length).toBe(tracts.length);

  const legend = page.getByRole('region', { name: 'Priority score' });
  await expect(legend).toBeVisible();
  await expect(legend.getByRole('listitem')).toHaveText([
    '0 to 20',
    '20 to 40',
    '40 to 60',
    '60 to 80',
    '80 to 100',
    'No data',
  ]);
  const layers = legend.getByRole('group', { name: 'Map layer' });
  await expect(layers.getByRole('button', { name: 'Priority score' })).toHaveAttribute('aria-pressed', 'true');
  await expect(layers.getByRole('button')).toHaveCount(5);

  // The banner calls the data what it is: a real snapshot, not a live feed.
  await expect(page.getByRole('status').filter({ hasText: EXPECTED_BANNER })).toBeVisible();
  await expect(page.getByText('Live data', { exact: true })).toHaveCount(0);

  // The basemap credit is on screen.
  await expect(page.getByRole('link', { name: 'OpenFreeMap' })).toBeVisible();
});

test('clicking a tract on the map selects it', async ({ page }) => {
  await openApp(page);
  await expect(page.getByRole('heading', { name: /^Tract area \d+$/ })).toHaveCount(0);

  const tract = await clickATract(page);

  // Detail panel.
  await expect(page.getByRole('heading', { name: tract.label, level: 3 })).toBeVisible();
  // Outline on the map.
  await expect.poll(() => featureStateFlag(page, TRACTS_SOURCE, Number(tract.id), 'selected')).toBe(true);
  // The same tract is the selected row in the ranked list.
  await expect(rankedRow(page, tract.label)).toHaveAttribute('aria-selected', 'true');
  await expect(rankedList(page).locator('[aria-selected="true"]')).toHaveCount(1);
});

test('clicking empty map clears the selection', async ({ page }) => {
  await openApp(page);
  const tract = await clickATract(page);
  await expect(page.getByRole('heading', { name: tract.label, level: 3 })).toBeVisible();

  const empty = await firstClickable(page, emptyCandidates(PHOENIX));
  await clickAt(page, empty);

  await expect(page.getByRole('heading', { name: tract.label, level: 3 })).toHaveCount(0);
  await expect(page.getByText('Select a tract on the map or in the ranking')).toBeVisible();
  await expect(rankedList(page).locator('[aria-selected="true"]')).toHaveCount(0);
  await expect.poll(() => featureStateFlag(page, TRACTS_SOURCE, Number(tract.id), 'selected')).toBe(false);
});
