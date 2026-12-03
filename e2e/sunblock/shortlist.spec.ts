import { readFile } from 'node:fs/promises';
import { expect, test } from '../support/fixtures';
import { openApp, rankedOptions, topLabels } from './app';

test('adding to the shortlist and exporting downloads a file', async ({ page }) => {
  await openApp(page);

  const shortlist = page.getByRole('region', { name: 'Shortlist' });
  const exportButton = shortlist.getByRole('button', { name: 'Export CSV' });
  await expect(exportButton).toBeDisabled();

  const label = (await topLabels(page, 1))[0]!;
  await rankedOptions(page).first().click();
  await shortlist.getByRole('button', { name: 'Add selected tract' }).click();

  const phase1 = shortlist.getByRole('region', { name: 'Phase 1' });
  await expect(phase1.getByText(label, { exact: true })).toBeVisible();
  await expect(exportButton).toBeEnabled();

  const [download] = await Promise.all([page.waitForEvent('download'), exportButton.click()]);
  expect(download.suggestedFilename()).toBe('sunblock-shortlist.csv');

  const csv = await readFile((await download.path())!, 'utf8');
  expect(csv).toContain('tract_id');
  expect(csv).toContain(label);
  expect(csv).toContain('Phase 1');
});
