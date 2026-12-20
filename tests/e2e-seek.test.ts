// The time line at the bottom of the HTML file (the owner, 20.12.2026: it is
// to be easier to move about by dragging it). Runs a file in a window that is
// never shown, with the mouse and the keyboard: a press goes to a slide, a
// drag passes over them, the box over the line says where one is, and nothing
// of the manuscript is ever shown. Needs `npm run build` first.
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron as electron, type ElectronApplication, type Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newProject, newScene, richText } from '../src/shared/format/factory';
import { showStep } from '../src/shared/layout/steps';
import type { Project } from '../src/shared/format/schema';
import { htmlFile } from './fixtures/htmlFile';
import { OFFLINE } from './fixtures/offline';

const root = resolve(__dirname, '..');
const built =
  existsSync(join(root, 'out/main/index.js')) && existsSync(join(root, 'out/player/player.js'));

/** Eleven slides, so each is a tenth of the line from the next, in two chapters. */
function eleven(): Project {
  const project = newProject('Elleve');
  for (let i = 1; i <= 11; i++) {
    const scene = newScene('content', `Lysark ${i}`);
    scene.script = `Hemmelig manus ${i}`;
    scene.elements.push({
      id: `e_${i}`,
      type: 'text',
      role: 'title',
      content: richText(`Nummer ${i}`),
      align: 'left',
      valign: 'top',
      box: { x: 120, y: 96, w: 1600, h: 120, rotation: 0 },
    });
    if (i === 1) scene.chapter = 'Første del';
    if (i === 6) scene.chapter = 'Andre del';
    // A slide with a step: a drag shows it as it is before the step.
    if (i === 4) scene.timeline.push(showStep(scene, ['e_4'], 't_4'));
    project.scenes.push(scene);
  }
  return project;
}

describe.skipIf(!built)('the time line in the HTML file, end to end', () => {
  let work: string;
  let app: ElectronApplication;
  let player: Page;
  const errors: string[] = [];

  const now = (): Promise<number> =>
    player.locator('.lp-seek').evaluate((el) => Number(el.getAttribute('aria-valuenow')));
  /** Where on the screen a slide stands on the line. */
  const placeOf = (number: number): Promise<{ x: number; y: number }> =>
    player.locator('.lp-seek-track').evaluate((el, n) => {
      const box = el.getBoundingClientRect();
      return { x: box.left + (box.width * (n - 1)) / 10, y: box.top + box.height / 2 };
    }, number);

  beforeAll(async () => {
    work = mkdtempSync(join(tmpdir(), 'lysark-tidslinje-html-'));
    const file = join(work, 'elleve.html');
    writeFileSync(file, htmlFile(eleven()));
    app = await electron.launch({
      args: [root, OFFLINE, `--user-data-dir=${join(work, 'userdata')}`],
      env: { ...process.env, LYSARK_HIDDEN: '1' },
    });
    await app.firstWindow();
    const opened = app.waitForEvent('window');
    await app.evaluate(async ({ BrowserWindow }, path) => {
      const window = new BrowserWindow({ show: false, width: 1200, height: 800 });
      await window.loadFile(path);
    }, file);
    player = await opened;
    player.on('pageerror', (error) => errors.push(String(error)));
    await player.emulateMedia({ reducedMotion: 'reduce' });
    await player.waitForSelector('.lp-stage .ls-scene');
  }, 60_000);

  afterAll(async () => {
    await app
      ?.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach((w) => w.destroy()))
      .catch(() => undefined);
    await app?.close().catch(() => undefined);
    if (work) rmSync(work, { recursive: true, force: true });
  });

  it('goes to the slide that is pressed', async () => {
    const { x, y } = await placeOf(8);
    await player.mouse.click(x, y);
    expect(await now()).toBe(8);
    expect(await player.locator('.lp-stage').textContent()).toContain('Nummer 8');
    expect(await player.locator('.lp-counter').textContent()).toContain('8');
    // The keys still turn the pages: the slide has the focus, not the line.
    await player.keyboard.press('ArrowRight');
    expect(await now()).toBe(9);
  });

  it('follows the pointer while it is dragged, also far above the line, and says where one is', async () => {
    const tip = player.locator('.lp-seek-tip');
    const from = await placeOf(9);
    await player.mouse.move(from.x, from.y);
    await player.mouse.down();
    for (const n of [7, 5, 3]) {
      const { x, y } = await placeOf(n);
      await player.mouse.move(x, y - 200);
      expect(await now()).toBe(n);
      expect(await player.locator('.lp-stage').textContent()).toContain(`Nummer ${n}`);
      expect(await tip.textContent()).toBe(
        `${n > 5 ? 'Andre del' : 'Første del'}${n}. Lysark ${n}`,
      );
    }
    // Past the end of the line is the first slide.
    await player.mouse.move(-50, from.y);
    expect(await now()).toBe(1);
    const fourth = await placeOf(4);
    await player.mouse.move(fourth.x, fourth.y);
    await player.mouse.up();
    expect(await now()).toBe(4);
    expect(await tip.isHidden()).toBe(true);
    // It is let go: the pointer moves nothing more.
    await player.mouse.move(from.x, from.y - 300);
    expect(await now()).toBe(4);
    // The slide is shown from its beginning, and its step is still there to take.
    const title = player.locator('.lp-stage [data-el="e_4"]');
    const seen = () =>
      title.evaluate(
        (el) =>
          getComputedStyle(el).visibility !== 'hidden' && getComputedStyle(el).opacity !== '0',
      );
    expect(await seen()).toBe(false);
    await player.keyboard.press('ArrowRight');
    await expect.poll(seen, { timeout: 15_000 }).toBe(true);
    expect(await now()).toBe(4);
  }, 60_000);

  it('can be used from the keyboard, and tells where one is', async () => {
    const seek = player.getByRole('slider', { name: 'Tidslinje' });
    await seek.focus();
    await player.keyboard.press('ArrowRight');
    expect(await now()).toBe(5);
    await player.keyboard.press('ArrowLeft');
    await player.keyboard.press('ArrowLeft');
    expect(await now()).toBe(3);
    expect(await seek.getAttribute('aria-valuetext')).toContain('Lysark 3');
  });

  it('has a gap where a chapter begins', async () => {
    const gaps = await player
      .locator('.lp-seek-chapter')
      .evaluateAll((all) => all.map((el) => (el as HTMLElement).style.left));
    expect(gaps).toEqual(['50%']);
  });

  it('never shows the manuscript, and has the help behind a sign', async () => {
    const shown = (): Promise<string> => player.evaluate(() => document.body.innerText);
    expect(await player.getByRole('button', { name: 'Manus' }).count()).toBe(0);
    await player.keyboard.press('m');
    expect(await shown()).not.toContain('manus');
    const help = player.getByRole('button', { name: 'Hjelp' });
    expect(await help.textContent()).toBe('?');
    await help.click();
    expect(await player.getByRole('dialog').textContent()).not.toMatch(/manus/i);
    await player.keyboard.press('Escape');
    // Nor on paper.
    await player.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
    expect(await player.locator('.lp-print-page').count()).toBe(11);
    expect(await player.locator('.lp-print').textContent()).not.toContain('Hemmelig');
    expect(errors).toEqual([]);
  });
});
