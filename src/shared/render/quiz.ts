// Draws a quiz: the question, its answers as cards, and what is said back.
// The editor, the HTML player, the recording window, the video and paper all
// use this, so a quiz looks the same everywhere. It is drawn as it is before
// it is answered. A step can show the answer (`showAnswer`, called by
// `applySceneMoves` in ./timeline.ts), and in the player the student can
// answer it (src/player/quiz.ts).
//
// Two things are kept in mind here:
// - Nothing on the page says which answer is right until it is shown: no
//   class, no name, no attribute. What is right is held beside the page.
// - Room is kept from the start for everything that can be said back, so
//   nothing moves when it is.
import type { PaletteColor, QuizElement, RichText, Surface } from '../format/schema';
import {
  FALSE_ID,
  QUIZ_FONT_SIZE,
  QUIZ_QUESTION_SCALE,
  TRUE_ID,
  canAnswer,
  choicesOf,
  hasSeveralRight,
  hasWords,
  isBlank,
  missingParts,
  type Choice,
  type QuizPart,
} from '../layout/quiz';
import { isDarkSurface } from '../theme/palette';
import { defaultTextColor, markColors } from '../theme/theme';
import { renderRichText } from './richtext';
import type { RenderContext } from './scene';

/** What a quiz says, in the language of the presentation. */
export interface QuizStrings {
  /** Over the answers when more than one is right. */
  several: string;
  yes: string;
  no: string;
  /** On an answer that has been shown to be right, or wrong. */
  right: string;
  wrong: string;
  /** Said back to the student. */
  rightSaid: string;
  wrongSaid: string;
  /** Several are right, and those that were marked are not just those. */
  partly: string;
  /** "Svar" was pressed with nothing marked. */
  noneMarked: string;
  /** The right answers, by their letters (or true and false). */
  answerIs: (names: string[]) => string;
  /** The buttons. */
  check: string;
  show: string;
  again: string;
  /** Shown where the quiz is edited: in the place of what is not written yet, and what is missing. */
  questionEmpty: string;
  optionEmpty: string;
  missing: (parts: QuizPart[]) => string;
}

function listed(names: string[], and: string): string {
  return names.length < 2
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} ${and} ${names[names.length - 1]!}`;
}

export const QUIZ_STRINGS: Record<'nb' | 'en', QuizStrings> = {
  nb: {
    several: 'Velg alle som er riktige.',
    yes: 'Sant',
    no: 'Usant',
    right: 'Riktig',
    wrong: 'Ikke riktig',
    rightSaid: 'Riktig!',
    wrongSaid: 'Ikke riktig. Prøv igjen.',
    partly: 'Ikke helt riktig. Prøv igjen.',
    noneMarked: 'Velg minst ett svar først.',
    answerIs: (names) =>
      `${names.length > 1 ? 'Riktige svar' : 'Riktig svar'}: ${listed(names, 'og')}`,
    check: 'Svar',
    show: 'Vis svaret',
    again: 'Prøv på nytt',
    questionEmpty: 'Spørsmål',
    optionEmpty: 'Svar',
    missing: (parts) => {
      const names = { question: 'spørsmål', answers: 'minst to svar', right: 'riktig svar' };
      return `Mangler: ${listed(
        parts.map((part) => names[part]),
        'og',
      )}`;
    },
  },
  en: {
    several: 'Choose all that are correct.',
    yes: 'True',
    no: 'False',
    right: 'Correct',
    wrong: 'Not correct',
    rightSaid: 'Correct!',
    wrongSaid: 'Not correct. Try again.',
    partly: 'Not quite right. Try again.',
    noneMarked: 'Choose at least one answer first.',
    answerIs: (names) =>
      `${names.length > 1 ? 'Correct answers' : 'Correct answer'}: ${listed(names, 'and')}`,
    check: 'Check',
    show: 'Show the answer',
    again: 'Start again',
    questionEmpty: 'Question',
    optionEmpty: 'Answer',
    missing: (parts) => {
      const names = { question: 'question', answers: 'two answers', right: 'correct answer' };
      return `Missing: ${listed(
        parts.map((part) => names[part]),
        'and',
      )}`;
    },
  },
};

/** What the drawing of a quiz needs to know. */
export type QuizContext = Pick<RenderContext, 'doc' | 'theme' | 'strings'>;

export type QuizButton = 'check' | 'show' | 'again';

/** What a student has done with a quiz. Only the player has more than `NOTHING_GIVEN`. */
export interface Given {
  /** The answers that are marked (several right), or that were pressed and are wrong (one right). */
  pressed: readonly string[];
  /** What came of it; "none" when "Svar" was pressed with nothing marked. */
  result?: 'right' | 'wrong' | 'none';
  /** An answer that was not right has been given: "Vis svaret" is there from then on. */
  tried: boolean;
  /** "Vis svaret" has been pressed. */
  shown: boolean;
  /** The student has put away the answer a step showed, to answer anew. */
  anew: boolean;
}
export const NOTHING_GIVEN: Given = { pressed: [], tried: false, shown: false, anew: false };

interface Parts {
  root: HTMLElement;
  /** The cards, by the ids of the answers. */
  cards: Map<string, HTMLElement>;
  line?: HTMLElement;
  why?: HTMLElement;
  buttons: Map<QuizButton, HTMLElement>;
}

/** A text in one line, as it is read aloud. */
function wordsOf(text: RichText): string {
  const lines = text.paragraphs.map((p) => p.runs.map((run) => run.text).join(''));
  return lines.join(' ').replace(/\s+/g, ' ').trim();
}

/** A quiz that has been drawn: what is on the page, and what must not be read there. */
interface Drawn extends Parts {
  ctx: QuizContext;
  quiz: QuizElement;
  choices: Choice[];
  several: boolean;
  answerable: boolean;
  play: boolean;
  hints: boolean;
  /** How far a step has shown the answer, from 0 to 1. */
  answered: number;
  given: Given;
  /** The box it is fitted to. */
  w: number;
  h: number;
}
const drawn = new WeakMap<Element, Drawn>();

function node(doc: Document, tag: string, className: string, text?: string): HTMLElement {
  const el = doc.createElement(tag);
  el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const TICK = 'M4 12.5 9.5 18 20 6.5';
const CROSS = 'M6 6 18 18M18 6 6 18';

function sign(doc: Document, className: string, path: string, text: string): HTMLElement {
  const el = node(doc, 'span', className);
  const icon = doc.createElementNS(SVG_NS, 'svg');
  icon.setAttribute('viewBox', '0 0 24 24');
  icon.setAttribute('aria-hidden', 'true');
  const line = doc.createElementNS(SVG_NS, 'path');
  line.setAttribute('d', path);
  icon.appendChild(line);
  el.append(icon, text);
  return el;
}

/** Puts what is on the page together: everything that can be said, the most of it out of sight. */
function build(
  ctx: QuizContext,
  surface: Surface,
  quiz: QuizElement,
  o: { play: boolean; hints: boolean },
): Parts {
  const { doc, theme } = ctx;
  const { colors } = theme;
  const strings = ctx.strings.quiz;
  const root = node(doc, 'div', 'ls-quiz');
  const parts: Parts = { root, cards: new Map(), buttons: new Map() };
  if (isBlank(quiz) && !o.hints) return parts;
  const choices = choicesOf(quiz, o.hints);
  const answerable = canAnswer(quiz);
  const several = hasSeveralRight(quiz);

  // Only names from the style, in pairs its contrast table allows (`pairsOf` in
  // src/shared/theme/own.ts). What stands on the slide itself is written in a
  // colour that can be read in small type too, since a quiz can be made smaller.
  const ink = defaultTextColor(theme, surface, 'body', 20);
  const dark = isDarkSurface(surface);
  const vars: Record<string, string> = {
    '--lq-ink': colors.text[ink],
    '--lq-rule': colors.line[ink],
    '--lq-card': colors.area.hvit,
    '--lq-text': colors.text.sort,
    '--lq-edge': colors.line.mediumLilla,
    '--lq-soft': colors.area.lysIndigo,
    '--lq-on': colors.area.lilla,
    '--lq-on-text': colors.text.hvit,
    '--lq-right': colors.area.syregronn,
    '--lq-wrong': colors.area.mediumRosa,
    '--lq-strong': colors.line.indigo,
    '--lq-button': colors.area[dark ? 'hvit' : 'lilla'],
    '--lq-button-text': colors.text[dark ? 'lilla' : 'hvit'],
  };
  for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value);
  root.style.fontFamily = theme.fonts.body;

  const write = (into: HTMLElement, text: RichText, on: PaletteColor, links: boolean): void => {
    const mark = markColors(theme, on);
    into.style.setProperty('--ls-mark-field', mark.field);
    into.style.setProperty('--ls-mark-text', mark.text);
    into.appendChild(
      renderRichText(text, { doc, levelScale: theme.levelScale, interactive: links }),
    );
  };

  if (hasWords(quiz.question)) {
    const question = node(doc, 'div', 'ls-quiz-question ls-quiz-words');
    question.style.fontSize = `${QUIZ_QUESTION_SCALE}em`;
    question.style.fontWeight = String(theme.roles.heading.weight);
    write(question, quiz.question, surface, o.play);
    root.appendChild(question);
  } else if (o.hints) {
    const empty = node(doc, 'div', 'ls-quiz-question ls-quiz-empty', strings.questionEmpty);
    empty.style.fontSize = `${QUIZ_QUESTION_SCALE}em`;
    root.appendChild(empty);
  }
  if (several && answerable) root.appendChild(node(doc, 'div', 'ls-quiz-rule', strings.several));

  const pressed = o.play && answerable;
  const list = node(
    doc,
    'div',
    `ls-quiz-choices${quiz.form === 'trueFalse' ? ' ls-quiz-two' : ''}`,
  );
  if (pressed) {
    list.setAttribute('role', 'group');
    if (hasWords(quiz.question)) list.setAttribute('aria-label', wordsOf(quiz.question));
  }
  for (const choice of choices) {
    // A link in an answer is drawn and not followed: the whole card is what is pressed.
    const card = node(doc, pressed ? 'button' : 'div', 'ls-quiz-choice');
    card.dataset.choice = choice.id;
    if (pressed) {
      card.setAttribute('type', 'button');
      if (several) card.setAttribute('aria-pressed', 'false');
    }
    if (choice.letter) card.appendChild(node(doc, 'span', 'ls-quiz-letter', choice.letter));
    const words = node(doc, 'div', 'ls-quiz-text ls-quiz-words');
    if (!choice.content) words.textContent = choice.id === TRUE_ID ? strings.yes : strings.no;
    else if (hasWords(choice.content)) write(words, choice.content, 'hvit', false);
    else {
      words.textContent = strings.optionEmpty;
      words.classList.add('ls-quiz-empty');
    }
    card.appendChild(words);
    if (answerable) {
      // Both signs are there on every card, out of sight, in the same place.
      const signs = node(doc, 'span', 'ls-quiz-sign');
      signs.append(
        sign(doc, 'ls-quiz-yes', TICK, strings.right),
        sign(doc, 'ls-quiz-no', CROSS, strings.wrong),
      );
      card.appendChild(signs);
    }
    list.appendChild(card);
    parts.cards.set(choice.id, card);
  }
  root.appendChild(list);

  const note = noteOf(ctx, quiz, o.hints);
  if (answerable || note) {
    const foot = node(doc, 'div', 'ls-quiz-foot');
    // What is said back is one line, as wide and as tall as the longest of all
    // that can be said here. The right answers are not among them: the line
    // with all the letters in it is the longest that one can be.
    const room = node(doc, 'div', 'ls-quiz-line');
    const all = choices.map((choice) => nameOf(ctx, choice));
    const says = answerable
      ? [
          strings.rightSaid,
          ...(several ? [strings.partly, strings.noneMarked] : [strings.wrongSaid]),
          ...(several ? [strings.answerIs(all)] : all.map((name) => strings.answerIs([name]))),
        ]
      : [];
    for (const text of note ? [...says, note] : says) {
      const ghost = node(doc, 'span', 'is-off', text);
      ghost.setAttribute('aria-hidden', 'true');
      room.appendChild(ghost);
    }
    parts.line = node(doc, 'span', 'ls-quiz-said');
    room.appendChild(parts.line);
    foot.appendChild(room);
    if (answerable) {
      // The buttons that are never there at the same time share one place.
      const buttons = node(doc, 'div', 'ls-quiz-buttons');
      const add = (group: HTMLElement, name: QuizButton): void => {
        const button = node(doc, o.play ? 'button' : 'span', 'ls-quiz-button is-off');
        button.textContent = strings[name];
        button.dataset.quiz = name;
        if (o.play) button.setAttribute('type', 'button');
        group.appendChild(button);
        parts.buttons.set(name, button);
      };
      const first = node(doc, 'div', 'ls-quiz-button-row');
      add(first, 'show');
      if (several) add(first, 'check');
      const then = node(doc, 'div', 'ls-quiz-button-row');
      add(then, 'again');
      buttons.append(first, then);
      foot.appendChild(buttons);
    }
    root.appendChild(foot);
  }
  if (quiz.explanation && hasWords(quiz.explanation)) {
    parts.why = node(doc, 'div', 'ls-quiz-why ls-quiz-words is-off');
    write(parts.why, quiz.explanation, surface, o.play);
    root.appendChild(parts.why);
  }
  return parts;
}

/** Where the quiz is edited: what is missing from it, in a line. */
function noteOf(ctx: QuizContext, quiz: QuizElement, hints: boolean): string {
  const missing = hints ? missingParts(quiz) : [];
  return missing.length > 0 ? ctx.strings.quiz.missing(missing) : '';
}

/** What an answer is called when it is spoken of: its letter, or true or false. */
function nameOf(ctx: QuizContext, choice: Choice): string {
  const { yes, no } = ctx.strings.quiz;
  return choice.letter ?? (choice.id === FALSE_ID ? no : yes);
}

/** How far the answer is shown: by the student's own doing, or by a step. */
function shownNow({ given, answered }: Pick<Drawn, 'given' | 'answered'>): number {
  if (given.result === 'right' || given.shown) return 1;
  return given.anew ? 0 : answered;
}

/** The line that says what the right answer is. */
function answerLine(d: Drawn): string {
  const right = d.choices.filter((choice) => choice.correct).map((choice) => nameOf(d.ctx, choice));
  return d.answerable ? d.ctx.strings.quiz.answerIs(right) : '';
}

/** What the line says now, with the answer shown as far as `p` says. */
function lineNow(d: Drawn, p: number): string {
  const strings = d.ctx.strings.quiz;
  const { result } = d.given;
  if (result === 'right') return strings.rightSaid;
  if (d.answerable && p > 0) return answerLine(d);
  if (result === 'wrong') return d.several ? strings.partly : strings.wrongSaid;
  if (result === 'none') return strings.noneMarked;
  return noteOf(d.ctx, d.quiz, d.hints);
}

/** Draws how the quiz stands now. Only classes, texts and how clear things are: nothing moves. */
function paint(d: Drawn): void {
  const { given, several, answerable } = d;
  const p = shownNow(d);
  d.root.classList.toggle('is-given', given.result !== undefined || given.shown);
  const clear = (el: HTMLElement, at: number): void => {
    if (at > 0 && at < 1) el.style.setProperty('--lq-p', at.toFixed(3));
    else el.style.removeProperty('--lq-p');
  };
  for (const choice of d.choices) {
    const card = d.cards.get(choice.id);
    if (!card) continue;
    const pressed = given.pressed.includes(choice.id);
    const right = answerable && choice.correct && p > 0;
    // With one right answer, a wrong one is told at once. With several, only when the answer is shown.
    const wrong = answerable && pressed && !choice.correct && (!several || p > 0);
    card.classList.toggle('is-right', right);
    card.classList.toggle('is-wrong', wrong);
    card.classList.toggle('is-marked', several && pressed);
    clear(card, right || (wrong && several) ? p : 1);
    if (!d.play || !answerable) continue;
    if (several) card.setAttribute('aria-pressed', String(pressed));
    if (p > 0 || wrong) card.setAttribute('aria-disabled', 'true');
    else card.removeAttribute('aria-disabled');
  }
  if (d.line) {
    const said = lineNow(d, p);
    if (d.line.textContent !== said) d.line.textContent = said;
    clear(d.line, p > 0 ? p : 1);
  }
  if (d.why) {
    d.why.classList.toggle('is-off', p <= 0);
    clear(d.why, p);
  }
  const seen: Record<QuizButton, boolean> = {
    check: p <= 0,
    show: p <= 0 && given.tried,
    again: p > 0,
  };
  for (const [name, button] of d.buttons) {
    // Where the quiz is edited the button the students start with is drawn.
    // In the recording window and the video there are none.
    const there = seen[name] && (d.play || (d.hints && name === 'check'));
    button.classList.toggle('is-off', !there);
  }
}

// ---------- Making the text fit ----------

/** How small the text can be made for the quiz to fit its box, of the size it has. */
export const QUIZ_LEAST = 0.6;
/** Few and fixed steps, so that a hair's breadth one way or the other gives the same answer everywhere. */
const SCALES = Array.from({ length: 17 }, (_, i) => Number((1 - i * 0.025).toFixed(3)));
const FACES = ['400', '700', 'italic 400', 'italic 700'];

export interface QuizFit {
  /** The text is drawn at this share of its size. */
  scale: number;
  /** False when there is not room for it all even so. */
  fits: boolean;
}

const known = new Map<string, QuizFit>();
const KNOWN_KEPT = 400;
/** Typefaces that have been asked for, whatever came of it. */
const asked = new Set<string>();
/** Quizzes that were drawn before their typeface was there. */
const waiting = new Set<Drawn>();

function fontsThere({ doc, theme }: QuizContext): boolean {
  const fonts = doc.fonts as FontFaceSet | undefined;
  if (typeof fonts?.check !== 'function') return true;
  const family = theme.fonts.body;
  return asked.has(family) || FACES.every((face) => fonts.check(`${face} 32px ${family}`));
}

/**
 * Resolves when the typeface quizzes are written in can be measured. The
 * video waits for it before it draws its first picture.
 */
export async function quizFontsReady(ctx: QuizContext): Promise<void> {
  if (fontsThere(ctx)) return;
  const family = ctx.theme.fonts.body;
  await Promise.all(
    FACES.map((face) => ctx.doc.fonts.load(`${face} 32px ${family}`).catch(() => undefined)),
  );
  asked.add(family);
}

/**
 * How much smaller the text of a quiz must be for all of it to fit a box:
 * everything is measured as it is drawn, with the room kept for what is said
 * back. It is done on a copy out of sight and not where the quiz stands, so
 * the answer is the same in a thumbnail, on the slide, in the player, in the
 * video and on paper, also for a quiz that is not on the page yet.
 */
function measure(ctx: QuizContext, quiz: QuizElement, hints: boolean, w: number, h: number) {
  const { doc, theme } = ctx;
  const size = quiz.fontSize ?? QUIZ_FONT_SIZE;
  const shown = choicesOf(quiz, hints);
  const key = JSON.stringify([
    [w, h, size, theme.fonts.body, ctx.strings.quiz.check, hints],
    [quiz.form, quiz.question, quiz.explanation, canAnswer(quiz), hasSeveralRight(quiz)],
    shown.map((choice) => choice.content),
    noteOf(ctx, quiz, hints),
  ]);
  const before = known.get(key);
  if (before) return before;
  const host = node(doc, 'div', 'ls-scene ls-quiz-measure');
  host.setAttribute('aria-hidden', 'true');
  const { root } = build(ctx, 'hvit', quiz, { play: false, hints });
  root.style.width = `${w}px`;
  root.style.height = 'auto';
  host.appendChild(root);
  doc.body.appendChild(host);
  const fitsAt = (scale: number): boolean => {
    root.style.fontSize = `${fontSize(size, scale)}px`;
    return root.offsetHeight <= h + 0.5;
  };
  // The largest that fits, of those there are.
  let fit: QuizFit = { scale: 1, fits: true };
  if (!fitsAt(1)) {
    let low = 1;
    let high = SCALES.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (fitsAt(SCALES[middle]!)) high = middle;
      else low = middle + 1;
    }
    fit =
      low < SCALES.length
        ? { scale: SCALES[low]!, fits: true }
        : { scale: QUIZ_LEAST, fits: false };
  }
  host.remove();
  if (fontsThere(ctx)) {
    known.set(key, fit);
    if (known.size > KNOWN_KEPT) known.delete(known.keys().next().value!);
  }
  return fit;
}

function fontSize(size: number, scale: number): number {
  return Number((size * scale).toFixed(2));
}

function fit(d: Drawn): void {
  const size = d.quiz.fontSize ?? QUIZ_FONT_SIZE;
  const { scale } = measure(d.ctx, d.quiz, d.hints, d.w, d.h);
  d.root.style.fontSize = `${fontSize(size, scale)}px`;
}

/** How the text of a quiz fits its box, as it is drawn where it is edited. For the form to tell. */
export function quizFit(ctx: QuizContext, quiz: QuizElement): QuizFit {
  return measure(ctx, quiz, true, quiz.box.w, quiz.box.h);
}

/** Fits a quiz that has been drawn to a box of another size, while it is being changed. */
export function refitQuiz(element: Element, box: { w: number; h: number }): void {
  const root = element.querySelector('.ls-quiz');
  const d = root && drawn.get(root);
  if (!d || (d.w === box.w && d.h === box.h)) return;
  d.w = box.w;
  d.h = box.h;
  fit(d);
}

// ---------- What the others use ----------

export function renderQuiz(
  ctx: QuizContext & Pick<RenderContext, 'mode' | 'hints'>,
  surface: Surface,
  quiz: QuizElement,
): HTMLElement {
  const play = ctx.mode === 'play';
  const hints = !play && ctx.hints === true;
  const d: Drawn = {
    ...build(ctx, surface, quiz, { play, hints }),
    ctx,
    quiz,
    choices: choicesOf(quiz, hints),
    several: hasSeveralRight(quiz),
    answerable: canAnswer(quiz),
    play,
    hints,
    answered: 0,
    given: NOTHING_GIVEN,
    w: quiz.box.w,
    h: quiz.box.h,
  };
  drawn.set(d.root, d);
  if (d.root.childElementCount === 0) return d.root;
  paint(d);
  fit(d);
  if (!fontsThere(ctx)) {
    waiting.add(d);
    void quizFontsReady(ctx).then(() => {
      for (const one of waiting) fit(one);
      waiting.clear();
    });
  }
  return d.root;
}

/**
 * Shows the right answer of a quiz as far as a step has come with it: 0 is
 * not at all, 1 is all of it. `element` holds the quiz. What a student has
 * answered stays.
 */
export function showAnswer(element: Element, progress: number): void {
  const root = element.querySelector('.ls-quiz');
  const d = root && drawn.get(root);
  if (!d || d.answered === progress) return;
  d.answered = progress;
  paint(d);
}

/** A quiz as the player needs it: what it asks, what has been done with it, and how it stands. */
export interface LiveQuiz {
  several: boolean;
  /** The ids of the right answers. */
  right: string[];
  given: Given;
  /** True while the right answer is shown, also when a step is on its way with it. */
  open: boolean;
}

/** The quiz drawn in `root` (an element with the class `ls-quiz`), when it can be answered. */
export function liveQuiz(root: Element): LiveQuiz | undefined {
  const d = drawn.get(root);
  if (!d?.answerable || !d.play) return undefined;
  return {
    several: d.several,
    right: d.choices.filter((choice) => choice.correct).map((choice) => choice.id),
    given: d.given,
    open: shownNow(d) > 0,
  };
}

/** Draws what a student has done with a quiz. */
export function setGiven(root: Element, given: Given): void {
  const d = drawn.get(root);
  if (!d || d.given === given) return;
  d.given = given;
  paint(d);
}

/** What the quiz says now, for those who hear it: the line, and the explanation when it is shown. */
export function saidBy(root: Element, pressed?: string): string {
  const d = drawn.get(root);
  if (!d) return '';
  const line = d.line?.textContent ?? '';
  // Which answer it is about, so that two wrong ones are not told with the same words.
  const choice = d.given.result === 'wrong' && d.choices.find((one) => one.id === pressed);
  const about = choice && !d.several ? `${nameOf(d.ctx, choice)}: ${line}` : line;
  return shownNow(d) > 0 ? withWhy(d, about) : about;
}

/** What a step that shows the answer of the quiz tells. */
export function answerOf(root: Element): string {
  const d = drawn.get(root);
  return d ? withWhy(d, answerLine(d)) : '';
}

function withWhy(d: Drawn, line: string): string {
  const why = d.why && d.quiz.explanation ? wordsOf(d.quiz.explanation) : '';
  if (!why) return line;
  return `${line}${line && !/[.!?]$/.test(line) ? '.' : ''} ${why}`.trim();
}
