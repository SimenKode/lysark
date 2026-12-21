// @vitest-environment happy-dom
// The quiz: what the form can hold and what is missing from it, how it is
// drawn in every style without telling the answer, the step that shows the
// answer, what a student can do with it, and the page with the answers on
// paper. How it is measured and used is in e2e-quiz.test.ts and
// e2e-quiz-html.test.ts. The content is neutral ("A", "Svar 1").
import { describe, expect, it } from 'vitest';
import { usedFonts } from '../src/exporter/html';
import {
  clearQuizzes,
  endAnew,
  keepFocus,
  pressButton,
  pressChoice,
  quizPress,
  renderAnswers,
} from '../src/player/quiz';
import { PLAYER_STRINGS } from '../src/player/strings';
import {
  addAnswerStep,
  addCopies,
  addKindStep,
  addStep,
  addToStep,
  cloneElements,
  cloneScene,
  deleteElements,
  describeElement,
  fitsInStep,
  newQuizElement,
  removeFromSteps,
  stepPerElement,
} from '../src/renderer/src/ops';
import { newProject, newScene, richText } from '../src/shared/format/factory';
import {
  DrawnElement,
  FORMAT_VERSION,
  SURFACES,
  THEME_STYLES,
  parseProject,
  type Project,
  type ProjectTheme,
  type QuizElement,
  type RichText,
  type Scene,
  type ShapeElement,
  type Surface,
} from '../src/shared/format/schema';
import { fetchFigure } from '../src/shared/layout/fetch';
import { stepPerPart } from '../src/shared/layout/groups';
import {
  answerStepOf,
  canAnswer,
  choicesOf,
  hasSeveralRight,
  isBlank,
  missingParts,
} from '../src/shared/layout/quiz';
import { followRepeats } from '../src/shared/layout/repeats';
import { setStepSpeed, showStep, stepSpeed } from '../src/shared/layout/steps';
import { isAnimatingAt, sceneMovesAt, stepsShownBefore } from '../src/shared/render/clock';
import { NOTHING_GIVEN, liveQuiz, quizFit, type LiveQuiz } from '../src/shared/render/quiz';
import { SCENE_STRINGS, renderScene, type RenderContext } from '../src/shared/render/scene';
import {
  applySceneMoves,
  pruneTimeline,
  sceneMoves,
  stepDuration,
} from '../src/shared/render/timeline';
import { contrast } from '../src/shared/theme/own';
import { getTheme } from '../src/shared/theme/theme';
import { testQuiz as quiz, testTrueFalse as trueFalse } from './fixtures/quiz';

function slide(...elements: Scene['elements']): Scene {
  const scene = newScene('content', 'A');
  scene.elements.push(...elements);
  return scene;
}
function lecture(theme: ProjectTheme | 'lys', ...scenes: Scene[]): Project {
  const project = newProject('A', structuredClone(theme) as ProjectTheme);
  project.scenes.push(...scenes);
  return project;
}
const context = (project: Project, more: Partial<RenderContext> = {}): RenderContext => ({
  doc: document,
  project,
  theme: getTheme(project),
  mode: 'play',
  assetUrl: () => undefined,
  logo: {},
  strings: SCENE_STRINGS.nb,
  ...more,
});
/** The quiz on a slide, as it is drawn and put on the page. */
function draw(
  element: QuizElement,
  more: Partial<RenderContext> = {},
  scene = slide(element),
): { scene: Scene; root: HTMLElement; quiz: HTMLElement } {
  const root = renderScene(context(lecture('lys', scene), more), scene);
  document.body.replaceChildren(root);
  return { scene, root, quiz: root.querySelector<HTMLElement>('.ls-quiz')! };
}
const card = (root: Element, id: string): HTMLElement =>
  root.querySelector<HTMLElement>(`[data-choice="${id}"]`)!;
const button = (root: Element, name: string): HTMLElement =>
  root.querySelector<HTMLElement>(`[data-quiz="${name}"]`)!;
/** The buttons that are seen. */
const buttons = (root: Element): string[] =>
  Array.from(root.querySelectorAll('.ls-quiz-button:not(.is-off)'), (el) => el.textContent!);
const said = (root: Element): string => root.querySelector('.ls-quiz-said')!.textContent!;
const whySeen = (root: Element): boolean =>
  !root.querySelector('.ls-quiz-why')!.classList.contains('is-off');

describe('the quiz in the format', () => {
  it('is in the format from 24, and an older file is taken in as it is', () => {
    expect(FORMAT_VERSION).toBe(25);
    const scene = slide(quiz(3, [2]), trueFalse(false));
    scene.elements[1]!.id = 'quiz2';
    addAnswerStep(scene, 'quiz');
    const project = lecture('lys', scene);
    expect(parseProject(structuredClone(project))).toEqual(project);
    const old = { ...lecture('lys', slide()), version: 23 };
    expect(parseProject(structuredClone(old))).toEqual({ ...old, version: FORMAT_VERSION });
  });

  it('is never part of a figure in a «Lær mer» box', () => {
    expect(DrawnElement.safeParse(quiz(2, [1])).success).toBe(false);
    const part = (id: string): ShapeElement => ({
      id,
      type: 'shape',
      geometry: 'rect',
      group: 'g',
      box: { x: 0, y: 0, w: 100, h: 100, rotation: 0 },
    });
    const scene = slide(part('a'), part('b'), quiz(2, [1], { group: 'g' }));
    const fetched = fetchFigure(
      scene,
      { kind: 'group', ids: ['a', 'b', 'quiz'] } as never,
      () => 'n',
    );
    expect(fetched?.left).toBe(1);
    expect(fetched?.elements.map((el) => el.type)).toEqual(['shape', 'shape']);
  });

  it('brings along the typefaces of bold and italic text', () => {
    const run = (more: object): RichText => ({
      paragraphs: [{ level: 0, list: 'none', runs: [{ text: 'A', ...more }] }],
    });
    const faces = (more: Partial<QuizElement>): string[] =>
      usedFonts(lecture('lys', slide(quiz(2, [1], more))));
    expect(faces({})).toEqual(['sans-regular', 'sans-bold']);
    expect(faces({ question: run({ italic: true }) })).toContain('sans-bolditalic');
    expect(faces({ explanation: run({ italic: true }) })).toContain('sans-italic');
    const option = { id: 'o', content: run({ italic: true, bold: true }), correct: false };
    expect(faces({ options: [option] })).toContain('sans-bolditalic');
  });
});

describe('what a quiz asks', () => {
  it('shows only the answers with text, with letters in order', () => {
    const one = quiz(4, [2, 4]);
    one.options[0]!.content = richText('  ');
    expect(choicesOf(one).map(({ letter, id, correct }) => [letter, id, correct])).toEqual([
      ['A', 'o2', true],
      ['B', 'o3', false],
      ['C', 'o4', true],
    ]);
    expect(choicesOf(one, true).map(({ letter }) => letter)).toEqual(['A', 'B', 'C', 'D']);
  });

  it('is answered with one press when one answer is right, and with several marks otherwise', () => {
    expect(hasSeveralRight(quiz(3, [2]))).toBe(false);
    expect(hasSeveralRight(quiz(3, [1, 2]))).toBe(true);
    // An answer without text is not one of them.
    const one = quiz(3, [1, 2]);
    one.options[0]!.content = richText();
    expect(hasSeveralRight(one)).toBe(false);
    expect(hasSeveralRight(trueFalse(true))).toBe(false);
  });

  it('says what is missing', () => {
    const empty = quiz(2, [], { question: richText() });
    empty.options.forEach((option) => (option.content = richText()));
    expect(missingParts(empty)).toEqual(['question', 'answers', 'right']);
    expect(isBlank(empty)).toBe(true);
    expect(missingParts(quiz(1, [1]))).toEqual(['answers']);
    expect(missingParts(quiz(2, []))).toEqual(['right']);
    expect(missingParts(quiz(2, [1]))).toEqual([]);
    // A tick on an answer without text is not a right answer.
    const ticked = quiz(3, [3]);
    ticked.options[2]!.content = richText();
    expect(missingParts(ticked)).toEqual(['right']);
    expect(missingParts(trueFalse())).toEqual(['right']);
    expect(missingParts(trueFalse(false))).toEqual([]);
    // Without a question it can be answered all the same: the question can stand in a text of its own.
    const bare = quiz(2, [1], { question: richText() });
    expect(missingParts(bare)).toEqual(['question']);
    expect(canAnswer(bare)).toBe(true);
    expect(isBlank(bare)).toBe(false);
    expect(isBlank(quiz(0, [], { form: 'trueFalse', question: richText() }))).toBe(true);
  });

  it('is called by its question', () => {
    expect(describeElement(quiz(2, [1]))).toBe('Quiz: Spørsmål 1');
    expect(describeElement(quiz(2, [1], { question: richText() }))).toBe('Quiz');
  });
});

describe('a quiz as it is drawn', () => {
  const STYLES: ProjectTheme[] = [
    ...THEME_STYLES.filter((style) => style !== 'egen').map((style) => ({ style })),
    { style: 'egen', own: { ground: 'light', main: '#ffff00', accent: '#00ffff', type: 'sans' } },
    { style: 'egen', own: { ground: 'dark', main: '#000000', accent: '#ffd83d', type: 'serif' } },
  ];

  it('can be read on every surface in every style', () => {
    for (const style of STYLES) {
      for (const surface of SURFACES) {
        const scene = slide(quiz(3, [1, 3]));
        scene.background = surface;
        const project = lecture(style, scene);
        const { colors } = getTheme(project);
        const root = renderScene(context(project), scene).querySelector<HTMLElement>('.ls-quiz')!;
        const color = (name: string): string => root.style.getPropertyValue(`--lq-${name}`);
        const ground = colors.area[surface as Surface];
        const told = `${style.style} on ${surface}`;
        expect(contrast(color('ink'), ground), told).toBeGreaterThanOrEqual(4.5);
        expect(contrast(color('rule'), ground), told).toBeGreaterThanOrEqual(3);
        for (const on of ['card', 'soft', 'right', 'wrong']) {
          expect(contrast(color('text'), color(on)), `${told}: ${on}`).toBeGreaterThanOrEqual(4.5);
        }
        expect(contrast(color('on-text'), color('on')), told).toBeGreaterThanOrEqual(4.5);
        expect(contrast(color('button-text'), color('button')), told).toBeGreaterThanOrEqual(4.5);
        expect(contrast(color('edge'), color('card')), told).toBeGreaterThanOrEqual(3);
        for (const on of ['card', 'right', 'wrong']) {
          expect(contrast(color('strong'), color(on)), `${told}: ${on}`).toBeGreaterThanOrEqual(3);
        }
      }
    }
  });

  it('is the same on the page whichever answer is right, until it is answered', () => {
    const page = (element: QuizElement): string => draw(element).quiz.outerHTML;
    expect(page(quiz(3, [1]))).toBe(page(quiz(3, [3])));
    expect(page(quiz(4, [1, 2]))).toBe(page(quiz(4, [2, 3, 4])));
    expect(page(trueFalse(true))).toBe(page(trueFalse(false)));
    // Something else is asked of the student when several are right.
    expect(page(quiz(3, [1]))).not.toBe(page(quiz(3, [1, 2])));
  });

  it('has real buttons with names in the player, and none that can be pressed elsewhere', () => {
    const { quiz: root } = draw(quiz(3, [2]));
    expect(root.querySelectorAll('button.ls-quiz-choice')).toHaveLength(3);
    const group = root.querySelector('[role="group"]')!;
    expect(group.getAttribute('aria-label')).toBe('Spørsmål 1');
    expect(buttons(root)).toEqual([]);
    expect(whySeen(root)).toBe(false);
    for (const hints of [true, false]) {
      const { quiz: edited } = draw(quiz(3, [2, 3]), { mode: 'edit', hints });
      expect(edited.querySelector('button')).toBeNull();
      // Where it is edited the button the students get is drawn; in the video there is none.
      expect(buttons(edited)).toEqual(hints ? ['Svar'] : []);
    }
  });

  it('says what several right answers ask of the student', () => {
    const rule = (element: QuizElement): string | undefined =>
      draw(element).quiz.querySelector('.ls-quiz-rule')?.textContent ?? undefined;
    expect(rule(quiz(3, [2, 3]))).toBe('Velg alle som er riktige.');
    expect(rule(quiz(3, [2]))).toBeUndefined();
    const english = draw(quiz(3, [2, 3]), { strings: SCENE_STRINGS.en }).quiz;
    expect(english.textContent).toContain('Choose all that are correct.');
    expect(buttons(english)).toEqual(['Check']);
  });

  it('can be read and not answered while the right answer is missing, and draws nothing when empty', () => {
    const { quiz: root } = draw(quiz(3, []));
    expect(root.querySelectorAll('.ls-quiz-choice')).toHaveLength(3);
    expect(root.querySelector('button')).toBeNull();
    expect(liveQuiz(root)).toBeUndefined();
    expect(quizPress(card(root, 'o1'))?.counts).toBe(false);
    const empty = quiz(0, [], { question: richText() });
    expect(draw(empty).quiz.childElementCount).toBe(0);
    // Where it is edited it says what is missing from it, and where things will be.
    const edited = draw(newQuizElement(slide(), getTheme(lecture('lys'))) as QuizElement, {
      mode: 'edit',
      hints: true,
    }).quiz;
    expect(said(edited)).toBe('Mangler: spørsmål, minst to svar og riktig svar');
    expect(edited.querySelectorAll('.ls-quiz-choice')).toHaveLength(2);
  });

  it('draws a link in an answer without making it one that is followed', () => {
    const link: RichText = {
      paragraphs: [{ level: 0, list: 'none', runs: [{ text: 'A', link: 'https://example.org' }] }],
    };
    const one = quiz(2, [1], { question: link });
    one.options[0]!.content = link;
    const { quiz: root } = draw(one);
    expect(root.querySelectorAll('a')).toHaveLength(1);
    expect(card(root, 'o1').querySelector('a')).toBeNull();
  });

  it('keeps its own size where nothing can be measured', () => {
    expect(quizFit(context(lecture('lys')), quiz(3, [1]))).toEqual({ scale: 1, fits: true });
    expect(draw(quiz(3, [1])).quiz.style.fontSize).toBe('32px');
    expect(draw(quiz(3, [1], { fontSize: 40 })).quiz.style.fontSize).toBe('40px');
  });
});

describe('the step that shows the answer', () => {
  const answered = (scene: Scene, steps: number, elapsed = Infinity): number =>
    sceneMoves(scene, steps, elapsed).elements.get('quiz')?.answered ?? 0;

  it('shows it over a short time, by hand and by the clock alike', () => {
    const scene = slide(quiz(3, [2]));
    addAnswerStep(scene, 'quiz');
    const step = scene.timeline[0]!;
    expect(step).toEqual({
      id: step.id,
      kind: 'answer',
      actions: [{ target: 'quiz', effect: 'fade', duration: 0.4 }],
    });
    expect(stepDuration(step)).toBe(0.4);
    expect(answered(scene, 0)).toBe(0);
    expect(answered(scene, 1, 0)).toBe(0);
    expect(answered(scene, 1, 0.2)).toBeGreaterThan(0.5);
    expect(answered(scene, 1, 0.2)).toBeLessThan(1);
    expect(answered(scene, 1)).toBe(1);
    step.at = 2;
    const at = (time: number): number =>
      sceneMovesAt(scene, time).elements.get('quiz')?.answered ?? 0;
    expect(at(1.9)).toBe(0);
    expect(at(2.2)).toBeCloseTo(answered(scene, 1, 0.2), 3);
    expect(at(3)).toBe(1);
    expect(isAnimatingAt(scene, 2.2)).toBe(true);
    expect(isAnimatingAt(scene, 1)).toBe(false);
    setStepSpeed(step, 'slow');
    expect(stepDuration(step)).toBeGreaterThan(0.4);
    expect(stepSpeed(step)).toBe('slow');
  });

  it('is drawn as far as it has come, and taken away again', () => {
    const { scene, root, quiz: drawn } = draw(quiz(3, [2]), { mode: 'edit' });
    addAnswerStep(scene, 'quiz');
    const before = drawn.outerHTML;
    applySceneMoves(root, sceneMoves(scene, 1, 0.1));
    expect(card(drawn, 'o2').classList.contains('is-right')).toBe(true);
    expect(Number(card(drawn, 'o2').style.getPropertyValue('--lq-p'))).toBeGreaterThan(0);
    expect(whySeen(drawn)).toBe(true);
    applySceneMoves(root, sceneMoves(scene, 1, Infinity));
    expect(card(drawn, 'o2').style.getPropertyValue('--lq-p')).toBe('');
    expect(said(drawn)).toBe('Riktig svar: B');
    expect(drawn.querySelectorAll('.is-wrong')).toHaveLength(0);
    applySceneMoves(root, sceneMoves(scene, 0, Infinity));
    expect(drawn.outerHTML.replaceAll(' style=""', '')).toBe(before);
  });

  it('names all the right answers', () => {
    const line = (element: QuizElement, strings = SCENE_STRINGS.nb): string => {
      const { scene, root, quiz: drawn } = draw(element, { strings });
      addAnswerStep(scene, 'quiz');
      applySceneMoves(root, sceneMoves(scene, 1, Infinity));
      return said(drawn);
    };
    expect(line(quiz(4, [1, 2, 4]))).toBe('Riktige svar: A, B og D');
    expect(line(trueFalse(false))).toBe('Riktig svar: Usant');
    expect(line(trueFalse(true), SCENE_STRINGS.en)).toBe('Correct answer: True');
    // Without a right answer there is only the explanation to show.
    const { scene, root, quiz: drawn } = draw(quiz(3, []));
    addAnswerStep(scene, 'quiz');
    applySceneMoves(root, sceneMoves(scene, 1, Infinity));
    expect(whySeen(drawn)).toBe(true);
    expect(drawn.querySelectorAll('.is-right')).toHaveLength(0);
  });

  it('is there from the start on a slide that is shown once more after it', () => {
    const scene = slide(quiz(3, [2]));
    addAnswerStep(scene, 'quiz');
    const step = scene.timeline[0]!;
    const again = (shown: string[]): Scene => {
      const repeat: Scene = {
        ...structuredClone(scene),
        id: 'again',
        repeat: { of: scene.id, shown },
        // As a recording makes it: the kind comes from the slide it follows.
        timeline: [{ id: step.id, actions: step.actions }],
      };
      return followRepeats(lecture('lys', scene, repeat)).scenes[1]!;
    };
    const after = again([step.id]);
    expect(after.timeline[0]!.kind).toBe('answer');
    expect(stepsShownBefore(after)).toBe(1);
    expect(sceneMovesAt(after, 0).elements.get('quiz')?.answered).toBe(1);
    expect(sceneMovesAt(again([]), 0).elements.get('quiz')?.answered ?? 0).toBe(0);
  });

  it('goes when the quiz goes, and follows a copy of the slide', () => {
    const scene = slide(quiz(3, [2]));
    addAnswerStep(scene, 'quiz');
    const copy = cloneScene(scene);
    expect(copy.timeline).toHaveLength(1);
    expect(copy.timeline[0]!.kind).toBe('answer');
    expect(copy.timeline[0]!.actions[0]!.target).toBe(copy.elements[0]!.id);
    deleteElements(scene, ['quiz']);
    expect(scene.timeline).toEqual([]);
    copy.elements = [];
    pruneTimeline(copy);
    expect(copy.timeline).toEqual([]);
  });

  it('is made anew for a copy of the quiz, and for nothing else', () => {
    const scene = slide(quiz(3, [2]));
    addAnswerStep(scene, 'quiz');
    const [twin] = cloneElements([scene.elements[0]!], 24);
    addCopies(scene, [twin!]);
    expect(scene.timeline).toHaveLength(2);
    expect(answerStepOf(scene, twin!.id)).toBe(1);
    const shape: ShapeElement = {
      id: 'boks',
      type: 'shape',
      geometry: 'rect',
      box: { x: 0, y: 0, w: 100, h: 100, rotation: 0 },
    };
    addCopies(scene, [shape]);
    expect(scene.timeline).toHaveLength(2);
  });

  it('never comes before the quiz itself, and holds nothing but quizzes', () => {
    const shape: ShapeElement = {
      id: 'boks',
      type: 'shape',
      geometry: 'rect',
      box: { x: 120, y: 900, w: 300, h: 100, rotation: 0 },
    };
    const kinds = (scene: Scene): string[] =>
      scene.timeline.map((step) => `${step.kind ?? 'show'} ${step.actions.map((a) => a.target)}`);
    const scene = slide(quiz(3, [2]), shape);
    addAnswerStep(scene, 'quiz');
    // The quiz gets a step to come in at: the answer stands after it.
    addStep(scene, ['quiz']);
    expect(kinds(scene)).toEqual(['show quiz', 'answer quiz']);
    addStep(scene, ['boks']);
    addToStep(scene, scene.timeline[2]!.id, ['quiz']);
    expect(kinds(scene)).toEqual(['show boks,quiz', 'answer quiz']);
    const answer = scene.timeline[1]!;
    expect(fitsInStep(answer, shape)).toBe(false);
    addToStep(scene, answer.id, ['boks']);
    expect(kinds(scene)).toEqual(['show boks,quiz', 'answer quiz']);
    // Taking it out of the steps that bring things in leaves the answer.
    removeFromSteps(scene, ['quiz', 'boks']);
    expect(kinds(scene)).toEqual(['answer quiz']);
    addKindStep(scene, 'mark', ['boks']);
    stepPerElement(scene);
    expect(kinds(scene)).toEqual(['show quiz', 'answer quiz', 'show boks']);
    // A quiz whose answer step was taken away does not get one by this.
    scene.timeline = [];
    stepPerElement(scene);
    expect(kinds(scene)).toEqual(['show quiz', 'show boks']);
    // In a group: one step for each part, and the answer after all that it belongs to.
    for (const el of scene.elements) el.group = 'g';
    scene.timeline = [];
    addAnswerStep(scene, 'quiz');
    let n = 0;
    stepPerPart(scene, 'g', (targets) => showStep(scene, targets, `t${++n}`));
    expect(kinds(scene)).toEqual(['show quiz', 'answer quiz', 'show boks']);
  });
});

describe('what a student does with a quiz', () => {
  const live = (more: Partial<LiveQuiz> = {}): LiveQuiz => ({
    several: false,
    right: ['b'],
    given: NOTHING_GIVEN,
    open: false,
    ...more,
  });

  it('answers with one press when one is right', () => {
    const wrong = pressChoice(live(), 'a')!;
    expect(wrong).toEqual({ ...NOTHING_GIVEN, pressed: ['a'], result: 'wrong', tried: true });
    // The wrong one stays; pressing it again does nothing, and another can be pressed.
    expect(pressChoice(live({ given: wrong }), 'a')).toBeUndefined();
    expect(pressChoice(live({ given: wrong }), 'c')!.pressed).toEqual(['a', 'c']);
    const right = pressChoice(live({ given: wrong }), 'b')!;
    expect(right.result).toBe('right');
    // Once it is shown there is nothing more to press, but to begin again.
    expect(pressChoice(live({ given: right, open: true }), 'c')).toBeUndefined();
    expect(pressButton(live({ given: right, open: true }), 'show')).toBeUndefined();
    expect(pressButton(live({ given: right, open: true }), 'again')).toEqual({
      ...NOTHING_GIVEN,
      anew: true,
    });
  });

  it('marks several and then answers', () => {
    const quizzed = (pressed: string[]): LiveQuiz =>
      live({ several: true, right: ['a', 'c'], given: { ...NOTHING_GIVEN, pressed } });
    expect(pressChoice(quizzed([]), 'a')!.pressed).toEqual(['a']);
    expect(pressChoice(quizzed(['a', 'b']), 'a')!.pressed).toEqual(['b']);
    expect(pressButton(quizzed([]), 'check')!.result).toBe('none');
    expect(pressButton(quizzed(['a']), 'check')!.result).toBe('wrong');
    expect(pressButton(quizzed(['a', 'b', 'c']), 'check')!.result).toBe('wrong');
    expect(pressButton(quizzed(['c', 'a']), 'check')!.result).toBe('right');
    // A change of mind takes away what was said, and «Vis svaret» stays.
    const tried = pressButton(quizzed(['a']), 'check')!;
    const changed = pressChoice({ ...quizzed([]), given: tried }, 'b')!;
    expect(changed.result).toBeUndefined();
    expect(changed.tried).toBe(true);
  });

  it('is told what is right on the page', () => {
    const { quiz: root } = draw(quiz(3, [2]));
    const press = (el: HTMLElement): string => quizPress(el)!.run();
    expect(press(card(root, 'o1'))).toBe('A: Ikke riktig. Prøv igjen.');
    expect(card(root, 'o1').classList.contains('is-wrong')).toBe(true);
    expect(card(root, 'o1').getAttribute('aria-disabled')).toBe('true');
    // A button that does nothing can still have the focus: it is never made dead.
    expect((card(root, 'o1') as HTMLButtonElement).disabled).toBe(false);
    expect(card(root, 'o2').getAttribute('aria-disabled')).toBeNull();
    expect(said(root)).toBe('Ikke riktig. Prøv igjen.');
    expect(buttons(root)).toEqual(['Vis svaret']);
    expect(quizPress(card(root, 'o1'))!.counts).toBe(false);
    expect(press(card(root, 'o2'))).toBe('Riktig! Forklaring A');
    expect(whySeen(root)).toBe(true);
    expect(buttons(root)).toEqual(['Prøv på nytt']);
    expect(press(button(root, 'again'))).toBe('');
    expect(root.querySelectorAll('.is-right, .is-wrong')).toHaveLength(0);
    expect(buttons(root)).toEqual([]);
  });

  it('is not told which of several marks are right before the answer is shown', () => {
    const { quiz: root } = draw(quiz(4, [1, 3]));
    const press = (el: HTMLElement): string => quizPress(el)!.run();
    press(button(root, 'check'));
    expect(said(root)).toBe('Velg minst ett svar først.');
    press(card(root, 'o1'));
    press(card(root, 'o2'));
    expect(card(root, 'o1').getAttribute('aria-pressed')).toBe('true');
    expect(said(root)).toBe('');
    expect(press(button(root, 'check'))).toBe('Ikke helt riktig. Prøv igjen.');
    expect(root.querySelectorAll('.is-right, .is-wrong')).toHaveLength(0);
    expect(buttons(root)).toEqual(['Vis svaret', 'Svar']);
    expect(press(button(root, 'show'))).toBe('Riktige svar: A og C. Forklaring A');
    const marked = (name: string): string[] =>
      Array.from(root.querySelectorAll<HTMLElement>(`.${name}`), (el) => el.dataset.choice!);
    expect(marked('is-right')).toEqual(['o1', 'o3']);
    expect(marked('is-wrong')).toEqual(['o2']);
  });

  it('never loses the focus when a button goes', () => {
    const { scene, root, quiz: drawn } = draw(quiz(3, [2]));
    addAnswerStep(scene, 'quiz');
    const press = (el: HTMLElement): void => {
      el.focus();
      quizPress(el)!.run();
    };
    press(card(drawn, 'o1'));
    expect(document.activeElement).toBe(card(drawn, 'o1'));
    press(button(drawn, 'show'));
    expect(document.activeElement).toBe(button(drawn, 'again'));
    press(button(drawn, 'again'));
    expect(document.activeElement).toBe(card(drawn, 'o1'));
    // Also when it is a step that takes the button away.
    press(card(drawn, 'o1'));
    button(drawn, 'show').focus();
    endAnew(root);
    keepFocus(root, () => applySceneMoves(root, sceneMoves(scene, 1, Infinity)));
    expect(document.activeElement).toBe(button(drawn, 'again'));
    keepFocus(root, () => applySceneMoves(root, sceneMoves(scene, 0, Infinity)));
    expect(document.activeElement).toBe(card(drawn, 'o1'));
  });

  it('can answer anew after a step has shown the answer, until the next step', () => {
    const { scene, root, quiz: drawn } = draw(quiz(3, [2]));
    addAnswerStep(scene, 'quiz');
    applySceneMoves(root, sceneMoves(scene, 1, Infinity));
    expect(buttons(drawn)).toEqual(['Prøv på nytt']);
    expect(quizPress(card(drawn, 'o1'))!.counts).toBe(false);
    quizPress(button(drawn, 'again'))!.run();
    expect(drawn.querySelectorAll('.is-right')).toHaveLength(0);
    // Drawn again as it stands: still the student's to answer.
    applySceneMoves(root, sceneMoves(scene, 1, Infinity));
    quizPress(card(drawn, 'o1'))!.run();
    expect(said(drawn)).toBe('Ikke riktig. Prøv igjen.');
    endAnew(root);
    expect(said(drawn)).toBe('Riktig svar: B');
    applySceneMoves(root, sceneMoves(scene, 0, Infinity));
    clearQuizzes(root);
    expect(drawn.querySelectorAll('.is-right, .is-wrong')).toHaveLength(0);
    expect(liveQuiz(drawn)!.given).toEqual(NOTHING_GIVEN);
  });
});

describe('the answers on paper', () => {
  const page = (project: Project, language: 'nb' | 'en' = 'nb'): HTMLElement | undefined =>
    renderAnswers(
      context(project, { strings: SCENE_STRINGS[language] }),
      project,
      PLAYER_STRINGS[language],
    );

  it('tells slide, question, right answers and explanation, each slide once', () => {
    const second = slide(quiz(4, [1, 3]), { ...trueFalse(false), id: 'quiz2' });
    const again: Scene = {
      ...structuredClone(second),
      id: 'again',
      repeat: { of: second.id, shown: [] },
    };
    const made = page(lecture('lys', slide(), second, again))!;
    expect(made.querySelector('h2')!.textContent).toBe('Svar på quizene');
    const items = Array.from(made.querySelectorAll('.lp-answer'));
    expect(items).toHaveLength(2);
    expect(items[0]!.querySelector('.lp-answer-where')!.textContent).toBe('Lysark 2');
    expect(items[0]!.querySelector('.lp-answer-question')!.textContent).toBe('Spørsmål 1');
    const right = Array.from(
      items[0]!.querySelectorAll('.lp-answer-right'),
      (el) => el.textContent,
    );
    expect(right).toEqual(['ASvar 1', 'CSvar 3']);
    expect(items[0]!.querySelector('.lp-answer-why')!.textContent).toBe('Forklaring A');
    expect(items[1]!.querySelector('.lp-answer-right')!.textContent).toBe('Usant');
    const english = page(lecture('lys', slide(trueFalse(true))), 'en')!;
    expect(english.textContent).toContain('Answers to the quizzes');
    expect(english.textContent).toContain('Slide 1');
    expect(english.querySelector('.lp-answer-right')!.textContent).toBe('True');
  });

  it('is not there when there is nothing to answer', () => {
    expect(page(lecture('lys', slide()))).toBeUndefined();
    expect(page(lecture('lys', slide(quiz(3, []))))).toBeUndefined();
  });
});
