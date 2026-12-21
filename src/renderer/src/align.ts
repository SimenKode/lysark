// Lining up the chosen elements, and spreading them evenly, as the row of
// buttons in Figma or PowerPoint does («Juster til venstre», «Fordel jevnt
// bortover» and the rest, at the top of the «Element» tab). The buttons only
// move boxes, as dragging does: what the store's `update` lays out after
// every change (marks after their picture, a figure after its form, a
// fastened line after what it is fastened to) stays the one rule.
import type { Box, Element, Scene } from '../../shared/format/schema';
import { isLine, letGoMoved, membersOf, unionBox } from '../../shared/layout/groups';
import { figureOf } from '../../shared/layout/templates';

export type AlignHow = 'left' | 'centre' | 'right' | 'top' | 'middle' | 'bottom';
export type SpreadHow = 'across' | 'down';

/** What is moved as one: the elements, and the upright frame round them. */
export interface Unit {
  ids: string[];
  frame: Box;
}

/** A unit to be moved, and how far. */
export interface Move {
  ids: string[];
  dx: number;
  dy: number;
}

/** Marks and legends go with their picture, and are never lined up by themselves when it is chosen. */
function followsPicture(el: Element, chosen: ReadonlySet<string>): boolean {
  return (el.type === 'mark' || el.type === 'legend') && chosen.has(el.on);
}

/**
 * What the chosen elements are lined up as: a whole group (a figure with a
 * form is one) is one unit, framed together; anything else chosen is a unit
 * by itself. Left out, because something else lays them: a mark or a legend
 * whose picture is chosen, a line with both ends fastened, and a part of a
 * figure with a form (other than the nodes of a network, which the lecturer
 * places) when the whole figure is not chosen.
 */
export function unitsOf(scene: Pick<Scene, 'elements'>, ids: readonly string[]): Unit[] {
  const chosen = new Set(ids);
  const units: Unit[] = [];
  const done = new Set<string>();
  for (const el of scene.elements) {
    if (!chosen.has(el.id) || done.has(el.id) || followsPicture(el, chosen)) continue;
    const mates = el.group ? membersOf(scene, el.group) : [];
    if (mates.length > 0 && mates.every((m) => chosen.has(m.id))) {
      for (const m of mates) done.add(m.id);
      units.push({ ids: mates.map((m) => m.id), frame: unionBox(mates.map((m) => m.box)) });
      continue;
    }
    done.add(el.id);
    if (isLine(el) && el.startAt !== undefined && el.endAt !== undefined) continue;
    const figure = el.of ? figureOf(scene, el) : undefined;
    if (figure && figure.template !== 'network') continue;
    units.push({ ids: [el.id], frame: unionBox([el.box]) });
  }
  return units;
}

/**
 * How the chosen elements are to move to line up: several to the frame
 * round them all, one (or one group) to the slide. Only what moves is
 * listed, by whole pixels; an empty list means nothing would change.
 */
export function alignMoves(
  scene: Pick<Scene, 'elements'>,
  ids: readonly string[],
  how: AlignHow,
  stage: { width: number; height: number },
): Move[] {
  const units = unitsOf(scene, ids);
  if (units.length === 0) return [];
  const to: Box =
    units.length === 1
      ? { x: 0, y: 0, w: stage.width, h: stage.height, rotation: 0 }
      : unionBox(units.map((u) => u.frame));
  const moves: Move[] = [];
  for (const unit of units) {
    const f = unit.frame;
    let dx = 0;
    let dy = 0;
    if (how === 'left') dx = to.x - f.x;
    else if (how === 'centre') dx = to.x + to.w / 2 - (f.x + f.w / 2);
    else if (how === 'right') dx = to.x + to.w - (f.x + f.w);
    else if (how === 'top') dy = to.y - f.y;
    else if (how === 'middle') dy = to.y + to.h / 2 - (f.y + f.h / 2);
    else dy = to.y + to.h - (f.y + f.h);
    dx = Math.round(dx);
    dy = Math.round(dy);
    if (dx !== 0 || dy !== 0) moves.push({ ids: unit.ids, dx, dy });
  }
  return moves;
}

/**
 * How three or more chosen units are to move to lie with equal gaps along
 * the axis: the two outermost stay where they are, and the others are laid
 * between them in the order they have along that axis.
 */
export function spreadMoves(
  scene: Pick<Scene, 'elements'>,
  ids: readonly string[],
  how: SpreadHow,
): Move[] {
  const units = unitsOf(scene, ids);
  if (units.length < 3) return [];
  const across = how === 'across';
  const start = (f: Box): number => (across ? f.x : f.y);
  const length = (f: Box): number => (across ? f.w : f.h);
  const order = units
    .map((unit, index) => ({ unit, index }))
    .sort(
      (a, b) =>
        start(a.unit.frame) +
          length(a.unit.frame) / 2 -
          (start(b.unit.frame) + length(b.unit.frame) / 2) ||
        start(a.unit.frame) - start(b.unit.frame) ||
        a.index - b.index,
    )
    .map((o) => o.unit);
  const first = order[0]!.frame;
  const last = order[order.length - 1]!.frame;
  const span = start(last) + length(last) - start(first);
  const filled = order.reduce((sum, unit) => sum + length(unit.frame), 0);
  const gap = (span - filled) / (order.length - 1);
  const moves: Move[] = [];
  let at = start(first) + length(first) + gap;
  for (const unit of order.slice(1, -1)) {
    const shift = Math.round(at - start(unit.frame));
    if (shift !== 0) moves.push({ ids: unit.ids, dx: across ? shift : 0, dy: across ? 0 : shift });
    at += length(unit.frame) + gap;
  }
  return moves;
}

/**
 * Moves the units on the slide, with the marks and the legend of a picture
 * among them, as a drag does; a line moved without what it is fastened to
 * is let go from it, as when it is dragged.
 */
export function applyMoves(scene: Pick<Scene, 'elements'>, moves: readonly Move[]): void {
  const moved: string[] = [];
  for (const move of moves) {
    const ids = new Set(move.ids);
    for (const el of scene.elements) {
      if (!ids.has(el.id) && !followsPicture(el, ids)) continue;
      el.box.x += move.dx;
      el.box.y += move.dy;
      moved.push(el.id);
    }
  }
  letGoMoved(scene, moved);
}
