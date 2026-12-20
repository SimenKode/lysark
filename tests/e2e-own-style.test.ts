// Runs the built program end to end for a style of the lecturer's own. On the
// start page the lecturer puts one together in «Innstillinger» for new
// lectures; it is there when the program is started again, and a new lecture
// begins with it. In a lecture the colours are changed and take effect at
// once, a colour that is dragged is one change, and what is saved, previewed
// and exported has the style. Needs `npm run build`, and FFmpeg in
// vendor/ffmpeg for the video. The window is never shown on screen, and
// nothing touches the network. The content is neutral ("A", "B").
import { spawnSync } from 'node:child_process';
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
import type { Element, OwnStyle, Project, ProjectTheme } from '../src/shared/format/schema';
import { OWN_START } from '../src/shared/theme/own';
import { getTheme } from '../src/shared/theme/theme';
import { LAYOUT_TITLE, buildPptx, para, sp, txBody } from './fixtures/buildPptx';
import { projectIn } from './fixtures/htmlFile';
import { EXPORT_TEST, EXPORT_WAIT } from './fixtures/limits';
import { OFFLINE } from './fixtures/offline';

const root = resolve(__dirname, '..');
const built =
  existsSync(join(root, 'out/main/index.js')) && existsSync(join(root, 'out/player/player.js'));
const packaged = process.env.LYSARK_APP;
const ffmpeg =
  process.env.LYSARK_FFMPEG ??
  join(
    root,
    'vendor/ffmpeg',
    `${process.platform}-${process.arch}`,
    process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg',
  );

const channels = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const rgb = (hex: string): string => `rgb(${channels(hex).join(', ')})`;
/** The colours of an own style, by what they are used for. */
const colorsOf = (own: OwnStyle) => getTheme({ theme: { style: 'egen', own } }).colors;

describe.skipIf(!built)('a style of the lecturer’s own, end to end', () => {
  let work: string;
  let userData: string;
  let app: ElectronApplication;
  let page: Page;
  /** Where the lecturer says new files are to lie, and the file the import picks. */
  const html = (name: string): string => join(work, `${name}.html`);

  const start = async (...files: string[]): Promise<void> => {
    const args = [OFFLINE, `--user-data-dir=${userData}`, ...files];
    app = await electron.launch({
      ...(packaged ? { executablePath: packaged, args } : { args: [root, ...args] }),
      env: { ...process.env, LYSARK_HIDDEN: '1' },
    });
    page = await app.firstWindow();
    page.setDefaultTimeout(15_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForSelector(files.length > 0 ? '.scene-item' : '.welcome');
  };
  const stop = async (): Promise<void> => {
    await app
      ?.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach((w) => w.destroy()))
      .catch(() => undefined);
    await app?.close().catch(() => undefined);
  };
  const answer = (path: string): Promise<void> =>
    app.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: file });
    }, path);
  /** What Ctrl+Z does: the menu's «Angre». */
  const undo = (): Promise<void> =>
    app.evaluate(({ Menu }) => {
      const edit = Menu.getApplicationMenu()!.items.find((item) => item.label === 'Rediger')!;
      edit.submenu!.items.find((item) => item.label === 'Angre')!.click();
    });

  const dialog = (): Locator => page.locator('dialog.dialog');
  const settings = async (): Promise<void> => {
    await page.getByRole('button', { name: 'Innstillinger' }).first().click();
    await dialog().waitFor();
  };
  const close = async (): Promise<void> => {
    await dialog().getByRole('button', { name: 'Lukk' }).click();
    await dialog().waitFor({ state: 'detached' });
  };
  /** A choice with everything that is said of it, and its small picture. */
  const option = (where: Locator, name: RegExp): Locator =>
    where.locator('.look-option', { has: page.getByRole('radio', { name }) });
  const part = (name: RegExp): Locator => dialog().getByRole('group', { name });
  /** One of the four styles, in «Innstillinger». */
  const style = (name: RegExp): Locator =>
    dialog().locator('.style-row').getByRole('radio', { name });
  /** One of the ready colours. */
  const ready = (which: RegExp, name: string): Locator =>
    part(which).getByRole('button', { name, exact: true });
  const MAIN = /^Hovedfarge/;
  const ACCENT = /^Farge til å framheve med/;

  const ground = (target: Page, selector: string): Promise<string> =>
    target
      .locator(selector)
      .first()
      .evaluate((el) => getComputedStyle(el).backgroundColor);
  const slide = (): Promise<string> => ground(page, '.stage-inner .ls-scene');
  const shape = (): Promise<string | null> =>
    page.locator('.stage-inner [data-el="e_shape"] rect').getAttribute('fill');
  const canUndo = (): Promise<boolean> =>
    page.getByRole('button', { name: /^Angre/, includeHidden: true }).isEnabled();

  beforeAll(() => {
    work = mkdtempSync(join(tmpdir(), 'lysark-egen-stil-'));
    userData = join(work, 'userdata');
  });
  afterAll(async () => {
    await stop();
    if (work) rmSync(work, { recursive: true, force: true });
  });

  describe('for new lectures', () => {
    beforeAll(async () => {
      // A settings file with a style that is none: it is as if none had been chosen.
      mkdirSync(userData, { recursive: true });
      const broken = { recent: [], startTheme: { style: 'egen', own: { main: 'red' } } };
      writeFileSync(join(userData, 'innstillinger.json'), JSON.stringify(broken), 'utf8');
      await start();
    }, 60_000);

    it('is put together in the settings on the start page, with no lecture open', async () => {
      await settings();
      expect(await dialog().getByRole('heading', { name: 'Nye forelesninger' }).count()).toBe(1);
      expect(await dialog().getByRole('heading', { name: 'Denne forelesningen' }).count()).toBe(0);
      const names = await dialog().locator('.style-row strong').allTextContents();
      expect(names).toEqual(['Lys', 'Mørk', 'USN', 'Egen stil']);
      expect(await style(/^Lys/).isChecked()).toBe(true);
      expect(await part(/^Egen stil/).count()).toBe(0);
      // It begins as the light style, and nothing had to be changed.
      await style(/^Egen stil/).check();
      expect(await part(MAIN).getByRole('button', { pressed: true }).getAttribute('title')).toBe(
        'Blå',
      );
      expect(await part(ACCENT).getByRole('button', { pressed: true }).getAttribute('title')).toBe(
        'Ravgul',
      );
      expect(await dialog().textContent()).not.toContain('Fargen er gjort');
      await ready(MAIN, 'Grønn').click();
      await part(/^Skrift i overskrifter/)
        .getByRole('radio', { name: /^Med små føtter/ })
        .check();
      await close();
    });

    it('is still there when the program is started again, and a new lecture begins with it', async () => {
      await stop();
      await start();
      await settings();
      expect(await style(/^Egen stil/).isChecked()).toBe(true);
      expect(await part(MAIN).getByRole('button', { pressed: true }).getAttribute('title')).toBe(
        'Grønn',
      );
      await close();

      await answer(html('Ny'));
      await page.getByRole('button', { name: 'Ny forelesning' }).click();
      const look = page.locator('dialog.look-dialog');
      const choice = look.getByRole('radio', { name: /^Egen stil/ });
      expect(await choice.isChecked()).toBe(true);
      expect(await look.textContent()).toContain(
        'Farger og skrift velger du under «Innstillinger».',
      );
      // The small picture of it has the lecturer's colours.
      const sample = option(look, /^Egen stil/).locator('.style-sample rect');
      expect(await sample.nth(5).getAttribute('fill')).toBe('#2c6a3f');
      await look.getByRole('button', { name: 'Lag forelesningen' }).click();
      await page.waitForSelector('.app');
      await expect.poll(() => existsSync(html('Ny'))).toBe(true);
      const own: OwnStyle = { ...OWN_START, main: '#2c6a3f', type: 'serif' };
      expect(projectIn(readFileSync(html('Ny'), 'utf8')).theme).toEqual({ style: 'egen', own });
    }, 60_000);

    it('is begun with by an import too, but not with a dark ground where the slides keep their look', async () => {
      await stop();
      await start();
      await settings();
      await part(/^Bunn/).getByRole('radio', { name: 'Mørk' }).check();
      await close();
      writeFileSync(
        join(work, 'Import.pptx'),
        buildPptx({
          layouts: [LAYOUT_TITLE],
          slides: [
            {
              layout: 0,
              shapes: sp({
                ph: 'type="ctrTitle"',
                body: txBody(para('<a:r><a:t>Tittel A</a:t></a:r>')),
              }),
            },
          ],
        }),
      );
      await answer(join(work, 'Import.pptx'));
      await page.getByRole('button', { name: 'Importer PowerPoint' }).click();
      const look = page.locator('dialog.look-dialog');
      await look.waitFor();
      const choice = look.getByRole('radio', { name: /^Egen stil/ });
      expect(await choice.isDisabled()).toBe(true);
      expect(await look.getByRole('radio', { name: /^Lys/ }).isChecked()).toBe(true);
      const why = 'Kan ikke velges når lysarkene beholder utseendet.';
      for (const name of [/^Mørk/, /^Egen stil/]) {
        expect(await option(look, name).textContent()).toContain(why);
      }
      // Made over, they can have it, and then it is what is chosen.
      await look.getByRole('radio', { name: /^Gjør om til ny stil/ }).check();
      expect(await choice.isChecked()).toBe(true);

      // In the lowest window there is, the buttons are seen all the same.
      await app.evaluate(({ BrowserWindow }) => {
        const [window] = BrowserWindow.getAllWindows();
        const [width, height] = window!.getMinimumSize();
        window!.setSize(width!, height!);
      });
      const inside = (): Promise<boolean> =>
        look.getByRole('button', { name: 'Importer' }).evaluate((button) => {
          const { top, bottom, left, width } = button.getBoundingClientRect();
          const there = document.elementFromPoint(left + width / 2, (top + bottom) / 2);
          return window.innerHeight < 760 && bottom <= window.innerHeight && there === button;
        });
      await expect.poll(inside).toBe(true);

      await answer(html('Importert'));
      await look.getByRole('button', { name: 'Importer' }).click();
      await page.waitForSelector('.scene-item');
      await expect.poll(() => existsSync(html('Importert'))).toBe(true);
      const { theme } = projectIn(readFileSync(html('Importert'), 'utf8'));
      expect(theme).toMatchObject({ style: 'egen', own: { ground: 'dark', main: '#2c6a3f' } });
      await stop();
    }, 60_000);
  });

  describe('in a lecture', () => {
    let dir: string;
    const saved = (): Project =>
      JSON.parse(readFileSync(join(dir, 'prosjekt.json'), 'utf8')) as Project;

    beforeAll(async () => {
      dir = join(work, 'prosjekt');
      mkdirSync(join(dir, 'media'), { recursive: true });
      const project = newProject('A');
      const text = (id: string, role: 'title' | 'body', y: number): Element => ({
        id,
        type: 'text',
        role,
        content: { paragraphs: [{ level: 0, list: 'none', runs: [{ text: 'A', mark: true }] }] },
        align: 'left',
        valign: 'top',
        box: { x: 120, y, w: 900, h: 120, rotation: 0 },
      });
      const front = newScene('title', 'A');
      front.seconds = 1;
      front.elements.push(text('e_front', 'title', 220));
      const content = newScene('content', 'B');
      content.skip = true;
      content.elements.push(text('e_title', 'title', 96), text('e_body', 'body', 260), {
        id: 'e_shape',
        type: 'shape',
        geometry: 'rect',
        fill: 'lilla',
        content: richText('A'),
        box: { x: 120, y: 440, w: 400, h: 160, rotation: 0 },
      });
      project.scenes.push(front, content);
      writeFileSync(join(dir, 'prosjekt.json'), JSON.stringify(project, null, 2), 'utf8');
      // New lectures begin with a style of their own: a green main colour.
      const startTheme: ProjectTheme = { style: 'lys', own: { ...OWN_START, main: '#2c6a3f' } };
      userData = join(work, 'userdata-2');
      mkdirSync(userData, { recursive: true });
      writeFileSync(join(userData, 'innstillinger.json'), JSON.stringify({ startTheme }), 'utf8');
      await start(dir);
      await page.locator('.scene-item').nth(1).click();
    }, 60_000);

    const places = (): Promise<string[]> =>
      page.locator('.stage-inner [data-el]').evaluateAll((all) =>
        all.map((el) => {
          const { left, top, width, height } = (el as HTMLElement).style;
          return [(el as HTMLElement).dataset.el, left, top, width, height].join(' ');
        }),
      );

    it('is the one the lecturer has made, the first time it is chosen, and moves nothing', async () => {
      const before = await places();
      await settings();
      const button = dialog().getByRole('button', {
        name: 'Bruk denne stilen på nye forelesninger',
      });
      // New lectures are light, and so is this one.
      expect(await button.count()).toBe(0);
      await style(/^Egen stil/).check();
      expect(await shape()).toBe('#2c6a3f');
      expect(await button.count()).toBe(1);
      expect(await places()).toEqual(before);
      // The program itself stays neutral.
      expect(await page.locator('html').getAttribute('data-look')).toBe('neutral');
    });

    it('changes at once on the slides when a colour is chosen, and back with «Angre» while the dialog is open', async () => {
      await ready(MAIN, 'Rød').click();
      expect(await shape()).toBe('#a3262e');
      const red = ready(MAIN, 'Rød');
      expect(await red.getAttribute('aria-pressed')).toBe('true');
      expect(await red.locator('svg').count()).toBe(1);
      await part(/^Bunn/).getByRole('radio', { name: 'Mørk' }).check();
      const dark = { ...OWN_START, main: '#a3262e', ground: 'dark' } as const;
      await expect.poll(slide).toBe(rgb(colorsOf(dark).area.hvit));
      await undo();
      await expect.poll(slide).toBe('rgb(255, 255, 255)');
      expect(await part(/^Bunn/).getByRole('radio', { name: 'Lys' }).isChecked()).toBe(true);
      await undo();
      await expect.poll(shape).toBe('#2c6a3f');
    });

    it('a colour that is dragged is one change', async () => {
      // As the system's window for colours does it: "input" on the way, "change" when it is let go.
      const say = (kind: 'input' | 'change', color: string): Promise<void> =>
        part(MAIN)
          .locator('input[type="color"]')
          .evaluate(
            (input, [event, to]) => {
              const { set } = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!;
              set!.call(input, to);
              input.dispatchEvent(new Event(event!, { bubbles: true }));
            },
            [kind, color],
          );
      const drag = async (...colors: string[]): Promise<void> => {
        for (const color of colors) {
          await say('input', color);
          // The slides follow on the way.
          await expect.poll(shape).toBe(color);
        }
        await say('change', colors.at(-1)!);
      };
      await drag('#101080', '#203090', '#1d3a6e');
      await drag('#400010', '#7c2146');
      // What was the last when it was let go is what counts, also when nothing has been drawn since.
      await say('input', '#0b6268');
      await say('change', '#0b6268');
      await expect.poll(shape).toBe('#0b6268');
      await undo();
      await expect.poll(shape).toBe('#7c2146');
      await undo();
      await expect.poll(shape).toBe('#1d3a6e');
      await undo();
      await expect.poll(shape).toBe('#2c6a3f');
      expect(await part(MAIN).locator('input[type="color"]').inputValue()).toBe('#2c6a3f');
    });

    it('takes a colour code as it is written, and says so when it is none', async () => {
      const code = part(MAIN).getByLabel('Fargekode');
      await code.fill('62409A');
      expect(await shape()).toBe('#62409a');
      expect(await code.inputValue()).toBe('#62409a');
      // Three digits are not used before the lecturer is done: they can be the beginning of six.
      await code.fill('#735');
      expect(await shape()).toBe('#62409a');
      await code.press('Enter');
      expect(await shape()).toBe('#773355');
      await code.fill('rødt');
      await code.press('Enter');
      expect(await part(MAIN).getByRole('alert').textContent()).toContain(
        'Det er ikke en fargekode.',
      );
      expect(await code.getAttribute('aria-invalid')).toBe('true');
      expect(await shape()).toBe('#773355');
      await code.fill('#7c2146');
      expect(await part(MAIN).getByRole('alert').count()).toBe(0);
      expect(await shape()).toBe('#7c2146');
    });

    it('says so when a colour had to be changed, and when the two are too alike', async () => {
      const note = (which: RegExp): Promise<string | null> =>
        part(which).getByRole('status').textContent();
      expect(await note(MAIN)).toBe('');
      await part(MAIN).getByLabel('Fargekode').fill('#ffff00');
      expect(await note(MAIN)).toBe(
        'Fargen er gjort mørkere, så teksten som står på den, kan leses.',
      );
      await part(MAIN).getByLabel('Fargekode').fill('#e01010');
      expect(await note(MAIN)).toBe(
        'Fargen er gjort litt mørkere, så teksten som står på den, kan leses.',
      );
      await part(ACCENT).getByLabel('Fargekode').fill('#ffffff');
      expect(await note(ACCENT)).toContain('så den synes mot den lyse bunnen.');
      await part(MAIN).getByLabel('Fargekode').fill('#7c2146');
      await part(/^Bunn/).getByRole('radio', { name: 'Mørk' }).check();
      await part(ACCENT).getByLabel('Fargekode').fill('#7c2146');
      expect(await dialog().textContent()).toContain('De to fargene er nesten like.');
      await part(/^Bunn/).getByRole('radio', { name: 'Lys' }).check();
      await ready(ACCENT, 'Himmelblå').click();
      expect(await dialog().textContent()).not.toContain('De to fargene er nesten like.');
    });

    const own: OwnStyle = { ...OWN_START, main: '#7c2146', accent: '#63b8ee', type: 'serif' };

    it('is made the style of new lectures when the lecturer asks for it', async () => {
      await part(/^Skrift i overskrifter/)
        .getByRole('radio', { name: /^Med små føtter/ })
        .check();
      const button = dialog().getByRole('button', {
        name: 'Bruk denne stilen på nye forelesninger',
      });
      await button.click();
      expect(await button.count()).toBe(0);
      expect(await dialog().textContent()).toContain(
        'Nye forelesninger begynner med denne stilen fra nå av.',
      );
      const kept = (): unknown =>
        JSON.parse(readFileSync(join(userData, 'innstillinger.json'), 'utf8')).startTheme;
      await expect.poll(kept).toEqual({ style: 'egen', own });
      await close();
    });

    it('draws titles with serifs, text without, and marks in the lecturer’s colour', async () => {
      const font = (id: string): Promise<string> =>
        page
          .locator(`.stage-inner [data-el="${id}"] .ls-text`)
          .evaluate((el) => getComputedStyle(el).fontFamily);
      expect(await font('e_title')).toContain('Liberation Serif');
      expect(await font('e_body')).toContain('Liberation Sans');
      expect(await ground(page, '.stage-inner [data-el="e_body"] .ls-mark')).toBe(rgb('#63b8ee'));
      // The list of slides has the style too, also the slide that begins the lecture.
      expect(await ground(page, '.scene-thumb .ls-scene')).toBe(rgb('#7c2146'));
      expect(await canUndo()).toBe(true);
    });

    it('is kept when another style is chosen, and comes back as it was', async () => {
      await settings();
      await style(/^Mørk/).check();
      expect(await part(/^Egen stil/).count()).toBe(0);
      await style(/^Egen stil/).check();
      expect(await shape()).toBe('#7c2146');
      await close();
    });

    it('is in «Forhåndsvis», and in the player round the slide', async () => {
      const opened = app.waitForEvent('window');
      await page.getByRole('button', { name: 'Forhåndsvis' }).click();
      const player = await opened;
      await player.waitForSelector('.lp-stage .ls-scene');
      expect(await ground(player, '.lp-bar')).toBe(rgb(colorsOf(own).area.indigo));
      expect(await ground(player, '.lp-stage [data-el="e_body"] .ls-mark')).toBe(rgb('#63b8ee'));
      const background = await app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()
          .find((window) => window.getTitle().startsWith('Forhåndsvisning'))!
          .getBackgroundColor(),
      );
      expect(background.toLowerCase()).toBe(colorsOf(own).area.indigo);
      await player.close();
    }, 60_000);

    it('is saved with the project, and the HTML file carries what it uses and no more', async () => {
      await page
        .locator('.topbar-actions')
        .getByRole('button', { name: /^Lagre/ })
        .click();
      await expect.poll(() => saved().theme).toEqual({ style: 'egen', own });
      await answer(html('Egen'));
      await page.locator('.topbar-actions').getByRole('button', { name: 'Lag HTML-fil' }).click();
      await expect
        .poll(() => page.locator('.notice').textContent(), { timeout: 60_000 })
        .toContain('.html er lagret');
      const file = readFileSync(html('Egen'), 'utf8');
      expect(projectIn(file).theme).toEqual({ style: 'egen', own });
      const faces = [...file.matchAll(/@font-face\{font-family:'([^']+)';font-weight:(\d+)/g)];
      expect(faces.map(([, family, weight]) => `${family} ${weight}`)).toEqual([
        'Liberation Sans 400',
        'Liberation Sans 700',
        'Liberation Serif 400',
      ]);
    }, 90_000);

    it.skipIf(!existsSync(ffmpeg))(
      'is in the video',
      async () => {
        const out = join(work, 'egen.mp4');
        await answer(out);
        await page
          .locator('.topbar-actions')
          .getByRole('button', { name: 'Eksporter video' })
          .click();
        const video = page.locator('dialog.video-dialog');
        await video.getByRole('button', { name: 'Velg fil og eksporter' }).click();
        await expect
          .poll(() => page.locator('.notice').textContent(), {
            timeout: EXPORT_WAIT,
            interval: 500,
          })
          .toContain('Videoen er lagret');
        // One pixel of the title slide itself, far from everything on it.
        const pixel = spawnSync(
          ffmpeg,
          ['-v', 'error', '-ss', '0.3', '-i', out, '-vf', 'crop=2:2:900:980,scale=1:1'].concat([
            ...['-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
          ]),
        ).stdout;
        expect(pixel.length).toBe(3);
        channels('#7c2146').forEach((value, i) =>
          expect(Math.abs(pixel[i]! - value)).toBeLessThanOrEqual(4),
        );
      },
      EXPORT_TEST,
    );
  });
});
