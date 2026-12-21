// The step that shows the answer of a quiz, where the clock decides: in the
// video (MP4), where the picture before and after the step is measured, and
// in "Spill av" in the HTML file, where the answer comes at the step's time
// and a press on an answer stops the voice. Needs `npm run build` and FFmpeg
// in vendor/ffmpeg. The windows are never shown, and nothing touches the
// network. The content is neutral.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron as electron, type ElectronApplication, type Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { encodeWav } from '../src/shared/audio/wav';
import { newProject, newScene, richText } from '../src/shared/format/factory';
import type { Project } from '../src/shared/format/schema';
import { answerStep } from '../src/shared/layout/quiz';
import { htmlFile } from './fixtures/htmlFile';
import { EXPORT_TEST, EXPORT_WAIT } from './fixtures/limits';
import { OFFLINE } from './fixtures/offline';
import { testQuiz } from './fixtures/quiz';

const root = resolve(__dirname, '..');
/** The packaged program, when the tests are run against it (LYSARK_APP). */
const packaged = process.env.LYSARK_APP;
const built =
  existsSync(join(root, 'out/main/index.js')) && existsSync(join(root, 'out/player/player.js'));
const shots = process.env.LYSARK_SHOTS;
const ffmpeg = join(
  root,
  'vendor/ffmpeg',
  `${process.platform}-${process.arch}`,
  process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg',
);

/** A slide with a quiz whose answer comes after two seconds, with three seconds of voice or without sound. */
function lecture(voice: boolean): Project {
  const project = newProject('Quizvideo');
  const scene = newScene('content', 'Quiz A');
  scene.showLogo = false;
  scene.elements.push(
    {
      id: 'e_tittel',
      type: 'text',
      role: 'title',
      content: richText('Overskrift A'),
      align: 'left',
      valign: 'top',
      box: { x: 120, y: 96, w: 1600, h: 110, rotation: 0 },
    },
    testQuiz(3, [2]),
  );
  scene.timeline.push({ ...answerStep(['quiz'], 't_svar'), at: 2 });
  if (voice) {
    project.assets.a_stemme = {
      kind: 'audio',
      file: 'media/stemme.wav',
      mime: 'audio/wav',
      bytes: 1,
    };
    scene.audio = { clips: [{ id: 'c_a', kind: 'sound', asset: 'a_stemme', from: 0, to: 3 }] };
  } else scene.seconds = 4;
  project.scenes.push(scene);
  return project;
}

describe.skipIf(!built || !existsSync(ffmpeg))(
  'the answer of a quiz by the clock, end to end',
  () => {
    let work: string;
    let projectDir: string;
    let app: ElectronApplication;
    let page: Page;

    beforeAll(async () => {
      work = mkdtempSync(join(tmpdir(), 'lysark-quiz-video-'));
      projectDir = join(work, 'prosjekt');
      mkdirSync(join(projectDir, 'media'), { recursive: true });
      writeFileSync(join(projectDir, 'prosjekt.json'), JSON.stringify(lecture(false), null, 2));
      const args = [OFFLINE, `--user-data-dir=${join(work, 'userdata')}`, projectDir];
      app = await electron.launch({
        ...(packaged ? { executablePath: packaged, args } : { args: [root, ...args] }),
        env: { ...process.env, LYSARK_HIDDEN: '1' },
      });
      page = await app.firstWindow();
      await page.waitForSelector('.app');
      await page.waitForSelector('.stage-inner .ls-el-quiz');
    }, 60_000);

    afterAll(async () => {
      await app
        ?.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach((w) => w.destroy()))
        .catch(() => undefined);
      await app?.close().catch(() => undefined);
      if (work) rmSync(work, { recursive: true, force: true });
    });

    it(
      'shows the question, and the answer from its step on, in the video',
      async () => {
        const out = join(work, 'quiz.mp4');
        await app.evaluate(({ dialog }, path) => {
          dialog.showSaveDialog = () => Promise.resolve({ canceled: false, filePath: path });
        }, out);
        await page
          .locator('.topbar-actions')
          .getByRole('button', { name: 'Eksporter video' })
          .click();
        const dialog = page.locator('dialog.video-dialog');
        await dialog.waitFor();
        await dialog.getByRole('button', { name: 'Velg fil og eksporter' }).click();
        await expect
          .poll(() => page.locator('.notice').textContent(), {
            timeout: EXPORT_WAIT,
            interval: 500,
          })
          .toContain('Videoen er lagret');

        /** How many pixels of a picture of the film are the green of a right answer, and dark text. */
        const measure = (time: number): { green: number; ink: number } => {
          const pixels = execFileSync(
            ffmpeg,
            ['-v', 'error', '-ss', String(time), '-i', out, '-frames:v', '1'].concat([
              '-f',
              'rawvideo',
              '-pix_fmt',
              'rgb24',
              'pipe:1',
            ]),
            { maxBuffer: 1 << 26 },
          );
          let green = 0;
          let ink = 0;
          for (let i = 0; i < pixels.length; i += 3) {
            const [r, g, b] = [pixels[i]!, pixels[i + 1]!, pixels[i + 2]!];
            // #8cc7a2, the green of the light style.
            if (Math.abs(r - 140) < 14 && Math.abs(g - 199) < 14 && Math.abs(b - 162) < 14) {
              green += 1;
            } else if (r < 70 && g < 70 && b < 80) ink += 1;
          }
          return { green, ink };
        };
        const before = measure(1);
        const after = measure(3.2);
        // Before: the question and the answers, and nothing green.
        expect(before.green).toBe(0);
        expect(before.ink).toBeGreaterThan(2000);
        // After: one card of 1100 by about 80 pixels is green, and more is written.
        expect(after.green).toBeGreaterThan(50_000);
        expect(after.green).toBeLessThan(110_000);
        expect(after.ink).toBeGreaterThan(before.ink);
        if (shots) {
          mkdirSync(shots, { recursive: true });
          for (const [time, name] of [
            [1, 'video-1-spørsmålet'],
            [3.2, 'video-2-svaret'],
          ] as const) {
            execFileSync(
              ffmpeg,
              ['-v', 'error', '-y', '-ss', String(time), '-i', out].concat([
                '-frames:v',
                '1',
                join(shots, `${name}.png`),
              ]),
            );
          }
        }
      },
      EXPORT_TEST,
    );

    it('shows the answer at its time in «Spill av», and stops the voice for a press', async () => {
      const voice = new Float32Array(3 * 48000);
      for (let i = 0; i < voice.length; i++)
        voice[i] = 0.3 * Math.sin((2 * Math.PI * 300 * i) / 48000);
      const file = join(work, 'quiz.html');
      writeFileSync(file, htmlFile(lecture(true), { 'media/stemme.wav': encodeWav(voice) }));
      const opened = app.waitForEvent('window');
      await app.evaluate(async ({ BrowserWindow }, path) => {
        const window = new BrowserWindow({ show: false, width: 1200, height: 800 });
        await window.loadFile(path);
      }, file);
      const player = await opened;
      const errors: string[] = [];
      player.on('pageerror', (error) => errors.push(String(error)));
      await player.waitForSelector('.lp-stage .ls-scene');
      const right = () => player.locator('.lp-stage .ls-quiz-choice.is-right').count();
      const play = player.locator('.lp-play');
      await play.click();
      expect(await play.textContent()).toBe('Pause');
      // The voice reaches the step after two seconds; the answer comes then, and not before.
      const started = Date.now();
      await expect.poll(right, { timeout: 15_000, interval: 50 }).toBe(1);
      expect(Date.now() - started).toBeGreaterThan(1500);
      await expect.poll(() => play.textContent(), { timeout: 15_000 }).toBe('Spill av');
      // From the start again; a press on an answer stops the voice, and is answered.
      await player.keyboard.press('Home');
      await play.click();
      expect(await play.textContent()).toBe('Pause');
      await player.locator('.lp-stage [data-choice="o1"]').click();
      expect(await play.textContent()).toBe('Spill av');
      expect(await player.locator('.lp-stage .ls-quiz-said').textContent()).toBe(
        'Ikke riktig. Prøv igjen.',
      );
      expect(await right()).toBe(0);
      expect(errors).toEqual([]);
      await player.close();
    }, 90_000);
  },
);
