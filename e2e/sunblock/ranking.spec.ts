import { expect, test } from '../support/fixtures';
import { featureStateFlag } from '../support/map';
import { openApp, rankedOptions, rankedRow, topLabels } from './app';
import { TRACTS_SOURCE, tracts } from './tracts';

test('selecting a row in the ranked list selects the same tract', async ({ page }) => {
  await openApp(page);

  const row = rankedOptions(page).nth(4);
  const label = (await topLabels(page, 5))[4]!;
  const tract = tracts.find((t) => t.label === label)!;
  await row.click();

  await expect(rankedRow(page, label)).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: label, level: 3 })).toBeVisible();
  await expect.poll(() => featureStateFlag(page, TRACTS_SOURCE, Number(tract.id), 'selected')).toBe(true);
});

test('moving a weight slider changes the ranking order', async ({ page }) => {
  await openApp(page);
  const before = await topLabels(page, 10);

  // Keep only "Canopy gap" in the score.
  for (const name of [/^Per-capita income/, /^% people of color/, /^Solar opportunity/]) {
    const slider = page.getByRole('slider', { name });
    await slider.focus();
    await slider.press('Home');
    await expect(slider).toHaveValue('0');
  }
  await expect.poll(() => topLabels(page, 10)).not.toEqual(before);
  const reweighted = await topLabels(page, 10);

  // "Reset to defaults" brings the original order back.
  await page.getByRole('button', { name: 'Reset to defaults' }).click();
  await expect.poll(() => topLabels(page, 10)).toEqual(before);
  expect(reweighted).not.toEqual(before);
});
