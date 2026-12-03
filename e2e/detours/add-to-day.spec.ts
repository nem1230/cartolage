import { expect, test } from '../support/fixtures';
import { addButton, day, itinerary, openApp, placeDetails, rankedLabels, rankedRow, stops } from './app';

/** A place that is on the list and not the first row, so no row is selected or active by default. */
async function somePlace(page: Parameters<typeof rankedLabels>[0]): Promise<string> {
  return (await rankedLabels(page, 3, 1))[0]!;
}

test('Add to Day N adds the place to that day and does not select the row', async ({ page }) => {
  await openApp(page);
  const label = await somePlace(page);

  await itinerary(page).getByRole('combobox', { name: 'Add new places to' }).selectOption({ label: 'Day 2' });
  await addButton(page, label, 2).click();

  await expect(stops(page, 2)).toHaveCount(1);
  await expect(stops(page, 2).first()).toContainText(label);
  await expect(stops(page, 1)).toHaveCount(0);
  await expect(day(page, 2)).toContainText('Day 2 · Stop 1');

  await expect(rankedRow(page, label)).toHaveAttribute('aria-selected', 'false');
  await expect(page.getByRole('listbox', { name: 'Ranked list' }).locator('[aria-selected="true"]')).toHaveCount(0);
  await expect(placeDetails(page).getByText('Select a place on the map')).toBeVisible();
});

test('pressing Enter on the focused Add button does the same', async ({ page }) => {
  await openApp(page);
  const label = await somePlace(page);

  const button = addButton(page, label);
  await button.focus();
  await expect(button).toBeFocused();
  await button.press('Enter');

  await expect(stops(page, 1)).toHaveCount(1);
  await expect(stops(page, 1).first()).toContainText(label);
  await expect(rankedRow(page, label)).toHaveAttribute('aria-selected', 'false');
  await expect(placeDetails(page).getByText('Select a place on the map')).toBeVisible();
});

test('after adding, the button reads "In itinerary" and keeps focus', async ({ page }) => {
  await openApp(page);
  const label = await somePlace(page);

  const button = addButton(page, label);
  await button.focus();
  await button.press('Enter');
  await expect(stops(page, 1)).toHaveCount(1);

  const added = rankedRow(page, label).getByRole('button', { name: /In itinerary/ });
  await expect(added).toHaveText('In itinerary');
  await expect(added).toBeFocused();
  // It no longer offers to add the place a second time.
  await expect(added).toHaveAttribute('aria-disabled', 'true');
  await added.press('Enter');
  await expect(stops(page, 1)).toHaveCount(1);
});
