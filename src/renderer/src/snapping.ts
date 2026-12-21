// Where something that is moved or changed in size on the slide comes to
// rest when it is near something it can be lined up with, and what is drawn
// to show it, the way a lecturer who knows Figma expects: guides along the
// edges and middles of the other elements and of the slide, small crosses
// where they meet, and the gaps that are equal, with their size. Pure
// arithmetic on upright boxes: no DOM and no store. The stage asks it while
// the pointer moves (Stage.tsx); Alt, which switches it all off, is the
// stage's business. Lines and their points snap by rules of their own
// (`snapPathPoint` in src/shared/layout/groups.ts).
import type { Element } from '../../shared/format/schema';
import { unionBox } from '../../shared/layout/groups';

/** An upright box, in stage pixels. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Axis = 'x' | 'y';
/** A line of a box along one axis: its start (left or top), its middle, or its end (right or bottom). */
export type Edge = 'start' | 'middle' | 'end';

/** What can be lined up with. */
export interface Targets {
  /** The upright boxes of the other elements on the slide: what is not being moved. */
  others: readonly Rect[];
  /** The size of the slide. */
  width: number;
  height: number;
  /** Lines that run across the whole slide: the theme's column starts and ends (x) and its margins (y). */
  grid: { x: readonly number[]; y: readonly number[] };
}

/** A guide: a thin line at `at` along the axis (for x, a line straight down), from `from` to `to`. */
export interface Guide {
  axis: Axis;
  at: number;
  from: number;
  to: number;
}

/** A small cross where an edge or a middle lies on a guide. */
export interface Cross {
  x: number;
  y: number;
}

/**
 * A gap that is equal to another, drawn as a short bar between two boxes:
 * along the axis from `from` to `to`, at `across` on the other axis, with
 * its size in whole stage pixels.
 */
export interface GapMark {
  axis: Axis;
  from: number;
  to: number;
  across: number;
  size: number;
}

/** What is drawn while something is moved: guides, crosses and equal gaps. */
export interface Marks {
  guides: Guide[];
  crosses: Cross[];
  gaps: GapMark[];
}

export const EDGES: readonly Edge[] = ['start', 'middle', 'end'];

/** How close an alignment must be, after the box has been put on whole pixels, to be shown as holding. */
const EXACT = 0.5;
/** Equal gaps may differ by a pixel: a gap of an odd number of pixels cannot be halved on whole pixels. */
const EQUAL_GAP = 1;
/** Distances this close count as a tie. */
const TIE = 1e-6;

/** What a target is: at a tie, an element wins over equal spacing, the slide and the theme's columns and margins. */
type Kind = 'element' | 'spacing' | 'slide' | 'grid';
const RANK: Record<Kind, number> = { element: 0, spacing: 1, slide: 2, grid: 3 };

const other = (axis: Axis): Axis => (axis === 'x' ? 'y' : 'x');
const startOf = (r: Rect, axis: Axis): number => (axis === 'x' ? r.x : r.y);
const lengthOf = (r: Rect, axis: Axis): number => (axis === 'x' ? r.w : r.h);
const endOf = (r: Rect, axis: Axis): number => startOf(r, axis) + lengthOf(r, axis);
const sizeOf = (t: Targets, axis: Axis): number => (axis === 'x' ? t.width : t.height);

/** Where an edge of a box lies along an axis. */
export function edgeOf(r: Rect, axis: Axis, edge: Edge): number {
  const start = startOf(r, axis);
  const length = lengthOf(r, axis);
  return edge === 'start' ? start : edge === 'middle' ? start + length / 2 : start + length;
}

/** True when two boxes share some of their extent along an axis. */
function overlaps(a: Rect, b: Rect, axis: Axis): boolean {
  return startOf(a, axis) < endOf(b, axis) && startOf(b, axis) < endOf(a, axis);
}

/** Every line along an axis that something can be lined up with, and what kind of line it is. */
function lineTargets(targets: Targets, axis: Axis): Array<{ at: number; kind: Kind }> {
  const size = sizeOf(targets, axis);
  return [
    ...targets.others.flatMap((r) =>
      EDGES.map((edge) => ({ at: edgeOf(r, axis, edge), kind: 'element' as const })),
    ),
    { at: 0, kind: 'slide' as const },
    { at: size / 2, kind: 'slide' as const },
    { at: size, kind: 'slide' as const },
    ...targets.grid[axis].map((at) => ({ at, kind: 'grid' as const })),
  ];
}

/** The other boxes in the same row as the box (for x) or the same column (for y). */
function rowOf(r: Rect, others: readonly Rect[], axis: Axis): Rect[] {
  return others.filter((o) => overlaps(o, r, other(axis)));
}

/**
 * The nearest box before the box along the axis, and the nearest after it,
 * among those in its row. `slack` lets a neighbour reach a little into the
 * box, so that a box dragged a few pixels too far still finds it.
 */
function neighbours(
  r: Rect,
  row: readonly Rect[],
  axis: Axis,
  slack: number,
): { before?: Rect; after?: Rect } {
  const middle = edgeOf(r, axis, 'middle');
  let before: Rect | undefined;
  let after: Rect | undefined;
  for (const o of row) {
    if (endOf(o, axis) <= startOf(r, axis) + slack && edgeOf(o, axis, 'middle') < middle) {
      if (!before || endOf(o, axis) > endOf(before, axis)) before = o;
    }
    if (startOf(o, axis) >= endOf(r, axis) - slack && edgeOf(o, axis, 'middle') > middle) {
      if (!after || startOf(o, axis) < startOf(after, axis)) after = o;
    }
  }
  return { before, after };
}

/** The gaps between boxes of a row that lie side by side: each box and the nearest one after it that it shares a row with. */
function gapsIn(row: readonly Rect[], axis: Axis): Array<{ a: Rect; b: Rect; size: number }> {
  const gaps: Array<{ a: Rect; b: Rect; size: number }> = [];
  for (const a of row) {
    let b: Rect | undefined;
    for (const o of row) {
      if (o === a || startOf(o, axis) < endOf(a, axis) || !overlaps(o, a, other(axis))) continue;
      if (!b || startOf(o, axis) < startOf(b, axis)) b = o;
    }
    if (b && startOf(b, axis) - endOf(a, axis) >= 1) {
      gaps.push({ a, b, size: startOf(b, axis) - endOf(a, axis) });
    }
  }
  return gaps;
}

/**
 * Where the box may start along the axis for its gaps to be equal: midway
 * between its neighbours, or at a gap from one of them that the row has
 * already between two of its boxes.
 */
function spacingOffers(r: Rect, others: readonly Rect[], axis: Axis, slack: number): number[] {
  const row = rowOf(r, others, axis);
  const { before, after } = neighbours(r, row, axis, slack);
  const length = lengthOf(r, axis);
  const offers: number[] = [];
  if (before && after) {
    const start = (endOf(before, axis) + startOf(after, axis) - length) / 2;
    if (start - endOf(before, axis) >= 1) offers.push(start);
  }
  for (const gap of gapsIn(row, axis)) {
    if (before) offers.push(endOf(before, axis) + gap.size);
    if (after) offers.push(startOf(after, axis) - gap.size - length);
  }
  return offers;
}

/** The nearest of the candidates within reach, an element first at a tie. */
function nearest(
  candidates: Iterable<{ shift: number; kind: Kind }>,
  threshold: number,
): number | null {
  let best: { shift: number; kind: Kind } | null = null;
  for (const c of candidates) {
    if (Math.abs(c.shift) > threshold) continue;
    const d = Math.abs(c.shift);
    if (
      !best ||
      d < Math.abs(best.shift) - TIE ||
      (Math.abs(d - Math.abs(best.shift)) <= TIE && RANK[c.kind] < RANK[best.kind])
    ) {
      best = c;
    }
  }
  return best ? best.shift : null;
}

/** How far the box is to be shifted along one axis to line up with what is nearest, or 0. */
function shiftAlong(r: Rect, targets: Targets, axis: Axis, threshold: number): number {
  const lines = lineTargets(targets, axis);
  const candidates: Array<{ shift: number; kind: Kind }> = [];
  for (const edge of EDGES) {
    const at = edgeOf(r, axis, edge);
    for (const line of lines) candidates.push({ shift: line.at - at, kind: line.kind });
  }
  for (const start of spacingOffers(r, targets.others, axis, threshold)) {
    candidates.push({ shift: start - startOf(r, axis), kind: 'spacing' });
  }
  return nearest(candidates, threshold) ?? 0;
}

/**
 * How far a box that is being moved is to be shifted to line up: its left,
 * middle or right with an edge or the middle of another element, of the
 * slide, or with a column; its top, middle or bottom likewise, with the
 * margins; or so that its gaps to its neighbours are equal. The nearest
 * within `threshold` wins, along each axis by itself. An axis that is not
 * free (Shift keeps a move to one axis) is not shifted.
 */
export function snapMove(
  r: Rect,
  targets: Targets,
  threshold: number,
  free: { x: boolean; y: boolean } = { x: true, y: true },
): { dx: number; dy: number } {
  return {
    dx: free.x ? shiftAlong(r, targets, 'x', threshold) : 0,
    dy: free.y ? shiftAlong(r, targets, 'y', threshold) : 0,
  };
}

/**
 * Where an edge that is being dragged (to change the size of a box) comes
 * to rest: on the nearest edge or middle of another element, of the slide,
 * or on a column or a margin, within `threshold`; null when nothing is near.
 */
export function snapEdge(
  value: number,
  axis: Axis,
  targets: Targets,
  threshold: number,
): number | null {
  const shift = nearest(
    lineTargets(targets, axis).map((line) => ({ shift: line.at - value, kind: line.kind })),
    threshold,
  );
  return shift === null ? null : value + shift;
}

/**
 * Where a guide along the axis meets the outline of a box, as crosses: at
 * the two corners of an edge that lies on it, or, for a middle, where it
 * goes in and out of the box (never over what the box holds).
 */
function crossesOn(r: Rect, axis: Axis, at: number): Cross[] {
  const across = other(axis);
  return [startOf(r, across), endOf(r, across)].map((p) =>
    axis === 'x' ? { x: at, y: p } : { x: p, y: at },
  );
}

/** One bar for a gap between two boxes that lie after each other along the axis. */
function gapMark(a: Rect, b: Rect, axis: Axis): GapMark {
  const across = other(axis);
  const from = Math.max(startOf(a, across), startOf(b, across));
  const to = Math.min(endOf(a, across), endOf(b, across));
  return {
    axis,
    from: endOf(a, axis),
    to: startOf(b, axis),
    across: (from + to) / 2,
    size: Math.round(startOf(b, axis) - endOf(a, axis)),
  };
}

/**
 * What holds for a box where it now lies, to be drawn: every edge or middle
 * of it (among `lines`) that lies on an edge or the middle of another
 * element, of the slide, or on a column or margin, as a guide; and, with
 * `spacing`, every gap of it that is equal to the gap on its other side or
 * to a gap its row already has, as bars with their size.
 *
 * A guide to elements runs from the far side of the box to the far side of
 * every element on the same line; a guide to the slide, a column or a
 * margin runs across the whole slide.
 */
export function marksAt(
  r: Rect,
  targets: Targets,
  lines: Readonly<Record<Axis, readonly Edge[]>>,
  spacing: boolean,
): Marks {
  const guides: Guide[] = [];
  const crosses: Cross[] = [];
  const gaps: GapMark[] = [];
  for (const axis of ['x', 'y'] as const) {
    const across = other(axis);
    const size = sizeOf(targets, axis);
    for (const edge of lines[axis]) {
      const at = edgeOf(r, axis, edge);
      // Every other element with an edge or its middle on the same line.
      const met = targets.others.filter((o) =>
        EDGES.some((e) => Math.abs(edgeOf(o, axis, e) - at) <= EXACT),
      );
      const whole =
        [0, size / 2, size].some((line) => Math.abs(line - at) <= EXACT) ||
        targets.grid[axis].some((line) => Math.abs(line - at) <= EXACT);
      if (met.length === 0 && !whole) continue;
      if (met.length > 0) {
        const boxes = [r, ...met];
        guides.push({
          axis,
          at,
          from: Math.min(...boxes.map((b) => startOf(b, across))),
          to: Math.max(...boxes.map((b) => endOf(b, across))),
        });
        for (const o of met) crosses.push(...crossesOn(o, axis, at));
      }
      if (whole) guides.push({ axis, at, from: 0, to: sizeOf(targets, across) });
      crosses.push(...crossesOn(r, axis, at));
    }
    if (spacing) gaps.push(...equalGaps(r, targets.others, axis));
  }
  return { guides: mergeGuides(guides), crosses: uniqueCrosses(crosses), gaps };
}

/** The gaps of the box that are equal to the one on its other side, or to one its row has already. */
function equalGaps(r: Rect, others: readonly Rect[], axis: Axis): GapMark[] {
  const row = rowOf(r, others, axis);
  const { before, after } = neighbours(r, row, axis, EXACT);
  const marks: GapMark[] = [];
  const add = (mark: GapMark): void => {
    if (!marks.some((m) => m.from === mark.from && m.to === mark.to && m.across === mark.across)) {
      marks.push(mark);
    }
  };
  const gapBefore = before ? startOf(r, axis) - endOf(before, axis) : undefined;
  const gapAfter = after ? startOf(after, axis) - endOf(r, axis) : undefined;
  if (
    gapBefore !== undefined &&
    gapAfter !== undefined &&
    gapBefore >= 1 &&
    gapAfter >= 1 &&
    Math.abs(gapBefore - gapAfter) <= EQUAL_GAP
  ) {
    add(gapMark(before!, r, axis));
    add(gapMark(r, after!, axis));
  }
  for (const gap of gapsIn(row, axis)) {
    if (gapBefore !== undefined && gapBefore >= 1 && Math.abs(gapBefore - gap.size) <= EQUAL_GAP) {
      add(gapMark(before!, r, axis));
      add(gapMark(gap.a, gap.b, axis));
    }
    if (gapAfter !== undefined && gapAfter >= 1 && Math.abs(gapAfter - gap.size) <= EQUAL_GAP) {
      add(gapMark(r, after!, axis));
      add(gapMark(gap.a, gap.b, axis));
    }
  }
  return marks;
}

/** Guides on the same line become one, as long as all of them. */
function mergeGuides(guides: readonly Guide[]): Guide[] {
  const merged: Guide[] = [];
  for (const g of guides) {
    const same = merged.find((m) => m.axis === g.axis && Math.abs(m.at - g.at) <= EXACT);
    if (same) {
      same.from = Math.min(same.from, g.from);
      same.to = Math.max(same.to, g.to);
    } else merged.push({ ...g });
  }
  return merged;
}

function uniqueCrosses(crosses: readonly Cross[]): Cross[] {
  const seen = new Set<string>();
  return crosses.filter((c) => {
    const key = `${Math.round(c.x * 2)},${Math.round(c.y * 2)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** The upright box round an element, turned or not. */
export function uprightOf(el: Pick<Element, 'box'>): Rect {
  const { x, y, w, h } = unionBox([el.box]);
  return { x, y, w, h };
}

/**
 * What is moved along with the elements given, and is therefore no target
 * for them: the marks and the legend of a picture, the parts of a figure,
 * and every line that is fastened to any of these (and the lines fastened
 * to those lines).
 */
export function movingWith(elements: readonly Element[], ids: Iterable<string>): Set<string> {
  const moving = new Set(ids);
  let grew = true;
  while (grew) {
    grew = false;
    for (const el of elements) {
      if (moving.has(el.id)) continue;
      const follows =
        ((el.type === 'mark' || el.type === 'legend') && moving.has(el.on)) ||
        (el.of !== undefined && moving.has(el.of.figure)) ||
        (el.type === 'shape' &&
          ((el.startAt !== undefined && moving.has(el.startAt)) ||
            (el.endAt !== undefined && moving.has(el.endAt))));
      if (follows) {
        moving.add(el.id);
        grew = true;
      }
    }
  }
  return moving;
}

/**
 * What the elements given can be lined up with on their slide: every other
 * element that does not move with them, by its upright box, whether it is
 * shown at the step or not. The frame of a figure with a form shows
 * nothing and is left out; its parts are there.
 */
export function targetsFor(
  elements: readonly Element[],
  ids: Iterable<string>,
  stage: { width: number; height: number },
  grid: { x: readonly number[]; y: readonly number[] },
): Targets {
  const moving = movingWith(elements, ids);
  return {
    others: elements.filter((el) => !moving.has(el.id) && el.type !== 'figure').map(uprightOf),
    width: stage.width,
    height: stage.height,
    grid,
  };
}
