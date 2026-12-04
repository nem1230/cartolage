import { execSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { expect, test as base, type Locator, type Page } from '@playwright/test';
import { DETOURS_IS_LOCAL, DETOURS_URL, SUNBLOCK_URL } from './urls';

export { DETOURS_URL, SUNBLOCK_URL };

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const RAW_DIR = join(ROOT, 'video', 'raw');
const CARDS_DIR = join(ROOT, 'video', 'cards');

/** Largest radius with live Tripadvisor data (the app's LIVE_RADIUS_MAX_MI). Detours scenes stay at or below it. */
const DETOURS_MAX_LIVE_RADIUS_MI = 3;

/** Cursor travel time, ms. */
const MOVE_MS = 600;
const FADE_IN_MS = 800;
const END_HOLD_MS = 1500;

export interface Point {
  x: number;
  y: number;
}

// ---------------------------------------------------------------------------------------------
// Fake cursor and fade overlay. Playwright videos show no pointer, so one is drawn in the page.
// ---------------------------------------------------------------------------------------------

/** Runs in the page before its own scripts (`addInitScript`). Adds the cursor and a black fade layer. */
function installOverlay(): void {
  const add = (): void => {
    if (document.getElementById('demo-cursor') !== null) return;
    const style = document.createElement('style');
    style.textContent = `
      #demo-fade { position: fixed; inset: 0; background: #000; opacity: 1; z-index: 2147483646;
        pointer-events: none; transition: opacity 800ms ease; }
      #demo-cursor { position: fixed; left: 0; top: 0; z-index: 2147483647; pointer-events: none;
        width: 22px; height: 22px; transform: translate(640px, 600px);
        transition: transform 600ms cubic-bezier(0.45, 0, 0.25, 1);
        filter: drop-shadow(0 1px 2px rgb(0 0 0 / 0.45)); }
      .demo-ripple { position: fixed; z-index: 2147483646; pointer-events: none; width: 36px; height: 36px;
        margin: -18px 0 0 -18px; border-radius: 50%; border: 3px solid #fff;
        box-shadow: 0 0 0 2px rgb(27 20 32 / 0.6); animation: demo-ripple 520ms ease-out forwards; }
      @keyframes demo-ripple { from { transform: scale(0.3); opacity: 1; } to { transform: scale(1.6); opacity: 0; } }
    `;
    const fade = document.createElement('div');
    fade.id = 'demo-fade';
    fade.setAttribute('aria-hidden', 'true');
    const cursor = document.createElement('div');
    cursor.id = 'demo-cursor';
    cursor.setAttribute('aria-hidden', 'true');
    cursor.innerHTML =
      '<svg viewBox="0 0 22 22" width="22" height="22">' +
      '<path d="M2 1.5 L2 18 L6.4 13.9 L9.4 20.4 L12.4 19 L9.5 12.7 L15.6 12.4 Z" ' +
      'fill="#1b1420" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    document.documentElement.append(style, fade, cursor);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', add, { once: true });
  else add();
}

const cursorAt = new WeakMap<Page, Point>();

async function placeCursor(page: Page, point: Point, durationMs: number): Promise<void> {
  await page.evaluate(
    ({ x, y, ms }) => {
      const el = document.getElementById('demo-cursor');
      if (el === null) return;
      el.style.transitionDuration = `${ms}ms`;
      el.style.transform = `translate(${x}px, ${y}px)`;
    },
    { x: point.x, y: point.y, ms: durationMs },
  );
  cursorAt.set(page, point);
}

/** Glides the cursor to a viewport point (about 600 ms), then moves the real mouse there for hover. */
export async function moveCursor(page: Page, point: Point, durationMs = MOVE_MS): Promise<void> {
  await placeCursor(page, point, durationMs);
  await beat(durationMs);
  await page.mouse.move(point.x, point.y);
}

async function ripple(page: Page, point: Point): Promise<void> {
  await page.evaluate(({ x, y }) => {
    const el = document.createElement('div');
    el.className = 'demo-ripple';
    el.setAttribute('aria-hidden', 'true');
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    document.documentElement.append(el);
    setTimeout(() => el.remove(), 700);
  }, point);
}

// ---------------------------------------------------------------------------------------------
// Pacing
// ---------------------------------------------------------------------------------------------

export function beat(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Fades the scene in from black once its content is ready, then pauses briefly. */
export async function sceneStart(page: Page): Promise<void> {
  await page.evaluate(() => {
    const fade = document.getElementById('demo-fade');
    if (fade !== null) fade.style.opacity = '0';
  });
  await beat(FADE_IN_MS + 400);
}

/** The 1.5 s hold at the end of every scene. */
export function sceneEnd(): Promise<void> {
  return beat(END_HOLD_MS);
}

// ---------------------------------------------------------------------------------------------
// Pointer actions
// ---------------------------------------------------------------------------------------------

/** Scrolls an element into view smoothly (only when it is not fully visible), then waits for it. */
export async function reveal(locator: Locator): Promise<void> {
  await locator.waitFor({ state: 'visible' });
  const moved = await locator.evaluate((el) => {
    const r = el.getBoundingClientRect();
    if (r.top >= 0 && r.bottom <= window.innerHeight) {
      // Fully on screen in the viewport; also check every scrolling ancestor.
      let p = el.parentElement;
      let clipped = false;
      while (p !== null) {
        const s = getComputedStyle(p);
        if (/(auto|scroll)/.test(s.overflowY)) {
          const pr = p.getBoundingClientRect();
          if (r.top < pr.top || r.bottom > pr.bottom) clipped = true;
        }
        p = p.parentElement;
      }
      if (!clipped) return false;
    }
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    return true;
  });
  if (moved) await beat(700);
}

async function centerOf(locator: Locator): Promise<Point> {
  const box = await locator.boundingBox();
  if (box === null) throw new Error('element has no box');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Moves the cursor over an element and rests there. */
export async function showHover(locator: Locator, restMs = 800): Promise<void> {
  await reveal(locator);
  await moveCursor(locator.page(), await centerOf(locator));
  await beat(restMs);
}

/** Move the cursor there, pause 400 ms, click (with a ripple), pause. */
export async function showClick(locator: Locator, afterMs = 700): Promise<void> {
  const page = locator.page();
  await reveal(locator);
  const point = await centerOf(locator);
  await moveCursor(page, point);
  await beat(400);
  await ripple(page, point);
  await locator.click();
  await beat(afterMs);
}

/** Same as `showClick`, at a viewport point (used for the map canvas). */
export async function showClickAt(page: Page, point: Point, afterMs = 700): Promise<void> {
  await moveCursor(page, point);
  await beat(400);
  await ripple(page, point);
  await page.mouse.click(point.x, point.y);
  await beat(afterMs);
}

/** Presses a key with a visible pause after it. */
export async function showKey(locator: Locator, key: string, afterMs = 900): Promise<void> {
  await locator.press(key);
  await beat(afterMs);
}

/** A slow mouse drag from `from` to `to`, with the cursor following. */
export async function drag(page: Page, from: Point, to: Point, durationMs = 1500): Promise<void> {
  await moveCursor(page, from);
  await page.mouse.down();
  // Progress follows the clock, so a slow frame makes the steps coarser, never the drag longer.
  const t0 = Date.now();
  let t = 0;
  while (t < 1) {
    await beat(30);
    t = Math.min(1, (Date.now() - t0) / durationMs);
    const ease = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
    const p = { x: from.x + (to.x - from.x) * ease, y: from.y + (to.y - from.y) * ease };
    await placeCursor(page, p, 30);
    await page.mouse.move(p.x, p.y);
  }
  await page.mouse.up();
}

/** Scrolls the nearest scrolling ancestor of `locator` (or itself) by `byPx`, eased over `durationMs`. */
export async function scrollSlowly(locator: Locator, byPx: number, durationMs = 2000): Promise<void> {
  await locator.evaluate(
    (el, { by, ms }) =>
      new Promise<void>((resolve) => {
        let box: HTMLElement | null = el as HTMLElement;
        while (box !== null) {
          const s = getComputedStyle(box);
          if (/(auto|scroll)/.test(s.overflowY) && box.scrollHeight > box.clientHeight) break;
          box = box.parentElement;
        }
        if (box === null) {
          resolve();
          return;
        }
        const target = box;
        const start = target.scrollTop;
        const end = Math.max(0, Math.min(start + by, target.scrollHeight - target.clientHeight));
        const t0 = performance.now();
        const step = (now: number): void => {
          const t = Math.min(1, (now - t0) / ms);
          const ease = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
          target.scrollTop = start + (end - start) * ease;
          if (t < 1) requestAnimationFrame(step);
          else resolve();
        };
        requestAnimationFrame(step);
      }),
    { by: byPx, ms: durationMs },
  );
}

/** Mouse-wheel zoom at a point: `clicks` wheel steps with a pause between them. Positive zooms out. */
export async function wheelZoom(page: Page, at: Point, clicks: number, deltaY = 120, pauseMs = 600): Promise<void> {
  await moveCursor(page, at);
  for (let i = 0; i < clicks; i++) {
    await page.mouse.wheel(0, deltaY);
    await beat(pauseMs);
  }
}

/** Drags a range slider's thumb from one position to another, both as 0-1 fractions of the track. */
export async function dragSlider(slider: Locator, fromFraction: number, toFraction: number, durationMs = 900): Promise<void> {
  await reveal(slider);
  const box = await slider.boundingBox();
  if (box === null) throw new Error('slider has no box');
  // Chromium's default thumb is about 16 px wide; its center travels between the track ends minus half.
  const thumbPx = 16;
  const xAt = (f: number): number => box.x + thumbPx / 2 + f * (box.width - thumbPx);
  const y = box.y + box.height / 2;
  await drag(slider.page(), { x: xAt(fromFraction), y }, { x: xAt(toFraction), y }, durationMs);
}

// ---------------------------------------------------------------------------------------------
// Map
// ---------------------------------------------------------------------------------------------

/**
 * Where a ranked-list selection puts the feature: the middle of the map area left uncovered by the
 * card stack. Mirrors `cameraPaddingForLayout` in skeleton/src/map/camera.ts (cards layout: 432 px
 * on the left, 32 px at the bottom).
 */
export async function mapFocusPoint(page: Page): Promise<Point> {
  const canvas = page.locator('canvas.maplibregl-canvas');
  const box = await canvas.boundingBox();
  if (box === null) throw new Error('map canvas has no box');
  const left = box.width >= 768 ? 432 : 0;
  const bottom = 32;
  return { x: box.x + left + (box.width - left) / 2, y: box.y + (box.height - bottom) / 2 };
}

/** The map canvas is drawn and the camera has had time to finish moving and load tiles. */
export async function settleMap(page: Page, ms = 1600): Promise<void> {
  await page.locator('canvas.maplibregl-canvas').waitFor({ state: 'visible' });
  await beat(ms);
}

/**
 * Selects a feature from the ranked list (the camera centers on it), waits for the map to settle,
 * then clicks it on the map at the spot the camera moved it to.
 */
export async function selectThenClickOnMap(row: Locator): Promise<void> {
  const page = row.page();
  await showClick(row);
  await settleMap(page);
  await showClickAt(page, await mapFocusPoint(page), 900);
}

// ---------------------------------------------------------------------------------------------
// Apps
// ---------------------------------------------------------------------------------------------

export function rankedOptions(page: Page): Locator {
  return page.getByRole('listbox', { name: 'Ranked list' }).getByRole('option');
}

/** Opens Sunblock and waits for the ranked list, the choropleth legend, and the map. */
export async function openSunblock(page: Page): Promise<void> {
  await page.goto(SUNBLOCK_URL);
  await expect(rankedOptions(page).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('region', { name: 'Priority score' })).toBeVisible();
  await settleMap(page, 2500);
}

/**
 * Opens Detours and waits for places and the data banner (live or demo). Against the local preview the
 * places function is made to fail, as in the e2e suite, so the app shows demo data and nothing
 * reaches Tripadvisor.
 */
export async function openDetours(page: Page): Promise<void> {
  if (DETOURS_IS_LOCAL) {
    await page.route('**/api/places*', (route) =>
      route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'unavailable (demo recording)' }),
      }),
    );
  }
  await page.goto(DETOURS_URL);
  await expect(rankedOptions(page).first()).toBeVisible({ timeout: 30_000 });
  // Above 3 mi Detours shows demo data, so the scenes must stay at or below it to record live ratings.
  const radiusMi = Number(await page.getByRole('slider', { name: /^Search radius/ }).inputValue());
  if (!(radiusMi <= DETOURS_MAX_LIVE_RADIUS_MI)) {
    throw new Error(`Detours opened at ${radiusMi} mi; demo scenes need ${DETOURS_MAX_LIVE_RADIUS_MI} mi or less`);
  }
  await expect(
    page.getByRole('status').filter({ hasText: /^(Live data|Demo data|Tripadvisor data is only)/ }),
  ).toBeVisible();
  await settleMap(page, 2500);
}

// ---------------------------------------------------------------------------------------------
// Cards
// ---------------------------------------------------------------------------------------------

/** file:// URL of a title card in video/cards/, with optional query parameters. */
export function cardUrl(name: string, params: Record<string, string> = {}): string {
  const url = pathToFileURL(join(CARDS_DIR, `${name}.html`));
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return url.href;
}

/** "github.com/<owner>/cartolage", from the `origin` remote. */
export function repoPath(): string {
  const remote = execSync('git remote get-url origin', { cwd: ROOT, encoding: 'utf8' }).trim();
  const m = /github\.com[:/]([^/]+)\//.exec(remote);
  if (m === null) throw new Error(`cannot read the GitHub owner from the origin remote: ${remote}`);
  return `github.com/${m[1]}/cartolage`;
}

/** First non-empty line of LICENSE, e.g. "MIT License". */
export function licenseName(): string {
  const line = readFileSync(join(ROOT, 'LICENSE'), 'utf8')
    .split('\n')
    .map((l) => l.trim())
    .find((l) => l !== '');
  return line ?? 'See LICENSE';
}

/** "https://x.netlify.app/" → "x.netlify.app". */
export function displayUrl(url: string): string {
  return url.replace(/^https?:\/\//, '').replace(/\/$/, '');
}

// ---------------------------------------------------------------------------------------------
// Fixture: overlay in every page, and the video saved as video/raw/<scene>.webm.
// ---------------------------------------------------------------------------------------------

/** "03-sunblock-select.scene.ts" → "03-sunblock-select". */
function sceneName(file: string): string {
  return basename(file).replace(/\.scene\.ts$/, '');
}

export const test = base.extend<{ scene: void }>({
  scene: [
    async ({ page }, use, testInfo) => {
      await page.addInitScript(installOverlay);
      await use();
      const video = page.video();
      await page.close();
      if (video !== null) {
        mkdirSync(RAW_DIR, { recursive: true });
        await video.saveAs(join(RAW_DIR, `${sceneName(testInfo.file)}.webm`));
        await video.delete();
      }
    },
    { auto: true },
  ],
});

export { expect };
