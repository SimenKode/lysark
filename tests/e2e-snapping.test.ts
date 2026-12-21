// Runs the built program end to end for lining up on the slide, the way it
// is done in Figma: a box dragged near the middle of another lands exactly
// on it, with a guide while it is dragged; a box dragged between two others
// lands where the gaps are equal, with their size shown; and the buttons at
// the top of the «Element» tab line the chosen elements up and spread them
// evenly, one step each in «Angre». On the light and the dark style. Needs
// `npm run build`. The window is never shown, and nothing touches the
// network. The content is test content ("A", "B"), not subject matter.
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  _electron as electron,
  type ElectronApplication,
  type Locator,
  type Page,
} from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newProject, newScene, richText } from '../src/shared/format/factory';
import type { Box, ShapeElement } from '../src/shared/format/schema';
import { OFFLINE } from './fixtures/offline';

const root = resolve(__dirname, '..');
const built =
  existsSync(join(root, 'out/main/index.js')) && existsSync(join(root, 'out/player/player.js'));
const packaged = process.env.LYSARK_APP;
const shots = process.env.LYSARK_SHOTS;

/** The slides: what is dragged onto a middle, what is dragged between two, and what is lined up by the buttons. */
const SLIDES: Array<Record<string, Box>> = [
  {
    e_a: { x: 520, y: 160, w: 240, h: 120, rotation: 0 },
    e_b: { x: 1240, y: 640, w: 120, h: 100, rotation: 0 },
  },
  {
    e_c: { x: 360, y: 600, w: 100, h: 100, rotation: 0 },
    e_d: { x: 1400, y: 300, w: 60, h: 100, rotation: 0 },
    e_e: { x: 820, y: 600, w: 100, h: 100, rotation: 0 },
  },
  {
    e_f: { x: 200, y: 200, w: 200, h: 100, rotation: 0 },
    e_g: { x: 700, y: 350, w: 100, h: 150, rotation: 0 },
    e_h: { x: 1400, y: 500, w: 300, h: 100, rotation: 0 },
  },
];

/** The colour of the guides, which is the editor's and the same on every style. */
const GUIDE = 'rgb(230, 0, 126)';

describe.skipIf(!built)('lining up on the slide, end to end', () => {
  let work: string;
  let app: ElectronApplication;
  let page: Page;

  const shot = async (name: string): Promise<void> => {
    if (!shots) return;
    mkdirSync(shots, { recursive: true });
    await page.screenshot({ path: join(shots, `${name}.png`) });
  };
  const el = (id: string): Locator => page.locator(`.stage-inner [data-el="${id}"]`);
  /** Where an element stands on the slide, as it is drawn. */
  const place = (id: string): Promise<{ x: number; y: number }> =>
    el(id).evaluate((node) => ({
      x: parseFloat((node as HTMLElement).style.left),
      y: parseFloat((node as HTMLElement).style.top),
    }));
  const lefts = (ids: string[]): Promise<number[]> =>
    Promise.all(ids.map(async (id) => (await place(id)).x));
  const tops = (ids: string[]): Promise<number[]> =>
    Promise.all(ids.map(async (id) => (await place(id)).y));
  /** A point on the slide (in stage pixels) as a point on the screen. */
  const onScreen = async (x: number, y: number): Promise<{ x: number; y: number }> => {
    const slide = (await page.locator('.stage-inner').boundingBox())!;
    const scale = slide.width / 1920;
    return { x: slide.x + x * scale, y: slide.y + y * scale };
  };
  /** Presses on the middle of a box and drags it so that it would stand at (x, y); the button is held. */
  const dragTo = async (from: Box, x: number, y: number): Promise<void> => {
    const a = await onScreen(from.x + from.w / 2, from.y + from.h / 2);
    const b = await onScreen(x + from.w / 2, y + from.h / 2);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 2 });
  };
  const goTo = async (index: number): Promise<void> => {
    await page.locator('.scene-item').nth(index).click();
    await page.waitForSelector(`.stage-inner [data-el="${Object.keys(SLIDES[index]!)[0]}"]`);
  };
  const chooseNothing = async (): Promise<void> => {
    const empty = await onScreen(1880, 1040);
    await page.mouse.click(empty.x, empty.y);
  };
  const undo = (): Promise<void> => page.getByRole('button', { name: 'Angre' }).click();
  const button = (name: string): Locator =>
    page.locator('.align-row').getByRole('button', { name });
  const chooseStyle = async (name: RegExp): Promise<void> => {
    await page.locator('.topbar-actions').getByRole('button', { name: 'Innstillinger' }).click();
    const dialog = page.locator('dialog.dialog');
    await dialog.getByRole('radio', { name }).check();
    await dialog.getByRole('button', { name: 'Lukk' }).click();
    await dialog.waitFor({ state: 'detached' });
  };
  const guideColour = (): Promise<string> =>
    page
      .locator('.line-up-marks .line-up-guide')
      .first()
      .evaluate((node) => getComputedStyle(node).stroke);

  /** B dragged five pixels past the middle of A: its middle lands on A's, with a guide through both. */
  const toMiddle = async (picture?: string): Promise<void> => {
    await goTo(0);
    const b = SLIDES[0]!.e_b!;
    await dragTo(b, 585, b.y);
    await expect.poll(() => page.locator('.line-up-marks line[x1="640"]').count()).toBe(1);
    expect(await guideColour()).toBe(GUIDE);
    // B's middle lies on A's, and the guide runs from the top of A to the bottom of B.
    const guide = page.locator('.line-up-marks line[x1="640"]');
    expect(await guide.getAttribute('y1')).toBe('160');
    expect(Number(await guide.getAttribute('y2'))).toBeGreaterThanOrEqual(735);
    if (picture) await shot(picture);
    await page.mouse.up();
    await expect.poll(() => page.locator('.line-up-marks').count()).toBe(0);
    expect((await place('e_b')).x).toBe(580);
    await undo();
    await expect.poll(async () => (await place('e_b')).x).toBe(b.x);
  };

  /** D dragged six pixels from midway between C and E: it lands midway, and the two gaps say 150. */
  const between = async (picture?: string): Promise<void> => {
    await goTo(1);
    const d = SLIDES[1]!.e_d!;
    await dragTo(d, 616, 603);
    await expect
      .poll(() => page.locator('.line-up-marks .line-up-size').allTextContents())
      .toEqual(['150', '150']);
    expect(await page.locator('.line-up-marks .line-up-gap').count()).toBe(2);
    if (picture) await shot(picture);
    await page.mouse.up();
    expect(await place('e_d')).toEqual({ x: 610, y: 600 });
    await undo();
    await expect.poll(() => place('e_d')).toEqual({ x: d.x, y: d.y });
  };

  beforeAll(async () => {
    work = mkdtempSync(join(tmpdir(), 'lysark-festing-'));
    const projectDir = join(work, 'prosjekt');
    mkdirSync(join(projectDir, 'media'), { recursive: true });
    const project = newProject('Testforelesning', 'lys');
    SLIDES.forEach((boxes, index) => {
      const scene = newScene('content', `Lysark ${'ABC'[index]}`);
      scene.showLogo = false;
      for (const [id, box] of Object.entries(boxes)) {
        const shape: ShapeElement = {
          id,
          type: 'shape',
          geometry: 'rect',
          fill: 'lilla',
          content: richText(id.slice(-1).toUpperCase()),
          box,
        };
        scene.elements.push(shape);
      }
      project.scenes.push(scene);
    });
    writeFileSync(join(projectDir, 'prosjekt.json'), JSON.stringify(project, null, 2), 'utf8');

    const args = [OFFLINE, `--user-data-dir=${join(work, 'userdata')}`, projectDir];
    app = await electron.launch({
      ...(packaged ? { executablePath: packaged, args } : { args: [root, ...args] }),
      env: { ...process.env, LYSARK_HIDDEN: '1' },
    });
    page = await app.firstWindow();
    await page.waitForSelector('.app');
    await goTo(0);
  }, 60_000);

  afterAll(async () => {
    await app
      ?.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach((w) => w.destroy()))
      .catch(() => undefined);
    await app?.close().catch(() => undefined);
    if (work) rmSync(work, { recursive: true, force: true });
  });

  it('lands a box dragged near the middle of another exactly on it, with a guide', async () => {
    await toMiddle('festing-1-midten-lys');
  });

  it('lands a box dragged between two others where the gaps are equal, and shows them', async () => {
    await between('festing-2-mellomrom-lys');
  });

  it('lines up nothing while Alt is held', async () => {
    await goTo(0);
    const b = SLIDES[0]!.e_b!;
    await page.keyboard.down('Alt');
    await dragTo(b, 585, b.y);
    expect(await page.locator('.line-up-marks').count()).toBe(0);
    await page.mouse.up();
    await page.keyboard.up('Alt');
    expect(Math.abs((await place('e_b')).x - 585)).toBeLessThanOrEqual(3);
    await undo();
    await expect.poll(async () => (await place('e_b')).x).toBe(b.x);
  });

  it('lines several up and spreads them with the buttons, one step each in «Angre»', async () => {
    await goTo(2);
    const ids = ['e_f', 'e_g', 'e_h'];
    await el('e_f').click();
    await el('e_g').click({ modifiers: ['Shift'] });
    await el('e_h').click({ modifiers: ['Shift'] });
    await expect
      .poll(() => page.locator('.panel-body h3').first().textContent())
      .toBe('3 elementer valgt');
    expect(await page.locator('.align-row button').count()).toBe(8);
    await shot('festing-3-knapper-lys');

    await button('Juster til venstre').click();
    await expect.poll(() => lefts(ids)).toEqual([200, 200, 200]);
    // Lined up already: pressing it again would do nothing.
    expect(await button('Juster til venstre').isDisabled()).toBe(true);
    await button('Juster til toppen').click();
    await expect.poll(() => tops(ids)).toEqual([200, 200, 200]);
    // One step back takes the tops back, and leaves the lefts.
    await undo();
    await expect.poll(() => tops(ids)).toEqual([200, 350, 500]);
    expect(await lefts(ids)).toEqual([200, 200, 200]);
    await undo();
    await expect.poll(() => lefts(ids)).toEqual([200, 700, 1400]);

    // The frame runs from 200 to 600: its middle is 400.
    await button('Midtstill nedover').click();
    await expect.poll(() => tops(ids)).toEqual([350, 325, 350]);
    await undo();
    await expect.poll(() => tops(ids)).toEqual([200, 350, 500]);

    // From 200 to 1700, with 600 filled: two gaps of 450.
    await button('Fordel jevnt bortover').click();
    await expect.poll(() => lefts(ids)).toEqual([200, 850, 1400]);
    await undo();
    await expect.poll(() => lefts(ids)).toEqual([200, 700, 1400]);

    // One element is lined up to the slide, and cannot be spread.
    await chooseNothing();
    await el('e_f').click();
    await expect
      .poll(() => page.locator('.panel-body h3').first().textContent())
      .toBe('Rektangel: F');
    expect(await button('Fordel jevnt bortover').isDisabled()).toBe(true);
    await button('Juster til høyre').click();
    await expect.poll(async () => (await place('e_f')).x).toBe(1720);
    await undo();
    await expect.poll(async () => (await place('e_f')).x).toBe(200);
  });

  it('moves a group as one when it is lined up with another element', async () => {
    await goTo(2);
    await chooseNothing();
    await el('e_f').click();
    await el('e_g').click({ modifiers: ['Shift'] });
    await page.getByRole('button', { name: 'Grupper', exact: true }).click();
    await el('e_h').click({ modifiers: ['Shift'] });
    await expect
      .poll(() => page.locator('.panel-body h3').first().textContent())
      .toBe('3 elementer valgt');
    // The group runs from 200 to 500, H from 500 to 600: the group's bottom goes to 600.
    await button('Juster til bunnen').click();
    await expect.poll(() => tops(['e_f', 'e_g', 'e_h'])).toEqual([300, 450, 500]);
    await undo();
    await expect.poll(() => tops(['e_f', 'e_g', 'e_h'])).toEqual([200, 350, 500]);
    await undo();
    await chooseNothing();
  });

  it('shows the same on the dark style', async () => {
    await chooseStyle(/^Mørk/);
    await toMiddle('festing-4-midten-mork');
    await between('festing-5-mellomrom-mork');
    await goTo(2);
    await el('e_f').click();
    await el('e_g').click({ modifiers: ['Shift'] });
    await el('e_h').click({ modifiers: ['Shift'] });
    await shot('festing-6-knapper-mork');
    await chooseNothing();
  });
});
