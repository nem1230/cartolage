import {
  beat,
  dragSlider,
  openSunblock,
  rankedOptions,
  reveal,
  sceneEnd,
  sceneStart,
  scrollSlowly,
  showClick,
  showHover,
  test,
} from './helpers';

test('05 Sunblock: weights and shortlist', async ({ page }) => {
  await openSunblock(page);
  await sceneStart(page);

  // Scroll so the sliders and the top of the ranking are on screen together.
  const panels = page.getByRole('complementary', { name: 'Controls and results' });
  await scrollSlowly(panels, 230, 1000);

  // Solar opportunity from 1 to 0 in three steps: the map recolors and the ranking reorders.
  const slider = page.getByRole('slider', { name: /^Solar opportunity/ });
  const steps: [number, number][] = [
    [1, 0.66],
    [0.66, 0.33],
    [0.33, 0],
  ];
  for (const [from, to] of steps) {
    await dragSlider(slider, from, to, 700);
    await beat(1100);
  }

  // Two tracts into the shortlist: the first in Phase 1, the second in Phase 2.
  // The shell names the panel's wrapper "Shortlist" too; the outer one holds the whole card body.
  const shortlist = page.getByRole('region', { name: 'Shortlist' }).first();
  const add = shortlist.getByRole('button', { name: 'Add selected tract' });
  await showClick(rankedOptions(page).nth(0), 600);
  await showClick(add, 600);
  await showClick(rankedOptions(page).nth(1), 600);
  const phase = shortlist.getByRole('combobox', { name: 'Phase', exact: true });
  await showHover(phase, 200);
  await phase.selectOption({ label: 'Phase 2' });
  await beat(400);
  await showClick(add, 600);

  // The shortlist by phase, and the export button (not pressed: no download in the video).
  await reveal(shortlist);
  await beat(400);
  await showHover(shortlist.getByRole('button', { name: 'Export CSV' }), 1200);
  await sceneEnd();
});
