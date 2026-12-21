// Lists, and the boxes of the figures «Oppsett» moves between (the owner,
// 21.12.2026: «Lister som er bygget som separate bokser burde fungere mer som
// smartart»). A list is a figure with a form whose boxes stand below each
// other, side by side, in a grid, or round a cycle; a process and layers are
// the same kind of figure, so one choice moves a figure between all six and
// keeps every box. Every box has a heading and, if written, text under it.
// Here are where the boxes of a list stand, what a box says, the splitting
// and joining of boxes while they are written in, and the making of loose
// boxes into a list. Nothing here draws anything (./templates.ts makes the
// parts); the functions change what they are given. Types only from the format.
import type {
  Box,
  Element,
  FigureElement,
  FigureItem,
  ListArrangement,
  PaletteColor,
  RichText,
  Scene,
  ShapeElement,
} from '../format/schema';
import { stepStands } from './steps';

/** The figures whose rows are boxes with a heading and text under it. */
export const BOX_FORMS = ['list', 'process', 'layers'] as const;

export function isBoxForm(figure: Pick<FigureElement, 'template'>): boolean {
  return (BOX_FORMS as readonly string[]).includes(figure.template);
}

/** The six ways «Oppsett» offers, in its order: four of a list, a process and layers. */
export const ARRANGEMENTS = ['column', 'row', 'grid', 'process', 'cycle', 'layers'] as const;
export type Arrangement = (typeof ARRANGEMENTS)[number];

/** Which of the six a figure is. */
export function arrangementOf(figure: FigureElement): Arrangement {
  if (figure.template === 'process') return 'process';
  if (figure.template === 'layers') return 'layers';
  return figure.arrangement ?? 'column';
}

/**
 * Moves a figure to another of the six. Every box and its text stays, and so
 * do the frame, the colour and a size the lecturer has chosen; the parts are
 * made anew where needed by `followTemplates`, and keep their ids, steps and
 * "Lær mer" content where the box is the same. A process runs down when it
 * comes from a list below each other or from layers, and across otherwise.
 */
export function setArrangement(figure: FigureElement, to: Arrangement): void {
  const from = arrangementOf(figure);
  if (from === to || !isBoxForm(figure)) return;
  delete figure.arrangement;
  delete figure.direction;
  if (to === 'process') {
    figure.template = 'process';
    if (from === 'column' || from === 'layers') figure.direction = 'down';
  } else if (to === 'layers') {
    figure.template = 'layers';
  } else {
    figure.template = 'list';
    if (to !== 'column') figure.arrangement = to;
  }
}

// ---------- What a box says ----------

/** How much smaller the text under the heading is than the heading. */
export const DETAIL_SCALE = 0.85;
/** Said in an empty box where the slide is edited. Never shown to a student. */
export const BOX_HINT = 'Tekst';

/**
 * The lines of a box: its heading first, then the text under it, without
 * empty lines. A heading written on several lines (as a box of a process
 * could be before format 26) reads its first line as the heading.
 */
export function boxLines(item: Pick<FigureItem, 'text' | 'detail'>): string[] {
  return [...item.text.split('\n'), ...(item.detail ?? '').split('\n')]
    .map((line) => line.trim())
    .filter((line) => line !== '');
}

/** Gives a box these lines: the first is its heading, the rest the text under it. */
export function setBoxLines(item: FigureItem, lines: readonly string[]): void {
  const kept = lines.map((line) => line.trim()).filter((line) => line !== '');
  const text = kept[0] ?? '';
  const detail = kept.length > 1 ? kept.slice(1).join('\n') : undefined;
  // Only what is another is written, so that writing the same is no change.
  if (item.text !== text) item.text = text;
  if (detail !== undefined && item.detail !== detail) item.detail = detail;
  else if (detail === undefined && item.detail !== undefined) delete item.detail;
}

/** The lines of a text, as they are written: each paragraph, and each line in it. */
export function linesOf(content: RichText): string[] {
  return content.paragraphs
    .flatMap((p) =>
      p.runs
        .map((run) => run.text)
        .join('')
        .split('\n'),
    )
    .map((line) => line.trim())
    .filter((line) => line !== '');
}

/** What a box shows, and how: a heading that is bold when there is text under it, which is smaller. */
export interface BoxLook {
  content?: RichText;
  levelScale?: number[];
  indent?: Array<{ start: number; text: number }>;
  spaceBefore?: number[];
  hint?: string;
}

/**
 * The text of a box. The text under the heading lies one level in, so that
 * it can be smaller, and is not moved in. A box with nothing written in it
 * has no text, and says what it is for where the slide is edited.
 */
export function boxLook(item: Pick<FigureItem, 'text' | 'detail'>): BoxLook {
  const [heading, ...rest] = boxLines(item);
  if (heading === undefined) return { hint: BOX_HINT };
  if (rest.length === 0) {
    return { content: { paragraphs: [{ level: 0, list: 'none', runs: [{ text: heading }] }] } };
  }
  return {
    content: {
      paragraphs: [
        { level: 0, list: 'none', runs: [{ text: heading, bold: true }] },
        ...rest.map((text) => ({ level: 1, list: 'none' as const, runs: [{ text }] })),
      ],
    },
    levelScale: [1, DETAIL_SCALE, DETAIL_SCALE, DETAIL_SCALE, DETAIL_SCALE],
    indent: Array.from({ length: 5 }, () => ({ start: 0, text: 0 })),
    spaceBefore: [0, 0.2, 0.2, 0.2, 0.2],
  };
}

// ---------- Writing in the boxes ----------

/**
 * The text of a box as it is written in on the slide: the heading, then each
 * line under it one level in, without the marks the drawing adds.
 */
export function boxText(item: Pick<FigureItem, 'text' | 'detail'>): RichText {
  const [heading, ...rest] = boxLines(item);
  return {
    paragraphs: [
      { level: 0, list: 'none', runs: heading ? [{ text: heading }] : [] },
      ...rest.map((text) => ({ level: 1, list: 'none' as const, runs: [{ text }] })),
    ],
  };
}

/** Where the writing goes on: in which box, and how far into its text (its lines joined by line breaks). */
export interface WriteOn {
  item: string;
  caret: number;
  /** The box was made just now. */
  made?: boolean;
}

const joined = (lines: readonly string[]): string => lines.join('\n');

/**
 * Enter in a box: what stands before the cursor stays, and what stands after
 * it becomes a new box right after, where the writing goes on. When nothing
 * stands after it and the box after is empty, the writing goes on there, so
 * that a new list written in from the top gets no empty boxes it did not ask for.
 */
export function splitBox(
  figure: FigureElement,
  itemId: string,
  before: readonly string[],
  after: readonly string[],
  newId: () => string,
): WriteOn | undefined {
  const at = figure.items.findIndex((item) => item.id === itemId);
  if (at < 0) return undefined;
  setBoxLines(figure.items[at]!, before);
  const next = figure.items[at + 1];
  const rest = after.filter((line) => line.trim() !== '');
  if (rest.length === 0 && next && boxLines(next).length === 0) return { item: next.id, caret: 0 };
  const made: FigureItem = { id: newId(), text: '' };
  setBoxLines(made, after);
  figure.items.splice(at + 1, 0, made);
  return { item: made.id, caret: 0, made: true };
}

/** The lines of two boxes as one: the last line of the first goes on with the first line of the second. */
function merge(first: string[], second: string[]): string[] {
  if (first.length === 0) return second;
  if (second.length === 0) return first;
  return [...first.slice(0, -1), first[first.length - 1]! + second[0]!, ...second.slice(1)];
}

/**
 * Backspace at the start of a box: it goes into the one before, with the
 * lines it has now, and the writing goes on where the two meet. Nothing is
 * done in the first box.
 */
export function joinWithPrevious(
  figure: FigureElement,
  itemId: string,
  lines: readonly string[],
): WriteOn | undefined {
  const at = figure.items.findIndex((item) => item.id === itemId);
  if (at <= 0) return undefined;
  const previous = figure.items[at - 1]!;
  const first = boxLines(previous);
  const mine = lines.map((line) => line.trim()).filter((line) => line !== '');
  setBoxLines(previous, merge(first, mine));
  figure.items.splice(at, 1);
  return { item: previous.id, caret: joined(first).length };
}

/**
 * Delete at the end of a box: the next box comes into it, and the writing
 * stays where it was. Nothing is done in the last box.
 */
export function joinWithNext(
  figure: FigureElement,
  itemId: string,
  lines: readonly string[],
): WriteOn | undefined {
  const at = figure.items.findIndex((item) => item.id === itemId);
  if (at < 0 || at >= figure.items.length - 1) return undefined;
  const item = figure.items[at]!;
  const mine = lines.map((line) => line.trim()).filter((line) => line !== '');
  setBoxLines(item, merge(mine, boxLines(figure.items[at + 1]!)));
  figure.items.splice(at + 1, 1);
  return { item: item.id, caret: joined(mine).length };
}

/**
 * Tab and Shift+Tab: the box keeps the lines it has now, and the writing
 * goes on at the end of the next box, or of the one before. From the last
 * box Tab makes a new one, as PowerPoint does. Nothing is done before the first.
 */
export function goToBox(
  figure: FigureElement,
  itemId: string,
  lines: readonly string[],
  back: boolean,
  newId: () => string,
): WriteOn | undefined {
  const at = figure.items.findIndex((item) => item.id === itemId);
  if (at < 0 || (back && at === 0)) return undefined;
  setBoxLines(figure.items[at]!, lines);
  if (back) {
    const previous = figure.items[at - 1]!;
    return { item: previous.id, caret: joined(boxLines(previous)).length };
  }
  const next = figure.items[at + 1];
  if (next) return { item: next.id, caret: joined(boxLines(next)).length };
  const made: FigureItem = { id: newId(), text: '' };
  figure.items.push(made);
  return { item: made.id, caret: 0, made: true };
}

// ---------- Where the boxes of a list stand ----------

/** The smallest a box is made, in stage pixels. */
const LEAST = 24;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Splits a length into `n` equal pieces with equal gaps between them, all
 * whole pixels; what is left over lies evenly on both sides. When the pieces
 * would become too small, the gaps give way first.
 */
function even(from: number, length: number, n: number, gap: number): number[][] {
  let room = Math.round(gap);
  if (n > 1 && (length - (n - 1) * room) / n < LEAST) {
    room = Math.max(0, Math.floor((length - n * LEAST) / (n - 1)));
  }
  const piece = Math.max(1, Math.floor((length - (n - 1) * room) / n));
  const start = from + Math.max(0, Math.floor((length - n * piece - (n - 1) * room) / 2));
  return Array.from({ length: n }, (_, i) => {
    const at = start + i * (piece + room);
    return [at, at + piece];
  });
}

/** How many columns a grid of `n` boxes has: two for two and four boxes, otherwise up to three. */
export function gridColumns(n: number): number {
  return n === 2 || n === 4 ? 2 : Math.max(1, Math.min(3, n));
}

const boxOf = (x: number, y: number, w: number, h: number): Box => ({ x, y, w, h, rotation: 0 });

/** Where the boxes of a list stand in its frame, in the order of the form. All are the same size. */
export function listBoxes(frame: Box, n: number, arrangement: ListArrangement): Box[] {
  if (n === 0) return [];
  const { x, y, w, h } = frame;
  if (arrangement === 'column') {
    const gap = clamp(h * 0.035, 10, 32);
    return even(y, h, n, gap).map(([top, bottom]) => boxOf(x, top!, w, bottom! - top!));
  }
  if (arrangement === 'row') {
    const gap = clamp(w * 0.025, 16, 48);
    return even(x, w, n, gap).map(([left, right]) => boxOf(left!, y, right! - left!, h));
  }
  if (arrangement === 'grid') {
    const columns = gridColumns(n);
    const rows = Math.ceil(n / columns);
    const gap = clamp(Math.min(w, h) * 0.05, 16, 44);
    const across = even(x, w, columns, gap);
    const down = even(y, h, rows, gap);
    const cw = across[0]![1]! - across[0]![0]!;
    const step = columns > 1 ? across[1]![0]! - across[0]![0]! : cw;
    return Array.from({ length: n }, (_, i) => {
      const row = Math.floor(i / columns);
      const column = i % columns;
      // An incomplete last row stands in the middle.
      const inRow = Math.min(columns, n - row * columns);
      const shift = Math.round(((columns - inRow) * step) / 2);
      const [top, bottom] = down[row]!;
      return boxOf(across[0]![0]! + shift + column * step, top!, cw, bottom! - top!);
    });
  }
  return cycleBoxes(frame, n);
}

type Point = { x: number; y: number };

/** Where the middle of box `i` of `n` lies on the ellipse of a cycle: the first at the top, then clockwise. */
function angleOf(i: number, n: number): number {
  return -Math.PI / 2 + (2 * Math.PI * i) / n;
}

/** Room between the boxes of a cycle, for the arrows. */
function cycleGap(frame: Box): number {
  return clamp(Math.min(frame.w, frame.h) * 0.1, 36, 90);
}

function inside(box: Box, p: Point, margin: number): boolean {
  return (
    p.x >= box.x - margin &&
    p.x <= box.x + box.w + margin &&
    p.y >= box.y - margin &&
    p.y <= box.y + box.h + margin
  );
}

/** How far an arrow keeps from the boxes it runs between. */
const ARC_MARGIN = 10;
/** How finely an arc is followed when it is worked out, and how many points it keeps. */
const ARC_SAMPLES = 160;
const ARC_POINTS = 14;

/**
 * The arc from the box at angle `a` to the box at angle `b` (larger), along
 * the ellipse, outside both boxes. Empty when there is no room for one.
 */
function arc(
  centre: Point,
  rx: number,
  ry: number,
  a: number,
  b: number,
  from: Box,
  to: Box,
): Point[] {
  const at = (t: number): Point => ({
    x: centre.x + rx * Math.cos(t),
    y: centre.y + ry * Math.sin(t),
  });
  const samples = Array.from({ length: ARC_SAMPLES + 1 }, (_, i) =>
    at(a + ((b - a) * i) / ARC_SAMPLES),
  );
  const first = samples.findIndex((p) => !inside(from, p, ARC_MARGIN));
  let last = -1;
  for (let i = samples.length - 1; i >= 0; i--) {
    if (!inside(to, samples[i]!, ARC_MARGIN)) {
      last = i;
      break;
    }
  }
  if (first < 0 || last <= first) return [];
  const run = samples.slice(first, last + 1);
  if (run.some((p) => inside(from, p, ARC_MARGIN) || inside(to, p, ARC_MARGIN))) return [];
  // Few enough points to keep, always with both ends.
  const keep = Math.min(ARC_POINTS, run.length);
  return Array.from(
    { length: keep },
    (_, i) => run[Math.round((i * (run.length - 1)) / (keep - 1))]!,
  );
}

function length(points: readonly Point[]): number {
  let sum = 0;
  for (let i = 1; i < points.length; i++) {
    sum += Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.y - points[i - 1]!.y);
  }
  return sum;
}

interface Cycle {
  boxes: Box[];
  arcs: Point[][];
}

/**
 * A cycle: boxes round an ellipse in the frame, as large as they can be
 * while each is clear of its neighbours by room for an arrow, and an arrow
 * along the ellipse from each box to the next, and from the last to the
 * first. One box stands alone in the middle, without arrows.
 */
function cycle(frame: Box, n: number): Cycle {
  const { x, y, w, h } = frame;
  if (n === 0) return { boxes: [], arcs: [] };
  if (n === 1) {
    const bw = Math.round(w * 0.5);
    const bh = Math.round(h * 0.4);
    return {
      boxes: [boxOf(Math.round(x + (w - bw) / 2), Math.round(y + (h - bh) / 2), bw, bh)],
      arcs: [],
    };
  }
  const gap = cycleGap(frame);
  const centre = { x: x + w / 2, y: y + h / 2 };
  let found: Cycle | undefined;
  // From large to small, in fixed steps, so the same frame gives the same boxes everywhere.
  for (let f = 0.46; f >= 0.08 && !found; f = Number((f - 0.01).toFixed(2))) {
    const bw = Math.round(w * f);
    const bh = Math.round(h * f);
    if (bw < LEAST || bh < LEAST) break;
    const rx = (w - bw) / 2;
    const ry = (h - bh) / 2;
    const boxes = Array.from({ length: n }, (_, i) =>
      boxOf(
        Math.round(centre.x + rx * Math.cos(angleOf(i, n)) - bw / 2),
        Math.round(centre.y + ry * Math.sin(angleOf(i, n)) - bh / 2),
        bw,
        bh,
      ),
    );
    // Every box clear of every other, by room for an arrow.
    const clear = boxes.every((a, i) =>
      boxes.every(
        (b, j) =>
          j <= i ||
          Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w)) >= gap ||
          Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h)) >= gap,
      ),
    );
    if (!clear) continue;
    const arcs = boxes.map((box, i) =>
      arc(centre, rx, ry, angleOf(i, n), angleOf(i + 1, n), box, boxes[(i + 1) % n]!),
    );
    if (arcs.every((one) => one.length >= 2 && length(one) >= gap * 0.8)) found = { boxes, arcs };
  }
  if (found) return found;
  // A frame too small for a cycle: the boxes still stand round it, without arrows.
  const bw = Math.max(1, Math.round(w * 0.08));
  const bh = Math.max(1, Math.round(h * 0.08));
  return {
    boxes: Array.from({ length: n }, (_, i) =>
      boxOf(
        Math.round(centre.x + ((w - bw) / 2) * Math.cos(angleOf(i, n)) - bw / 2),
        Math.round(centre.y + ((h - bh) / 2) * Math.sin(angleOf(i, n)) - bh / 2),
        bw,
        bh,
      ),
    ),
    arcs: [],
  };
}

function cycleBoxes(frame: Box, n: number): Box[] {
  return cycle(frame, n).boxes;
}

/** An arrow of a cycle as a shape lays it: its box, and its path as fractions of the box. */
export interface CycleArrow {
  box: Box;
  points: Array<[number, number]>;
}

/**
 * The arrows of a cycle of `n` boxes in the frame: from each box to the
 * next, the last back to the first. Each lies along the ellipse, outside the
 * boxes it runs between.
 */
export function cycleArrows(frame: Box, n: number): CycleArrow[] {
  return cycle(frame, n).arcs.map((points) => {
    const left = Math.min(...points.map((p) => p.x));
    const top = Math.min(...points.map((p) => p.y));
    const w = Math.max(1, Math.max(...points.map((p) => p.x)) - left);
    const h = Math.max(1, Math.max(...points.map((p) => p.y)) - top);
    return {
      box: boxOf(left, top, w, h),
      points: points.map((p): [number, number] => [
        Number(((p.x - left) / w).toFixed(4)),
        Number(((p.y - top) / h).toFixed(4)),
      ]),
    };
  });
}

// ---------- Loose boxes made into a list ----------

/** The shapes that can be the boxes of a list. */
const BOX_SHAPES: ReadonlyArray<ShapeElement['geometry']> = ['rect', 'roundRect', 'ellipse'];

function isBoxShape(el: Element): el is ShapeElement {
  return el.type === 'shape' && BOX_SHAPES.includes(el.geometry);
}

/**
 * Whether «Gjør om til liste» is offered for the chosen elements: when two or
 * more of them are boxes that belong to no figure. (Whether it can be done
 * is `listable`.)
 */
export function offersList(scene: Pick<Scene, 'elements'>, ids: readonly string[]): boolean {
  return (
    scene.elements.filter((el) => ids.includes(el.id) && isBoxShape(el) && el.of === undefined)
      .length >= 2
  );
}

function isStroke(el: Element): el is ShapeElement {
  return el.type === 'shape' && (el.geometry === 'line' || el.geometry === 'arrow');
}

/** Where the ends of a line lie, with or without points of its own. */
function endsOf(line: ShapeElement): [Point, Point] {
  const { x, y, w, h } = line.box;
  const path = (line.points ?? []).filter((p): p is [number, number] => p !== null);
  if (path.length >= 2) {
    const [a, b] = [path[0]!, path[path.length - 1]!];
    return [
      { x: x + a[0] * w, y: y + a[1] * h },
      { x: x + b[0] * w, y: y + b[1] * h },
    ];
  }
  const [x1, x2] = line.flipH ? [x + w, x] : [x, x + w];
  const [y1, y2] = line.flipV ? [y + h, y] : [y, y + h];
  return [
    { x: x1, y: y1 },
    { x: x2, y: y2 },
  ];
}

/** How near a box the end of a line may lie and still be counted as running from it. */
const NEAR = 40;

export type Listable =
  { ok: true; boxes: ShapeElement[]; lines: ShapeElement[] } | { ok: false; reason: string };

/**
 * Whether the chosen elements can be made into a list: two or more boxes
 * (rectangles, rounded rectangles, ellipses), and lines or arrows that run
 * between them, and nothing else. When they cannot, it says why, shortly.
 */
export function listable(scene: Pick<Scene, 'elements'>, ids: readonly string[]): Listable {
  const chosen = scene.elements.filter((el) => ids.includes(el.id));
  if (chosen.some((el) => el.of !== undefined || el.type === 'figure')) {
    return { ok: false, reason: 'Noe av det du har valgt, hører til en figur.' };
  }
  const boxes = chosen.filter(isBoxShape);
  const lines = chosen.filter(isStroke);
  if (boxes.length + lines.length < chosen.length) {
    return {
      ok: false,
      reason: 'Bare bokser kan bli en liste: rektangler, avrundede rektangler og ellipser.',
    };
  }
  if (boxes.length < 2) return { ok: false, reason: 'Velg minst to bokser.' };
  const grouped = chosen.some(
    (el) =>
      el.group !== undefined &&
      scene.elements.some((other) => other.group === el.group && !ids.includes(other.id)),
  );
  if (grouped) {
    return { ok: false, reason: 'Noe av det du har valgt, er i en gruppe med andre ting.' };
  }
  const mine = new Set(boxes.map((box) => box.id));
  const between = (line: ShapeElement): boolean => {
    const ends = endsOf(line);
    return (['startAt', 'endAt'] as const).every((key, i) => {
      const at = line[key];
      if (at !== undefined) return mine.has(at);
      return boxes.some((box) => inside(box.box, ends[i]!, NEAR));
    });
  };
  if (!lines.every(between)) {
    return { ok: false, reason: 'En strek eller pil går ikke mellom boksene.' };
  }
  return { ok: true, boxes, lines };
}

/**
 * The boxes in the order they are read: by rows (boxes whose heights
 * overlap by more than a quarter), from the top, each row from the left.
 */
export function readingRows<T extends { box: Box }>(boxes: readonly T[]): T[][] {
  const sorted = [...boxes].sort((a, b) => a.box.y + a.box.h / 2 - (b.box.y + b.box.h / 2));
  const rows: Array<{ top: number; bottom: number; least: number; members: T[] }> = [];
  for (const one of sorted) {
    const row = rows[rows.length - 1];
    const top = one.box.y;
    const bottom = one.box.y + one.box.h;
    if (row) {
      const overlap = Math.min(row.bottom, bottom) - Math.max(row.top, top);
      if (overlap > 0.25 * Math.min(row.least, one.box.h)) {
        row.members.push(one);
        row.top = Math.min(row.top, top);
        row.bottom = Math.max(row.bottom, bottom);
        row.least = Math.min(row.least, one.box.h);
        continue;
      }
    }
    rows.push({ top, bottom, least: one.box.h, members: [one] });
  }
  return rows.map((row) => row.members.sort((a, b) => a.box.x - b.box.x));
}

/** The frame round the boxes. */
function frameOf(boxes: readonly Box[]): Box {
  const left = Math.min(...boxes.map((b) => b.x));
  const top = Math.min(...boxes.map((b) => b.y));
  const right = Math.max(...boxes.map((b) => b.x + b.w));
  const bottom = Math.max(...boxes.map((b) => b.y + b.h));
  return boxOf(left, top, Math.max(1, right - left), Math.max(1, bottom - top));
}

/**
 * Makes the chosen boxes into a list, as one change. The boxes keep their
 * ids and become its parts, in reading order, so their steps and "Lær mer"
 * content stay with them; the first line of each is its heading and the rest
 * the text under it. The lines and arrows between them are taken away (a
 * process draws its own). How the list stands is guessed: one row is a row,
 * or a process when there were arrows or lines between the boxes; one column
 * is a list below each other, or a process down; otherwise a grid. The frame
 * is round the boxes, the colour that of the first box when a figure can
 * have it (`colors`), and the size of the text theirs when they all had the
 * same. Returns the new figure, or nothing when the elements cannot be made
 * into a list.
 */
export function makeList(
  scene: Pick<Scene, 'elements' | 'timeline'>,
  ids: readonly string[],
  newId: () => string,
  colors: readonly PaletteColor[],
): FigureElement | undefined {
  const can = listable(scene, ids);
  if (!can.ok) return undefined;
  const rows = readingRows(can.boxes);
  const order = rows.flat();
  const arrows = can.lines.length > 0;
  const figure: FigureElement = {
    id: newId(),
    type: 'figure',
    template: 'list',
    items: [],
    box: frameOf(order.map((box) => box.box)),
  };
  if (rows.length === 1) {
    if (arrows) figure.template = 'process';
    else figure.arrangement = 'row';
  } else if (rows.every((row) => row.length === 1)) {
    if (arrows) {
      figure.template = 'process';
      figure.direction = 'down';
    }
  } else figure.arrangement = 'grid';
  const fill = order[0]!.fill;
  if (fill && colors.includes(fill)) figure.color = fill;
  const sizes = new Set(order.map((box) => box.fontSize));
  const size = order[0]!.fontSize;
  if (sizes.size === 1 && size !== undefined) figure.fontSize = size;

  for (const box of order) {
    const item: FigureItem = { id: newId(), text: '' };
    setBoxLines(item, box.content ? linesOf(box.content) : []);
    figure.items.push(item);
    box.of = { figure: figure.id, part: `box:${item.id}` };
    // What the figure decides is its own from now on; the rest is the box's.
    delete box.group;
    delete box.textRotation;
    delete box.textInset;
    delete box.lineHeight;
  }
  // The figure lies behind its boxes.
  const first = Math.min(...order.map((box) => scene.elements.indexOf(box)));
  scene.elements.splice(first, 0, figure);
  const gone = new Set(can.lines.map((line) => line.id));
  scene.elements = scene.elements.filter((el) => !gone.has(el.id));
  for (const step of scene.timeline) {
    step.actions = step.actions.filter((action) => !gone.has(action.target));
  }
  scene.timeline = scene.timeline.filter(stepStands);
  return figure;
}
