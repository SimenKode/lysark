// Styles for a rendered scene. The same string is used by the editor and
// is written into every exported HTML file. Colours that stand here are
// those of USN's style; another style gives its own through `themeVars`
// (src/shared/theme/theme.ts), which is why they are written `var(--…, …)`.
import { stageFor } from '../format/constants';
import { PALETTE } from '../theme/palette';

const LYING = stageFor('landscape');
const UPRIGHT = stageFor('portrait');

/** PowerPoint's default tab stop, one inch, in stage pixels (1920 px = 13.33 in). */
const TAB_STOP = 144;

/** A numbered mark, the edge of a label and its line, and what says there is more. */
const POINT = `var(--ls-point, ${PALETTE.oransje})`;
const EDGE = `var(--ls-edge, ${PALETTE.indigo})`;
const ACCENT = `var(--ls-accent, ${PALETTE.lilla})`;

/** The "Lær mer" box: its ground, text and lines, what it stresses with, and its headings. */
const BOX = 'var(--ls-box, #fff)';
const BOX_TEXT = 'var(--ls-box-text, #000)';
const BOX_RULE = 'var(--ls-box-rule, #000)';
const BOX_ACCENT = `var(--ls-box-accent, ${PALETTE.lilla})`;
const BOX_FILL = `var(--ls-box-fill, ${PALETTE.lilla})`;
const BOX_SHADOW = 'var(--ls-box-shadow, rgba(47, 11, 99, 0.38))';
const TITLE_FONT = "var(--ls-title-font, 'Liberation Serif', 'Times New Roman', serif)";
const TITLE_WEIGHT = 'var(--ls-title-weight, 400)';

export const STAGE_CSS = `
.ls-scene {
  position: relative;
  width: ${LYING.width}px;
  height: ${LYING.height}px;
  overflow: hidden;
  box-sizing: border-box;
  text-rendering: geometricPrecision;
  -webkit-font-smoothing: antialiased;
  font-kerning: normal;
  font-synthesis: none;
}
.ls-scene.ls-upright { width: ${UPRIGHT.width}px; height: ${UPRIGHT.height}px; }
.ls-scene *, .ls-scene *::before, .ls-scene *::after { box-sizing: border-box; }
/* The layer everything on the slide lies in; a step that zooms makes it larger. */
.ls-zoom { position: absolute; left: 0; top: 0; width: 100%; height: 100%; transform-origin: 0 0; }
.ls-decoration { position: absolute; z-index: 0; pointer-events: none; }
.ls-logo { position: absolute; z-index: 9000; width: auto; pointer-events: none; }
.ls-el { position: absolute; }
.ls-text {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  overflow-wrap: break-word;
}
/* Spaces and tabs are kept as typed: lecturers line text up around pictures
   with them. Tab stops are PowerPoint's default, one inch apart. */
.ls-text, .ls-shape-content, .ls-table th, .ls-table td {
  white-space: pre-wrap;
  tab-size: ${TAB_STOP}px;
}
.ls-text.ls-v-top { justify-content: flex-start; }
.ls-text.ls-v-middle { justify-content: center; }
.ls-text.ls-v-bottom { justify-content: flex-end; }
.ls-p { margin: 0; }
.ls-p + .ls-p, .ls-p + .ls-list, .ls-list + .ls-p, .ls-list + .ls-list { margin-top: 0.4em; }
.ls-list { list-style: none; margin: 0; padding: 0; }
.ls-li { display: flex; align-items: baseline; gap: 0.55em; text-align: left; }
.ls-li + .ls-li { margin-top: 0.3em; }
.ls-marker { flex: none; min-width: 0.55em; font-variant-numeric: tabular-nums; }
.ls-bullet::before {
  content: '';
  display: inline-block;
  width: 0.34em;
  height: 0.34em;
  background: currentColor;
  transform: translateY(-0.18em);
}
.ls-li-body { flex: 1; min-width: 0; }
.ls-mark {
  background: var(--ls-mark-field);
  color: var(--ls-mark-text);
  padding: 0.04em 0.16em;
  -webkit-box-decoration-break: clone;
  box-decoration-break: clone;
}
/* Sub- and superscripts do not push lines apart. */
.ls-scene sub, .ls-scene sup { line-height: 0; font-size: 0.65em; }
.ls-link { color: inherit; text-decoration: underline; text-underline-offset: 0.14em; text-decoration-thickness: 0.07em; }
.ls-image { position: relative; width: 100%; height: 100%; overflow: hidden; }
.ls-image img { position: absolute; left: 0; top: 0; width: 100%; height: 100%; object-fit: fill; display: block; -webkit-user-drag: none; }
.ls-missing {
  display: flex; align-items: center; justify-content: center;
  width: 100%; height: 100%; padding: 16px; text-align: center;
  border: 4px dashed currentColor; font-size: 28px;
}
.ls-shape { position: relative; width: 100%; height: 100%; }
.ls-shape svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; display: block; }
.ls-shape-content {
  /* PowerPoint's own text margins (0.05 and 0.1 inch), as in table cells. */
  position: absolute; inset: 0; padding: 7px 14px;
  display: flex; flex-direction: column; justify-content: center;
  text-align: center; overflow-wrap: break-word;
}
.ls-table { width: 100%; border-collapse: collapse; table-layout: fixed; }
.ls-table th, .ls-table td {
  /* PowerPoint's own cell margins (0.1 and 0.05 inch), so imported tables keep their proportions. */
  padding: var(--ls-cell-pad, 7px 14px); text-align: left; vertical-align: top;
  border-bottom: 2px solid var(--ls-rule); font-weight: 400;
  /* A word or a number is broken only when it is wider than its cell, as PowerPoint does,
     so that it never runs into the next cell. Short ones ("B10") always stay whole. */
  overflow-wrap: break-word; word-break: normal; hyphens: manual;
}
.ls-table th { background: var(--ls-th-bg); color: var(--ls-th-text); font-weight: 700; border-bottom: 0; }
.ls-video { position: relative; width: 100%; height: 100%; margin: 0; background: #000; }
.ls-video video { width: 100%; height: 100%; display: block; object-fit: contain; background: #000; }
.ls-videocard {
  width: 100%; height: 100%; display: flex; flex-direction: column;
  align-items: center; justify-content: center; gap: 18px; padding: 24px;
  background: var(--ls-card-bg); color: var(--ls-card-text);
  text-align: center; text-decoration: none; border-radius: 28px; font-size: 30px; line-height: 1.3;
}
/* At the top, so the note never covers the player's own controls. */
.ls-video-note {
  position: absolute; left: 0; right: 0; top: 0; margin: 0; padding: 14px 20px;
  background: #fff; color: #000; font-size: 24px; line-height: 1.3; pointer-events: none;
}
.ls-video-failed video[hidden] + .ls-video-note { position: static; }
.ls-videocard-info { display: flex; flex-direction: column; align-items: center; gap: 18px; min-width: 0; }
.ls-videocard-text { display: flex; flex-direction: column; gap: 6px; min-width: 0; overflow-wrap: anywhere; }
.ls-videocard svg { width: 96px; height: 96px; flex: none; }
.ls-videocard small { font-size: 22px; }
/* With a still picture: the picture fills the card, the text sits in a bar under it. */
.ls-videocard-poster { position: relative; padding: 0; gap: 0; justify-content: flex-end; overflow: hidden; }
.ls-videocard-img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; }
.ls-videocard-poster .ls-videocard-info {
  position: relative; flex-direction: row; gap: 20px; width: 100%; padding: 14px 24px;
  background: var(--ls-card-bg); text-align: left;
}
.ls-videocard-poster svg { width: 64px; height: 64px; }
.ls-deepdive {
  width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; gap: 0.5em;
  margin: 0; padding: 0 1.1em; border: 0; border-radius: 999px; cursor: pointer;
  background: var(--ls-button-bg); color: var(--ls-button-text);
  font: inherit; font-size: 30px; font-weight: 700; line-height: 1.15; text-align: center;
}
.ls-deepdive::before { content: '+'; font-weight: 400; font-size: 1.3em; line-height: 1; }
/* Content from the web: a still picture; the frame takes its place (YouTube when the slide is shown, other pages on a click). */
.ls-webvideo { padding: 0; gap: 0; overflow: hidden; align-items: stretch; justify-content: flex-start; }
.ls-webvideo-play {
  position: relative; flex: 1; min-height: 0; width: 100%; margin: 0; padding: 0; border: 0;
  display: flex; align-items: center; justify-content: center;
  background: var(--ls-card-bg); color: var(--ls-card-text); font: inherit;
}
button.ls-webvideo-play { cursor: pointer; }
.ls-webvideo-cta {
  position: relative; display: flex; align-items: center; gap: 18px; max-width: 90%;
  padding: 14px 30px 14px 14px; border-radius: 999px;
  background: var(--ls-card-bg); color: var(--ls-card-text); font-weight: 700;
}
.ls-webvideo-embed .ls-webvideo-cta { padding: 14px 30px; }
.ls-webvideo .ls-webvideo-cta-icon { padding: 14px; }
.ls-webvideo .ls-webvideo-cta svg { width: 72px; height: 72px; }
.ls-webvideo-frame { flex: 1; min-height: 0; width: 100%; border: 0; display: block; background: #000; }
.ls-webvideo .ls-videocard-info {
  flex-direction: row; justify-content: space-between; gap: 24px; width: 100%; padding: 14px 24px;
  background: var(--ls-card-bg); text-align: left;
}
.ls-webvideo-open { flex: none; color: inherit; text-decoration: underline; text-underline-offset: 0.14em; font-size: 24px; }
/* The mark on an element that has "Lær mer" content. */
.ls-more-badge {
  position: absolute; z-index: 1; width: 56px; height: 56px; margin: 0; padding: 0;
  display: flex; align-items: center; justify-content: center;
  border: 4px solid var(--ls-badge-ring); border-radius: 50%;
  background: var(--ls-badge-bg); color: var(--ls-badge-text);
  font-family: inherit; font-size: 44px; font-weight: 400; line-height: 1;
  /* The player enlarges the mark in small windows so it stays big enough to hit. */
  transform: scale(var(--ls-badge-scale, 1));
}
button.ls-more-badge { cursor: pointer; }
/* The closing animation fills the slide, behind anything else on it. */
/* It reaches a pixel past every edge: scaled to the window, a film that ends exactly at
   the edge can leave a hairline of the slide's own colour showing. */
.ls-closing {
  position: absolute; left: -1px; top: -1px; width: calc(100% + 2px); height: calc(100% + 2px);
  object-fit: cover; pointer-events: none;
}
/* The film is lying: on an upright slide it is shown whole, as wide as the slide,
   centred on the white of the slide, which is the white the film starts from. */
.ls-upright .ls-closing { left: 0; width: 100%; object-fit: contain; }
.ls-more-ring > .ls-image { outline: 6px solid var(--ls-more-ring); outline-offset: 0; }
/* Marks on a picture: a numbered point, or a label with a line to what it points at. */
.ls-mark { position: relative; box-sizing: border-box; width: 100%; height: 100%; margin: 0; }
.ls-mark-number {
  display: flex; align-items: center; justify-content: center; padding: 0;
  border: 4px solid #ffffff; border-radius: 50%;
  background: ${POINT}; color: #000000;
  font-size: 28px; font-weight: 700; line-height: 1;
}
.ls-mark-label {
  display: flex; align-items: center; padding: 6px 16px; overflow: visible;
  border: 3px solid ${EDGE}; border-radius: 12px;
  background: #ffffff; color: #000000;
  font-size: 26px; line-height: 1.2; text-align: left;
}
.ls-mark-text { position: relative; overflow-wrap: anywhere; }
.ls-mark-empty { opacity: 0.55; font-style: italic; }
.ls-mark-line { position: absolute; left: -3px; top: -3px; overflow: visible; pointer-events: none; }
.ls-mark-line-under { stroke: #ffffff; stroke-width: 10; stroke-linecap: round; }
.ls-mark-line-over { stroke: ${EDGE}; stroke-width: 4; stroke-linecap: round; }
.ls-mark-dot { fill: ${EDGE}; stroke: #ffffff; stroke-width: 3; }
button.ls-mark { cursor: pointer; font-family: inherit; }
/* A mark that has more to tell says so with a small "+", and a ring in the colour of
   "Lær mer" outside its own edge (which stays, so the mark shows on a dark picture too). */
.ls-mark-more { box-shadow: 0 0 0 4px ${ACCENT}; }
.ls-mark-more::after {
  content: '+'; position: absolute; right: -16px; top: -16px; width: 28px; height: 28px;
  display: flex; align-items: center; justify-content: center;
  border: 2px solid #ffffff; border-radius: 50%;
  background: ${ACCENT}; color: #ffffff;
  font-size: 24px; font-weight: 400; font-style: normal; line-height: 1;
}
/* The list that explains the numbered marks. */
.ls-legend {
  box-sizing: border-box; width: 100%; height: 100%; margin: 0; padding: 0; list-style: none;
  display: flex; flex-direction: column; gap: 10px; font-size: 26px; line-height: 1.25;
}
.ls-legend li { display: flex; align-items: flex-start; gap: 14px; }
.ls-legend-number {
  flex: none; width: 40px; height: 40px; display: flex; align-items: center; justify-content: center;
  border-radius: 50%; background: ${POINT}; color: #000000;
  font-size: 22px; font-weight: 700; line-height: 1;
}
.ls-legend-text { padding-top: 4px; overflow-wrap: anywhere; }
/* The frame of a figure that draws itself from a form: nothing to see, and nothing to press. */
.ls-el-figure { pointer-events: none; }
.ls-figure { width: 100%; height: 100%; }
/* The numbers of a diagram, for those who cannot see it: read, and not shown. */
.ls-figure-table {
  position: absolute; width: 1px; height: 1px; overflow: hidden;
  clip-path: inset(50%); white-space: nowrap; border: 0;
}
.ls-figure-empty {
  display: flex; align-items: center; justify-content: center; text-align: center;
  border: 3px dashed currentColor; opacity: 0.55; font-size: 28px; font-style: italic;
}
/* Where a slide is edited: an empty text box that says what it is for, and a place
   for a picture. Neither draws anything a student sees (./scene.ts). */
.ls-hinted { position: relative; }
.ls-hinted::before {
  content: ''; position: absolute; inset: 0; pointer-events: none;
  border: 2px dashed currentColor; opacity: 0.3;
}
.ls-hint { opacity: 0.5; }
.ls-slot { width: 100%; height: 100%; }
.ls-slot-shown {
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 0.4em; padding: 0.5em; overflow: hidden; text-align: center;
  container-type: size; font-size: clamp(16px, 7cqmin, 40px);
  border: 3px dashed currentColor; opacity: 0.55;
}
.ls-slot-shown svg {
  width: clamp(24px, 28cqmin, 140px); height: auto; flex: none;
  fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round;
}
.ls-slot-hint { font-style: italic; font-size: 0.8em; }
/* A quiz (./quiz.ts). Everything in it follows the size of its text, which is made
   smaller until it all fits. Its colours are given to it where it is drawn. */
.ls-quiz {
  width: 100%; height: 100%; display: flex; flex-direction: column;
  line-height: 1.3; text-align: left; color: var(--lq-ink);
}
.ls-quiz > * { flex: none; }
/* Kept out of sight, with its room: nothing moves when it comes. */
.ls-quiz .is-off { visibility: hidden; }
.ls-quiz-words { white-space: pre-wrap; tab-size: ${TAB_STOP}px; overflow-wrap: anywhere; }
.ls-quiz-empty { opacity: 0.55; font-style: italic; }
.ls-quiz-question { line-height: 1.25; }
.ls-quiz-rule { margin-top: 0.3em; font-size: 0.85em; }
.ls-quiz-choices { margin-top: 0.6em; display: flex; flex-direction: column; gap: 0.4em; }
/* True and false stand beside each other, or under each other where it is narrow. */
.ls-quiz-two { flex-direction: row; flex-wrap: wrap; }
.ls-quiz-two > .ls-quiz-choice { flex: 1 1 12em; width: auto; }
.ls-quiz-choice {
  position: relative; display: flex; flex-wrap: wrap; align-items: center; gap: 0.2em 0.6em;
  width: 100%; min-height: 2.5em; margin: 0; padding: 0.4em 0.7em;
  border: 0.1em solid var(--lq-edge); border-radius: 0.75em;
  background: var(--lq-card); color: var(--lq-text);
  font: inherit; text-align: left; text-rendering: inherit; letter-spacing: inherit; word-spacing: inherit;
}
.ls-quiz-choice > * { position: relative; }
.ls-quiz-letter {
  flex: none; width: 1.75em; height: 1.75em; display: flex; align-items: center; justify-content: center;
  border-radius: 50%; background: var(--lq-soft); color: var(--lq-text);
  font-size: 0.85em; font-weight: 700; line-height: 1;
}
/* The sign goes under the text when there is no room for it beside. */
.ls-quiz-text { flex: 1 1 5em; min-width: 0; }
.ls-quiz-sign { flex: none; margin-left: auto; display: grid; font-size: 0.85em; font-weight: 700; }
.ls-quiz-sign > * {
  grid-area: 1 / 1; visibility: hidden; display: flex; align-items: center; justify-content: flex-end; gap: 0.35em;
  white-space: nowrap;
}
.ls-quiz-sign svg {
  flex: none; width: 1.15em; height: 1.15em; fill: none; stroke: currentColor;
  stroke-width: 3.4; stroke-linecap: round; stroke-linejoin: round;
}
.ls-quiz-choice.is-marked { border-color: var(--lq-strong); box-shadow: 0 0 0 0.06em var(--lq-strong); }
.is-marked > .ls-quiz-letter { background: var(--lq-on); color: var(--lq-on-text); }
/* What has been shown to be right or wrong comes on top of the card, as far as it has come. */
.ls-quiz-choice.is-right::before, .ls-quiz-choice.is-wrong::before {
  content: ''; position: absolute; inset: -0.1em; border: 0.13em solid var(--lq-strong);
  border-radius: inherit; opacity: var(--lq-p, 1);
}
.ls-quiz-choice.is-right::before { background: var(--lq-right); }
.ls-quiz-choice.is-wrong::before { background: var(--lq-wrong); }
.is-right .ls-quiz-yes, .is-wrong .ls-quiz-no { visibility: inherit; opacity: var(--lq-p, 1); }
.ls-quiz-foot { margin-top: 0.5em; display: flex; flex-wrap: wrap; align-items: center; gap: 0.2em 1em; }
.ls-quiz-line { flex: 1 1 10em; min-width: 0; display: grid; font-weight: 700; }
.ls-quiz-line > * { grid-area: 1 / 1; }
.ls-quiz-said { opacity: var(--lq-p, 1); }
.ls-quiz-buttons { flex: none; margin-left: auto; display: grid; justify-items: end; }
/* The rows lie on top of each other; only the buttons in them can be pressed. */
.ls-quiz-button-row { grid-area: 1 / 1; display: flex; gap: 0.5em; pointer-events: none; }
button.ls-quiz-button { pointer-events: auto; }
.ls-quiz-button {
  margin: 0; padding: 0.35em 1.1em; border: 0.1em solid var(--lq-rule); border-radius: 999px;
  background: transparent; color: var(--lq-ink); font: inherit; font-size: 0.8em; font-weight: 700;
  white-space: nowrap; text-rendering: inherit; letter-spacing: inherit; word-spacing: inherit;
}
.ls-quiz-button[data-quiz='check'] {
  background: var(--lq-button); color: var(--lq-button-text); border-color: var(--lq-button);
}
.ls-quiz-why { margin-top: 0.35em; opacity: var(--lq-p, 1); }
/* Where a quiz is measured (./quiz.ts): on the page, and neither seen nor in the way. */
.ls-scene.ls-quiz-measure {
  position: absolute; left: 0; top: 0; width: 0; height: 0; overflow: hidden;
  visibility: hidden; pointer-events: none;
}
`;

/**
 * The scrollbar of a box with round corners. An ordinary scrollbar is a
 * rectangle as tall as the box, so at the corners it lay across the box's
 * edge (the owner saw it on the "Lær mer" box, 26.11.2026). This one is a
 * narrow thumb whose track begins and ends inside the corners. Browsers
 * that do not know these rules keep their own scrollbar.
 */
export function roundScrollCss(selectors: string[], thumb = BOX_ACCENT): string {
  const all = (part: string): string =>
    selectors.map((s) => `${s}::-webkit-scrollbar${part}`).join(', ');
  return `
${all('')} { width: 16px; height: 16px; }
${all('-track')} { background: transparent; margin: 12px; }
${all('-thumb')} {
  background: ${thumb}; background-clip: padding-box;
  border: 4px solid transparent; border-radius: 999px; min-height: 48px;
}
${all('-corner')} { background: transparent; }
`;
}

/**
 * The "Lær mer" box drawn on the slide itself (video export, recording
 * window): in the colours of the style, on top of the slide, like the player's box.
 * Its layer is the student's window of 1280 x 720, enlarged to the stage;
 * on an upright slide 720 x 1280, set where the box is made (`createPopover`).
 */
export const POPOVER_CSS = `
.ls-pop-layer {
  position: absolute; left: 0; top: 0; width: 1280px; height: 720px;
  transform-origin: 0 0; pointer-events: none; z-index: 10000;
}
.ls-pop {
  position: absolute; box-sizing: border-box; max-height: 688px; overflow: hidden auto;
  padding: 18px 22px 24px; background: ${BOX}; color: ${BOX_TEXT};
  border: 4px solid ${BOX_ACCENT}; border-radius: 24px;
  box-shadow: 0 18px 48px ${BOX_SHADOW};
  font-family: 'Liberation Sans', Arial, Helvetica, sans-serif;
  font-size: 16px; line-height: 1.4; text-align: left; pointer-events: auto;
}
.ls-pop .lm-body { font-size: 17.6px; }
.ls-pop-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 8px; }
.ls-pop-head h2 {
  margin: 0; font-family: ${TITLE_FONT}; font-weight: ${TITLE_WEIGHT};
  font-size: calc(27.2px * var(--ls-title-fit, 1)); line-height: 1.15; color: ${BOX_ACCENT};
}
.ls-pop-close {
  flex: none; padding: 8px 16px; border: 2px solid ${BOX_ACCENT}; border-radius: 999px;
  background: ${BOX}; color: ${BOX_ACCENT}; font: inherit; line-height: 1.2; cursor: pointer;
}
.ls-pop-close:hover { background: ${BOX_FILL}; color: #fff; }
@media (prefers-reduced-motion: no-preference) {
  .ls-pop.ls-pop-in { animation: ls-pop 0.28s cubic-bezier(0.2, 1.35, 0.4, 1) both; }
  @keyframes ls-pop { from { opacity: 0; transform: scale(0.5); } to { opacity: 1; transform: scale(1); } }
}
${roundScrollCss(['.ls-pop'])}`;

/**
 * Styles for "Lær mer" content (the panel). Used by the player and by the
 * builder's preview. Sizes follow the panel's own text size, not the stage.
 */
export const MORE_CSS = `
.lm-body {
  font-size: 1.1rem; line-height: 1.5; display: flex; flex-direction: column; gap: 1em;
  --ls-mark-field: var(--ls-box-mark, #e5ff9f); --ls-mark-text: var(--ls-box-mark-text, ${BOX_TEXT});
  --lm-accent: ${BOX_ACCENT}; --lm-fill: ${BOX_FILL};
}
.lm-body *, .lm-body *::before, .lm-body *::after { box-sizing: border-box; }
.lm-heading {
  margin: 0.4em 0 -0.3em; font-family: ${TITLE_FONT}; font-weight: ${TITLE_WEIGHT};
  font-size: calc(1.45em * var(--ls-title-fit, 1)); line-height: 1.2; color: var(--lm-accent);
}
.lm-heading:first-child { margin-top: 0; }
.lm-text { white-space: pre-wrap; overflow-wrap: break-word; }
/* The text rules are for the text and the tables of the box itself. They stop there, so that
   a figure fetched from a slide (.lm-stage) is drawn as on the slide. */
:is(.lm-text, .lm-table) .ls-p { margin: 0; }
:is(.lm-text, .lm-table) .ls-p + .ls-p, :is(.lm-text, .lm-table) .ls-p + .ls-list, :is(.lm-text, .lm-table) .ls-list + .ls-p { margin-top: 0.7em; }
:is(.lm-text, .lm-table) .ls-list { list-style: none; margin: 0; padding: 0; }
:is(.lm-text, .lm-table) .ls-li { display: flex; align-items: baseline; gap: 0.55em; text-align: left; }
:is(.lm-text, .lm-table) .ls-li + .ls-li { margin-top: 0.35em; }
:is(.lm-text, .lm-table) .ls-marker { flex: none; min-width: 0.55em; font-variant-numeric: tabular-nums; }
:is(.lm-text, .lm-table) .ls-li-body { flex: 1; min-width: 0; }
:is(.lm-text, .lm-table) .ls-bullet::before {
  content: ''; display: inline-block; width: 0.36em; height: 0.36em;
  background: var(--lm-accent); transform: translateY(-0.16em);
}
:is(.lm-text, .lm-table) .ls-mark { background: var(--ls-mark-field); color: var(--ls-mark-text); padding: 0.04em 0.16em; }
:is(.lm-text, .lm-table) sub, :is(.lm-text, .lm-table) sup { line-height: 0; font-size: 0.7em; }
:is(.lm-text, .lm-table, .lm-figure) a, :is(.lm-text, .lm-table) .ls-link { color: var(--lm-accent); text-decoration: underline; text-underline-offset: 0.14em; }
.lm-figure, .lm-drawn { margin: 0; }
/* A figure fetched from a slide. Its holder is as wide as the box allows, but the figure is
   never drawn larger than three quarters of its size on the slide, and never so tall that
   the box cannot hold it. The stage inside is in stage pixels, made to fit the holder. */
.lm-drawing {
  position: relative; overflow: hidden; margin: 0 auto;
  width: min(100%, calc(var(--lm-w) * var(--lm-grow, 0.75) * 1px), calc(var(--lm-tall, 440px) * var(--lm-w) / var(--lm-h)));
}
.lm-stage {
  position: absolute; left: 0; top: 0; transform-origin: 0 0;
  text-align: left; line-height: 1.3;
  text-rendering: geometricPrecision; -webkit-font-smoothing: antialiased;
  font-kerning: normal; font-synthesis: none;
}
.lm-stage *, .lm-stage *::before, .lm-stage *::after { box-sizing: border-box; }
.lm-stage sub, .lm-stage sup { line-height: 0; font-size: 0.65em; }
.lm-figure img { display: block; max-width: 100%; height: auto; background: var(--ls-box-plate, transparent); }
.lm-figure figcaption, .lm-drawn figcaption { margin-top: 6px; font-size: 0.9em; line-height: 1.35; display: flex; flex-direction: column; gap: 2px; }
.lm-credit { font-size: 0.9em; }
.lm-missing { margin: 0; padding: 12px; border: 2px dashed currentColor; }
.lm-table-wrap { overflow-x: auto; }
.lm-table { width: 100%; border-collapse: collapse; font-size: 0.95em; line-height: 1.35; }
.lm-table th, .lm-table td { padding: 6px 10px; text-align: left; vertical-align: top; border-bottom: 2px solid ${BOX_RULE}; font-weight: 400; }
.lm-table th { background: var(--lm-fill); color: #fff; font-weight: 700; border-bottom: 0; }
/* Video and web content are drawn for the stage (1920 px wide); here they follow the panel. */
.lm-video .ls-video { height: auto; }
.lm-video .ls-video video { width: 100%; height: auto; }
.lm-video .ls-video-note { font-size: 1rem; padding: 10px 14px; }
.lm-body .ls-videocard { height: auto; font-size: 1.05rem; border-radius: 16px; padding: 18px; gap: 10px; }
.lm-body a.ls-videocard, .lm-body .ls-videocard a { color: var(--ls-card-text); }
.lm-body a.ls-videocard { text-decoration: none; }
.lm-body .ls-videocard-info { gap: 10px; }
.lm-body .ls-videocard svg { width: 52px; height: 52px; }
.lm-body .ls-videocard small { font-size: 0.9rem; }
.lm-body .ls-webvideo { padding: 0; gap: 0; }
.lm-body .ls-webvideo-play, .lm-body .ls-webvideo-frame { flex: none; aspect-ratio: 16 / 9; height: auto; }
.lm-body .ls-webvideo-embed .ls-webvideo-play { aspect-ratio: 16 / 6; }
.lm-body .ls-webvideo-embed .ls-webvideo-frame { aspect-ratio: 4 / 3; }
.lm-body .ls-webvideo-cta { gap: 12px; padding: 8px 18px 8px 8px; font-size: 1rem; }
.lm-body .ls-webvideo-embed .ls-webvideo-cta { padding: 10px 18px; }
.lm-body .ls-webvideo .ls-webvideo-cta-icon { padding: 8px; }
.lm-body .ls-webvideo .ls-webvideo-cta svg { width: 44px; height: 44px; }
.lm-body .ls-webvideo .ls-videocard-info { padding: 10px 14px; gap: 14px; flex-wrap: wrap; }
.lm-body .ls-webvideo-open { font-size: 0.95rem; }
`;
