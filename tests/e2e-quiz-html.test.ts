// The quiz in the HTML file, as a student meets it: answered with the mouse
// and with the keyboard, one or several right answers, true or false, the
// step that shows the answer, leaving the slide, "Lær mer" on a quiz, long
// texts that are made smaller, paper, an English and an upright lecture.
// Runs the files in windows that are never shown, and sees that they ask no
// server for anything. Needs `npm run build` first. The content is neutral.
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron as electron, type ElectronApplication, type Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newProject, newScene, richText } from '../src/shared/format/factory';
import type { Project, Scene } from '../src/shared/format/schema';
import { answerStep } from '../src/shared/layout/quiz';
import { showStep } from '../src/shared/layout/steps';
import { htmlFile } from './fixtures/htmlFile';
import { OFFLINE } from './fixtures/offline';
import { testQuiz, testTrueFalse } from './fixtures/quiz';

const root = resolve(__dirname, '..');
/** The packaged program, when the tests are run against it (LYSARK_APP). */
const packaged = process.env.LYSARK_APP;
const built =
  existsSync(join(root, 'out/main/index.js')) && existsSync(join(root, 'out/player/player.js'));

const LONG = 'En lang tekst som går over flere linjer, med ord etter ord etter ord. '.repeat(3);

function slide(name: string, ...elements: Scene['elements']): Scene {
  const scene = newScene('content', name);
  scene.id = name;
  scene.elements.push(...elements);
  return scene;
}

/** One right, several right, true or false, one that cannot be answered, and one with long texts. */
function lecture(language: 'nb' | 'en' = 'nb', orientation?: 'portrait'): Project {
  const project = newProject('Quizforelesning');
  project.meta.language = language;
  if (orientation) project.orientation = orientation;
  const first = slide('en', testQuiz(3, [2]));
  first.timeline.push(answerStep(['quiz'], 't_svar'));
  const long = testQuiz(4, [3], { question: richText(LONG), explanation: richText(LONG) });
  for (const option of long.options) option.content = richText(LONG);
  const more = {
    title: 'Om A',
    blocks: [{ id: 'b1', kind: 'text' as const, content: richText('Mer om A') }],
  };
  project.scenes.push(
    first,
    slide('flere', testQuiz(4, [1, 3])),
    slide('sant', testTrueFalse(false, { more })),
    slide('uten', testQuiz(2, [], { more })),
    slide('lang', long),
  );
  return project;
}

describe.skipIf(!built)('the quiz in the HTML file, end to end', () => {
  let work: string;
  let app: ElectronApplication;
  let player: Page;
  const errors: string[] = [];
  const asked: string[] = [];

  const openFile = async (name: string, project: Project): Promise<Page> => {
    const file = join(work, `${name}.html`);
    writeFileSync(file, htmlFile(project));
    const opened = app.waitForEvent('window');
    await app.evaluate(async ({ BrowserWindow }, path) => {
      const window = new BrowserWindow({ show: false, width: 1200, height: 800 });
      await window.loadFile(path);
    }, file);
    const page = await opened;
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('request', (request) => {
      if (!/^(file|blob|data):/.test(request.url())) asked.push(request.url());
    });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.reload();
    await page.waitForSelector('.lp-stage .ls-scene');
    return page;
  };

  /** Goes to a slide by way of another, so that nothing is answered on it. */
  const goTo = async (number: number): Promise<void> => {
    await player.locator('.lp-viewport').focus();
    await player.keyboard.press('End');
    await player.keyboard.press('Home');
    for (let at = 1; at < number; at++) {
      await player.locator('.lp-seek').focus();
      await player.keyboard.press('ArrowRight');
    }
    await player.locator('.lp-viewport').focus();
    expect(await now()).toBe(number);
  };
  const now = (): Promise<number> =>
    player.locator('.lp-seek').evaluate((el) => Number(el.getAttribute('aria-valuenow')));
  const card = (id: string) => player.locator(`.lp-stage [data-choice="${id}"]`);
  const button = (name: string) =>
    player.locator('.lp-stage').getByRole('button', { name, exact: true });
  const said = (): Promise<string | null> =>
    player.locator('.lp-stage .ls-quiz-said').textContent();
  /** The answers that are shown to be right, and to be wrong. */
  const shown = (): Promise<{ right: string[]; wrong: string[] }> =>
    player.evaluate(() => {
      const of = (name: string): string[] =>
        Array.from(
          document.querySelectorAll<HTMLElement>(`.lp-stage .${name}`),
          (el) => el.dataset.choice!,
        );
      return { right: of('is-right'), wrong: of('is-wrong') };
    });
  const focused = (): Promise<string | undefined> =>
    player.evaluate(() => (document.activeElement as HTMLElement).innerText?.split('\n').join(' '));
  const heard = (): Promise<string | null> => player.locator('.lp-sr[aria-live]').textContent();

  beforeAll(async () => {
    work = mkdtempSync(join(tmpdir(), 'lysark-quiz-html-'));
    app = await electron.launch({
      ...(packaged
        ? { executablePath: packaged, args: [OFFLINE, `--user-data-dir=${join(work, 'userdata')}`] }
        : { args: [root, OFFLINE, `--user-data-dir=${join(work, 'userdata')}`] }),
      env: { ...process.env, LYSARK_HIDDEN: '1' },
    });
    await app.firstWindow();
    player = await openFile('quiz', lecture());
  }, 60_000);

  afterAll(async () => {
    await app
      ?.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach((w) => w.destroy()))
      .catch(() => undefined);
    await app?.close().catch(() => undefined);
    if (work) rmSync(work, { recursive: true, force: true });
  });

  it('answers with the mouse, and nothing on the slide moves', async () => {
    const places = (): Promise<string> =>
      player.evaluate(() =>
        JSON.stringify(
          Array.from(document.querySelectorAll('.lp-stage .ls-quiz *'), (el) => {
            const { x, y, width, height } = el.getBoundingClientRect();
            // What is said is as long as what it says; its room is kept by others.
            return el.classList.contains('ls-quiz-said') ? 0 : [x, y, width, height];
          }),
        ),
      );
    const before = await places();
    await card('o1').click();
    expect(await shown()).toEqual({ right: [], wrong: ['o1'] });
    expect(await card('o1').innerText()).toContain('Ikke riktig');
    expect(await said()).toBe('Ikke riktig. Prøv igjen.');
    expect(await heard()).toBe('A: Ikke riktig. Prøv igjen.');
    expect(await player.locator('.lp-stage .ls-quiz').innerText()).not.toContain('Forklaring A');
    await card('o2').click();
    expect(await shown()).toEqual({ right: ['o2'], wrong: ['o1'] });
    expect(await player.locator('.lp-stage .ls-quiz').innerText()).toContain('Forklaring A');
    expect(await heard()).toBe('Riktig! Forklaring A');
    expect(await places()).toBe(before);
    // Nothing more can be pressed but «Prøv på nytt», and no page was turned.
    await card('o3').click({ force: true });
    expect(await shown()).toEqual({ right: ['o2'], wrong: ['o1'] });
    expect(await now()).toBe(1);
    await button('Prøv på nytt').click();
    expect(await shown()).toEqual({ right: [], wrong: [] });
  });

  it('shows the answer once, also when «Vis svaret» is double clicked', async () => {
    await goTo(1);
    await card('o3').click();
    await button('Vis svaret').dblclick();
    expect(await shown()).toEqual({ right: ['o2'], wrong: ['o3'] });
    expect(await said()).toBe('Riktig svar: B');
    await button('Prøv på nytt').click();
  });

  it('answers with the keyboard: Enter and Space press, the arrows turn the pages', async () => {
    await goTo(1);
    await player.keyboard.press('Tab');
    // The first thing after the slide itself can be the arrow beside it.
    while (!(await focused())?.startsWith('A ')) await player.keyboard.press('Tab');
    await player.keyboard.press('Enter');
    expect(await shown()).toEqual({ right: [], wrong: ['o1'] });
    await player.keyboard.press('Tab');
    await player.keyboard.press('Tab');
    expect(await focused()).toContain('Svar 3');
    await player.keyboard.press('Space');
    expect(await shown()).toEqual({ right: [], wrong: ['o1', 'o3'] });
    await player.keyboard.press('Tab');
    expect(await focused()).toBe('Vis svaret');
    await player.keyboard.press('Enter');
    expect(await shown()).toEqual({ right: ['o2'], wrong: ['o1', 'o3'] });
    // The button that was pressed is gone; the focus is on what came instead.
    expect(await focused()).toBe('Prøv på nytt');
    await player.keyboard.press('Space');
    expect(await shown()).toEqual({ right: [], wrong: [] });
    expect(await focused()).toContain('Svar 1');
    expect(await now()).toBe(1);
    // The step, with the focus still on an answer.
    await player.keyboard.press('ArrowRight');
    expect(await now()).toBe(1);
    expect(await shown()).toEqual({ right: ['o2'], wrong: [] });
    await player.keyboard.press('ArrowRight');
    expect(await now()).toBe(2);
  });

  it('shows the answer at its step, and hides it when one goes back', async () => {
    await goTo(1);
    await player.keyboard.press('ArrowRight');
    expect(await shown()).toEqual({ right: ['o2'], wrong: [] });
    expect(await said()).toBe('Riktig svar: B');
    expect(await heard()).toBe('Riktig svar: B. Forklaring A');
    await player.keyboard.press('ArrowLeft');
    expect(await shown()).toEqual({ right: [], wrong: [] });
    // After the step the student can begin again, and answer.
    await player.keyboard.press('ArrowRight');
    await button('Prøv på nytt').click();
    expect(await shown()).toEqual({ right: [], wrong: [] });
    await card('o1').click();
    expect(await shown()).toEqual({ right: [], wrong: ['o1'] });
  });

  it('marks several answers and then says whether they are right', async () => {
    await goTo(2);
    expect(await player.locator('.lp-stage').innerText()).toContain('Velg alle som er riktige.');
    await button('Svar').click();
    expect(await said()).toBe('Velg minst ett svar først.');
    await card('o1').click();
    await card('o2').click();
    expect(await card('o2').getAttribute('aria-pressed')).toBe('true');
    await button('Svar').click();
    expect(await said()).toBe('Ikke helt riktig. Prøv igjen.');
    expect(await shown()).toEqual({ right: [], wrong: [] });
    await card('o2').click();
    await card('o3').click();
    expect(await card('o2').getAttribute('aria-pressed')).toBe('false');
    await button('Svar').click();
    expect(await said()).toBe('Riktig!');
    expect(await shown()).toEqual({ right: ['o1', 'o3'], wrong: [] });
  });

  it('forgets what was answered when the slide is left', async () => {
    await player.keyboard.press('ArrowRight');
    await player.keyboard.press('ArrowLeft');
    expect(await now()).toBe(2);
    expect(await shown()).toEqual({ right: [], wrong: [] });
    expect(await player.locator('.lp-stage .is-marked').count()).toBe(0);
    expect(await said()).toBe('');
    const stored = await player.evaluate(() => [localStorage.length, sessionStorage.length]);
    expect(stored).toEqual([0, 0]);
  });

  it('takes true or false, and never opens «Lær mer» by an answer', async () => {
    await goTo(3);
    const panel = player.locator('.lp-panel');
    const [yes, no] = [(await card('true').boundingBox())!, (await card('false').boundingBox())!];
    expect(yes.y).toBe(no.y);
    expect(no.x).toBeGreaterThan(yes.x + yes.width);
    await card('true').click();
    expect(await shown()).toEqual({ right: [], wrong: ['true'] });
    await card('false').click();
    expect(await said()).toBe('Riktig!');
    // Nor by one that has been answered.
    await card('true').click({ force: true });
    expect(await panel.isHidden()).toBe(true);
    await player.locator('.lp-stage .ls-quiz-question').click();
    expect(await panel.isHidden()).toBe(false);
    await player.keyboard.press('Escape');
    // Without a right answer it can be read, and not pressed.
    await goTo(4);
    expect(await player.locator('.lp-stage button.ls-quiz-choice').count()).toBe(0);
    await card('o1').click();
    expect(await panel.isHidden()).toBe(true);
    expect(await shown()).toEqual({ right: [], wrong: [] });
  });

  it('makes long texts smaller until all of it is in the box', async () => {
    await goTo(5);
    await card('o3').click();
    const { size, over } = await player.evaluate(() => {
      const quiz = document.querySelector<HTMLElement>('.lp-stage .ls-quiz')!;
      const box = quiz.getBoundingClientRect();
      const inner = Array.from(quiz.querySelectorAll('*'), (el) => el.getBoundingClientRect());
      return {
        size: parseFloat(quiz.style.fontSize),
        over: Math.max(...inner.map((r) => Math.max(r.bottom - box.bottom, r.right - box.right))),
      };
    });
    expect(size).toBeLessThan(32);
    expect(size).toBeGreaterThanOrEqual(32 * 0.6);
    expect(over).toBeLessThan(1);
  });

  it('is on paper as it is before it is answered, with the answers after the last slide', async () => {
    const size = await player
      .locator('.lp-stage .ls-quiz')
      .evaluate((el) => (el as HTMLElement).style.fontSize);
    const url = player.url();
    const bytes = await app.evaluate(async ({ BrowserWindow }, address) => {
      const window = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL() === address)!;
      const pdf = await window.webContents.printToPDF({
        preferCSSPageSize: true,
        printBackground: true,
      });
      return pdf.toString('base64');
    }, url);
    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const task = getDocument({ data: new Uint8Array(Buffer.from(bytes, 'base64')), verbosity: 0 });
    const pdf = await task.promise;
    const pages: string[] = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const content = await (await pdf.getPage(i)).getTextContent();
      pages.push(content.items.map((item) => ('str' in item ? item.str : '')).join(' '));
    }
    await task.destroy();
    // Five slides, and one page with the answers to the four quizzes that have one.
    expect(pages).toHaveLength(6);
    for (const page of pages.slice(0, 5)) {
      expect(page).not.toMatch(/Riktig|Ikke riktig|Forklaring|Vis svaret|Svar på quizene/);
    }
    expect(pages[0]).toContain('Svar 2');
    const answers = pages[5]!.replace(/\s+/g, ' ');
    expect(answers).toContain('Svar på quizene');
    expect(answers).toMatch(/Lysark 1 Spørsmål 1 B Svar 2 Forklaring A/);
    expect(answers).toMatch(/Lysark 2 Spørsmål 1 A Svar 1 C Svar 3 Forklaring A/);
    expect(answers).toMatch(/Lysark 3 Spørsmål 1 Usant Forklaring A/);
    expect(answers).not.toContain('Lysark 4');
    // The text is as large as on the screen, where it had to be made smaller too.
    const printed = await player
      .locator('.lp-print .ls-quiz')
      .last()
      .evaluate((el) => (el as HTMLElement).style.fontSize);
    expect(printed).toBe(size);
  });

  it('speaks English in an English lecture', async () => {
    const before = player;
    player = await openFile('english', lecture('en'));
    await card('o1').click();
    expect(await said()).toBe('Not correct. Try again.');
    await button('Show the answer').click();
    expect(await said()).toBe('Correct answer: B');
    await goTo(3);
    expect(await player.locator('.lp-stage').innerText()).toMatch(/True[\s\S]*False/);
    player = before;
  });

  it('is answered on an upright slide', async () => {
    const before = player;
    const project = lecture('nb', 'portrait');
    const quiz = project.scenes[0]!.elements[0]!;
    quiz.box = { x: 80, y: 400, w: 920, h: 800, rotation: 0 };
    // Comes in at a step of its own, with the answer at the next.
    project.scenes[0]!.timeline.unshift(showStep(project.scenes[0]!, ['quiz'], 't_inn'));
    player = await openFile('staende', project);
    expect(await card('o2').isVisible()).toBe(false);
    await player.keyboard.press('ArrowRight');
    await card('o2').click();
    expect(await said()).toBe('Riktig!');
    await player.keyboard.press('ArrowRight');
    expect(await said()).toBe('Riktig!');
    await player.keyboard.press('ArrowLeft');
    await player.keyboard.press('ArrowLeft');
    expect(await card('o2').isVisible()).toBe(false);
    player = before;
  });

  it('asks no server for anything, and carries nothing of the checking library', () => {
    expect(asked).toEqual([]);
    expect(errors).toEqual([]);
    const html = htmlFile(lecture());
    expect(html).not.toMatch(/ZodError|invalid_type|superRefine/);
  });
});
