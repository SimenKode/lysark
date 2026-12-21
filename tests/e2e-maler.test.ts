// Runs the built program end to end for new slides from layouts and own
// templates, and for chapter pages that follow the chapters: the gallery by
// the mouse and by the keyboard; a box that says what it is for on the stage
// and nowhere in the saved HTML file; a place for a picture filled through
// the picture dialog; «Nytt kapittel», whose page keeps its number and name
// when chapters are moved and renamed; «La nummer og navn følge kapitlene»
// on pages made by hand; and «Lagre som mal», the template in another
// lecture, «Gi nytt navn» and «Slett malen». Needs `npm run build`. The
// window is never shown, nothing touches the network, and the content is
// test content.
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  _electron as electron,
  type ElectronApplication,
  type Locator,
  type Page,
} from 'playwright';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { newProject, newScene, richText } from '../src/shared/format/factory';
import type { Project, Scene, TextElement } from '../src/shared/format/schema';
import { sections } from '../src/shared/layout/order';
import { htmlFile, projectIn } from './fixtures/htmlFile';
import { OFFLINE } from './fixtures/offline';
import { testPng } from './fixtures/sampleProject';

const root = resolve(__dirname, '..');
const built =
  existsSync(join(root, 'out/main/index.js')) && existsSync(join(root, 'out/player/player.js'));
const packaged = process.env.LYSARK_APP;
const AT_ONCE = { force: true };

const box = (x: number, y: number, w: number, h: number) => ({ x, y, w, h, rotation: 0 });
const text = (
  id: string,
  role: TextElement['role'],
  said: string,
  at = box(120, 96, 1680, 110),
): TextElement => ({
  id,
  type: 'text',
  role,
  content: richText(said),
  align: 'left',
  valign: 'top',
  box: at,
});

/** A slide with a title; one written as "X*" is a chapter page made by hand, with a number. */
function slide(name: string, number?: string): Scene {
  const scene = newScene(number ? 'section' : 'content', name);
  scene.id = `s_${name}`;
  if (number) scene.elements.push(text(`e_${name}_nr`, 'number', number, box(120, 150, 300, 200)));
  scene.elements.push(
    text(`e_${name}`, 'title', name, number ? box(120, 400, 900, 140) : undefined),
  );
  return scene;
}

/** A, then chapter «Ett» with its page B (number 7) and C, then «To» with its page D (number 9) and E. */
function lecture(): Project {
  const project = newProject('Maler');
  const c = slide('C');
  c.elements.push({
    id: 'e_bilde',
    type: 'image',
    asset: 'a_bilde',
    alt: 'Bilde A',
    box: box(1000, 300, 400, 240),
  });
  project.assets.a_bilde = { kind: 'image', file: 'media/bilde.png', mime: 'image/png', bytes: 1 };
  const [b, d] = [slide('B', '7'), slide('D', '9')];
  b.chapter = 'Ett';
  d.chapter = 'To';
  project.scenes.push(slide('A'), b, c, d, slide('E'));
  return project;
}

describe.skipIf(!built)('layouts, own templates and chapter pages, end to end', () => {
  let work: string;
  let userData: string;
  let app: ElectronApplication;
  let page: Page;
  const file = (name: string): string => join(work, `${name}.html`);

  const start = async (name: string): Promise<void> => {
    const args = [OFFLINE, `--user-data-dir=${userData}`, file(name)];
    app = await electron.launch({
      ...(packaged ? { executablePath: packaged, args } : { args: [root, ...args] }),
      env: { ...process.env, LYSARK_HIDDEN: '1' },
    });
    page = await app.firstWindow();
    page.setDefaultTimeout(10_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForSelector('.scene-item');
  };
  const stop = async (): Promise<void> => {
    await app
      ?.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach((w) => w.destroy()))
      .catch(() => undefined);
    await app?.close().catch(() => undefined);
  };
  const answer = (path: string): Promise<void> =>
    app.evaluate(({ dialog }, chosen) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [chosen] });
    }, path);

  // ---------- What is seen ----------

  /** The list as a line: "[X]" is the heading of chapter X. */
  const shown = (): Promise<string> =>
    page.locator('.scene-list ol > li').evaluateAll((rows) =>
      rows
        .map((row) => {
          const name = row.querySelector('input');
          return name ? `[${name.value}]` : row.querySelector('.scene-title')!.textContent!;
        })
        .join(' '),
    );
  const slideIn = (title: string): Locator =>
    page.locator('.scene-item').filter({
      has: page.locator('.scene-title').getByText(title, { exact: true }),
    });
  const stage = (): Locator => page.locator('.stage-inner');
  /** The text of each box on the stage that says what it is for. */
  const hints = (): Promise<string[]> => stage().locator('.ls-hint').allTextContents();
  /** What a chapter page shows on the stage: its number and its name ("-" where it has none). */
  const follows = async (): Promise<string> => {
    const of = async (role: string): Promise<string> => {
      const found = stage().locator(`.ls-role-${role}`);
      return (await found.count()) > 0 ? (await found.first().innerText()).trim() : '-';
    };
    return `${await of('number')}/${await of('title')}`;
  };
  /** Where an element stands on the stage, in stage pixels, and its id. */
  const placeOf = (element: Locator) =>
    element.evaluate((el) => {
      const style = (el as HTMLElement).style;
      return {
        id: (el as HTMLElement).dataset.el!,
        x: parseFloat(style.left),
        y: parseFloat(style.top),
        w: parseFloat(style.width),
        h: parseFloat(style.height),
      };
    });
  const gallery = (): Locator => page.getByRole('dialog', { name: 'Velg oppsett for nytt lysark' });
  const openGallery = async (): Promise<void> => {
    await page.getByRole('button', { name: 'Velg oppsett for nytt lysark' }).click(AT_ONCE);
    await gallery().locator('.gallery-item').first().waitFor();
    // The first picture has focus once the own templates are read.
    await expect.poll(focusedName).not.toBeNull();
  };
  const focusedName = (): Promise<string | null> =>
    page.evaluate(
      () => document.activeElement?.querySelector('.gallery-name')?.textContent ?? null,
    );
  const notice = (): Promise<string | null> => page.locator('.notice').textContent();
  const undoAll = async (): Promise<void> => {
    const button = page.getByRole('button', { name: 'Angre' });
    while (await button.isEnabled()) await button.click(AT_ONCE);
  };
  const save = async (): Promise<Project> => {
    const button = page.locator('.topbar-actions').getByRole('button', { name: /^Lagre/ });
    await button.click(AT_ONCE);
    await expect.poll(() => button.textContent(), { timeout: 30_000 }).toBe('Lagret');
    return projectIn(readFileSync(file('Maler'), 'utf8'));
  };
  /** Opens a saved HTML file as a student would, in a window that is never shown. */
  const asStudent = async (path: string): Promise<Page> => {
    const opened = app.waitForEvent('window');
    await app.evaluate(async ({ BrowserWindow }, html) => {
      const window = new BrowserWindow({ show: false, width: 1200, height: 800 });
      await window.loadFile(html);
    }, path);
    const player = await opened;
    await player.waitForSelector('.lp-stage .ls-scene');
    return player;
  };

  beforeAll(async () => {
    work = mkdtempSync(join(tmpdir(), 'lysark-maler-'));
    userData = join(work, 'userdata');
    writeFileSync(join(work, 'bilde.png'), testPng(320, 160));
    writeFileSync(file('Maler'), htmlFile(lecture(), { 'media/bilde.png': testPng(200, 100) }));
    await start('Maler');
  }, 60_000);

  afterAll(async () => {
    await stop();
    if (work) rmSync(work, { recursive: true, force: true });
  });

  beforeEach(async () => {
    await page.keyboard.press('Escape');
    await undoAll();
    await slideIn('A').click(AT_ONCE);
    expect(await shown()).toBe('A [Ett] B C [To] D E');
  });

  it('opens the gallery, goes through it by the keyboard, and puts the chosen layout in', async () => {
    await openGallery();
    expect(await gallery().locator('h3').allTextContents()).toEqual(['Oppsett']);
    expect(await gallery().locator('.gallery-name').allTextContents()).toEqual([
      'Tittel og tekst',
      'Forside',
      'Kapittelside',
      'To kolonner',
      'Tre punkter',
      'Bilde og tekst',
      'Store tall',
      'Spørsmål til salen',
      'Bare tittel',
      'Avslutning',
      'Tom',
    ]);
    // The small pictures show the boxes and what they are for.
    expect(
      await gallery().locator('.gallery-item').nth(5).locator('.ls-slot-label').textContent(),
    ).toBe('Velg bilde');
    expect(await focusedName()).toBe('Tittel og tekst');
    await page.keyboard.press('ArrowRight');
    expect(await focusedName()).toBe('Forside');
    await page.keyboard.press('ArrowDown');
    expect(await focusedName()).toBe('Tre punkter');
    await page.keyboard.press('ArrowLeft');
    expect(await focusedName()).toBe('To kolonner');
    await page.keyboard.press('End');
    expect(await focusedName()).toBe('Tom');
    await page.keyboard.press('ArrowUp');
    expect(await focusedName()).toBe('Spørsmål til salen');
    // Escape puts it away, and the arrow it came from has focus again.
    await page.keyboard.press('Escape');
    expect(await gallery().count()).toBe(0);
    expect(await page.evaluate(() => document.activeElement?.getAttribute('aria-label'))).toBe(
      'Velg oppsett for nytt lysark',
    );
    await openGallery();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Enter');
    expect(await gallery().count()).toBe(0);
    expect(await shown()).toBe('A Uten navn [Ett] B C [To] D E');
    expect(await hints()).toEqual(['Tittel', 'Overskrift', 'Overskrift', 'Tekst', 'Tekst']);
    // A click elsewhere puts it away; «Nytt lysark» gives a title and a text at once.
    await openGallery();
    await page.mouse.click(900, 500);
    expect(await gallery().count()).toBe(0);
    await page.getByRole('button', { name: 'Nytt lysark', exact: true }).click(AT_ONCE);
    expect(await shown()).toBe('A Uten navn Uten navn [Ett] B C [To] D E');
    expect(await hints()).toEqual(['Tittel', 'Tekst']);
    // The small pictures in the list do not say what the boxes are for.
    expect(await page.locator('.scene-list .ls-hint').count()).toBe(0);
    // From the menu of a slide.
    await slideIn('E').click({ button: 'right', ...AT_ONCE });
    await page.getByRole('menuitem', { name: 'Nytt lysark fra mal' }).click(AT_ONCE);
    await gallery().getByRole('button', { name: 'Spørsmål til salen' }).click(AT_ONCE);
    expect(await shown()).toBe('A Uten navn Uten navn [Ett] B C [To] D E Uten navn');
    expect(await hints()).toEqual(['Spørsmål', 'Overskrift']);
  });

  it('says what a box is for on the stage, and nothing of it in the HTML file', async () => {
    await page.getByRole('button', { name: 'Nytt lysark', exact: true }).click(AT_ONCE);
    // Written in, the box shows what is written.
    const title = stage().locator('.ls-el-text').first();
    await title.dblclick(AT_ONCE);
    await page.keyboard.type('Overskrift A');
    await page.keyboard.press('Escape');
    expect(await hints()).toEqual(['Tekst']);
    const saved = await save();
    const made = saved.scenes[1]!;
    expect(made.elements.map((el) => (el as TextElement).hint)).toEqual(['Tittel', 'Tekst']);
    const student = await asStudent(file('Maler'));
    await student.locator('.lp-viewport').focus();
    await student.keyboard.press('ArrowRight');
    await expect.poll(() => student.locator('.lp-stage').innerText()).toContain('Overskrift A');
    expect(await student.locator('.lp-stage .ls-hint').count()).toBe(0);
    expect(await student.locator('.lp-stage').innerText()).not.toContain('Tekst');
    const empty = student.locator(`.lp-stage [data-el="${made.elements[1]!.id}"]`);
    expect(await empty.locator('[aria-hidden="true"]').count()).toBe(1);
    expect(await empty.textContent()).toBe('');
    await student.close();
    // Emptied again, the box stays and says what it is for again.
    await title.dblclick(AT_ONCE);
    await page.keyboard.press('Control+A');
    await page.keyboard.press('Delete');
    await page.keyboard.press('Escape');
    expect(await hints()).toEqual(['Tittel', 'Tekst']);
  });

  it('fills a place for a picture through the picture dialog, in one step', async () => {
    await openGallery();
    await gallery().getByRole('button', { name: 'Bilde og tekst' }).click(AT_ONCE);
    const place = stage().locator('.ls-el-slot');
    expect(await place.locator('.ls-slot-label').textContent()).toBe('Velg bilde');
    const slot = await placeOf(place);
    await answer(join(work, 'bilde.png'));
    await place.dblclick(AT_ONCE);
    await page.locator('.media-dialog').getByRole('tab', { name: 'Last opp' }).click(AT_ONCE);
    await page.getByRole('button', { name: 'Last opp medie' }).click(AT_ONCE);
    await page.waitForSelector('.media-upload-preview');
    await page.locator('.media-detail').getByRole('button', { name: 'Sett inn' }).click(AT_ONCE);
    await expect.poll(() => stage().locator('.ls-el-image').count()).toBe(1);
    const picture = await placeOf(stage().locator('.ls-el-image'));
    // Whole inside the place and in its middle (the picture is twice as wide as it is high), with its id.
    expect(picture.id).toBe(slot.id);
    expect([picture.x, picture.w]).toEqual([slot.x, slot.w]);
    expect(picture.h).toBe(Math.round(slot.w / 2));
    expect(picture.y + picture.h / 2).toBeCloseTo(slot.y + slot.h / 2, 0);
    expect(await stage().locator('.ls-el-slot').count()).toBe(0);
    await page.getByRole('button', { name: 'Angre' }).click(AT_ONCE);
    await expect.poll(() => stage().locator('.ls-el-slot').count()).toBe(1);
    // «Sett inn» → «Bilde» while the place is chosen puts the picture there too.
    await place.click(AT_ONCE);
    await page.locator('.insertbar').getByRole('button', { name: 'Bilde' }).click(AT_ONCE);
    await page
      .locator('.media-dialog')
      .getByRole('tab', { name: 'I forelesningen' })
      .click(AT_ONCE);
    await page.locator('.media-dialog .media-grid button').first().click(AT_ONCE);
    await page.locator('.media-detail').getByRole('button', { name: 'Sett inn' }).click(AT_ONCE);
    await expect.poll(() => stage().locator('.ls-el-image').count()).toBe(1);
    expect(await stage().locator('.ls-el-slot').count()).toBe(0);
  });

  it('makes a chapter page whose number and name follow a move and a rename', async () => {
    await slideIn('C').click(AT_ONCE);
    await page.getByRole('button', { name: 'Nytt kapittel' }).click(AT_ONCE);
    await page.keyboard.type('Tre');
    await page.keyboard.press('Enter');
    await slideIn('E').click(AT_ONCE);
    await page.getByRole('button', { name: 'Nytt kapittel' }).click(AT_ONCE);
    await page.keyboard.type('Fire');
    await page.keyboard.press('Enter');
    expect(await shown()).toBe('A [Ett] B [Tre] Tre C [To] D [Fire] Fire E');
    // Only the new pages have a number that follows: B and D were written by hand.
    expect(await follows()).toBe('2/Fire');
    await slideIn('Tre').click(AT_ONCE);
    expect(await follows()).toBe('1/Tre');
    // «Fire» is moved up twice, past «To» and «Tre».
    for (const at of [3, 2]) {
      await page.locator('.scene-chapter').nth(at).locator('.chapter-more').click(AT_ONCE);
      await page.getByRole('menuitem', { name: 'Flytt kapittelet opp' }).click(AT_ONCE);
    }
    expect(await shown()).toBe('A [Ett] B [Fire] Fire E [Tre] Tre C [To] D');
    expect(await follows()).toBe('2/Tre');
    // Renamed in the list.
    await page.locator('.scene-chapter').nth(2).getByLabel('Navn på kapittelet').click(AT_ONCE);
    await page.keyboard.press('Control+A');
    await page.keyboard.type('Fem');
    await page.keyboard.press('Enter');
    expect(await follows()).toBe('2/Fem');
    expect(await stage().innerText()).toContain('Fem');
    // Renamed on the page itself.
    const nameBox = stage().locator('.ls-role-title');
    await nameBox.dblclick(AT_ONCE);
    await page.keyboard.press('Control+A');
    await page.keyboard.type('Seks');
    await page.keyboard.press('Escape');
    expect(await shown()).toBe('A [Ett] B [Fire] Fire E [Seks] Seks C [To] D');
    // The number is not typed in: the program says why.
    await stage().locator('.ls-role-number').dblclick(AT_ONCE);
    await expect.poll(notice).toContain('Nummeret følger kapitlene');
    // «Skriv selv» makes it ordinary text.
    await stage().locator('.ls-role-number').click(AT_ONCE);
    await page.getByRole('tab', { name: 'Element', exact: true }).click(AT_ONCE);
    await page.getByRole('button', { name: 'Skriv selv' }).first().click(AT_ONCE);
    // It keeps what it says, and no longer follows.
    expect(await follows()).toBe('2/Seks');
    const saved = await save();
    const page2 = saved.scenes.find((s) => s.title === 'Seks')!;
    expect(sections(saved.scenes).map((part) => part.name)).toEqual([
      '',
      'Ett',
      'Fire',
      'Seks',
      'To',
    ]);
    expect(page2.kind).toBe('section');
    expect(page2.elements.filter((el) => (el as TextElement).field).length).toBe(1);
  });

  it('lets the chapter pages made by hand follow the chapters, on a word', async () => {
    await slideIn('B').click(AT_ONCE);
    await page.getByRole('tab', { name: 'Lysark', exact: true }).click(AT_ONCE);
    const button = page.getByRole('button', { name: 'La nummer og navn følge kapitlene' });
    await button.click(AT_ONCE);
    await expect
      .poll(notice)
      .toContain('2 kapittelsider har nå nummer og navn som følger kapitlene');
    expect(await button.count()).toBe(0);
    expect(await follows()).toBe('1/Ett');
    // The names of the pages follow too, since they were what the boxes said.
    expect(await shown()).toBe('A [Ett] Ett C [To] To E');
    await slideIn('To').click(AT_ONCE);
    expect(await follows()).toBe('2/To');
    // One step in «Angre».
    await page.getByRole('button', { name: 'Angre' }).click(AT_ONCE);
    expect(await shown()).toBe('A [Ett] B C [To] D E');
    expect(await follows()).toBe('9/D');
  });

  it('keeps a slide as a template, uses it in another lecture, renames and deletes it', async () => {
    const templates = (): string[] =>
      existsSync(join(userData, 'maler'))
        ? readdirSync(join(userData, 'maler')).filter((name) => name.endsWith('.json'))
        : [];
    const keep = async (title: string, name: string, kept: boolean): Promise<void> => {
      await slideIn(title).click({ button: 'right', ...AT_ONCE });
      await page.getByRole('menuitem', { name: 'Lagre som mal' }).click(AT_ONCE);
      const dialog = page.getByRole('dialog', { name: 'Lagre som mal' });
      expect(await dialog.getByLabel('Navn på malen').inputValue()).toBe(title);
      expect(await dialog.getByLabel('Behold tekst og bilder').isChecked()).toBe(false);
      await dialog.getByLabel('Navn på malen').fill(name);
      if (kept) await dialog.getByLabel('Behold tekst og bilder').check();
      await dialog.getByRole('button', { name: 'Lagre malen' }).click(AT_ONCE);
      await expect.poll(notice).toContain(`Malen «${name}» er lagret`);
      await expect.poll(() => dialog.count()).toBe(0);
    };
    await keep('C', 'Mal B', false);
    await keep('C', 'Mal A', true);
    expect(templates()).toHaveLength(2);
    // Nothing in the lecture changed.
    expect(await page.getByRole('button', { name: 'Angre' }).isEnabled()).toBe(false);

    await openGallery();
    expect(await gallery().locator('h3').allTextContents()).toEqual(['Dine maler', 'Oppsett']);
    /** The names under «Dine maler» (of the window there is now). */
    const mine = (): Promise<string[]> =>
      gallery().locator('section').first().locator('.gallery-name').allTextContents();
    expect(await mine()).toEqual(['Mal A', 'Mal B']);
    // Emptied: the title says what it said, and the picture is a place for one.
    await gallery().getByRole('button', { name: 'Mal B', exact: true }).click(AT_ONCE);
    expect(await hints()).toEqual(['C']);
    expect(await stage().locator('.ls-slot-hint').textContent()).toBe('Bilde A');

    // Another lecture, made by the same program: the templates are there.
    await save();
    await stop();
    writeFileSync(file('Annen'), htmlFile({ ...newProject('Annen'), scenes: [slide('F')] }));
    await start('Annen');
    await openGallery();
    await gallery().getByRole('button', { name: 'Mal A', exact: true }).click(AT_ONCE);
    expect(await shown()).toBe('F Uten navn');
    expect(await stage().innerText()).toContain('C');
    const picture = stage().locator('.ls-el-image img');
    await expect
      .poll(() => picture.evaluate((img) => (img as HTMLImageElement).naturalWidth))
      .toBe(200);

    // «Gi nytt navn», and «Slett malen» after a yes.
    await openGallery();
    await gallery().getByRole('button', { name: 'Valg for malen «Mal B»' }).click(AT_ONCE);
    await page.getByRole('menuitem', { name: 'Gi nytt navn' }).click(AT_ONCE);
    const rename = page.getByRole('dialog', { name: 'Gi malen nytt navn' });
    await rename.getByLabel('Navn på malen').fill('Mal C');
    await rename.getByRole('button', { name: 'Gi nytt navn' }).click(AT_ONCE);
    await expect.poll(mine).toEqual(['Mal A', 'Mal C']);
    const asked: string[] = [];
    page.once('dialog', (question) => {
      asked.push(question.message());
      void question.accept();
    });
    await gallery().getByRole('button', { name: 'Valg for malen «Mal A»' }).click(AT_ONCE);
    await page.getByRole('menuitem', { name: /^Slett malen/ }).click(AT_ONCE);
    await expect.poll(mine).toEqual(['Mal C']);
    expect(asked[0]).toContain('kan ikke hentes tilbake');
    expect(templates()).toHaveLength(1);
    // The slide made from it stays.
    await page.keyboard.press('Escape');
    expect(await shown()).toBe('F Uten navn');
  });
});
