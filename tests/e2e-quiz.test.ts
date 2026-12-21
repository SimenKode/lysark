// The quiz in the editor: put in from «Sett inn», written in its form (Enter
// goes on to the next answer), undo, the step that shows the answer, copies,
// double click on the slide, text that is made smaller to fit the same way in
// the editor and in the HTML file, and the recording window, where the arrow
// shows the answer. Needs `npm run build`. The window is never shown, the
// microphone is Chromium's fake one, and nothing touches the network. The
// content is neutral.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron as electron, type ElectronApplication, type Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newProject, newScene, richText } from '../src/shared/format/factory';
import type { Project, QuizElement, Scene } from '../src/shared/format/schema';
import { OFFLINE } from './fixtures/offline';

const root = resolve(__dirname, '..');
/** The packaged program, when the tests are run against it (LYSARK_APP). */
const packaged = process.env.LYSARK_APP;
const built =
  existsSync(join(root, 'out/main/index.js')) && existsSync(join(root, 'out/player/player.js'));

describe.skipIf(!built)('the quiz in the editor, end to end', () => {
  let work: string;
  let projectDir: string;
  let app: ElectronApplication;
  let page: Page;

  const save = async (): Promise<Scene> => {
    await page
      .locator('.topbar-actions')
      .getByRole('button', { name: /^Lagre/ })
      .click();
    await expect.poll(() => page.locator('.topbar-actions').textContent()).toContain('Lagret');
    const project = JSON.parse(readFileSync(join(projectDir, 'prosjekt.json'), 'utf8')) as Project;
    return project.scenes[0]!;
  };
  const quizIn = (scene: Scene): QuizElement =>
    scene.elements.find((el): el is QuizElement => el.type === 'quiz')!;
  const stage = () => page.locator('.stage-inner');
  const form = () => page.locator('.inspector');
  const field = (name: string) => form().getByRole('textbox', { name, exact: true });
  const focused = (): Promise<string | null | undefined> =>
    page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
  const tab = (name: RegExp) => page.getByRole('tab', { name });

  beforeAll(async () => {
    work = mkdtempSync(join(tmpdir(), 'lysark-quiz-'));
    projectDir = join(work, 'prosjekt');
    mkdirSync(join(projectDir, 'media'), { recursive: true });
    const project = newProject('Testforelesning');
    for (const name of ['A', 'B']) {
      const scene = newScene('content', `Lysark ${name}`);
      scene.elements.push({
        id: `e_tittel_${name}`,
        type: 'text',
        role: 'title',
        content: richText(`Overskrift ${name}`),
        align: 'left',
        valign: 'top',
        box: { x: 120, y: 96, w: 1600, h: 110, rotation: 0 },
      });
      project.scenes.push(scene);
    }
    writeFileSync(join(projectDir, 'prosjekt.json'), JSON.stringify(project, null, 2), 'utf8');
    const args = [
      OFFLINE,
      `--user-data-dir=${join(work, 'userdata')}`,
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      projectDir,
    ];
    app = await electron.launch({
      ...(packaged ? { executablePath: packaged, args } : { args: [root, ...args] }),
      env: { ...process.env, LYSARK_HIDDEN: '1' },
    });
    page = await app.firstWindow();
    await page.waitForSelector('.app');
    await page.waitForSelector('.stage-inner .ls-el-text');
  }, 60_000);

  afterAll(async () => {
    await app
      ?.evaluate(({ dialog }) => {
        dialog.showMessageBoxSync = () => 1; // "Ikke lagre"
      })
      .catch(() => undefined);
    await app
      ?.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach((w) => w.destroy()))
      .catch(() => undefined);
    await app?.close().catch(() => undefined);
    if (work) rmSync(work, { recursive: true, force: true });
  });

  it('puts a quiz in, empty, with its form open and the step that shows its answer, as one change', async () => {
    const insert = page.locator('.insertbar').getByRole('button', { name: 'Quiz' });
    await insert.click();
    await stage().locator('.ls-el-quiz').waitFor();
    expect(await form().locator('h3').first().textContent()).toBe('Quiz');
    expect(await form().locator('.warning').first().textContent()).toBe(
      'Quizen mangler spørsmålet, minst to svar med tekst og hvilket svar som er riktig. ' +
        'Studentene kan ikke svare før det er på plass.',
    );
    await expect.poll(focused).toBe('Spørsmål');
    // On the slide: where the question and two answers will be, and what is missing.
    expect(await stage().locator('.ls-quiz-choice').count()).toBe(2);
    expect(await stage().locator('.ls-quiz-said').textContent()).toBe(
      'Mangler: spørsmål, minst to svar og riktig svar',
    );
    expect(await tab(/^Steg/).textContent()).toBe('Steg (1)');
    expect(await form().textContent()).toContain('Svaret vises i steg 1');
    // One undo takes away both.
    await page.getByRole('button', { name: 'Angre' }).click();
    await expect.poll(() => stage().locator('.ls-el-quiz').count()).toBe(0);
    expect(await tab(/^Steg/).textContent()).toBe('Steg');
    await page.getByRole('button', { name: 'Gjør om' }).click();
    await stage().locator('.ls-el-quiz').waitFor();
    expect(await tab(/^Steg/).textContent()).toBe('Steg (1)');
  });

  it('is written quickly: Enter goes on to the next answer, and makes one after the last', async () => {
    await stage().locator('.ls-el-quiz').click();
    await field('Spørsmål').click();
    await page.keyboard.type('Spørsmål 1');
    await field('Svar A').click();
    await page.keyboard.type('Svar 1');
    await page.keyboard.press('Enter');
    await expect.poll(focused).toBe('Svar B');
    await page.keyboard.type('Svar 2');
    await page.keyboard.press('Enter');
    await expect.poll(focused).toBe('Svar C');
    // Written with subscript from the toolbar the answers share.
    await page.keyboard.type('CO');
    await form().locator('.quiz-answers').getByRole('button', { name: 'Senket skrift' }).click();
    await page.keyboard.type('2');
    // An empty answer is not shown to the students; Enter in it makes no more.
    await page.keyboard.press('Enter');
    await expect.poll(focused).toBe('Svar D');
    await page.keyboard.press('Enter');
    expect(
      await form()
        .getByRole('textbox', { name: /^Svar [A-Z]$/ })
        .count(),
    ).toBe(4);
    await form().getByRole('button', { name: 'Fjern svar D' }).click();
    await form().getByRole('checkbox', { name: 'Svar B er riktig' }).check();
    expect(await form().textContent()).toContain('Ett svar er riktig: Studenten trykker på det.');
    await form().getByRole('checkbox', { name: 'Svar C er riktig' }).check();
    expect(await form().textContent()).toContain(
      'Flere svar er riktige: Studenten velger alle og trykker «Svar».',
    );
    expect(await stage().locator('.ls-quiz-rule').textContent()).toBe('Velg alle som er riktige.');
    await form().getByRole('checkbox', { name: 'Svar C er riktig' }).uncheck();
    await field('Forklaring').click();
    await page.keyboard.type('Forklaring A');
    expect(await form().locator('.warning').count()).toBe(0);
    expect(await stage().locator('.ls-quiz-said').textContent()).toBe('');
    // Nothing on the slide says which is right while it is edited.
    expect(await stage().locator('.is-right, .is-wrong').count()).toBe(0);
    const quiz = quizIn(await save());
    expect(quiz.question).toEqual(richText('Spørsmål 1'));
    expect(quiz.options.map((option) => option.correct)).toEqual([false, true, false]);
    expect(quiz.options[2]!.content.paragraphs[0]!.runs).toEqual([
      { text: 'CO' },
      { text: '2', script: 'sub' },
    ]);
    expect(quiz.explanation).toEqual(richText('Forklaring A'));
  });

  it('takes true or false, and keeps the answers for coming back', async () => {
    await form().getByRole('button', { name: 'Sant eller usant' }).click();
    expect(await stage().locator('.ls-quiz-choice').allTextContents()).toEqual(['Sant', 'Usant']);
    expect(await form().locator('.warning').first().textContent()).toContain(
      'om det er sant eller usant',
    );
    await form().getByRole('button', { name: 'Usant', exact: true }).click();
    let quiz = quizIn(await save());
    expect(quiz).toMatchObject({ form: 'trueFalse', answer: false });
    expect(quiz.options).toHaveLength(3);
    await form().getByRole('button', { name: 'Flervalg' }).click();
    expect(await stage().locator('.ls-quiz-choice')).toBeTruthy();
    expect(await stage().locator('.ls-quiz-text').allTextContents()).toEqual([
      'Svar 1',
      'Svar 2',
      'CO2',
    ]);
    quiz = quizIn(await save());
    expect(quiz.form).toBe('choice');
  });

  it('goes to the field of what is double clicked on the slide', async () => {
    await stage().locator('[data-choice]').nth(1).dblclick();
    await expect.poll(focused).toBe('Svar B');
    await stage().locator('.ls-quiz-question').dblclick();
    await expect.poll(focused).toBe('Spørsmål');
    // The steps are open: the double click opens the form.
    await tab(/^Steg/).click();
    await stage().locator('[data-choice]').nth(2).dblclick();
    await expect.poll(focused).toBe('Svar C');
  });

  it('shows the step that shows the answer, and the answer on the slide while the steps are open', async () => {
    await tab(/^Steg/).click();
    const step = page.locator('.step-list .step-item:not(.step-start)');
    expect(await step.locator('strong, h4, .step-name').first().textContent()).toContain(
      'Steg 1: viser svaret',
    );
    expect(await stage().locator('.ls-quiz-choice.is-right').count()).toBe(1);
    expect(await page.locator('.scene-thumb .is-right').count()).toBe(0);
    expect(await step.getByText('Legg det som er valgt i dette steget').count()).toBe(1);
    // Only a quiz can be put in it.
    await stage().locator('[data-el="e_tittel_A"]').click();
    expect(await step.getByText('Legg det som er valgt i dette steget').count()).toBe(0);
    await page.getByRole('tab', { name: 'Element' }).click();
    expect(await stage().locator('.ls-quiz-choice.is-right').count()).toBe(0);
    // Without the step the form says so, and puts it back.
    await stage().locator('.ls-el-quiz').click();
    await tab(/^Steg/).click();
    await step.getByRole('button', { name: 'Ta ut' }).click();
    expect(await tab(/^Steg/).textContent()).toBe('Steg');
    await page.getByRole('tab', { name: 'Element' }).click();
    expect(await form().textContent()).toContain('Svaret vises ikke i videoen.');
    await form().getByRole('button', { name: 'Legg til steget som viser svaret' }).click();
    expect(await form().textContent()).toContain('Svaret vises i steg 1');
    expect((await save()).timeline.map((one) => one.kind)).toEqual(['answer']);
  });

  it('gives a copy its own step, and takes the step away with the quiz', async () => {
    await form().getByRole('button', { name: 'Lag kopi' }).click();
    let scene = await save();
    const copies = scene.elements.filter((el) => el.type === 'quiz');
    expect(copies).toHaveLength(2);
    expect(scene.timeline.map((step) => [step.kind, step.actions[0]!.target])).toEqual([
      ['answer', copies[0]!.id],
      ['answer', copies[1]!.id],
    ]);
    // The copy is chosen; it goes, and its step with it.
    await form().getByRole('button', { name: 'Slett', exact: true }).click();
    scene = await save();
    expect(scene.elements.filter((el) => el.type === 'quiz')).toHaveLength(1);
    expect(scene.timeline).toHaveLength(1);
  });

  it('makes the text smaller to fit, and fits it alike on the slide, in the list and in the HTML file', async () => {
    await stage().locator('.ls-el-quiz').click();
    const size = form().getByRole('textbox', { name: 'Skriftstørrelse' });
    await size.fill('54');
    await size.press('Enter');
    await expect
      .poll(() => form().locator('.hint').allTextContents())
      .toContain(
        'Teksten er gjort mindre for å få plass. Dra quizen større på lysarket for å få større tekst.',
      );
    const drawnSize = (where: string): Promise<number> =>
      page
        .locator(`${where} .ls-quiz`)
        .first()
        .evaluate((el) => parseFloat((el as HTMLElement).style.fontSize));
    const onStage = await drawnSize('.stage-inner');
    expect(onStage).toBeLessThan(54);
    expect(onStage).toBeGreaterThanOrEqual(54 * 0.6);
    expect(await drawnSize('.scene-thumb')).toBe(onStage);
    // While the box is dragged larger, the text follows it.
    const corner = (await stage().locator('[data-handle="1,1"]').boundingBox())!;
    await page.mouse.move(corner.x + corner.width / 2, corner.y + corner.height / 2);
    await page.mouse.down();
    await page.mouse.move(corner.x + 40, corner.y + 160, { steps: 4 });
    await expect.poll(() => drawnSize('.stage-inner')).toBeGreaterThan(onStage);
    await page.mouse.up();
    const after = await drawnSize('.stage-inner');
    expect(after).toBeGreaterThan(onStage);
    await expect.poll(() => drawnSize('.scene-thumb')).toBe(after);
    const opened = app.waitForEvent('window');
    await page.getByRole('button', { name: 'Forhåndsvis' }).click();
    const player = await opened;
    await player.waitForSelector('.lp-stage .ls-quiz');
    await expect
      .poll(() =>
        player
          .locator('.lp-stage .ls-quiz')
          .evaluate((el) => parseFloat((el as HTMLElement).style.fontSize)),
      )
      .toBe(after);
    await player.close();
    // Larger than it can be made small enough for: the form says so.
    await size.fill('120');
    await size.press('Enter');
    await expect
      .poll(() => form().locator('.warning').allTextContents())
      .toContain(
        'Teksten får ikke plass, selv om den er gjort mindre. Dra quizen større på lysarket, eller skriv kortere.',
      );
    await size.fill('32');
    await size.press('Enter');
    await expect.poll(() => form().locator('.warning').count()).toBe(0);
  });

  it('shows the answer in the recording window when the lecturer goes on, and has no buttons there', async () => {
    await page.getByRole('tab', { name: /^Lyd/ }).click();
    await page.getByRole('button', { name: 'Les inn', exact: true }).click();
    const recorder = page.locator('.recorder');
    await recorder.waitFor();
    const inside = recorder.locator('.recorder-stage-inner');
    await inside.locator('.ls-quiz').waitFor();
    expect(await inside.locator('.ls-quiz-button:not(.is-off)').count()).toBe(0);
    expect(await inside.locator('button.ls-quiz-choice').count()).toBe(0);
    await recorder.getByRole('button', { name: 'Start opptak' }).click();
    await recorder.locator('.recorder-clock.is-on').waitFor({ timeout: 10_000 });
    await recorder.locator('.recorder-stage-inner.is-live').waitFor();
    await page.waitForTimeout(600);
    expect(await inside.locator('.ls-quiz-choice.is-right').count()).toBe(0);
    await page.keyboard.press('ArrowRight');
    await expect
      .poll(() => inside.locator('.ls-quiz-choice.is-right').count(), { timeout: 10_000 })
      .toBe(1);
    expect(await inside.locator('.ls-quiz-said').textContent()).toBe('Riktig svar: B');
    await page.waitForTimeout(600);
    await recorder.getByRole('button', { name: 'Ferdig' }).click();
    await recorder.waitFor({ state: 'detached' });
    await expect
      .poll(() => page.locator('.notice').textContent(), { timeout: 60_000 })
      .toContain('Opptaket er lagt på');
    const scene = await save();
    expect(scene.timeline[0]!.kind).toBe('answer');
    expect(scene.timeline[0]!.at).toBeGreaterThan(0.3);
  });
});
