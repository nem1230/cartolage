import type { Locator, Page } from '@playwright/test';
import { expect } from '../support/fixtures';
import { waitForRenderedFeatures } from '../support/map';
import { TRACTS_SOURCE } from './tracts';

/** Opens Sunblock and waits until tracts are drawn and ranked. */
export async function openApp(page: Page): Promise<void> {
  await page.goto('/');
  await waitForRenderedFeatures(page, TRACTS_SOURCE);
  await expect(rankedOptions(page).first()).toBeVisible();
}

export function rankedList(page: Page): Locator {
  return page.getByRole('listbox', { name: 'Ranked list' });
}

export function rankedOptions(page: Page): Locator {
  return rankedList(page).getByRole('option');
}

/** The ranked-list row of a tract, found by its label ("Tract area 12"). */
export function rankedRow(page: Page, label: string): Locator {
  return rankedList(page).getByRole('option', { name: new RegExp(`^Rank \\d+, ${label},`) });
}

/** The Recommendation card, which shows the selected tract. */
export function recommendation(page: Page): Locator {
  return page.getByRole('region', { name: 'Recommendation' });
}

/** Labels ("Tract area N") of the first `count` ranked rows, in order. */
export async function topLabels(page: Page, count: number): Promise<string[]> {
  const names = await rankedOptions(page).evaluateAll(
    (els, n) => els.slice(0, n).map((el) => el.getAttribute('aria-label') ?? ''),
    count,
  );
  return names.map((name) => /^Rank \d+, (.*), score [\d.]+$/.exec(name)?.[1] ?? name);
}
