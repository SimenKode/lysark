// Runs the built program end to end for putting a lecture in order: a
// chapter is made by a button and named right there, slides and chapters
// have menus (by right-click and by the keyboard), chapters are folded, and
// slides and whole chapters are dragged, and moved by the keyboard. What was
// done is read both in the list and in the saved lecture. Needs `npm run
// build`, and FFmpeg in vendor/ffmpeg for the HTML file. The window is never
// shown, and nothing touches the network. The content is test content.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  _electron as electron,
  type ElectronApplication,
  type Locator,
  type Page,
} from 'playwright';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { encodeWav } from '../src/shared/audio/wav';
import { newProject, newScene, richText } from '../src/shared/format/factory';
import type { Project } from '../src/shared/format/schema';
import { sections } from '../src/shared/layout/order';
import { OFFLINE } from './fixtures/offline';

const root = resolve(__dirname, '..');
const built =
  existsSync(join(root, 'out/main/index.js')) && existsSync(join(root, 'out/player/player.js'));
const packaged = process.env.LYSARK_APP;
const shots = process.env.LYSARK_SHOTS;
const ffmpeg = join(
  root,
  'vendor/ffmpeg',
  `${process.platform}-${process.arch}`,
  process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg',
);

/**
 * A click waits for two pictures of the window, to see that what is clicked
 * stands still, and a hidden window draws one a second. Nothing moves here
 * by itself (less motion is asked for below), so the clicks do not wait.
 */
const AT_ONCE = { force: true };

/** The lecture as it is before each test; "B igjen" is B shown once more. */
const START = 'A [1] B C B-igjen [2] D E [3] F G';

describe.skipIf(!built)('chapters and the order of the slides, end to end', () => {
  let work: string;
  let projectDir: string;
  let app: ElectronApplication;
  let page: Page;

  const shot = async (name: string): Promise<void> => {
    if (!shots) return;
    mkdirSync(shots, { recursive: true });
    await page.screenshot({ path: join(shots, `${name}.png`) });
  };

  // ---------- What the list shows ----------

  /** The list as a line; a folded chapter has the number of its slides behind its name. */
  const shown = (): Promise<string> =>
    page.locator('.scene-list ol > li').evaluateAll((rows) =>
      rows
        .map((row) => {
          const name = row.querySelector('input');
          if (name) {
            const count = row.querySelector('.chapter-count')?.textContent;
            return `[${name.value}]${count ? `(${count})` : ''}`;
          }
          const title = row.querySelector('.scene-title')!.textContent!;
          const again = /^Lysark (\d+) igjen$/.exec(title);
          return again ? `${again[1]}-igjen` : title;
        })
        .join(' '),
    );
  /** The saved lecture as a line, written as START is. */
  const saved = (): string => {
    const project = read();
    const titles = new Map(project.scenes.map((s) => [s.id, s.title]));
    return sections(project.scenes)
      .flatMap((part) => [
        ...(part.chapter === null ? [] : [`[${part.name}]`]),
        ...part.scenes.map((s) =>
          s.repeat ? `${titles.get(s.repeat.of)}-igjen` : s.title || 'Uten-navn',
        ),
      ])
      .join(' ');
  };
  const read = (): Project =>
    JSON.parse(readFileSync(join(projectDir, 'prosjekt.json'), 'utf8')) as Project;
  const save = async (): Promise<string> => {
    const button = page.locator('.topbar-actions').getByRole('button', { name: /^Lagre/ });
    await button.click(AT_ONCE);
    await expect.poll(() => button.textContent()).toBe('Lagret');
    return saved();
  };
  const undo = (): Promise<void> => page.getByRole('button', { name: 'Angre' }).click(AT_ONCE);
  const slide = (title: string): Locator =>
    page.locator('.scene-item').filter({
      has: page.locator('.scene-title').getByText(title, { exact: true }),
    });
  const current = (): Promise<string | null> =>
    page.locator('.scene-item[aria-current="true"] .scene-title').textContent();
  /** The heading of the chapter with this number in the list, from 0. */
  const heading = (n: number): Locator => page.locator('.scene-chapter').nth(n);
  const name = (n: number): Locator => heading(n).getByLabel('Navn på kapittelet');
  const foldButton = (n: number): Locator => heading(n).locator('.chapter-fold');
  const menu = (): Locator => page.getByRole('menu');
  const choose = (label: string | RegExp): Promise<void> =>
    menu().getByRole('menuitem', { name: label }).click(AT_ONCE);
  const entries = (): Promise<string[]> =>
    menu()
      .getByRole('menuitem')
      .evaluateAll((all) =>
        all.map((el) => `${el.textContent}${(el as HTMLButtonElement).disabled ? ' (av)' : ''}`),
      );
  const said = (): Promise<string | null> =>
    page.locator('.scene-list [role="status"]').textContent();
  /** What has focus: a slide, the button of a heading, or something else. */
  const focused = (): Promise<string> =>
    page.evaluate(() => {
      const el = document.activeElement as HTMLElement;
      return el.querySelector('.scene-title')?.textContent ?? el.getAttribute('aria-label') ?? '';
    });

  // ---------- Dragging ----------

  /** Takes hold of something, and moves the pointer to a height in something else (0 top, 1 bottom). */
  const drag = async (what: Locator, to: Locator, at: number): Promise<void> => {
    // The two stand as far from the edges of the list as they can: near them it scrolls by itself.
    const [from, into] = [(await what.boundingBox())!, (await to.boundingBox())!];
    await page.locator('.scene-list ol').evaluate(
      (el, middle) => {
        const { top, height } = el.getBoundingClientRect();
        el.scrollTop += middle - (top + height / 2);
      },
      (from.y + into.y + into.height) / 2,
    );
    const a = (await what.boundingBox())!;
    const b = (await to.boundingBox())!;
    const x = a.x + a.width / 2;
    // Every move waits for the window to draw, which a hidden one does once a second: few of them.
    await page.mouse.move(x, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(x + 4, b.y + b.height * at);
  };
  /** The row with the line, and on which side of it the line is. */
  const line = (): Promise<string> =>
    page.evaluate(() => {
      const row = document.querySelector('.drop-before, .drop-after, .drop-into');
      if (!row) return '';
      const side = /drop-(\w+)/.exec(row.className)![1];
      const title = row.querySelector('.scene-title')?.textContent;
      return `${side} ${title ?? `[${row.querySelector('input')!.value}]`}`;
    });

  beforeAll(async () => {
    work = mkdtempSync(join(tmpdir(), 'lysark-kapitler-'));
    projectDir = join(work, 'prosjekt');
    mkdirSync(join(projectDir, 'media'), { recursive: true });
    const music = new Float32Array(3 * 48000).map(
      (_, i) => 0.2 * Math.sin((2 * Math.PI * 300 * i) / 48000),
    );
    const wav = encodeWav(music);
    writeFileSync(join(projectDir, 'media', 'musikk.wav'), wav);
    const project = newProject('Testforelesning');
    project.assets.a_musikk = {
      kind: 'audio',
      file: 'media/musikk.wav',
      mime: 'audio/wav',
      bytes: wav.byteLength,
    };
    for (const title of ['A', 'B', 'C', 'D', 'E', 'F', 'G']) {
      const scene = newScene('content', title);
      scene.id = `s_${title}`;
      scene.elements.push({
        id: `e_${title}`,
        type: 'text',
        role: 'title',
        content: richText(`Overskrift ${title}`),
        align: 'left',
        valign: 'top',
        box: { x: 120, y: 96, w: 1680, h: 110, rotation: 0 },
      });
      project.scenes.push(scene);
    }
    const [, b, c, d, , f] = project.scenes;
    b!.chapter = '1';
    d!.chapter = '2';
    f!.chapter = '3';
    project.scenes.splice(project.scenes.indexOf(c!) + 1, 0, {
      ...structuredClone(b!),
      id: 's_B_igjen',
      repeat: { of: 's_B', shown: [] },
    });
    delete project.scenes[3]!.chapter;
    // Music fastened to the second slide of chapter 2.
    project.tracks = {
      music: [{ id: 'm_1', asset: 'a_musikk', scene: 's_E', offset: 1, from: 0, to: 3 }],
      sound: [],
    };
    writeFileSync(join(projectDir, 'prosjekt.json'), JSON.stringify(project, null, 2), 'utf8');

    const args = [OFFLINE, `--user-data-dir=${join(work, 'userdata')}`, projectDir];
    app = await electron.launch({
      ...(packaged ? { executablePath: packaged, args } : { args: [root, ...args] }),
      env: { ...process.env, LYSARK_HIDDEN: '1' },
    });
    page = await app.firstWindow();
    page.setDefaultTimeout(8000);
    // A window that is not shown draws about once a second: what comes in softly would be waited for.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForSelector('.scene-item');
    expect(saved()).toBe(START);
  }, 60_000);

  afterAll(async () => {
    await app
      ?.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach((w) => w.destroy()))
      .catch(() => undefined);
    await app?.close().catch(() => undefined);
    if (work) rmSync(work, { recursive: true, force: true });
  });

  /** Every test begins with the same lecture, all chapters open, and slide A. */
  beforeEach(async () => {
    const button = page.getByRole('button', { name: 'Angre' });
    while (await button.isEnabled()) await button.click(AT_ONCE);
    const folded = page.locator('.chapter-fold[aria-expanded="false"]');
    while ((await folded.count()) > 0) await folded.first().click(AT_ONCE);
    await slide('A').click(AT_ONCE);
    await page.locator('.scene-list ol').evaluate((el) => (el.scrollTop = 0));
    expect(await shown()).toBe('A [1] B C 2-igjen [2] D E [3] F G');
  });

  it('begins a chapter with a chapter page in front of the slide one is on, and the name is typed straight away', async () => {
    await slide('E').click(AT_ONCE);
    await shot('liste');
    const button = page.getByRole('button', { name: 'Nytt kapittel' });
    expect(await button.getAttribute('title')).toBe(
      'Setter inn en kapittelside der det nye kapittelet begynner, foran lysarket du står på. Studentene ser kapitlene i «Innhold».',
    );
    await button.click(AT_ONCE);
    // The page's name follows the chapter's, and the slide one was on follows the page.
    expect(await shown()).toBe('A [1] B C 2-igjen [2] D [Nytt kapittel] Nytt kapittel E [3] F G');
    expect(await focused()).toBe('Navn på kapittelet');
    expect(
      await name(2).evaluate((el) => {
        const field = el as HTMLInputElement;
        return field.value.slice(field.selectionStart!, field.selectionEnd!);
      }),
    ).toBe('Nytt kapittel');
    await shot('nytt-kapittel');
    await page.keyboard.type('Navn 4');
    await page.keyboard.press('Enter');
    expect(await focused()).toBe('Navn 4');
    expect(await save()).toBe('A [1] B C B-igjen [2] D [Navn 4] Navn 4 E [3] F G');
    // The name is one undo step, and the chapter another.
    await undo();
    expect(await shown()).toBe('A [1] B C 2-igjen [2] D [Nytt kapittel] Nytt kapittel E [3] F G');
    await undo();
    expect(await save()).toBe(START);
  });

  it('keeps the name as it was when the typing is broken off with Escape', async () => {
    await name(1).click(AT_ONCE);
    await page.keyboard.type('Noe annet');
    expect(await name(1).inputValue()).toBe('Noe annet');
    await page.keyboard.press('Escape');
    expect(await name(1).inputValue()).toBe('2');
    expect(await focused()).toBe('Skjul lysarkene i kapittelet');
    expect(await page.getByRole('button', { name: 'Angre' }).isEnabled()).toBe(false);
  });

  it('gives a new chapter a page of its own where a chapter begins already', async () => {
    await slide('B').click(AT_ONCE);
    await page.getByRole('button', { name: 'Nytt kapittel' }).click(AT_ONCE);
    expect(await shown()).toBe('A [1] B C 2-igjen [Nytt kapittel] Nytt kapittel [2] D E [3] F G');
    expect(await current()).toBe('Nytt kapittel');
    expect(await focused()).toBe('Navn på kapittelet');
    await undo();
    // From a slide that is shown once more: after the chapter, whose first slide begins one already.
    await slide('Lysark 2 igjen').click(AT_ONCE);
    await page.getByRole('button', { name: 'Nytt kapittel' }).click(AT_ONCE);
    expect(await shown()).toBe('A [1] B C 2-igjen [Nytt kapittel] Nytt kapittel [2] D E [3] F G');
  });

  it('begins a chapter with a «Kapittelside» from the gallery', async () => {
    await slide('D').click(AT_ONCE);
    await page.getByRole('button', { name: 'Velg oppsett for nytt lysark' }).click(AT_ONCE);
    await page
      .getByRole('dialog', { name: 'Velg oppsett for nytt lysark' })
      .getByRole('button', { name: 'Kapittelside' })
      .click(AT_ONCE);
    expect(await shown()).toBe('A [1] B C 2-igjen [2] D [Nytt kapittel] Nytt kapittel E [3] F G');
    expect(await focused()).toBe('Navn på kapittelet');
    await page.getByRole('tab', { name: 'Lysark', exact: true }).click(AT_ONCE);
    expect(
      await page.getByLabel('Type').evaluate((el) => {
        const select = el as HTMLSelectElement;
        return select.selectedOptions[0]!.textContent;
      }),
    ).toBe('Kapittelside');
  });

  it('does not take the chapter along with a copy of the slide it begins on', async () => {
    await slide('B').click(AT_ONCE);
    await page.getByRole('button', { name: 'Lag kopi av lysarket' }).click(AT_ONCE);
    expect(await shown()).toBe('A [1] B B C 2-igjen [2] D E [3] F G');
  });

  it('has a menu on every slide, by right-click', async () => {
    await slide('C').click({ button: 'right', ...AT_ONCE });
    expect(await current()).toBe('C');
    expect(await menu().getAttribute('aria-label')).toBe('Valg for lysarket');
    expect(await entries()).toEqual([
      'Nytt lysark under',
      'Nytt lysark fra mal',
      'Lag kopi',
      'Lagre som mal',
      'Start kapittel her',
      'Flytt opp',
      'Flytt ned',
      'Ta ut av videoen',
      'Slett',
    ]);
    await shot('meny-lysark');
    await choose('Start kapittel her');
    await page.keyboard.type('Ny');
    await page.keyboard.press('Enter');
    expect(await shown()).toBe('A [1] B [Ny] C 2-igjen [2] D E [3] F G');
    await slide('C').click({ button: 'right', ...AT_ONCE });
    await choose('Fjern kapittelet');
    expect(await shown()).toBe('A [1] B C 2-igjen [2] D E [3] F G');

    await slide('C').click({ button: 'right', ...AT_ONCE });
    await choose('Ta ut av videoen');
    expect(await slide('C').locator('.scene-skip').count()).toBe(1);
    await slide('C').click({ button: 'right', ...AT_ONCE });
    await choose('Ta med i videoen');
    expect(await slide('C').locator('.scene-skip').count()).toBe(0);

    await slide('C').click({ button: 'right', ...AT_ONCE });
    await choose('Nytt lysark under');
    expect(await shown()).toBe('A [1] B C Uten navn 2-igjen [2] D E [3] F G');
    expect(await focused()).toBe('Uten navn');

    // What cannot be done is there, but cannot be chosen.
    await slide('A').click({ button: 'right', ...AT_ONCE });
    expect((await entries()).filter((entry) => entry.endsWith('(av)'))).toEqual(['Flytt opp (av)']);
    // A click elsewhere puts the menu away.
    await page.mouse.click(900, 400);
    expect(await menu().count()).toBe(0);
  });

  it('offers on a repeat only what makes sense there', async () => {
    await slide('Lysark 2 igjen').click({ button: 'right', ...AT_ONCE });
    expect(await entries()).toEqual(['Flytt opp', 'Flytt ned', 'Slett']);
    await choose('Flytt ned');
    // It cannot come first in a chapter: it goes past the slide that does.
    expect(await shown()).toBe('A [1] B C [2] D 2-igjen E [3] F G');
    page.once('dialog', (question) => void question.accept());
    await slide('Lysark 2 igjen').click({ button: 'right', ...AT_ONCE });
    await choose('Slett');
    // The keyboard goes on from the slide one is on now.
    expect(await current()).toBe('E');
    expect(await focused()).toBe('E');
    expect(await save()).toBe('A [1] B C [2] D E [3] F G');
  });

  it('has the same menu by the keyboard, and gives focus back', async () => {
    await slide('F').click(AT_ONCE);
    await page.keyboard.press('Shift+F10');
    expect(await menu().getAttribute('aria-label')).toBe('Valg for lysarket');
    const chosen = (): Promise<string | null> =>
      page.evaluate(() => document.activeElement!.textContent);
    expect(await chosen()).toBe('Nytt lysark under');
    await page.keyboard.press('ArrowUp');
    expect(await chosen()).toBe('Slett');
    await page.keyboard.press('ArrowDown');
    expect(await chosen()).toBe('Nytt lysark under');
    await page.keyboard.press('End');
    expect(await chosen()).toBe('Slett');
    await page.keyboard.press('Home');
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown');
    expect(await chosen()).toBe('Fjern kapittelet');
    await page.keyboard.press('Escape');
    expect(await menu().count()).toBe(0);
    expect(await focused()).toBe('F');
    // The menu key does the same, and Enter chooses.
    await page.keyboard.press('ContextMenu');
    await page.keyboard.press('End');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    expect(await chosen()).toBe('Flytt ned');
    await page.keyboard.press('Enter');
    expect(await shown()).toBe('A [1] B C 2-igjen [2] D E [3] G F');
    expect(await focused()).toBe('F');
  });

  it('keeps the menu inside the window', async () => {
    const inside = async (): Promise<boolean> =>
      menu().evaluate((el) => {
        const { left, top, right, bottom } = el.getBoundingClientRect();
        return left >= 0 && top >= 0 && right <= window.innerWidth && bottom <= window.innerHeight;
      });
    const list = (await page.locator('.scene-list ol').boundingBox())!;
    await slide('G').scrollIntoViewIfNeeded();
    const box = (await slide('G').boundingBox())!;
    await page.mouse.click(list.x + 100, Math.min(box.y + box.height, list.y + list.height) - 6, {
      button: 'right',
    });
    expect(await inside()).toBe(true);
    await page.keyboard.press('Escape');
    // The menu of an element on the slide is the same one, and stays inside on the right too.
    await page.locator('.stage-inner [data-el="e_G"]').click({ button: 'right', ...AT_ONCE });
    expect(await menu().getAttribute('aria-label')).toBe('Valg for elementet');
    expect(await inside()).toBe(true);
    await page.keyboard.press('Escape');
    // From a button low in the window it stands over the button, and does not hide it.
    const dots = heading(1).locator('.chapter-more');
    await dots.click(AT_ONCE);
    expect(await inside()).toBe(true);
    const under = (await menu().boundingBox())!;
    const button = (await dots.boundingBox())!;
    expect(under.y + under.height <= button.y || under.y >= button.y + button.height).toBe(true);
    await page.keyboard.press('Escape');
  });

  it('has a menu on the heading of a chapter, by right-click and from its three dots', async () => {
    await heading(0).click({ button: 'right', ...AT_ONCE });
    expect(await menu().getAttribute('aria-label')).toBe('Valg for kapittelet');
    const all = [
      'Gi nytt navn',
      'Skjul lysarkene',
      'Skjul alle kapitler',
      'Flytt kapittelet opp (av)',
      'Flytt kapittelet ned',
      'Fjern kapittelet',
    ];
    expect((await entries()).map((entry) => entry.replace('Lysarkene blir stående', ''))).toEqual(
      all,
    );
    await shot('meny-kapittel');
    await choose('Gi nytt navn');
    expect(await focused()).toBe('Navn på kapittelet');
    await page.keyboard.type('Navn 1');
    await page.keyboard.press('Enter');
    expect(await name(0).inputValue()).toBe('Navn 1');

    const dots = heading(1).getByRole('button', { name: 'Valg for kapittelet' });
    await dots.click(AT_ONCE);
    expect(await dots.getAttribute('aria-expanded')).toBe('true');
    await dots.click(AT_ONCE);
    expect(await menu().count()).toBe(0);
    await dots.click(AT_ONCE);
    await choose('Flytt kapittelet ned');
    expect(await shown()).toBe('A [Navn 1] B C 2-igjen [3] F G [2] D E');
    expect(await said()).toBe('Kapittelet «2» er nummer 3 av 3');
    expect(await focused()).toBe('Valg for kapittelet');

    await heading(1).click({ button: 'right', ...AT_ONCE });
    await choose(/^Fjern kapittelet/);
    expect(await shown()).toBe('A [Navn 1] B C 2-igjen F G [2] D E');
    expect(await focused()).toBe('F');
  });

  it('leaves the menu for text to the system while a name is typed', async () => {
    await name(0).click(AT_ONCE);
    await name(0).click({ button: 'right', ...AT_ONCE });
    expect(await menu().count()).toBe(0);
    expect(await focused()).toBe('Navn på kapittelet');
    await page.keyboard.press('Escape');
  });

  it('folds chapters, without touching the lecture', async () => {
    expect(await foldButton(0).getAttribute('aria-expanded')).toBe('true');
    expect(await foldButton(0).getAttribute('aria-label')).toBe('Skjul lysarkene i kapittelet');
    await foldButton(0).click(AT_ONCE);
    // Slides are counted; a slide that is shown once more is not one.
    expect(await shown()).toBe('A [1](2 lysark) [2] D E [3] F G');
    expect(await foldButton(0).getAttribute('aria-expanded')).toBe('false');
    expect(await foldButton(0).getAttribute('aria-label')).toBe('Vis lysarkene i kapittelet');
    expect(await page.getByRole('button', { name: 'Angre' }).isEnabled()).toBe(false);
    expect(JSON.stringify(read())).not.toContain('fold');
    await shot('liste-skjult');

    // The arrow keys go past it, down and up.
    await slide('A').click(AT_ONCE);
    await page.keyboard.press('ArrowDown');
    expect(await current()).toBe('D');
    expect(await focused()).toBe('D');
    await page.keyboard.press('ArrowUp');
    expect(await current()).toBe('A');
    expect(await shown()).toBe('A [1](2 lysark) [2] D E [3] F G');

    // It stays folded with another name, and when it begins on another slide.
    await name(0).fill('Navn 1');
    await slide('A').click(AT_ONCE);
    await page.keyboard.press('Alt+ArrowDown');
    // A was moved into it, and is the slide one is on: it is open.
    expect(await shown()).toBe('[Navn 1] A B C 2-igjen [2] D E [3] F G');
    await foldButton(0).click(AT_ONCE);
    expect(await shown()).toBe('[Navn 1](3 lysark) [2] D E [3] F G');
    await undo();
    // A was out of sight already, and is not now.
    expect(await shown()).toBe('A [Navn 1](2 lysark) [2] D E [3] F G');
  });

  it('opens a folded chapter when one of its slides is gone to', async () => {
    await slide('D').click(AT_ONCE);
    await foldButton(1).click(AT_ONCE);
    // Folding the chapter one is in changes nothing else.
    expect(await shown()).toBe('A [1] B C 2-igjen [2](2 lysark) [3] F G');
    expect(await page.locator('.stage-inner [data-el]').getAttribute('data-el')).toBe('e_D');
    await foldButton(0).click(AT_ONCE);
    await page.getByRole('tab', { name: 'Tidslinje' }).click(AT_ONCE);
    await page.locator('.tl-slide-box').nth(2).click(AT_ONCE);
    expect(await shown()).toBe('A [1] B C 2-igjen [2](2 lysark) [3] F G');
    expect(await current()).toBe('C');
    await page.getByRole('tab', { name: 'Manus' }).click(AT_ONCE);

    await heading(0).click({ button: 'right', ...AT_ONCE });
    await choose('Skjul alle kapitler');
    expect(await shown()).toBe('A [1](2 lysark) [2](2 lysark) [3](2 lysark)');
    await heading(2).click({ button: 'right', ...AT_ONCE });
    await choose('Vis alle kapitler');
    expect(await shown()).toBe('A [1] B C 2-igjen [2] D E [3] F G');
  });

  it('drags a slide into another chapter, with a line where it will land', async () => {
    await drag(slide('C'), slide('D'), 0.8);
    expect(await line()).toBe('before E');
    expect(await slide('C').locator('xpath=..').getAttribute('class')).toContain('is-dragged');
    expect(await shown()).toBe('A [1] B C 2-igjen [2] D E [3] F G');
    await shot('drar');
    await page.mouse.up();
    expect(await shown()).toBe('A [1] B 2-igjen [2] D C E [3] F G');
    expect(await current()).toBe('C');
    expect(await line()).toBe('');
    expect(await said()).toBe('Lysarket er nummer 4, i kapittelet «2»');
    expect(await save()).toBe('A [1] B B-igjen [2] D C E [3] F G');
    // All of it is one undo step.
    await undo();
    expect(await save()).toBe(START);
  });

  it('can land first and last in a chapter, on each side of a heading', async () => {
    await drag(slide('C'), heading(1), 0.9);
    expect(await line()).toBe('before D');
    const box = (await heading(1).boundingBox())!;
    await page.mouse.move(box.x + 60, box.y + 4);
    expect(await line()).toBe('before [2]');
    await page.mouse.up();
    expect(await shown()).toBe('A [1] B 2-igjen C [2] D E [3] F G');
    await drag(slide('A'), heading(1), 0.9);
    await page.mouse.up();
    expect(await shown()).toBe('[1] B 1-igjen C [2] A D E [3] F G');
    // Before the first chapter there is a place too, when nothing stands there.
    await drag(slide('D'), heading(0), 0.1);
    expect(await line()).toBe('before [1]');
    await page.mouse.up();
    expect(await shown()).toBe('D [1] B 2-igjen C [2] A E [3] F G');
  });

  it('lands last in a folded chapter, whose heading is lit', async () => {
    await foldButton(1).click(AT_ONCE);
    await drag(slide('A'), heading(1), 0.5);
    expect(await line()).toBe('into [2]');
    await shot('drar-inn-i-skjult');
    await page.mouse.up();
    expect(await said()).toBe('Lysarket er nummer 5, i kapittelet «2»');
    // The chapter stays folded, so the next one can be put there too.
    expect(await shown()).toBe('[1] B C 1-igjen [2](3 lysark) [3] F G');
    await drag(slide('C'), heading(1), 0.5);
    await page.mouse.up();
    expect(await shown()).toBe('[1] B 1-igjen [2](4 lysark) [3] F G');
    expect(await save()).toBe('[1] B B-igjen [2] D E A C [3] F G');
  });

  it('breaks off with Escape, and a small movement is a click', async () => {
    await drag(slide('C'), slide('E'), 0.8);
    expect(await line()).not.toBe('');
    await page.keyboard.press('Escape');
    expect(await line()).toBe('');
    expect(await page.locator('.is-dragged').count()).toBe(0);
    await page.mouse.up();
    expect(await shown()).toBe('A [1] B C 2-igjen [2] D E [3] F G');
    expect(await page.getByRole('button', { name: 'Angre' }).isEnabled()).toBe(false);

    // The buttons over the list take two rows, so the list may have scrolled B out of sight.
    await slide('B').scrollIntoViewIfNeeded();
    const box = (await slide('B').boundingBox())!;
    await page.mouse.move(box.x + 80, box.y + 40);
    await page.mouse.down();
    await page.mouse.move(box.x + 82, box.y + 43);
    await page.mouse.up();
    expect(await current()).toBe('B');
    expect(await page.getByRole('button', { name: 'Angre' }).isEnabled()).toBe(false);
  });

  it('scrolls by itself while something is held near the edge of the list', async () => {
    const list = page.locator('.scene-list ol');
    await list.evaluate((el) => (el.scrollTop = 0));
    const room = await list.evaluate((el) => el.scrollHeight - el.clientHeight);
    expect(room).toBeGreaterThan(20);
    const box = (await list.boundingBox())!;
    const held = (await slide('A').boundingBox())!;
    await page.mouse.move(held.x + 80, held.y + 40);
    await page.mouse.down();
    await page.mouse.move(held.x + 80, box.y + box.height - 8);
    await expect.poll(() => list.evaluate((el) => el.scrollTop)).toBeGreaterThan(room - 2);
    await page.mouse.up();
    // B is the first slide now.
    expect(await shown()).toBe('[1] B C 1-igjen [2] D E [3] F G A');
  });

  it('drags a whole chapter by its heading, with the repeat and the music in it', async () => {
    // By the name, which is not being typed in.
    await drag(name(0), slide('E'), 0.3);
    expect(await line()).toBe('before [3]');
    expect(await page.locator('.is-dragged').count()).toBe(4);
    await shot('drar-kapittel');
    await page.mouse.up();
    expect(await save()).toBe('A [2] D E [1] B C B-igjen [3] F G');
    expect(read().tracks!.music).toEqual([
      { id: 'm_1', asset: 'a_musikk', scene: 's_E', offset: 1, from: 0, to: 3 },
    ]);
    expect(await focused()).not.toBe('Navn på kapittelet');
    await undo();
    expect(await shown()).toBe('A [1] B C 2-igjen [2] D E [3] F G');

    // The chapter the music is in: the music goes with its slide.
    await drag(heading(1).locator('.chapter-more'), heading(0), 0.2);
    expect(await line()).toBe('before [1]');
    await page.mouse.up();
    expect(await menu().count()).toBe(0);
    expect(await save()).toBe('A [2] D E [1] B C B-igjen [3] F G');
    expect(read().tracks!.music[0]).toMatchObject({ scene: 's_E', offset: 1 });
    // Never above what stands before the first chapter.
    await drag(heading(1), slide('A'), 0.1);
    expect(await line()).toBe('before [2]');
    await page.mouse.up();
    expect(await shown()).toBe('A [1] B C 2-igjen [2] D E [3] F G');
  });

  it('moves slides and chapters with Alt and the arrow keys, and says where they are', async () => {
    await slide('D').click(AT_ONCE);
    await page.keyboard.press('Alt+ArrowUp');
    expect(await shown()).toBe('A [1] B C 2-igjen D [2] E [3] F G');
    expect(await said()).toBe('Lysarket er nummer 4, i kapittelet «1»');
    expect(await focused()).toBe('D');
    await page.keyboard.press('Alt+ArrowDown');
    expect(await shown()).toBe('A [1] B C 2-igjen [2] D E [3] F G');
    expect(await said()).toBe('Lysarket er nummer 4, i kapittelet «2»');
    await slide('B').click(AT_ONCE);
    await page.keyboard.press('Alt+ArrowUp');
    expect(await said()).toBe('Lysarket er nummer 2, før det første kapittelet');

    await foldButton(2).focus();
    await page.keyboard.press('Alt+ArrowUp');
    expect(await shown()).toBe('A B [1] C 2-igjen [3] F G [2] D E');
    expect(await said()).toBe('Kapittelet «3» er nummer 2 av 3');
    expect(await focused()).toBe('Skjul lysarkene i kapittelet');
    await page.keyboard.press('Alt+ArrowUp');
    expect(await shown()).toBe('A B [3] F G [1] C 2-igjen [2] D E');
  });

  it('says it when a chapter has nothing left in it and goes', async () => {
    await slide('E').click(AT_ONCE);
    await page.getByRole('button', { name: 'Flytt lysarket ned' }).click(AT_ONCE);
    expect(await page.locator('.notice').count()).toBe(0);
    await slide('D').click(AT_ONCE);
    await page.getByRole('button', { name: 'Flytt lysarket ned' }).click(AT_ONCE);
    expect(await shown()).toBe('A [1] B C 2-igjen [3] D E F G');
    expect(await page.locator('.notice span').first().textContent()).toBe(
      'Kapittelet «2» ble tomt og er tatt bort. Du kan angre.',
    );
    await page.locator('.notice button', { hasText: 'Lukk' }).click(AT_ONCE);
    await undo();
    expect(await shown()).toBe('A [1] B C 2-igjen [2] D [3] E F G');
  });

  it.skipIf(!existsSync(ffmpeg))(
    'shows the chapters in the new order in «Innhold» in the HTML file',
    async () => {
      await foldButton(0).focus();
      await page.keyboard.press('Alt+ArrowDown');
      await slide('F').click(AT_ONCE);
      await page.keyboard.press('Alt+ArrowUp');
      expect(await shown()).toBe('A [2] D E [1] B C 4-igjen F [3] G');
      const file = join(work, 'Forelesning.html');
      await app.evaluate(({ dialog }, filePath) => {
        dialog.showSaveDialog = async () => ({ canceled: false, filePath });
      }, file);
      await page.getByRole('button', { name: 'Lag HTML-fil' }).click(AT_ONCE);
      await expect.poll(() => existsSync(file), { timeout: 60_000 }).toBe(true);
      await page.locator('.notice').waitFor({ timeout: 60_000 });
      const opened = app.waitForEvent('window');
      await app.evaluate(async ({ BrowserWindow }, path) => {
        const window = new BrowserWindow({ show: false, width: 1280, height: 800 });
        await window.loadFile(path);
      }, file);
      const student = await opened;
      await student.waitForSelector('.lp-stage .ls-scene');
      await student.getByRole('button', { name: 'Innhold' }).click(AT_ONCE);
      const contents = await student.locator('.lp-toc-chapter').evaluateAll((parts) =>
        parts.map((part) => ({
          name: part.querySelector('h3')?.textContent ?? '',
          slides: [...part.querySelectorAll('.lp-toc-item')].map((item) => item.textContent),
        })),
      );
      expect(contents).toEqual([
        { name: '', slides: ['1A'] },
        { name: '2', slides: ['2D', '3E'] },
        { name: '1', slides: ['4B', '5C', '6F'] },
        { name: '3', slides: ['7G'] },
      ]);
      await student.close();
    },
    120_000,
  );

  it('has the colours of USN’s style while such a lecture is open', async () => {
    const ground = (): Promise<string> =>
      page
        .locator('.chapter-head')
        .first()
        .evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(await ground()).toBe('rgb(228, 235, 241)');
    await page
      .locator('.topbar-actions')
      .getByRole('button', { name: 'Innstillinger' })
      .click(AT_ONCE);
    const dialog = page.locator('dialog.dialog');
    await dialog.getByRole('radio', { name: /USN/ }).check();
    await dialog.getByRole('button', { name: 'Lukk' }).click(AT_ONCE);
    await dialog.waitFor({ state: 'detached' });
    expect(await ground()).toBe('rgb(218, 217, 255)');
    await foldButton(1).click(AT_ONCE);
    await shot('liste-usn');
  });
});
