import type { Page } from '@playwright/test';
import { expect, test } from '../support/fixtures';
import { day, itinerary, openApp, stops } from './app';

const DAY_START_MIN = 9 * 60;
const DAY_END_MIN = 18 * 60;

const toMin = (hhmm: string): number => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));

/** Names of the stops of a day, top to bottom. */
function stopLabels(page: Page, n: number): Promise<string[]> {
  return stops(page, n).locator('.detours-row-label').allTextContents();
}

test('Auto-plan fills the days with stops inside the schedule', async ({ page }) => {
  await openApp(page);
  await expect(stops(page, 1)).toHaveCount(0);

  await itinerary(page).getByRole('button', { name: 'Auto-plan' }).click();

  for (const n of [1, 2]) {
    await expect(stops(page, n)).not.toHaveCount(0);
    const rows = await stops(page, n).allTextContents();
    let previousEnd = DAY_START_MIN;
    rows.forEach((text, i) => {
      const m = /Est\. (\d\d:\d\d)–(\d\d:\d\d)/.exec(text);
      expect(m, `stop ${i + 1} of day ${n} shows its estimated times`).not.toBeNull();
      const start = toMin(m![1]!);
      const end = toMin(m![2]!);
      if (i === 0) expect(start).toBe(DAY_START_MIN);
      expect(start).toBeGreaterThanOrEqual(previousEnd);
      expect(end).toBeGreaterThan(start);
      expect(end).toBeLessThanOrEqual(DAY_END_MIN);
      previousEnd = end;
    });
    await expect(day(page, n).getByText('Runs past end of day')).toHaveCount(0);
  }
  await expect(itinerary(page).getByRole('button', { name: 'Export JSON' })).toBeEnabled();
});

test('a keyboard reorder (Space, arrow, Space) changes the order of the stops', async ({ page }) => {
  await openApp(page);
  await itinerary(page).getByRole('button', { name: 'Auto-plan' }).click();
  await expect.poll(() => stops(page, 1).count()).toBeGreaterThanOrEqual(2);

  const before = await stopLabels(page, 1);
  const moved = before[0]!;
  const [firstId, secondId] = await stops(page, 1).evaluateAll((els) => els.map((el) => el.getAttribute('data-stop-id')));
  const grip = day(page, 1).getByRole('button', { name: `Reorder ${moved}` });

  await grip.focus();
  await grip.press('Space');
  await expect(page.getByText(`Picked up ${moved}`)).toBeVisible();
  await grip.press('ArrowDown');
  // dnd-kit announces when the lifted stop is over its new neighbor. Drop only after that.
  await expect(
    page.getByText(`Draggable item ${firstId} was moved over droppable area ${secondId}`),
  ).toBeAttached();
  await grip.press('Space');

  await expect.poll(() => stopLabels(page, 1)).toEqual([before[1], before[0], ...before.slice(2)]);
  await expect(page.getByText(new RegExp(`^Moved ${moved}.*Day 1, position 2$`))).toBeVisible();
});
