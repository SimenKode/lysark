// Lining up what is moved on the slide (src/renderer/src/snapping.ts): to
// the edges and middles of other elements and of the slide, to the theme's
// columns, and to equal gaps; what is drawn to show it; and what counts as
// something to line up with. The boxes are test boxes, not subject matter.
import { describe, expect, it } from 'vitest';
import type { Element } from '../src/shared/format/schema';
import {
  marksAt,
  movingWith,
  snapEdge,
  snapMove,
  targetsFor,
  uprightOf,
  type Rect,
  type Targets,
} from '../src/renderer/src/snapping';

const ALL = { x: ['start', 'middle', 'end'], y: ['start', 'middle', 'end'] } as const;

function targets(others: Rect[], grid: { x?: number[]; y?: number[] } = {}): Targets {
  return { others, width: 1920, height: 1080, grid: { x: grid.x ?? [], y: grid.y ?? [] } };
}

const moved = (r: Rect, shift: { dx: number; dy: number }): Rect => ({
  ...r,
  x: r.x + shift.dx,
  y: r.y + shift.dy,
});

describe('lining up a box that is moved', () => {
  it('puts its edge on the edge of another element', () => {
    const a = { x: 400, y: 100, w: 200, h: 100 };
    const shift = snapMove({ x: 404, y: 600, w: 120, h: 50 }, targets([a]), 8);
    expect(shift).toEqual({ dx: -4, dy: 0 });
  });

  it('puts its middle exactly on the middle of another element, and shows a guide through both', () => {
    const a = { x: 400, y: 100, w: 200, h: 100 };
    const r = { x: 446, y: 600, w: 100, h: 50 };
    const shift = snapMove(r, targets([a]), 8);
    expect(shift).toEqual({ dx: 4, dy: 0 });
    const marks = marksAt(moved(r, shift), targets([a]), ALL, true);
    // From the far side of the moved box to the far side of the other.
    expect(marks.guides).toEqual([{ axis: 'x', at: 500, from: 100, to: 650 }]);
    // A cross where the guide goes in and out of each box, never over what it holds.
    expect(marks.crosses).toEqual([
      { x: 500, y: 100 },
      { x: 500, y: 200 },
      { x: 500, y: 600 },
      { x: 500, y: 650 },
    ]);
    expect(marks.gaps).toEqual([]);
  });

  it('puts its middle on the middle of the slide, both ways, with guides across the slide', () => {
    const r = { x: 905, y: 487, w: 100, h: 100 };
    const shift = snapMove(r, targets([]), 8);
    expect(shift).toEqual({ dx: 5, dy: 3 });
    const marks = marksAt(moved(r, shift), targets([]), ALL, true);
    expect(marks.guides).toEqual([
      { axis: 'x', at: 960, from: 0, to: 1080 },
      { axis: 'y', at: 540, from: 0, to: 1920 },
    ]);
  });

  it('lines up with the edges of the slide and the columns', () => {
    expect(snapMove({ x: 6, y: 1000, w: 100, h: 74 }, targets([]), 8)).toEqual({ dx: -6, dy: 6 });
    expect(snapMove({ x: 255, y: 300, w: 100, h: 40 }, targets([], { x: [250] }), 8)).toEqual({
      dx: -5,
      dy: 0,
    });
  });

  it('lays it midway between two neighbours, and shows the two equal gaps', () => {
    const left = { x: 100, y: 300, w: 200, h: 100 };
    const right = { x: 900, y: 300, w: 200, h: 100 };
    const r = { x: 496, y: 300, w: 200, h: 100 };
    const shift = snapMove(r, targets([left, right]), 8);
    expect(shift).toEqual({ dx: 4, dy: 0 });
    const marks = marksAt(moved(r, shift), targets([left, right]), ALL, true);
    expect(marks.gaps).toEqual([
      { axis: 'x', from: 300, to: 500, across: 350, size: 200 },
      { axis: 'x', from: 700, to: 900, across: 350, size: 200 },
    ]);
  });

  it('lays it at a gap the row already has, and shows both gaps', () => {
    const a = { x: 100, y: 300, w: 100, h: 100 };
    const b = { x: 250, y: 300, w: 100, h: 100 };
    const r = { x: 403, y: 300, w: 100, h: 100 };
    const shift = snapMove(r, targets([a, b]), 8);
    expect(shift).toEqual({ dx: -3, dy: 0 });
    const marks = marksAt(moved(r, shift), targets([a, b]), ALL, true);
    expect(marks.gaps).toEqual(
      expect.arrayContaining([
        { axis: 'x', from: 350, to: 400, across: 350, size: 50 },
        { axis: 'x', from: 200, to: 250, across: 350, size: 50 },
      ]),
    );
    expect(marks.gaps).toHaveLength(2);
  });

  it('finds equal gaps up and down too, among boxes in the same column', () => {
    const a = { x: 600, y: 100, w: 100, h: 100 };
    const b = { x: 600, y: 700, w: 100, h: 100 };
    const r = { x: 600, y: 402, w: 100, h: 100 };
    // Midway: (200 + 700 - 100) / 2 = 400.
    expect(snapMove(r, targets([a, b]), 8)).toEqual({ dx: 0, dy: -2 });
  });

  it('takes the nearest target', () => {
    const a = { x: 400, y: 100, w: 300, h: 50 };
    const b = { x: 410, y: 800, w: 300, h: 50 };
    expect(snapMove({ x: 407, y: 450, w: 40, h: 40 }, targets([a, b]), 8).dx).toBe(3);
  });

  it('takes an element over a column at the same distance', () => {
    const a = { x: 510, y: 100, w: 300, h: 50 };
    const shift = snapMove({ x: 505, y: 450, w: 40, h: 40 }, targets([a], { x: [500] }), 8);
    expect(shift.dx).toBe(5);
  });

  it('leaves it where it is when nothing is near, and leaves an axis that is not free', () => {
    const a = { x: 400, y: 100, w: 200, h: 100 };
    expect(snapMove({ x: 700, y: 600, w: 120, h: 50 }, targets([a]), 8)).toEqual({ dx: 0, dy: 0 });
    expect(
      snapMove({ x: 404, y: 600, w: 120, h: 50 }, targets([a]), 8, { x: false, y: true }),
    ).toEqual({ dx: 0, dy: 0 });
  });

  it('shows every alignment that holds, not only the one it was lined up by', () => {
    const a = { x: 400, y: 100, w: 200, h: 50 };
    const b = { x: 300, y: 800, w: 200, h: 50 };
    const r = { x: 400, y: 490, w: 100, h: 100 };
    const marks = marksAt(r, targets([a, b]), ALL, true);
    expect(marks.guides).toEqual([
      // The left of the box, the left of A and the middle of B.
      { axis: 'x', at: 400, from: 100, to: 850 },
      // The right of the box, the middle of A and the right of B.
      { axis: 'x', at: 500, from: 100, to: 850 },
      // The middle of the box and of the slide.
      { axis: 'y', at: 540, from: 0, to: 1920 },
    ]);
  });
});

describe('lining up an edge that is dragged', () => {
  it('puts it on an edge or a middle near it, and nowhere when nothing is near', () => {
    const a = { x: 400, y: 100, w: 200, h: 100 };
    expect(snapEdge(597, 'x', targets([a]), 8)).toBe(600);
    expect(snapEdge(503, 'x', targets([a]), 8)).toBe(500);
    expect(snapEdge(146, 'y', targets([a]), 8)).toBe(150);
    expect(snapEdge(1075, 'y', targets([a]), 8)).toBe(1080);
    expect(snapEdge(700, 'x', targets([a]), 8)).toBeNull();
  });

  it('shows the guide of the edge that is dragged only', () => {
    const a = { x: 400, y: 100, w: 200, h: 100 };
    // The right edge lies on A's right; the left edge on A's left too, but that edge is not dragged.
    const marks = marksAt(
      { x: 400, y: 400, w: 200, h: 100 },
      targets([a]),
      { x: ['end'], y: [] },
      false,
    );
    expect(marks.guides).toEqual([{ axis: 'x', at: 600, from: 100, to: 500 }]);
  });
});

describe('what can be lined up with', () => {
  const el = (fields: Record<string, unknown>): Element =>
    ({ box: { x: 0, y: 0, w: 100, h: 100, rotation: 0 }, ...fields }) as unknown as Element;

  it('counts a turned element by the upright box round it', () => {
    const r = uprightOf({ box: { x: 0, y: 0, w: 100, h: 100, rotation: 45 } });
    expect(r.w).toBeCloseTo(100 * Math.SQRT2, 5);
    expect(r.x).toBeCloseTo(50 - 50 * Math.SQRT2, 5);
  });

  it('leaves out what moves along: marks, parts of a figure, fastened lines, and frames of figures', () => {
    const elements = [
      el({ id: 'p', type: 'image' }),
      el({ id: 'm', type: 'mark', on: 'p' }),
      el({ id: 'l', type: 'shape', geometry: 'arrow', startAt: 'p' }),
      el({ id: 't', type: 'shape', geometry: 'line', endAt: 'l' }),
      el({ id: 'f', type: 'figure' }),
      el({ id: 'fp', type: 'shape', geometry: 'rect', of: { figure: 'f', part: 'item:0' } }),
      el({
        id: 'b',
        type: 'shape',
        geometry: 'rect',
        box: { x: 300, y: 0, w: 50, h: 50, rotation: 0 },
      }),
    ];
    expect([...movingWith(elements, ['p'])].sort()).toEqual(['l', 'm', 'p', 't']);
    const found = targetsFor(elements, ['p'], { width: 1920, height: 1080 }, { x: [], y: [] });
    // The part of the figure stays (its figure is not moved); the figure's frame shows nothing.
    expect(found.others).toEqual([
      { x: 0, y: 0, w: 100, h: 100 },
      { x: 300, y: 0, w: 50, h: 50 },
    ]);
    expect(movingWith(elements, ['f']).has('fp')).toBe(true);
  });
});
