// Runs the built program end to end for lists that work like SmartArt: the
// gallery «Figur» by the mouse and by the keyboard; a «Liste» written in
// straight on the slide with Enter, Shift+Enter, Backspace and Tab; «Oppsett»
// through all six and back with every box and its text; four loose boxes in
// a 2 x 2 made into a «Rutenett» that keeps their ids and steps; and the
// saved HTML file, which draws the same boxes with the same size of text as
// the stage, and says nothing of what an empty box is for. Needs `npm run
// build`. The window is never shown, nothing touches the network, and the
// content is test content.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
import type {
  FigureElement,
  Project,
  Scene,
  ShapeElement,
  TextElement,
} from '../src/shared/format/schema';
import { htmlFile, projectIn } from './fixtures/htmlFile';
import { OFFLINE } from './fixtures/offline';

const root = resolve(__dirname, '..');
const built =
  existsSync(join(root, 'out/main/index.js')) && existsSync(join(root, 'out/player/player.js'));
const packaged = process.env.LYSARK_APP;
const shots = process.env.LYSARK_SHOTS;
const AT_ONCE = { force: true };

const at = (x: number, y: number, w: number, h: number) => ({ x, y, w, h, rotation: 0 });
const title = (id: string, said: string): TextElement => ({
  id,
  type: 'text',
  role: 'title',
  content: richText(said),
  align: 'left',
  valign: 'top',
  box: at(120, 96, 1680, 110),
});
const loose = (id: string, said: string, x: number, y: number): ShapeElement => ({
  id,
  type: 'shape',
  geometry: 'roundRect',
  fill: 'oransje',
  content: richText(said),
  fontSize: 38,
  box: at(x, y, 700, 200),
});

/** «A» to put a list in; «B» with four loose boxes in a 2 x 2, the first of which comes in at a step. */
function lecture(): Project {
  const project = newProject('Lister');
  const a = newScene('content', 'A');
  a.id = 's_a';
  a.showLogo = false;
  a.elements.push(title('e_tittel_a', 'Overskrift A'));
  const b = newScene('content', 'B');
  b.id = 's_b';
  b.showLogo = false;
  b.elements.push(
    title('e_tittel_b', 'Overskrift B'),
    loose('e_b1', 'A', 120, 260),
    loose('e_b2', 'B\nb', 900, 270),
    loose('e_b3', 'C', 120, 520),
    loose('e_b4', 'D', 900, 510),
  );
  b.timeline.push({
    id: 't_b1',
    actions: [{ target: 'e_b1', effect: 'fade', duration: 0.4 }],
  });
  project.scenes.push(a, b);
  return project;
}

describe.skipIf(!built)('lists that work like SmartArt, end to end', () => {
  let work: string;
  let userData: string;
  let app: ElectronApplication;
  let page: Page;
  const file = join(tmpdir(), 'unused');
  let html = file;

  const shot = async (target: Page, name: string): Promise<void> => {
    if (!shots) return;
    mkdirSync(shots, { recursive: true });
    await target.screenshot({ path: join(shots, `${name}.png`) });
  };
  const stage = (): Locator => page.locator('.stage-inner');
  const heading = (): Promise<string | null> =>
    page.locator('.panel-body h3').first().textContent();
  const save = async (): Promise<Project> => {
    const button = page.locator('.topbar-actions').getByRole('button', { name: /^Lagre/ });
    await button.click(AT_ONCE);
    await expect.poll(() => button.textContent(), { timeout: 30_000 }).toBe('Lagret');
    return projectIn(readFileSync(html, 'utf8'));
  };
  const figureIn = (scene: Scene): FigureElement =>
    scene.elements.find((el): el is FigureElement => el.type === 'figure')!;
  /** The boxes of the slide's figure, in the order of its form. */
  const boxesIn = (scene: Scene): ShapeElement[] => {
    const figure = figureIn(scene);
    return figure.items.map(
      (item) =>
        scene.elements.find(
          (el) => el.of?.figure === figure.id && el.of.part === `box:${item.id}`,
        ) as ShapeElement,
    );
  };
  const arrowsIn = (scene: Scene): number =>
    scene.elements.filter(
      (el) =>
        el.of?.figure === figureIn(scene).id && el.type === 'shape' && el.geometry === 'arrow',
    ).length;
  /** The form of the slide's figure, one box a line: its heading, and «/» before the text under it. */
  const form = (scene: Scene): string[] =>
    figureIn(scene).items.map((item) => (item.detail ? `${item.text}/${item.detail}` : item.text));
  /** What the boxes on the stage show, one line each. */
  const onStage = (): Promise<string[]> =>
    stage()
      .locator('.ls-el-shape .ls-shape-content')
      .evaluateAll((nodes) =>
        nodes.map((node) => [...node.querySelectorAll('p')].map((p) => p.textContent).join('/')),
      );
  const editing = (): Promise<number> => stage().locator('.scene-host .is-editing').count();
  const openGallery = async (): Promise<Locator> => {
    await page.locator('.insertbar').getByRole('button', { name: 'Figur' }).click(AT_ONCE);
    const gallery = page.locator('.insertbar .figure-gallery');
    await gallery.waitFor();
    return gallery;
  };
  const focusedName = (): Promise<string | null | undefined> =>
    page.evaluate(() => document.activeElement?.textContent);
  /** Opens a saved HTML file as a student would, in a window that is never shown. */
  const asStudent = async (path: string): Promise<Page> => {
    const opened = app.waitForEvent('window');
    await app.evaluate(async ({ BrowserWindow }, file) => {
      const window = new BrowserWindow({ show: false, width: 1200, height: 800 });
      await window.loadFile(file);
    }, path);
    const player = await opened;
    await player.waitForSelector('.lp-stage .ls-scene');
    return player;
  };
  /** Where each box of a figure stands, and the size of its text, as it is drawn in `where`. */
  const drawn = (where: Locator, ids: string[]) =>
    Promise.all(
      ids.map((id) =>
        where.locator(`[data-el="${id}"]`).evaluate((node) => {
          const style = (node as HTMLElement).style;
          // What an empty box is for is said on the stage only: it has no text to measure.
          const text = node.querySelector<HTMLElement>('.ls-shape-content:not(:has(.ls-hint))');
          return {
            box: [style.left, style.top, style.width, style.height].join(' '),
            size: text ? getComputedStyle(text).fontSize : '',
          };
        }),
      ),
    );

  beforeAll(async () => {
    work = mkdtempSync(join(tmpdir(), 'lysark-lister-'));
    userData = join(work, 'userdata');
    html = join(work, 'Lister.html');
    writeFileSync(html, htmlFile(lecture()));
    const args = [OFFLINE, `--user-data-dir=${userData}`, html];
    app = await electron.launch({
      ...(packaged ? { executablePath: packaged, args } : { args: [root, ...args] }),
      env: { ...process.env, LYSARK_HIDDEN: '1' },
    });
    page = await app.firstWindow();
    page.setDefaultTimeout(10_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForSelector('.scene-item');
  }, 60_000);

  afterAll(async () => {
    await app
      ?.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach((w) => w.destroy()))
      .catch(() => undefined);
    await app?.close().catch(() => undefined);
    if (work) rmSync(work, { recursive: true, force: true });
  });

  it('shows the figures as drawings in groups, which the keyboard goes through', async () => {
    let gallery = await openGallery();
    expect(await gallery.locator('.figure-gallery-heading').allTextContents()).toEqual([
      'Lister og prosesser',
      'Tid',
      'Tall',
      'Nettverk',
    ]);
    expect(await gallery.getByRole('menuitem').allTextContents()).toEqual([
      'Liste',
      'Rad',
      'Rutenett',
      'Prosess',
      'Syklus',
      'Lag',
      'Sammenligning',
      'Tidsakse',
      'Søylediagram',
      'Linjediagram',
      'Nettverk',
    ]);
    // Each is a drawing of the program's own over its name.
    expect(await gallery.locator('.figure-gallery-item svg.icon').count()).toBe(11);
    await shot(page, 'figur-galleri');
    expect(await focusedName()).toBe('Liste');
    await page.keyboard.press('ArrowRight');
    expect(await focusedName()).toBe('Rad');
    await page.keyboard.press('ArrowDown');
    expect(await focusedName()).toBe('Lag');
    await page.keyboard.press('ArrowDown');
    expect(await focusedName()).toBe('Søylediagram');
    await page.keyboard.press('ArrowLeft');
    expect(await focusedName()).toBe('Tidsakse');
    await page.keyboard.press('End');
    expect(await focusedName()).toBe('Nettverk');
    await page.keyboard.press('Home');
    expect(await focusedName()).toBe('Liste');
    // Escape puts it away, and «Figur» has focus again.
    await page.keyboard.press('Escape');
    expect(await gallery.count()).toBe(0);
    expect(await focusedName()).toContain('Figur');
    // A click elsewhere puts it away too.
    gallery = await openGallery();
    await stage().click({ position: { x: 5, y: 5 }, ...AT_ONCE });
    expect(await gallery.count()).toBe(0);
  });

  it('puts a list in, and is written in straight in its boxes', async () => {
    const gallery = await openGallery();
    await gallery.getByRole('menuitem', { name: 'Liste' }).click(AT_ONCE);
    await expect.poll(heading).toBe('Figur: Liste');
    // Three empty boxes that say what they are for, and the writing begins in the first.
    await expect.poll(() => stage().locator('.ls-el-shape').count()).toBe(3);
    await expect.poll(editing).toBe(1);
    expect(await stage().locator('.ls-hint').allTextContents()).toEqual(['Tekst', 'Tekst']);
    await shot(page, 'liste-ny');

    await page.keyboard.type('A');
    await page.keyboard.press('Enter');
    await page.keyboard.type('B');
    await page.keyboard.press('Enter');
    await page.keyboard.type('C');
    // Written from the top, the empty boxes are filled: no more boxes than were asked for.
    await expect.poll(() => stage().locator('.ls-el-shape').count()).toBe(3);
    // Enter at the end of the last box makes a new one; Backspace in it takes it away again.
    await page.keyboard.press('Enter');
    await expect.poll(() => stage().locator('.ls-el-shape').count()).toBe(4);
    await page.keyboard.press('Backspace');
    await expect.poll(() => stage().locator('.ls-el-shape').count()).toBe(3);
    // The writing goes on at the end of the box before.
    await page.keyboard.type('2');
    // Tab from the last box makes a new one.
    await page.keyboard.press('Tab');
    await expect.poll(() => stage().locator('.ls-el-shape').count()).toBe(4);
    await page.keyboard.type('D');
    // Shift+Tab goes back, and Shift+Enter writes text under the heading.
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Shift+Enter');
    await page.keyboard.type('c');
    await page.keyboard.press('Escape');
    await expect.poll(editing).toBe(0);
    let scene = (await save()).scenes[0]!;
    expect(form(scene)).toEqual(['A', 'B', 'C2/c', 'D']);
    expect(await onStage()).toEqual(['A', 'B', 'C2/c', 'D']);
    // With text under it, the heading is bold and the text smaller.
    const third = stage().locator(`[data-el="${boxesIn(scene)[2]!.id}"]`);
    expect(await third.locator('strong').textContent()).toBe('C2');
    const sizes = await third
      .locator('p')
      .evaluateAll((ps) => ps.map((p) => parseFloat(getComputedStyle(p).fontSize)));
    expect(sizes[1]!).toBeLessThan(sizes[0]!);

    // Enter in the middle of a box splits it; Delete at the end joins the next one in.
    await stage()
      .locator(`[data-el="${boxesIn(scene)[0]!.id}"]`)
      .dblclick(AT_ONCE);
    await expect.poll(editing).toBe(1);
    await page.keyboard.press('End');
    await page.keyboard.type('xy');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Enter');
    await expect.poll(() => stage().locator('.ls-el-shape').count()).toBe(5);
    await page.keyboard.press('Escape');
    await expect.poll(editing).toBe(0);
    scene = (await save()).scenes[0]!;
    expect(form(scene)).toEqual(['Ax', 'y', 'B', 'C2/c', 'D']);
    await stage()
      .locator(`[data-el="${boxesIn(scene)[0]!.id}"]`)
      .dblclick(AT_ONCE);
    await expect.poll(editing).toBe(1);
    await page.keyboard.press('End');
    await page.keyboard.press('Delete');
    await expect.poll(() => stage().locator('.ls-el-shape').count()).toBe(4);
    await page.keyboard.press('Escape');
    await expect.poll(editing).toBe(0);
    scene = (await save()).scenes[0]!;
    expect(form(scene)).toEqual(['Axy', 'B', 'C2/c', 'D']);
    // All the boxes are the same size, and one size of text fits them all.
    const boxes = boxesIn(scene);
    expect(new Set(boxes.map((el) => `${el.box.w}x${el.box.h}`)).size).toBe(1);
    expect(new Set(boxes.map((el) => el.fontSize)).size).toBe(1);
    await shot(page, 'liste-skrevet');
  }, 120_000);

  it('offers no format that a box would lose, and the usual ones in a text box', async () => {
    const bar = page.locator('.text-toolbar');
    // An ordinary text box: the buttons as always.
    await stage().locator('[data-el="e_tittel_a"]').dblclick(AT_ONCE);
    await expect.poll(editing).toBe(1);
    expect(await bar.locator('.text-toolbar-note').count()).toBe(0);
    expect(await bar.getByRole('button', { name: 'K', exact: true }).count()).toBe(1);
    expect(await bar.getByRole('button', { name: 'Lenke' }).count()).toBe(1);
    await shot(page, 'tekstlinje-tekstboks');
    await page.keyboard.press('Escape');
    await expect.poll(editing).toBe(0);

    // A box of the list: only what is so, and «Ferdig».
    const scene = (await save()).scenes[0]!;
    const first = boxesIn(scene)[0]!;
    await stage().locator(`[data-el="${first.id}"]`).dblclick(AT_ONCE);
    await expect.poll(editing).toBe(1);
    expect(await bar.locator('.text-toolbar-note').textContent()).toBe(
      'Skriften i en figur følger figuren. Enter gir ny boks, Shift+Enter ny linje.',
    );
    expect(await bar.getByRole('button').allTextContents()).toEqual(['Ferdig']);
    await shot(page, 'tekstlinje-listeboks');
    // The keys for a format do nothing there.
    await page.keyboard.press('End');
    for (const key of ['Control+b', 'Control+i', 'Control+u', 'Control+Shift+h']) {
      await page.keyboard.press(key);
    }
    await page.keyboard.type('q');
    const writing = stage().locator('.scene-host .is-editing');
    expect(await writing.locator('strong, em, u, b, i, mark').count()).toBe(0);
    expect(await writing.textContent()).toBe('Axyq');
    await page.keyboard.press('Backspace');
    await page.getByRole('button', { name: 'Ferdig' }).click(AT_ONCE);
    await expect.poll(editing).toBe(0);
    expect(form((await save()).scenes[0]!)).toEqual(['Axy', 'B', 'C2/c', 'D']);
  }, 120_000);

  it('changes «Oppsett» through all six and back, and keeps every box and its text', async () => {
    // The whole figure is chosen, and its form is in the panel.
    if ((await heading()) !== 'Figur: Liste') {
      await page.getByRole('button', { name: 'Vis skjemaet' }).click(AT_ONCE);
    }
    await expect.poll(heading).toBe('Figur: Liste');
    let scene = (await save()).scenes[0]!;
    const ids = boxesIn(scene).map((el) => el.id);
    const choice = page.locator('fieldset.arrangement-choice');
    expect(await choice.getByRole('button').allTextContents()).toEqual([
      'Liste',
      'Rad',
      'Rutenett',
      'Prosess',
      'Syklus',
      'Lag',
    ]);
    const arrows: Record<string, number> = {
      Rad: 0,
      Rutenett: 0,
      Prosess: 3,
      Syklus: 4,
      Lag: 0,
      Liste: 0,
    };
    for (const [name, count] of Object.entries(arrows)) {
      await choice.getByRole('button', { name, exact: true }).click(AT_ONCE);
      await expect.poll(heading).toBe(`Figur: ${name}`);
      expect(
        await choice.getByRole('button', { name, exact: true }).getAttribute('aria-pressed'),
      ).toBe('true');
      await expect.poll(onStage).toEqual(['Axy', 'B', 'C2/c', 'D']);
      scene = (await save()).scenes[0]!;
      expect(form(scene)).toEqual(['Axy', 'B', 'C2/c', 'D']);
      // The boxes are the same elements all the way.
      expect(boxesIn(scene).map((el) => el.id)).toEqual(ids);
      expect(arrowsIn(scene)).toBe(count);
      // Each box lies inside the frame.
      const frame = figureIn(scene).box;
      for (const el of boxesIn(scene)) {
        expect(el.box.x).toBeGreaterThanOrEqual(frame.x - 0.5);
        expect(el.box.y).toBeGreaterThanOrEqual(frame.y - 0.5);
        expect(el.box.x + el.box.w).toBeLessThanOrEqual(frame.x + frame.w + 0.5);
        expect(el.box.y + el.box.h).toBeLessThanOrEqual(frame.y + frame.h + 0.5);
      }
      if (name === 'Syklus') await shot(page, 'liste-syklus');
    }
  }, 120_000);

  it('fits one size of text to all the boxes, unless the lecturer sets one', async () => {
    let scene = (await save()).scenes[0]!;
    const own = figureIn(scene);
    expect(own.fittedSize).toBeUndefined();
    // A word too long for a box at the list's own size: the text of every box is made smaller.
    await page.getByLabel('Overskrift i boks 2').fill(`B${'b'.repeat(80)}`);
    await expect.poll(async () => figureIn((await save()).scenes[0]!).fittedSize).toBeLessThan(36);
    scene = (await save()).scenes[0]!;
    const fitted = figureIn(scene).fittedSize!;
    expect(new Set(boxesIn(scene).map((el) => el.fontSize))).toEqual(new Set([fitted]));
    expect(await page.getByLabel('Skriftstørrelse', { exact: true }).inputValue()).toBe(
      String(fitted),
    );
    const automatic = page.getByLabel('Automatisk skriftstørrelse');
    expect(await automatic.isChecked()).toBe(true);
    // A size the lecturer sets wins, and automatic is off; turned on again, the size is fitted.
    await page.getByLabel('Skriftstørrelse', { exact: true }).fill('20');
    await page.getByLabel('Skriftstørrelse', { exact: true }).press('Enter');
    await expect.poll(() => automatic.isChecked()).toBe(false);
    scene = (await save()).scenes[0]!;
    expect(figureIn(scene).fontSize).toBe(20);
    expect(figureIn(scene).fittedSize).toBeUndefined();
    await automatic.check(AT_ONCE);
    scene = (await save()).scenes[0]!;
    expect(figureIn(scene).fontSize).toBeUndefined();
    expect(figureIn(scene).fittedSize).toBe(fitted);
    // Short again, the text has the list's own size.
    await page.getByLabel('Overskrift i boks 2').fill('B');
    await expect.poll(async () => figureIn((await save()).scenes[0]!).fittedSize).toBeUndefined();
    // One more box, empty, which says what it is for on the stage only.
    await page.getByRole('button', { name: 'Legg til boks' }).click(AT_ONCE);
    await expect.poll(() => stage().locator('.ls-hint').allTextContents()).toEqual(['Tekst']);
  }, 120_000);

  it('makes four loose boxes in a 2 x 2 into a grid that keeps their ids and steps', async () => {
    await page.locator('.scene-item').nth(1).click(AT_ONCE);
    await stage().locator('[data-el="e_b1"]').waitFor();
    await shot(page, 'løse-bokser-før');
    // With the title among them, it cannot be done, and the menu says why.
    await stage().locator('[data-el="e_tittel_b"]').click(AT_ONCE);
    for (const id of ['e_b1', 'e_b2']) {
      await stage()
        .locator(`[data-el="${id}"]`)
        .click({ modifiers: ['Shift'], ...AT_ONCE });
    }
    await stage()
      .locator('[data-el="e_b2"]')
      .click({ button: 'right', ...AT_ONCE });
    const entry = page.getByRole('menuitem', { name: /Gjør om til liste/ });
    expect(await entry.isDisabled()).toBe(true);
    expect(await entry.textContent()).toContain('Bare bokser kan bli en liste');
    await page.keyboard.press('Escape');
    expect(await page.getByRole('button', { name: 'Gjør om til liste' }).isDisabled()).toBe(true);
    expect(await page.locator('.button-reason').textContent()).toContain('Bare bokser');

    // The four boxes alone.
    await stage().click({ position: { x: 8, y: 8 }, ...AT_ONCE });
    await stage().locator('[data-el="e_b1"]').click(AT_ONCE);
    for (const id of ['e_b2', 'e_b3', 'e_b4']) {
      await stage()
        .locator(`[data-el="${id}"]`)
        .click({ modifiers: ['Shift'], ...AT_ONCE });
    }
    await expect.poll(heading).toBe('4 elementer valgt');
    expect(await page.locator('.button-reason').count()).toBe(0);
    await page.getByRole('button', { name: 'Gjør om til liste' }).click(AT_ONCE);
    await expect.poll(heading).toBe('Figur: Rutenett');
    await shot(page, 'løse-bokser-etter');
    const scene = (await save()).scenes[1]!;
    const figure = figureIn(scene);
    expect(figure.template).toBe('list');
    expect(figure.arrangement).toBe('grid');
    // Read by rows, the first line of each the heading; the boxes are the same elements.
    expect(form(scene)).toEqual(['A', 'B/b', 'C', 'D']);
    expect(boxesIn(scene).map((el) => el.id)).toEqual(['e_b1', 'e_b2', 'e_b3', 'e_b4']);
    expect(scene.timeline.map((step) => step.actions.map((action) => action.target))).toEqual([
      ['e_b1'],
    ]);
    // The size they all had, and the colour of the first.
    expect(figure.fontSize).toBe(38);
    expect(figure.color).toBe('oransje');
    // One undo brings the loose boxes back.
    await page.getByRole('button', { name: 'Angre' }).click(AT_ONCE);
    await expect.poll(async () => (await save()).scenes[1]!.elements.length).toBe(5);
    await page.getByRole('button', { name: 'Gjør om', exact: true }).click(AT_ONCE);
    await expect.poll(async () => figureIn((await save()).scenes[1]!)?.arrangement).toBe('grid');
  }, 120_000);

  it('draws the same boxes and the same size of text in the saved HTML file', async () => {
    await page.locator('.scene-item').first().click(AT_ONCE);
    await stage().locator('.ls-hint').first().waitFor();
    const project = await save();
    const list = project.scenes[0]!;
    const ids = boxesIn(list).map((el) => el.id);
    const onSlide = await drawn(stage(), ids);
    const student = await asStudent(html);
    await student.emulateMedia({ reducedMotion: 'reduce' });
    const shown = student.locator('.lp-stage');
    expect(await drawn(shown, ids)).toEqual(onSlide);
    // The empty box is drawn empty: what it is for is said where the slide is edited only.
    expect(await shown.locator('.ls-hint').count()).toBe(0);
    expect(await shown.locator(`[data-el="${ids[ids.length - 1]}"]`).textContent()).toBe('');
    // The grid as well.
    await student.locator('.lp-viewport').focus();
    await student.keyboard.press('ArrowRight');
    await student.keyboard.press('ArrowRight');
    await expect.poll(() => shown.innerText()).toContain('Overskrift B');
    const grid = boxesIn(project.scenes[1]!).map((el) => el.id);
    await page.locator('.scene-item').nth(1).click(AT_ONCE);
    await stage().locator('[data-el="e_b1"]').waitFor();
    expect(await drawn(shown, grid)).toEqual(await drawn(stage(), grid));
    await student.close();
  }, 120_000);
});
