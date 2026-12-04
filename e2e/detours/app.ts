import type { Locator, Page } from '@playwright/test';
import { expect } from '../support/fixtures';
import { waitForRenderedFeatures } from '../support/map';
import { PLACES_SOURCE } from './places';

export const DEMO_BANNER = 'Demo data: live Tripadvisor ratings unavailable.';
/** Banner over the 3 mi live limit, where demo data is used without calling the function. */
export const RADIUS_BANNER =
  'Tripadvisor data is only available with radius of 3 miles or fewer. A value over 3 miles utilizes demo data';

/**
 * Makes the places Netlify Function fail, as it does without a key or over the daily limit. The
 * app then falls back to the demo file. Register before `page.goto`. The returned function gives
 * the number of requests the function received.
 */
export async function failPlacesFunction(page: Page): Promise<() => number> {
  let calls = 0;
  await page.route('**/api/places*', async (route) => {
    calls += 1;
    await route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'unavailable (e2e)' }),
    });
  });
  return () => calls;
}

/** Opens Detours with the places function failing, and waits for demo places on the map. */
export async function openApp(page: Page): Promise<{ placesCalls: () => number }> {
  const placesCalls = await failPlacesFunction(page);
  await page.goto('/');
  await waitForRenderedFeatures(page, PLACES_SOURCE);
  await expect(rankedOptions(page).first()).toBeVisible();
  return { placesCalls };
}

export function rankedList(page: Page): Locator {
  return page.getByRole('listbox', { name: 'Ranked list' });
}

export function rankedOptions(page: Page): Locator {
  return rankedList(page).getByRole('option');
}

/** The ranked-list row of a place, found by its label ("Name · Food"). */
export function rankedRow(page: Page, label: string): Locator {
  return rankedList(page).getByRole('option', { name: new RegExp(`^Rank \\d+, ${escapeRegExp(label)},`) });
}

export function itinerary(page: Page): Locator {
  return page.getByRole('region', { name: 'Itinerary' });
}

/** One day of the itinerary: `region "Day 1"`. */
export function day(page: Page, n: number): Locator {
  return itinerary(page).getByRole('region', { name: `Day ${n}`, exact: true });
}

/** Stop rows of a day, in order. */
export function stops(page: Page, n: number): Locator {
  return day(page, n).locator('li[data-stop-id]');
}

/** The "Add to Day N" button of a place, from its ranked-list row. */
export function addButton(page: Page, label: string, dayNumber = 1): Locator {
  return rankedRow(page, label).getByRole('button', { name: `Add ${label} to Day ${dayNumber}` });
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Labels ("Name · Food") of the ranked rows from `from` (0-based), `count` of them, in order. */
export async function rankedLabels(page: Page, from: number, count: number): Promise<string[]> {
  const names = await rankedOptions(page).evaluateAll(
    (els, [start, n]) =>
      els.slice(start, start + n).map((el) => el.getAttribute('aria-label') ?? ''),
    [from, count] as const,
  );
  return names.map((name) => /^Rank \d+, (.*), score [\d.]+$/.exec(name)?.[1] ?? name);
}

/** The details card of the selected place. */
export function placeDetails(page: Page): Locator {
  return page.getByRole('region', { name: 'Place details' }).first();
}
