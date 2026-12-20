// Runs the built program end to end for the styles. A new project is neutral
// and light until the lecturer says otherwise. In «Innstillinger» the
// lecturer changes a lecture from USN's style to the neutral ones and back.
// Nothing on the slides is moved; the logo and shape choices go away with
// what they choose; the colours to choose from are the style's own; and
// «Forhåndsvis», the exported HTML file and the video (checked with FFmpeg)
// have the style. Needs `npm run build`, and FFmpeg in vendor/ffmpeg for
// the video. The window is never shown on screen, and nothing touches the
// network. The content is neutral ("A", "B").
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron as electron, type ElectronApplication, type Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newProject, newScene, richText } from '../src/shared/format/factory';
import type { Element, Project } from '../src/shared/format/schema';
import { NEUTRAL_DARK, NEUTRAL_LIGHT } from '../src/shared/theme/colors';
import { PALETTE } from '../src/shared/theme/palette';
import { EXPORT_TEST, EXPORT_WAIT } from './fixtures/limits';
import { OFFLINE } from './fixtures/offline';
import { testPng } from './fixtures/sampleProject';

const root = resolve(__dirname, '..');
const built =
  existsSync(join(root, 'out/main/index.js')) && existsSync(join(root, 'out/player/player.js'));
const packaged = process.env.LYSARK_APP;
const shots = process.env.LYSARK_SHOTS;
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

describe.skipIf(!built)('the styles, end to end', () => {
  let work: string;
  let dir: string;
  let app: ElectronApplication;
  let page: Page;

  const shot = async (target: Page, name: string): Promise<void> => {
    if (!shots) return;
    mkdirSync(shots, { recursive: true });
    await target.screenshot({ path: join(shots, `${name}.png`) });
  };
  const answerSave = (path: string): Promise<void> =>
    app.evaluate(({ dialog }, filePath) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath });
    }, path);
  const choose = async (name: RegExp, picture?: string): Promise<void> => {
    await page.locator('.topbar-actions').getByRole('button', { name: 'Innstillinger' }).click();
    const dialog = page.locator('dialog.dialog');
    const choice = dialog.getByRole('radio', { name });
    await choice.check();
    expect(await choice.isChecked()).toBe(true);
    if (picture) await shot(page, picture);
    await dialog.getByRole('button', { name: 'Lukk' }).click();
    await dialog.waitFor({ state: 'detached' });
  };
  const ground = (target: Page, selector: string): Promise<string> =>
    target
      .locator(selector)
      .first()
      .evaluate((el) => getComputedStyle(el).backgroundColor);
  const color = (target: Page, selector: string): Promise<string> =>
    target
      .locator(selector)
      .first()
      .evaluate((el) => getComputedStyle(el).color);
  const places = (): Promise<string[]> =>
    page.locator('.stage-inner [data-el]').evaluateAll((all) =>
      all.map((el) => {
        const { left, top, width, height } = (el as HTMLElement).style;
        return [(el as HTMLElement).dataset.el, left, top, width, height].join(' ');
      }),
    );

  beforeAll(async () => {
    work = mkdtempSync(join(tmpdir(), 'lysark-stil-'));
    dir = join(work, 'prosjekt');
    mkdirSync(join(dir, 'media'), { recursive: true });
    writeFileSync(join(dir, 'media/a.png'), testPng(400, 240));
    const project = newProject('A', 'ren');
    project.assets.a_bilde = { kind: 'image', file: 'media/a.png', mime: 'image/png', bytes: 1 };
    const text = (
      id: string,
      role: 'title' | 'body',
      said: string,
      [x, y, w, h]: [number, number, number, number],
    ): Element => ({
      id,
      type: 'text',
      role,
      content: richText(said),
      align: 'left',
      valign: 'top',
      box: { x, y, w, h, rotation: 0 },
    });
    const front = newScene('title', 'A');
    front.elements.push(text('e_front', 'title', 'A', [120, 220, 900, 360]));
    const content = newScene('content', 'B');
    // As short as a slide can stand, and without sound: such a video could once not be made.
    content.seconds = 1;
    content.elements.push(
      text('e_title', 'title', 'B', [120, 96, 1200, 110]),
      text('e_body', 'body', 'A B', [120, 260, 700, 120]),
      {
        id: 'e_shape',
        type: 'shape',
        geometry: 'rect',
        fill: 'lilla',
        content: richText('A'),
        box: { x: 120, y: 440, w: 400, h: 160, rotation: 0 },
      },
      {
        id: 'e_picture',
        type: 'image',
        asset: 'a_bilde',
        alt: 'A',
        box: { x: 1000, y: 260, w: 700, h: 420, rotation: 0 },
      },
      text('e_on', 'body', 'B', [1050, 300, 300, 80]),
      {
        id: 'e_more',
        type: 'deepdive',
        label: 'A',
        more: {
          title: 'A',
          blocks: [
            { id: 'b1', kind: 'text', content: richText('A', 'B') },
            {
              id: 'b2',
              kind: 'table',
              headerRow: true,
              columns: [1, 1],
              rows: [
                [{ content: richText('A') }, { content: richText('B') }],
                [{ content: richText('1') }, { content: richText('2') }],
              ],
            },
          ],
        },
        box: { x: 120, y: 760, w: 320, h: 76, rotation: 0 },
      },
    );
    front.skip = true;
    project.scenes.push(front, content);
    writeFileSync(join(dir, 'prosjekt.json'), JSON.stringify(project, null, 2), 'utf8');
    app = await electron.launch({
      ...(packaged
        ? {
            executablePath: packaged,
            args: [OFFLINE, `--user-data-dir=${join(work, 'userdata')}`, dir],
          }
        : { args: [root, OFFLINE, `--user-data-dir=${join(work, 'userdata')}`, dir] }),
      env: { ...process.env, LYSARK_HIDDEN: '1' },
    });
    page = await app.firstWindow();
    await page.waitForSelector('.scene-item');
  }, 60_000);

  afterAll(async () => {
    await app
      ?.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach((w) => w.destroy()))
      .catch(() => undefined);
    await app?.close().catch(() => undefined);
    if (work) rmSync(work, { recursive: true, force: true });
  });

  it('starts in USN’s style, with the choices that belong to it', async () => {
    await page.locator('.scene-item').first().click();
    expect(await page.locator('.stage-inner .ls-decoration').count()).toBe(1);
    expect(await ground(page, '.stage-inner .ls-scene')).toBe(rgb(PALETTE.lilla));
    await page.getByRole('tab', { name: 'Lysark' }).click();
    const panel = page.locator('.panel-body');
    expect(await panel.getByLabel('Vis USNs logo').count()).toBe(1);
    expect(await panel.getByLabel(/^Vis profilformene/).count()).toBe(1);
  });

  it('changes the whole lecture to «Nøytral mørk» in the settings, and moves nothing', async () => {
    await page.locator('.scene-item').nth(1).click();
    const before = await places();
    expect(before.length).toBe(6);
    await choose(/^Nøytral mørk/, 's1-innstillinger');
    await expect
      .poll(() => ground(page, '.stage-inner .ls-scene'))
      .toBe(rgb(NEUTRAL_DARK.area.hvit));
    expect(await places()).toEqual(before);
    // Text is light, except where it stands on a picture.
    expect(await color(page, '.stage-inner [data-el="e_body"] .ls-text')).toBe(
      rgb(NEUTRAL_DARK.text.sort),
    );
    expect(await color(page, '.stage-inner [data-el="e_on"] .ls-text')).toBe(
      rgb(NEUTRAL_LIGHT.text.sort),
    );
    // The list of slides has the style too.
    expect(await ground(page, '.scene-thumb .ls-scene')).toBe(rgb(NEUTRAL_DARK.area.indigo));
    await shot(page, 's2-mork');
  });

  it('takes away the choices that are USN’s, and shows the style’s own colours', async () => {
    const panel = page.locator('.panel-body');
    await page.getByRole('tab', { name: 'Lysark' }).click();
    expect(await panel.getByLabel('Vis USNs logo').count()).toBe(0);
    expect(await panel.getByLabel(/^Vis profilformene/).count()).toBe(0);
    expect(await panel.textContent()).toContain('viser ikke USNs logo og former');
    expect(await panel.textContent()).not.toContain('manualen');
    await shot(page, 's3-lysark-panel');
    await page.locator('.stage-inner [data-el="e_shape"]').click({ force: true });
    const blue = page.locator('.swatch[aria-pressed="true"]').first();
    expect(await blue.getAttribute('aria-label')).toBe('Blå');
    expect(await blue.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(
      rgb(NEUTRAL_DARK.area.lilla),
    );
    await page.locator('.scene-item').first().click();
    expect(await page.locator('.stage-inner .ls-decoration').count()).toBe(0);
  });

  it('is one change that can be undone', async () => {
    await page.getByRole('button', { name: /^Angre/ }).click();
    await expect.poll(() => ground(page, '.stage-inner .ls-scene')).toBe(rgb(PALETTE.lilla));
    expect(await page.locator('.stage-inner .ls-decoration').count()).toBe(1);
    await page.getByRole('button', { name: /^Gjør om/ }).click();
    await expect
      .poll(() => ground(page, '.stage-inner .ls-scene'))
      .toBe(rgb(NEUTRAL_DARK.area.indigo));
  });

  it('is in «Forhåndsvis», also in the "Lær mer" box and the player round the slide', async () => {
    await page.locator('.scene-item').nth(1).click();
    const opened = app.waitForEvent('window');
    await page.getByRole('button', { name: 'Forhåndsvis' }).click();
    const player = await opened;
    await player.waitForSelector('.lp-stage .ls-scene');
    await player.keyboard.press('End');
    await player.locator('.lp-stage button.ls-deepdive').click();
    await player.waitForSelector('.lp-panel:not([hidden])');
    expect(await ground(player, '.lp-panel')).toBe(rgb(NEUTRAL_DARK.area.hvit));
    expect(await color(player, '.lp-panel .lm-text')).toBe(rgb(NEUTRAL_DARK.text.sort));
    expect(await color(player, '.lp-panel h2')).toBe(rgb(NEUTRAL_DARK.text.lilla));
    expect(await ground(player, '.lp-panel .lm-table th')).toBe(rgb(NEUTRAL_DARK.area.lilla));
    await expect
      .poll(() => player.locator('.lp-panel').evaluate((el) => getComputedStyle(el).opacity), {
        timeout: 15_000,
      })
      .toBe('1');
    await shot(player, 's4-forhandsvis-mork');
    await player.close();
  }, 60_000);

  it('is saved with the project and in the HTML file', async () => {
    await page
      .locator('.topbar-actions')
      .getByRole('button', { name: /^Lagre/ })
      .click();
    const saved = (): Project =>
      JSON.parse(readFileSync(join(dir, 'prosjekt.json'), 'utf8')) as Project;
    await expect.poll(() => saved().theme.style).toBe('mork');
    // What the slides ask for is kept, so USN's style can be taken back.
    expect(saved().scenes[0]).toMatchObject({ showLogo: true, decoration: true });
    const out = join(work, 'mork.html');
    await answerSave(out);
    await page.locator('.topbar-actions').getByRole('button', { name: 'Lag HTML-fil' }).click();
    await expect
      .poll(() => page.locator('.notice').textContent(), { timeout: 60_000 })
      .toContain('.html er lagret');
    const html = readFileSync(out, 'utf8');
    expect(html).toContain('"theme":{"style":"mork"}');
    expect(html).not.toContain("font-family:'Liberation Serif'");
  }, 90_000);

  it.skipIf(!existsSync(ffmpeg))(
    'is in the video',
    async () => {
      const out = join(work, 'mork.mp4');
      await answerSave(out);
      await page
        .locator('.topbar-actions')
        .getByRole('button', { name: 'Eksporter video' })
        .click();
      const dialog = page.locator('dialog.video-dialog');
      await dialog.waitFor();
      await dialog.getByRole('button', { name: 'Velg fil og eksporter' }).click();
      await expect
        .poll(() => page.locator('.notice').textContent(), { timeout: EXPORT_WAIT, interval: 500 })
        .toContain('Videoen er lagret');
      // One pixel of the slide itself, far from everything on it.
      const pixel = spawnSync(
        ffmpeg,
        ['-v', 'error', '-ss', '0.3', '-i', out, '-vf', 'crop=2:2:900:980,scale=1:1'].concat([
          ...['-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
        ]),
      ).stdout;
      const want = channels(NEUTRAL_DARK.area.hvit);
      expect(pixel.length).toBe(3);
      want.forEach((value, i) => expect(Math.abs(pixel[i]! - value)).toBeLessThanOrEqual(4));
    },
    EXPORT_TEST,
  );

  it('shows what is USN’s in the settings only when the style is USN’s', async () => {
    await page.locator('.topbar-actions').getByRole('button', { name: 'Innstillinger' }).click();
    const dialog = page.locator('dialog.dialog');
    expect(await dialog.getByRole('heading', { name: 'USNs logo' }).count()).toBe(0);
    await dialog.getByRole('radio', { name: /^USN-stil/ }).check();
    expect(await dialog.getByRole('heading', { name: 'USNs logo' }).count()).toBe(1);
    await dialog.getByRole('radio', { name: /^Nøytral mørk/ }).check();
    expect(await dialog.getByRole('heading', { name: 'USNs logo' }).count()).toBe(0);
    await dialog.getByRole('button', { name: 'Lukk' }).click();
    await dialog.waitFor({ state: 'detached' });
  });

  it('changes to «Nøytral lys», and back to USN’s style as it was', async () => {
    await page.locator('.scene-item').nth(1).click();
    const before = await places();
    await choose(/^Nøytral lys/);
    await expect
      .poll(() => ground(page, '.stage-inner .ls-scene'))
      .toBe(rgb(NEUTRAL_LIGHT.area.hvit));
    expect(await places()).toEqual(before);
    await shot(page, 's5-lys');
    await choose(/^USN-stil/);
    await expect.poll(() => ground(page, '.stage-inner .ls-scene')).toBe(rgb(PALETTE.lysBeige));
    expect(await places()).toEqual(before);
    await page.locator('.scene-item').first().click();
    expect(await page.locator('.stage-inner .ls-decoration').count()).toBe(1);
  });
});
