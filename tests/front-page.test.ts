// Takes the pictures on the front page (README.md), with test content in the
// neutral style. It is not part of the tests: it runs only when it is told
// where the pictures are to lie. Needs `npm run build` and FFmpeg.
//
//   LYSARK_FRONT=docs/bilder npx vitest run tests/front-page.test.ts
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron as electron, type ElectronApplication, type Page } from 'playwright';
import { afterAll, beforeAll, describe, it } from 'vitest';
import { encodeWav } from '../src/shared/audio/wav';
import { newProject, newScene, richText } from '../src/shared/format/factory';
import type { Element, Project, Scene, TextRole } from '../src/shared/format/schema';
import { followFigures } from '../src/shared/layout/groups';
import { answerStep } from '../src/shared/layout/quiz';
import { proposedAction } from '../src/shared/layout/steps';
import { followTemplates, newFigure } from '../src/shared/layout/templates';
import { buildPdf } from './fixtures/buildPdf';
import { OFFLINE } from './fixtures/offline';

const root = resolve(__dirname, '..');
const target = process.env.LYSARK_FRONT;

let counter = 0;
const id = (): string => `x${++counter}`;

/** Sound that looks like speech: words of uneven length with pauses between them. */
function speech(seconds: number): Uint8Array {
  const out = new Float32Array(seconds * 48_000);
  let seed = 7;
  const next = (): number => (seed = (seed * 16_807) % 2_147_483_647) / 2_147_483_647;
  for (let at = 4_000; at < out.length - 30_000;) {
    const length = 6_000 + Math.floor(next() * 20_000);
    const loud = 0.2 + next() * 0.5;
    for (let i = 0; i < length && at + i < out.length; i++) {
      const shape = Math.sin((Math.PI * i) / length) * (0.7 + 0.3 * Math.sin(i / 900));
      out[at + i] = loud * shape * Math.sin((2 * Math.PI * 180 * i) / 48_000);
    }
    at += length + 1_500 + Math.floor(next() * (next() > 0.8 ? 30_000 : 5_000));
  }
  return new Uint8Array(encodeWav(out));
}

function lecture(voice: Uint8Array, music: Uint8Array): Project {
  const project = newProject('Forelesning A');
  project.assets.a_stemme = {
    kind: 'audio',
    file: 'media/stemme.wav',
    mime: 'audio/wav',
    bytes: voice.byteLength,
  };
  project.assets.a_musikk = {
    kind: 'audio',
    file: 'media/musikk.wav',
    mime: 'audio/wav',
    bytes: music.byteLength,
    name: 'Musikk A.wav',
  };
  const text = (
    scene: Scene,
    role: TextRole,
    said: string[],
    box: [number, number, number, number],
  ): string => {
    const [x, y, w, h] = box;
    const el: Element = {
      id: id(),
      type: 'text',
      role,
      content: richText(...said),
      align: 'left',
      valign: 'top',
      box: { x, y, w, h, rotation: 0 },
    };
    scene.elements.push(el);
    return el.id;
  };
  const add = (title: string, chapter?: string): Scene => {
    const scene = newScene('content', title);
    if (chapter) scene.chapter = chapter;
    text(scene, 'title', [title], [120, 96, 1680, 110]);
    project.scenes.push(scene);
    return scene;
  };

  const front = newScene('title', 'Forelesning A');
  front.chapter = 'Innledning';
  text(front, 'title', ['Forelesning A'], [120, 320, 1500, 240]);
  text(front, 'subtitle', ['Undertittel B'], [120, 600, 1500, 120]);
  project.scenes.push(front);

  const process = add('Overskrift A');
  const boxes = newFigure('process', { x: 120, y: 280, w: 1680, h: 220, rotation: 0 }, id);
  boxes.items = ['Boks A', 'Boks B', 'Boks C', 'Boks D'].map((t) => ({ id: id(), text: t }));
  process.elements.push(boxes);
  text(process, 'body', ['Tekst A', 'Tekst B'], [120, 580, 1000, 200]);
  process.elements.push({
    id: 'mer',
    type: 'deepdive',
    label: 'Mer om A',
    box: { x: 120, y: 840, w: 320, h: 80, rotation: 0 },
    more: {
      title: 'Mer om A',
      blocks: [
        { id: id(), kind: 'text', content: richText('Her ligger stoffet den som vil, kan lese.') },
        {
          id: id(),
          kind: 'table',
          columns: [1, 1, 1],
          headerRow: true,
          rows: [
            ['A', 'B', 'C'],
            ['1', '2', '3'],
            ['2', '3', '4'],
          ].map((row) => row.map((cell) => ({ content: richText(cell) }))),
        },
      ],
    },
  });
  process.script = 'Manus til lysark 2. Bare du ser det, når du leser inn.';

  const bars = add('Overskrift B', 'Del to');
  const chart = newFigure('bars', { x: 120, y: 240, w: 1200, h: 720, rotation: 0 }, id);
  chart.series = [
    { id: id(), name: 'En', color: 'mediumIndigo' },
    { id: id(), name: 'To', color: 'lilla' },
  ];
  chart.items = (
    [
      ['A', 1, 2],
      ['B', 2, 3],
      ['C', 3, 5],
    ] as Array<[string, number, number]>
  ).map(([t, a, b]) => ({ id: id(), text: t, values: [a, b] }));
  bars.elements.push(chart);

  const net = add('Overskrift C');
  const nodes = newFigure('network', { x: 300, y: 260, w: 1200, h: 640, rotation: 0 }, id);
  nodes.items = ['Node A', 'Node B', 'Node C', 'Node D'].map((t) => ({ id: id(), text: t }));
  const n = nodes.items.map((item) => item.id);
  nodes.links = [
    { id: id(), from: n[0]!, to: n[1]! },
    { id: id(), from: n[1]!, to: n[2]!, arrow: true },
    { id: id(), from: n[2]!, to: n[3]! },
    { id: id(), from: n[3]!, to: n[0]! },
  ];
  net.elements.push(nodes);
  const quiz = add('Overskrift D');
  quiz.elements.push({
    id: 'quiz',
    type: 'quiz',
    form: 'choice',
    question: richText('Spørsmål 1: Hvilket svar er riktig?'),
    options: ['Svar A', 'Svar B', 'Svar C'].map((t, i) => ({
      id: id(),
      content: richText(t),
      correct: i === 1,
    })),
    explanation: richText('Forklaring A.'),
    box: { x: 120, y: 260, w: 1100, h: 600, rotation: 0 },
  });
  quiz.timeline.push(answerStep(['quiz'], 't_svar'));
  const listed = add('Overskrift E');
  const list = newFigure('list', { x: 360, y: 260, w: 1200, h: 680, rotation: 0 }, id);
  list.arrangement = 'cycle';
  list.items = ['A', 'B', 'C'].map((t) => ({ id: id(), text: `Boks ${t}`, detail: `Tekst ${t}` }));
  listed.elements.push(list);

  for (const scene of project.scenes) {
    followTemplates(scene);
    followFigures(scene);
  }
  // The boxes come in one after another, while the voice goes.
  const parts = process.elements.filter((el) => el.of?.figure === boxes.id);
  const shapes = parts.filter((el) => el.of!.part.startsWith('box:'));
  const come = shapes.length > 1 ? shapes.slice(1) : [];
  come.forEach((el, i) => {
    process.timeline.push({
      id: `t_${i}`,
      actions: [proposedAction(el)],
      at: 4 + i * 4,
    });
  });
  const said = (from: number, to: number): NonNullable<Scene['audio']> => ({
    clips: [{ id: id(), kind: 'sound', asset: 'a_stemme', from, to }],
  });
  front.audio = said(0, 8);
  process.audio = said(8, 26);
  bars.audio = said(26, 40);
  net.audio = said(40, 52);
  project.tracks = {
    music: [
      {
        id: id(),
        asset: 'a_musikk',
        scene: front.id,
        offset: 0,
        from: 0,
        to: 40,
        fadeIn: 2,
        fadeOut: 3,
      },
    ],
    sound: [],
  };
  return project;
}

describe.skipIf(!target)('the pictures on the front page', () => {
  let work: string;
  let app: ElectronApplication;
  let page: Page;
  const launch = async (extra: string[]): Promise<void> => {
    app = await electron.launch({
      args: [
        root,
        OFFLINE,
        `--user-data-dir=${join(work, 'userdata')}`,
        '--use-fake-device-for-media-stream',
        '--use-fake-ui-for-media-stream',
        ...extra,
      ],
      env: { ...process.env, LYSARK_HIDDEN: '1' },
    });
    page = await app.firstWindow();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 1500, height: 924 });
  };
  const close = async (): Promise<void> => {
    await app
      ?.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach((w) => w.destroy()))
      .catch(() => undefined);
    await app?.close().catch(() => undefined);
  };
  const shot = async (of: Page, name: string): Promise<void> => {
    await of.waitForTimeout(1500);
    await of.screenshot({ path: join(resolve(root, target!), `${name}.png`), timeout: 60_000 });
  };
  const slide = async (number: number): Promise<void> => {
    await page
      .locator('.scene-item')
      .nth(number - 1)
      .click();
    await page.waitForTimeout(300);
  };

  beforeAll(() => {
    work = mkdtempSync(join(tmpdir(), 'lysark-forside-'));
    const dir = join(work, 'prosjekt');
    mkdirSync(join(dir, 'media'), { recursive: true });
    const voice = speech(60);
    const music = speech(40);
    writeFileSync(join(dir, 'media', 'stemme.wav'), voice);
    writeFileSync(join(dir, 'media', 'musikk.wav'), music);
    writeFileSync(join(dir, 'prosjekt.json'), JSON.stringify(lecture(voice, music)));
    writeFileSync(
      join(work, 'Forelesning B.pdf'),
      buildPdf({ title: 'B', pages: [{ width: 720, height: 405, text: 'B' }] }),
    );
  });
  afterAll(async () => {
    await close();
    if (work && existsSync(work)) rmSync(work, { recursive: true, force: true });
  });

  it('takes them', async () => {
    await launch([join(work, 'prosjekt')]);
    await page.waitForSelector('.scene-item');
    await app.evaluate(
      ({ dialog }, paths) => {
        dialog.showSaveDialog = async () => ({ canceled: false, filePath: paths.html });
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [paths.pdf] });
        dialog.showMessageBoxSync = () => 1;
      },
      { html: join(work, 'Forelesning A.html'), pdf: join(work, 'Forelesning B.pdf') },
    );
    await page.getByRole('button', { name: 'Lag HTML-fil' }).click();
    await page.locator('.notice').waitFor({ timeout: 60_000 });
    await page.locator('.notice button', { hasText: 'Lukk' }).click();

    await slide(2);
    await page.locator('.stage-inner [data-el]').filter({ hasText: 'Boks B' }).last().click();
    await shot(page, 'rediger');
    await page.getByRole('tab', { name: /^Steg/ }).click();
    await shot(page, 'steg');
    await page.getByRole('tab', { name: /^Lyd/ }).click();
    await page.getByRole('tab', { name: 'Lysark', exact: true }).click();
    await shot(page, 'lyd');
    await page.getByRole('tab', { name: 'Tidslinje' }).click();
    await shot(page, 'tidslinje');
    await page.getByRole('tab', { name: 'Manus' }).click();
    for (const [number, name] of [
      [3, 'figur'],
      [4, 'nettverk'],
    ] as const) {
      await slide(number);
      await page
        .locator('.stage-inner [data-el]')
        .filter({ hasText: /Node A|^A$/ })
        .last()
        .click();
      await page.getByRole('tab', { name: 'Element', exact: true }).click();
      await shot(page, name);
    }
    await slide(5);
    await page.locator('.stage-inner .ls-el-quiz').click();
    await page.getByRole('tab', { name: 'Element', exact: true }).click();
    await shot(page, 'quiz');

    // The list of slides with its chapters, and the menu a right-click gives.
    const list = page.locator('.scene-list ol');
    await list.evaluate((el) => (el.scrollTop = 0));
    const fourth = page.locator('.scene-item').nth(3);
    await fourth.click({ button: 'right' });
    await page.getByRole('menu', { name: 'Valg for lysarket' }).waitFor();
    await shot(page, 'kapitler');
    await page.keyboard.press('Escape');

    // The gallery of layouts beside «Nytt lysark».
    await page.getByRole('button', { name: 'Velg oppsett for nytt lysark' }).click();
    await page.getByRole('dialog').waitFor();
    await shot(page, 'maler');
    await page.keyboard.press('Escape');

    // A list, written in straight on the slide.
    await slide(6);
    await page.locator('.stage-inner .ls-el-shape', { hasText: 'Boks B' }).dblclick();
    await page.keyboard.press('End');
    await shot(page, 'liste');
    await page.keyboard.press('Escape');

    await slide(2);
    await page.getByRole('tab', { name: /^Lyd/ }).click();
    await page.getByRole('button', { name: 'Les inn', exact: true }).click();
    await page.getByRole('button', { name: 'Start opptak' }).click();
    await page.waitForTimeout(2500);
    await shot(page, 'les-inn');
    page.on('dialog', (question) => void question.accept());
    await page.locator('.recorder').getByRole('button', { name: 'Avbryt' }).click();
    await page.locator('.recorder').waitFor({ state: 'detached' });

    const opened = app.waitForEvent('window');
    await page.getByRole('button', { name: 'Forhåndsvis' }).click();
    const player = await opened;
    await player.waitForSelector('.lp-stage .ls-scene');
    await player.emulateMedia({ reducedMotion: 'reduce' });
    for (let i = 0; i < 3; i++) await player.keyboard.press('ArrowRight');
    await player.locator('.lp-stage button.ls-deepdive').click();
    await shot(player, 'student');
    await player.close();

    // «Innstillinger» with a style of one's own, in green.
    await page.getByRole('button', { name: 'Innstillinger' }).click();
    const settings = page.locator('dialog[open]');
    await settings.getByText('Egen stil', { exact: true }).click();
    await settings.getByRole('button', { name: 'Grønn', exact: true }).click();
    await settings.locator('.own-style').scrollIntoViewIfNeeded();
    await shot(page, 'stil');
    await page.keyboard.press('Escape');
    await close();

    await launch([]);
    await page.waitForSelector('.recent');
    await shot(page, 'start');
    await app.evaluate(
      ({ dialog }, pdf) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [pdf] });
      },
      join(work, 'Forelesning B.pdf'),
    );
    await page.getByRole('button', { name: 'Importer PDF' }).click();
    await page.locator('dialog.look-dialog').waitFor();
    await shot(page, 'import');
  }, 180_000);
});
