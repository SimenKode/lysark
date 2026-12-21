// Takes pictures of every layout of a new slide, on the stage with the boxes
// that say what they are for, and in the HTML file with nothing written, in
// every style and in both shapes; and of the gallery. It is not part of the
// tests: it runs only when it is told where the pictures are to lie, so that
// the layouts can be looked at before they are changed. Needs `npm run build`.
// USN's logo is drawn when the owner's logo package is unpacked in merkevare/
// (never in git); then the pictures must not be committed.
//
//   LYSARK_LAYOUTS=/tmp/oppsett npx vitest run tests/layout-pictures.test.ts
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron as electron, type Page } from 'playwright';
import { describe, it } from 'vitest';
import { newId, newProject, newScene, richText } from '../src/shared/format/factory';
import type { Orientation } from '../src/shared/format/constants';
import { stageFor } from '../src/shared/format/constants';
import type { ProjectTheme } from '../src/shared/format/schema';
import { followChapters } from '../src/shared/layout/chapters';
import {
  LAYOUTS,
  LAYOUT_KINDS,
  layoutDecoration,
  layoutElements,
} from '../src/shared/layout/layouts';
import { OFFLINE } from './fixtures/offline';

const root = resolve(__dirname, '..');
const target = process.env.LYSARK_LAYOUTS;

const STYLES: Array<[string, ProjectTheme]> = [
  ['lys', { style: 'lys' }],
  ['mork', { style: 'mork' }],
  ['usn', { style: 'ren' }],
  [
    'egen-mork',
    {
      style: 'egen',
      own: { ground: 'dark', main: '#2c6a3f', accent: '#f2b24c', type: 'sans' },
    },
  ],
  [
    'egen-lys',
    {
      style: 'egen',
      own: { ground: 'light', main: '#7a1220', accent: '#f58a3c', type: 'serif' },
    },
  ],
];

/**
 * A lecture with one slide of each layout, as it is put in for its style,
 * and a second chapter page with a long name, whose number is written as
 * «12» to see that two figures have room.
 */
function lecture(theme: ProjectTheme, orientation: Orientation) {
  const project = newProject('A', theme);
  if (orientation === 'portrait') project.orientation = 'portrait';
  const stage = stageFor(orientation);
  const names: string[] = [];
  for (const layout of LAYOUTS) {
    const scene = newScene(LAYOUT_KINDS[layout]);
    scene.decoration = layoutDecoration(layout, theme.style);
    scene.elements = layoutElements(layout, stage, theme.style, newId);
    if (layout === 'chapter') scene.chapter = 'A';
    project.scenes.push(scene);
    names.push(layout);
    if (layout === 'chapter') {
      const long = newScene('section');
      long.decoration = layoutDecoration('chapter', theme.style);
      long.elements = layoutElements('chapter', stage, theme.style, newId);
      long.chapter = 'Kapittel B med et langt navn';
      for (const el of long.elements) {
        if (el.type === 'text' && el.field === 'chapterNumber') {
          delete el.field;
          el.content = richText('12');
        }
      }
      project.scenes.push(long);
      names.push('chapter-long');
    }
  }
  followChapters(project.scenes);
  return { project, names };
}

describe.skipIf(!target)('pictures of the layouts', () => {
  it('photographs every layout in every style and shape', async () => {
    mkdirSync(target!, { recursive: true });
    for (const orientation of ['landscape', 'portrait'] as const) {
      for (const [label, theme] of STYLES) {
        const work = mkdtempSync(join(tmpdir(), 'lysark-oppsett-'));
        const dir = join(work, 'prosjekt');
        mkdirSync(join(dir, 'media'), { recursive: true });
        const { project, names } = lecture(theme, orientation);
        writeFileSync(join(dir, 'prosjekt.json'), JSON.stringify(project, null, 2));
        const args = [OFFLINE, `--user-data-dir=${join(work, 'userdata')}`, dir];
        const app = await electron.launch({
          args: [root, ...args],
          env: { ...process.env, LYSARK_HIDDEN: '1' },
        });
        try {
          const page = await app.firstWindow();
          await page.setViewportSize({ width: 1600, height: 1000 });
          await page.emulateMedia({ reducedMotion: 'reduce' });
          await page.waitForSelector('.scene-item');
          const logoPackage = join(root, 'merkevare');
          if (existsSync(join(logoPackage, 'Hovedlogo'))) {
            await app.evaluate(({ dialog }, folder) => {
              dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
            }, logoPackage);
            await page.evaluate(() =>
              (
                window as unknown as { lysark: { chooseLogoFolder(): Promise<unknown> } }
              ).lysark.chooseLogoFolder(),
            );
            await page.reload();
            await page.waitForSelector('.scene-item');
          }
          const shape = orientation === 'portrait' ? 'staende' : 'liggende';
          const file = (n: number, what: string): string =>
            join(
              target!,
              `${shape}-${label}-${String(n + 1).padStart(2, '0')}-${names[n]}${what}.png`,
            );
          for (let n = 0; n < names.length; n++) {
            await page.locator('.scene-item').nth(n).click({ force: true });
            await page.waitForTimeout(1200);
            await page.locator('.stage-frame').screenshot({ path: file(n, '') });
          }
          if (label === 'lys' || label === 'usn') {
            await page.getByRole('button', { name: 'Velg oppsett for nytt lysark' }).click();
            await page.waitForSelector('.gallery .gallery-item');
            await page.waitForTimeout(1500);
            await page
              .locator('.gallery')
              .screenshot({ path: join(target!, `${shape}-${label}-galleri.png`) });
            await page.keyboard.press('Escape');
          }
          await page.locator('.scene-item').nth(0).click({ force: true });
          const opened = app.waitForEvent('window');
          await page.getByRole('button', { name: 'Forhåndsvis' }).click();
          const player: Page = await opened;
          await player.setViewportSize({ width: 1280, height: 900 });
          await player.emulateMedia({ reducedMotion: 'reduce' });
          await player.waitForSelector('.lp-stage .ls-scene');
          for (let n = 0; n < names.length; n++) {
            await player.waitForTimeout(1200);
            await player.locator('.lp-stage').screenshot({ path: file(n, '-html') });
            await player.keyboard.press('ArrowRight');
          }
        } finally {
          await app
            .evaluate(({ BrowserWindow }) =>
              BrowserWindow.getAllWindows().forEach((w) => w.destroy()),
            )
            .catch(() => undefined);
          await app.close().catch(() => undefined);
          rmSync(work, { recursive: true, force: true });
        }
      }
    }
  }, 900_000);
});
