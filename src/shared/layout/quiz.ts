// The quiz: what it asks, which answers it offers, what is missing from it,
// and the step that shows its answer. What it looks like is in
// src/shared/render/quiz.ts. Types only from the project format: the HTML
// player uses this file, and it must not bring the format's checking code
// into the exported file.
import type { Element, QuizElement, RichText, Scene, Step } from '../format/schema';
import { ANSWER_SECONDS, stepKind } from './steps';

/** How many answers the form lets the lecturer write. */
export const QUIZ_OPTIONS = { min: 2, max: 6 } as const;

/** The size of the answers when the lecturer has not chosen one, in stage pixels. */
export const QUIZ_FONT_SIZE = 32;
/** How much larger the question is than the answers: 40 to 32, as a heading is on a slide. */
export const QUIZ_QUESTION_SCALE = 1.25;

export function isQuiz(el: Element): el is QuizElement {
  return el.type === 'quiz';
}

/** True when there is something written. */
export function hasWords(text: RichText | undefined): boolean {
  return (text?.paragraphs ?? []).some((p) => p.runs.some((run) => run.text.trim() !== ''));
}

/** One answer as it stands on the slide. */
export interface Choice {
  id: string;
  /** What says which it is: "A", "B". True and false need none. */
  letter?: string;
  /** What is written. For true and false the style of the program's own words is used. */
  content?: RichText;
  correct: boolean;
}

/** The ids of the two answers of "true or false". */
export const TRUE_ID = 'true';
export const FALSE_ID = 'false';

/**
 * The answers as they stand on the slide, in order. An answer without text is
 * not shown to the students; with `all` (where the quiz is edited) it is
 * there all the same, so that the lecturer sees where it will be.
 */
export function choicesOf(quiz: QuizElement, all = false): Choice[] {
  if (quiz.form === 'trueFalse') {
    return [
      { id: TRUE_ID, correct: quiz.answer === true },
      { id: FALSE_ID, correct: quiz.answer === false },
    ];
  }
  return quiz.options
    .filter((option) => all || hasWords(option.content))
    .map(({ id, content, correct }, index) => ({
      id,
      letter: String.fromCharCode(65 + (index % 26)),
      content,
      correct: correct && hasWords(content),
    }));
}

/**
 * How many answers are right decides how the quiz is answered: with one, a
 * press on an answer is enough; with several, the student marks them all and
 * then presses "Svar".
 */
export function hasSeveralRight(quiz: QuizElement): boolean {
  return choicesOf(quiz).filter((choice) => choice.correct).length > 1;
}

export type QuizPart = 'question' | 'answers' | 'right';

/** What the lecturer has left to fill in, in the order of the form. */
export function missingParts(quiz: QuizElement): QuizPart[] {
  const choices = choicesOf(quiz);
  const missing: QuizPart[] = [];
  if (!hasWords(quiz.question)) missing.push('question');
  if (choices.length < QUIZ_OPTIONS.min) missing.push('answers');
  if (!choices.some((choice) => choice.correct)) missing.push('right');
  return missing;
}

/** True when the quiz can be answered. Without a right answer it can only be read. */
export function canAnswer(quiz: QuizElement): boolean {
  const missing = missingParts(quiz);
  return !missing.includes('answers') && !missing.includes('right');
}

/** True when there is nothing to show the students: no question, and no answers of the lecturer's own. */
export function isBlank(quiz: QuizElement): boolean {
  if (hasWords(quiz.question)) return false;
  return quiz.form === 'trueFalse' || choicesOf(quiz).length === 0;
}

// ---------- The step that shows the answer ----------

/** A step that shows the right answers of the quizzes. */
export function answerStep(targets: readonly string[], id: string): Step {
  return {
    id,
    kind: 'answer',
    actions: targets.map((target) => ({ target, effect: 'fade', duration: ANSWER_SECONDS })),
  };
}

/** Which step shows the answer of a quiz first; -1 when none does. */
export function answerStepOf(scene: Pick<Scene, 'timeline'>, quizId: string): number {
  return scene.timeline.findIndex(
    (step) => step.kind === 'answer' && step.actions.some((action) => action.target === quizId),
  );
}

/**
 * A quiz is asked before it is answered: when a quiz has been given a step it
 * comes in at, the step that shows its answer is moved to right after that
 * one if it stood before it. Call it after such a step has been made.
 */
export function answersAfterEntry(
  scene: Pick<Scene, 'elements' | 'timeline'>,
  ids: readonly string[],
): void {
  const quizzes = new Set(scene.elements.filter((el) => isQuiz(el)).map((el) => el.id));
  for (const id of ids) {
    if (!quizzes.has(id)) continue;
    const entry = scene.timeline.findIndex(
      (step) => stepKind(step) === 'show' && step.actions.some((action) => action.target === id),
    );
    const answer = answerStepOf(scene, id);
    if (answer < 0 || answer > entry) continue;
    const [step] = scene.timeline.splice(answer, 1);
    // One has gone out before it, so the step it comes in at now stands one place earlier.
    scene.timeline.splice(entry, 0, step!);
  }
}
