// What a student does with a quiz in the HTML file. How it is drawn is in
// src/shared/render/quiz.ts. What has been answered lies in the page only:
// it is stored nowhere and sent nowhere, and it is gone when the slide is left.
import type { Project } from '../shared/format/schema';
import { canAnswer, choicesOf, hasWords, isQuiz } from '../shared/layout/quiz';
import { slideNumbers } from '../shared/layout/slides';
import {
  NOTHING_GIVEN,
  liveQuiz,
  saidBy,
  setGiven,
  type Given,
  type LiveQuiz,
  type QuizButton,
} from '../shared/render/quiz';
import { renderRichText } from '../shared/render/richtext';
import type { RenderContext } from '../shared/render/scene';

/** An answer is pressed. Undefined when that does nothing. */
export function pressChoice(quiz: LiveQuiz, id: string): Given | undefined {
  const { given, right } = quiz;
  if (quiz.open) return undefined;
  if (quiz.several) {
    const pressed = given.pressed.includes(id)
      ? given.pressed.filter((one) => one !== id)
      : [...given.pressed, id];
    // What was said back was about other marks than these.
    return { ...given, pressed, result: undefined };
  }
  if (given.pressed.includes(id)) return undefined;
  if (right.includes(id)) return { ...given, result: 'right' };
  // A wrong answer stays shown as wrong; the others can still be pressed.
  return { ...given, pressed: [...given.pressed, id], result: 'wrong', tried: true };
}

/** One of the buttons under the answers is pressed. Undefined when that does nothing. */
export function pressButton(quiz: LiveQuiz, button: QuizButton): Given | undefined {
  const { given, right, open } = quiz;
  // A step that has shown the answer is put aside until the next step comes.
  if (button === 'again') return open ? { ...NOTHING_GIVEN, anew: true } : undefined;
  if (open) return undefined;
  if (button === 'show') return { ...given, shown: true };
  if (given.pressed.length === 0) return { ...given, result: 'none' };
  const all =
    given.pressed.length === right.length && right.every((id) => given.pressed.includes(id));
  return all ? { ...given, result: 'right' } : { ...given, result: 'wrong', tried: true };
}

/** A press on a quiz: what it changes, or undefined when it was not on a quiz. */
export interface QuizPress {
  /** False when it was on something that does nothing now. */
  counts: boolean;
  /** Carries it out. Says what is to be read aloud. */
  run(): string;
}

/** What a click on the slide means to a quiz. Undefined when it was not on an answer or a button. */
export function quizPress(target: Element): QuizPress | undefined {
  const control = target.closest<HTMLElement>('.ls-quiz-choice, .ls-quiz-button');
  const root = control?.closest<HTMLElement>('.ls-quiz');
  if (!control || !root) return undefined;
  const quiz = liveQuiz(root);
  const { choice, quiz: button } = control.dataset;
  const given =
    quiz &&
    (choice !== undefined ? pressChoice(quiz, choice) : pressButton(quiz, button as QuizButton));
  if (!given) return { counts: false, run: () => '' };
  return {
    counts: true,
    run: () => {
      keepFocus(root, () => setGiven(root, given));
      // A mark that is set or taken away is told by the answer itself.
      return given.result || given.shown ? saidBy(root, choice) : '';
    },
  };
}

/**
 * Does something that can take away the button that has the focus, and then
 * gives the focus to what stands there instead: "Prøv på nytt" for "Vis
 * svaret", and the first answer for "Prøv på nytt".
 */
export function keepFocus(within: Element, change: () => void): void {
  const active = within.ownerDocument.activeElement;
  const held = active?.matches('.ls-quiz-button') && within.contains(active) ? active : null;
  change();
  if (!held?.classList.contains('is-off')) return;
  const root = held.closest('.ls-quiz');
  const button = root?.querySelector<HTMLElement>('.ls-quiz-button[data-quiz="again"]');
  const next = button?.classList.contains('is-off')
    ? root?.querySelector<HTMLElement>('.ls-quiz-choice')
    : button;
  next?.focus({ preventScroll: true });
}

const quizzesIn = (within: Element): Element[] => Array.from(within.querySelectorAll('.ls-quiz'));

/** The slide is left: what was answered on it is gone. */
export function clearQuizzes(within: Element): void {
  for (const root of quizzesIn(within)) setGiven(root, NOTHING_GIVEN);
}

/** Another step has come, or gone: an answer a step shows counts again after "Prøv på nytt". */
export function endAnew(within: Element): void {
  for (const root of quizzesIn(within)) {
    const given = liveQuiz(root)?.given;
    if (given?.anew) setGiven(root, { ...given, anew: false });
  }
}

/** The texts of the page with the answers. */
interface AnswerStrings {
  quizAnswers: string;
  untitled: (n: number) => string;
}

/**
 * The answers to all quizzes, for paper, where nothing can be pressed: which
 * slide, the question, the right answers and the explanation. Undefined when
 * there is nothing to answer. A slide that is shown once more in the
 * recording is there once, as on paper.
 */
export function renderAnswers(
  ctx: RenderContext,
  project: Project,
  t: AnswerStrings,
): HTMLElement | undefined {
  const { doc, strings, theme } = ctx;
  const make = (tag: string, className: string, text = ''): HTMLElement => {
    const el = doc.createElement(tag);
    el.className = className;
    el.textContent = text;
    return el;
  };
  const numbers = slideNumbers(project.scenes);
  const list = make('ol', 'lp-answers-list');
  project.scenes.forEach((scene, index) => {
    if (scene.repeat) return;
    for (const quiz of scene.elements.filter(isQuiz)) {
      if (!canAnswer(quiz)) continue;
      const text = { doc, levelScale: theme.levelScale, interactive: false };
      const item = make('li', 'lp-answer');
      item.append(make('div', 'lp-answer-where', t.untitled(numbers[index]!)));
      if (hasWords(quiz.question)) {
        const question = make('div', 'lp-answer-question');
        question.append(renderRichText(quiz.question, text));
        item.append(question);
      }
      for (const choice of choicesOf(quiz).filter((one) => one.correct)) {
        const row = make('div', 'lp-answer-right');
        if (choice.letter) row.append(make('span', 'lp-answer-letter', choice.letter));
        const words = make('div', '');
        if (choice.content) words.append(renderRichText(choice.content, text));
        else words.textContent = quiz.answer ? strings.quiz.yes : strings.quiz.no;
        row.append(words);
        item.append(row);
      }
      if (quiz.explanation && hasWords(quiz.explanation)) {
        const why = make('div', 'lp-answer-why');
        why.append(renderRichText(quiz.explanation, text));
        item.append(why);
      }
      list.append(item);
    }
  });
  if (list.childElementCount === 0) return undefined;
  const page = make('section', 'lp-answers');
  page.append(make('h2', '', t.quizAnswers), list);
  return page;
}
