// Lining the chosen elements up and spreading them evenly
// (src/renderer/src/align.ts): several to the frame round them, one to the
// slide, a group as one, and only boxes moved, the rest laid by the store's
// rules as after a drag. The boxes are test boxes, not subject matter.
import { describe, expect, it } from 'vitest';
import { newScene, richText } from '../src/shared/format/factory';
import type { Element, Scene, ShapeElement } from '../src/shared/format/schema';
import { connect, followFigures, groupElements } from '../src/shared/layout/groups';
import { addMark, followMarks } from '../src/shared/layout/marks';
import { alignMoves, applyMoves, spreadMoves, unitsOf, type Move } from '../src/renderer/src/align';

const STAGE = { width: 1920, height: 1080 };
let counter = 0;
const newId = (): string => `x_${++counter}`;

function box(id: string, x: number, y: number, w = 200, h = 100): ShapeElement {
  return {
    id,
    type: 'shape',
    geometry: 'rect',
    fill: 'lilla',
    content: richText(id.toUpperCase()),
    box: { x, y, w, h, rotation: 0 },
  };
}

function slide(...elements: Element[]): Scene {
  const scene = newScene('content', 'A');
  scene.elements.push(...elements);
  return scene;
}

const at = (scene: Scene, id: string) => {
  const { x, y } = scene.elements.find((el) => el.id === id)!.box;
  return { x, y };
};

/** What the store does after a change: marks after their picture, fastened lines after what they are fastened to. */
function apply(scene: Scene, moves: Move[]): void {
  applyMoves(scene, moves);
  followMarks(scene);
  followFigures(scene);
}

describe('lining up', () => {
  it('lines several up to the frame round them all', () => {
    const scene = slide(box('a', 100, 100), box('b', 300, 400, 300), box('c', 700, 250, 100));
    const ids = ['a', 'b', 'c'];
    const left = structuredClone(scene);
    apply(left, alignMoves(left, ids, 'left', STAGE));
    expect(ids.map((id) => at(left, id).x)).toEqual([100, 100, 100]);
    expect(ids.map((id) => at(left, id).y)).toEqual([100, 400, 250]);

    const right = structuredClone(scene);
    apply(right, alignMoves(right, ids, 'right', STAGE));
    // The frame ends at 800: every right edge goes there.
    expect(ids.map((id) => at(right, id).x)).toEqual([600, 500, 700]);

    const centre = structuredClone(scene);
    apply(centre, alignMoves(centre, ids, 'centre', STAGE));
    // The frame runs from 100 to 800; its middle is 450.
    expect(ids.map((id) => at(centre, id).x)).toEqual([350, 300, 400]);

    const bottom = structuredClone(scene);
    apply(bottom, alignMoves(bottom, ids, 'bottom', STAGE));
    expect(ids.map((id) => at(bottom, id).y)).toEqual([400, 400, 400]);

    const middle = structuredClone(scene);
    apply(middle, alignMoves(middle, ids, 'middle', STAGE));
    // From 100 to 500: the middle is 300.
    expect(ids.map((id) => at(middle, id).y)).toEqual([250, 250, 250]);
  });

  it('lines one element up to the slide', () => {
    const scene = slide(box('a', 100, 100, 200, 100));
    apply(scene, alignMoves(scene, ['a'], 'centre', STAGE));
    expect(at(scene, 'a')).toEqual({ x: 860, y: 100 });
    apply(scene, alignMoves(scene, ['a'], 'bottom', STAGE));
    expect(at(scene, 'a')).toEqual({ x: 860, y: 980 });
  });

  it('does nothing, and says so, when they are lined up already', () => {
    const scene = slide(box('a', 100, 100), box('b', 100, 400));
    expect(alignMoves(scene, ['a', 'b'], 'left', STAGE)).toEqual([]);
    expect(alignMoves(scene, ['a', 'b'], 'top', STAGE)).toHaveLength(1);
    expect(alignMoves(scene, [], 'left', STAGE)).toEqual([]);
  });

  it('moves a whole group as one, and a part of a group by itself', () => {
    const scene = slide(box('a', 100, 100), box('b', 400, 300), box('c', 800, 600));
    groupElements(scene, ['a', 'b'], newId);
    expect(unitsOf(scene, ['a', 'b', 'c']).map((u) => u.ids)).toEqual([['a', 'b'], ['c']]);
    expect(unitsOf(scene, ['a', 'c']).map((u) => u.ids)).toEqual([['a'], ['c']]);

    // The group alone is lined up to the slide, as one.
    const alone = structuredClone(scene);
    apply(alone, alignMoves(alone, ['a', 'b'], 'left', STAGE));
    expect(at(alone, 'a').x).toBe(0);
    expect(at(alone, 'b').x).toBe(300);

    // With another: the group keeps its shape, its frame's top goes to the top of all.
    const both = structuredClone(scene);
    apply(both, alignMoves(both, ['a', 'b', 'c'], 'bottom', STAGE));
    expect(at(both, 'a').y).toBe(400);
    expect(at(both, 'b').y).toBe(600);
    expect(at(both, 'c').y).toBe(600);
  });

  it('leaves a line fastened at both ends to follow its boxes', () => {
    const scene = slide(box('a', 100, 100), box('b', 600, 500));
    const arrow = connect(scene, 'a', 'b', newId)!;
    const ids = ['a', 'b', arrow.id];
    expect(unitsOf(scene, ids).map((u) => u.ids)).toEqual([['a'], ['b']]);
    apply(scene, alignMoves(scene, ids, 'top', STAGE));
    expect(at(scene, 'b').y).toBe(100);
    const line = scene.elements.find((el) => el.id === arrow.id) as ShapeElement;
    expect(line.startAt).toBe('a');
    expect(line.endAt).toBe('b');
    // The arrow lies where its boxes say.
    expect(followFigures(structuredClone(scene))).toBe(false);
  });

  it('takes the marks of a picture with it, and never lines them up by themselves', () => {
    const scene = slide(box('a', 1200, 100), {
      id: 'p',
      type: 'image',
      asset: 'a_x',
      alt: '',
      box: { x: 100, y: 500, w: 400, h: 300, rotation: 0 },
    });
    const mark = addMark(scene, 'p', newId)!;
    followMarks(scene);
    const before = structuredClone(scene.elements.find((el) => el.id === mark.id)!.box);
    expect(unitsOf(scene, ['p', mark.id, 'a']).map((u) => u.ids)).toEqual([['a'], ['p']]);
    apply(scene, alignMoves(scene, ['p', mark.id, 'a'], 'top', STAGE));
    expect(at(scene, 'p').y).toBe(100);
    expect(scene.elements.find((el) => el.id === mark.id)!.box.y).toBe(before.y - 400);
  });
});

describe('spreading evenly', () => {
  it('keeps the outermost two, and makes the gaps between the others equal', () => {
    const scene = slide(
      box('a', 100, 100, 200),
      box('c', 1300, 120, 200),
      box('b', 400, 140, 100),
      box('d', 900, 160, 300),
    );
    const ids = ['a', 'b', 'c', 'd'];
    apply(scene, spreadMoves(scene, ids, 'across'));
    // From 100 to 1500, with 800 filled: three gaps of 200.
    expect(ids.map((id) => at(scene, id).x)).toEqual([100, 500, 1300, 800]);
    // Up and down, nothing moved.
    expect(ids.map((id) => at(scene, id).y)).toEqual([100, 140, 120, 160]);
    expect(spreadMoves(scene, ids, 'across')).toEqual([]);
  });

  it('spreads down too, and needs three', () => {
    const scene = slide(box('a', 100, 100), box('b', 400, 250), box('c', 700, 700));
    expect(spreadMoves(scene, ['a', 'b'], 'down')).toEqual([]);
    apply(scene, spreadMoves(scene, ['a', 'b', 'c'], 'down'));
    // From 100 to 800, with 300 filled: two gaps of 200.
    expect(at(scene, 'b').y).toBe(400);
  });
});
