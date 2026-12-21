// @vitest-environment happy-dom
// Lists that work like SmartArt: where the boxes of a «Liste», a «Rad», a
// «Rutenett» and a «Syklus» stand in their frame; «Oppsett», which moves a
// figure between those, «Prosess» and «Lag» and keeps every box; a heading
// and text under it in every box; writing straight in the boxes (Enter,
// Backspace, Delete, Tab); loose boxes made into a list; and the hint of an
// empty box, which is never drawn for a student. Nothing here is real
// subject matter.
import { describe, expect, it } from 'vitest';
import { newProject, newScene, plainText, richText } from '../src/shared/format/factory';
import { migrateProject } from '../src/shared/format/migrate';
import {
  FORMAT_VERSION,
  LIST_ARRANGEMENTS,
  parseProject,
  type Box,
  type FigureElement,
  type ListArrangement,
  type Project,
  type Scene,
  type ShapeElement,
} from '../src/shared/format/schema';
import { followFigures } from '../src/shared/layout/groups';
import {
  ARRANGEMENTS,
  BOX_HINT,
  arrangementOf,
  boxLines,
  boxLook,
  boxText,
  cycleArrows,
  goToBox,
  gridColumns,
  joinWithNext,
  joinWithPrevious,
  linesOf,
  listBoxes,
  listable,
  makeList,
  offersList,
  readingRows,
  setArrangement,
  splitBox,
} from '../src/shared/layout/lists';
import { rowOrder } from '../src/shared/layout/rows';
import {
  NEW_LIST_SIZE,
  comeInWith,
  figureFontSize,
  followTemplates,
  newFigure,
  partOf,
  writePart,
} from '../src/shared/layout/templates';
import { SCENE_STRINGS, renderScene, type RenderContext } from '../src/shared/render/scene';
import { THEME_REN } from '../src/shared/theme/theme';
import { SERIES_ORDER } from '../src/shared/theme/palette';

let counter = 0;
const newId = (): string => `n${++counter}`;
const at = (x: number, y: number, w: number, h: number): Box => ({ x, y, w, h, rotation: 0 });
const FRAME = at(200, 240, 1300, 640);

/** What the store does after every change. */
function settle(scene: Scene): boolean {
  const a = followTemplates(scene);
  const b = followFigures(scene);
  return a || b;
}

/** A slide with one list, laid out as `arrangement`, with the headings given. */
function slide(
  arrangement: ListArrangement,
  texts: string[],
): { scene: Scene; figure: FigureElement } {
  const scene = newScene('content', 'A');
  const figure = newFigure('list', FRAME, newId, arrangement);
  figure.items = texts.map((text) => ({ id: newId(), text }));
  scene.elements.push(figure);
  settle(scene);
  return { scene, figure };
}

const boxesOf = (scene: Scene, figure: FigureElement): ShapeElement[] =>
  figure.items.map((item) => partOf(scene, figure.id, `box:${item.id}`) as ShapeElement);
const arrowsOf = (scene: Scene, figure: FigureElement): ShapeElement[] =>
  scene.elements.filter(
    (el): el is ShapeElement =>
      el.type === 'shape' && el.of?.figure === figure.id && el.geometry === 'arrow',
  );
const inside = (box: Box, frame: Box): boolean =>
  box.x >= frame.x - 0.5 &&
  box.y >= frame.y - 0.5 &&
  box.x + box.w <= frame.x + frame.w + 0.5 &&
  box.y + box.h <= frame.y + frame.h + 0.5;
const overlap = (a: Box, b: Box): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const distinct = (values: number[]): number[] =>
  [...new Set(values.map((v) => Math.round(v)))].sort((a, b) => a - b);
/** The gaps between neighbouring pieces along one axis. */
const gaps = (starts: number[], size: number): number[] =>
  distinct(starts)
    .slice(1)
    .map((start, i) => start - distinct(starts)[i]! - size);

describe('where the boxes of a list stand', () => {
  it('has the four ways a list can be laid out, and «Oppsett» has those, «Prosess» and «Lag»', () => {
    expect([...LIST_ARRANGEMENTS]).toEqual(['column', 'row', 'grid', 'cycle']);
    expect([...ARRANGEMENTS]).toEqual(['column', 'row', 'grid', 'process', 'cycle', 'layers']);
    expect([1, 2, 3, 4, 5, 6, 7, 8].map(gridColumns)).toEqual([1, 2, 3, 2, 3, 3, 3, 3]);
  });

  for (const arrangement of LIST_ARRANGEMENTS) {
    it(`lays 1 to 8 boxes out as a ${arrangement}, all the same size, evenly, inside the frame`, () => {
      for (let n = 1; n <= 8; n++) {
        const boxes = listBoxes(FRAME, n, arrangement);
        expect(boxes).toHaveLength(n);
        for (const box of boxes) {
          expect(inside(box, FRAME)).toBe(true);
          expect(box.w).toBeGreaterThan(20);
          expect(box.h).toBeGreaterThan(20);
        }
        // All the same size, and none on top of another.
        expect(new Set(boxes.map((box) => `${box.w}x${box.h}`)).size).toBe(1);
        for (let i = 0; i < n; i++) {
          for (let j = i + 1; j < n; j++) expect(overlap(boxes[i]!, boxes[j]!)).toBe(false);
        }
        const { w, h } = boxes[0]!;
        if (arrangement === 'column') {
          expect(new Set(boxes.map((box) => box.x)).size).toBe(1);
          expect(
            new Set(
              gaps(
                boxes.map((box) => box.y),
                h,
              ),
            ).size,
          ).toBeLessThanOrEqual(1);
          expect(boxes.map((box) => box.y)).toEqual(
            [...boxes.map((box) => box.y)].sort((a, b) => a - b),
          );
        }
        if (arrangement === 'row') {
          expect(new Set(boxes.map((box) => box.y)).size).toBe(1);
          expect(
            new Set(
              gaps(
                boxes.map((box) => box.x),
                w,
              ),
            ).size,
          ).toBeLessThanOrEqual(1);
        }
        if (arrangement === 'grid') {
          const columns = gridColumns(n);
          const rows = Math.ceil(n / columns);
          expect(distinct(boxes.map((box) => box.y))).toHaveLength(rows);
          expect(
            new Set(
              gaps(
                boxes.map((box) => box.y),
                h,
              ),
            ).size,
          ).toBeLessThanOrEqual(1);
          // A full row's gaps are those of every row; read row by row, left to right.
          const first = boxes.slice(0, Math.min(columns, n));
          expect(
            new Set(
              gaps(
                first.map((box) => box.x),
                w,
              ),
            ).size,
          ).toBeLessThanOrEqual(1);
          for (let i = 1; i < n; i++) {
            const same = Math.round(boxes[i]!.y) === Math.round(boxes[i - 1]!.y);
            if (same) expect(boxes[i]!.x).toBeGreaterThan(boxes[i - 1]!.x);
            else expect(boxes[i]!.y).toBeGreaterThan(boxes[i - 1]!.y);
          }
          // An incomplete last row stands in the middle.
          const last = boxes.slice((rows - 1) * columns);
          if (last.length < columns) {
            const left = last[0]!.x - FRAME.x;
            const right = FRAME.x + FRAME.w - (last[last.length - 1]!.x + w);
            expect(Math.abs(left - right)).toBeLessThanOrEqual(1);
          }
        }
      }
    });
  }

  it('lays a cycle round, the first at the top and on clockwise, with arrows each to the next', () => {
    for (let n = 2; n <= 8; n++) {
      const boxes = listBoxes(FRAME, n, 'cycle');
      const centre = (box: Box) => ({ x: box.x + box.w / 2, y: box.y + box.h / 2 });
      const middle = { x: FRAME.x + FRAME.w / 2, y: FRAME.y + FRAME.h / 2 };
      // The first stands at the top, the next to the right of it (of two: under it).
      expect(Math.abs(centre(boxes[0]!).x - middle.x)).toBeLessThanOrEqual(1);
      expect(centre(boxes[0]!).y).toBeLessThan(middle.y);
      if (n === 2) expect(centre(boxes[1]!).y).toBeGreaterThan(middle.y);
      else expect(centre(boxes[1]!).x).toBeGreaterThan(middle.x);
      const arrows = cycleArrows(FRAME, n);
      expect(arrows).toHaveLength(n);
      arrows.forEach((arrow, i) => {
        expect(inside(arrow.box, FRAME)).toBe(true);
        expect(arrow.points.length).toBeGreaterThanOrEqual(2);
        const point = ([fx, fy]: [number, number]) => ({
          x: arrow.box.x + fx * arrow.box.w,
          y: arrow.box.y + fy * arrow.box.h,
        });
        const start = point(arrow.points[0]!);
        const end = point(arrow.points[arrow.points.length - 1]!);
        // It runs from box i to the next, the last back to the first.
        const from = boxes[i]!;
        const to = boxes[(i + 1) % n]!;
        const away = (p: { x: number; y: number }, box: Box) =>
          Math.hypot(
            Math.max(box.x - p.x, 0, p.x - box.x - box.w),
            Math.max(box.y - p.y, 0, p.y - box.y - box.h),
          );
        expect(away(start, from)).toBeLessThan(away(start, to));
        expect(away(end, to)).toBeLessThan(away(end, from));
        // And it lies outside every box.
        for (const [fx, fy] of arrow.points) {
          const p = point([fx, fy]);
          for (const box of boxes) {
            const into =
              p.x > box.x + 1 &&
              p.x < box.x + box.w - 1 &&
              p.y > box.y + 1 &&
              p.y < box.y + box.h - 1;
            expect(into).toBe(false);
          }
        }
      });
    }
    // One box alone stands in the middle, without arrows.
    expect(cycleArrows(FRAME, 1)).toHaveLength(0);
  });

  it('makes the parts of a list: boxes in the order of the form, and the arrows of a cycle', () => {
    const { scene, figure } = slide('column', ['A', 'B', 'C']);
    expect(boxesOf(scene, figure).map((el) => plainText(el.content!))).toEqual(['A', 'B', 'C']);
    expect(boxesOf(scene, figure).every((el) => el.geometry === 'roundRect')).toBe(true);
    expect(arrowsOf(scene, figure)).toHaveLength(0);
    figure.arrangement = 'cycle';
    expect(settle(scene)).toBe(true);
    const arrows = arrowsOf(scene, figure);
    expect(arrows).toHaveLength(3);
    // The arrow back to the first leaves the last box, and is read with it.
    const back = partOf(scene, figure.id, `back:${figure.items[2]!.id}`) as ShapeElement;
    expect(back).toBeDefined();
    const order = rowOrder(scene.elements);
    expect(order.get(back.id)!.turn).toBe(order.get(boxesOf(scene, figure)[2]!.id)!.turn);
    expect(settle(scene)).toBe(false);
  });

  it('starts as a list of three empty boxes, a grid with four, in a frame that suits it', () => {
    for (const arrangement of LIST_ARRANGEMENTS) {
      const figure = newFigure(
        'list',
        at(0, 0, NEW_LIST_SIZE[arrangement].w, NEW_LIST_SIZE[arrangement].h),
        newId,
        arrangement,
      );
      expect(figure.items).toHaveLength(arrangement === 'grid' ? 4 : 3);
      expect(arrangementOf(figure)).toBe(arrangement);
      expect(figure.items.every((item) => item.text === '')).toBe(true);
    }
    expect(NEW_LIST_SIZE.row.w).toBeGreaterThan(NEW_LIST_SIZE.row.h * 3);
  });
});

describe('«Oppsett»', () => {
  it('moves a figure through all six and back, and keeps every box, its id and its text', () => {
    const { scene, figure } = slide('column', ['A', 'B', 'C', 'D']);
    figure.items[1]!.detail = 'b';
    settle(scene);
    const ids = boxesOf(scene, figure).map((el) => el.id);
    const arrows: Record<string, number> = {
      row: 0,
      grid: 0,
      process: 3,
      cycle: 4,
      layers: 0,
      column: 0,
    };
    for (const [to, count] of Object.entries(arrows)) {
      setArrangement(figure, to as (typeof ARRANGEMENTS)[number]);
      settle(scene);
      expect(arrangementOf(figure)).toBe(to);
      expect(figure.items.map((item) => [item.text, item.detail])).toEqual([
        ['A', undefined],
        ['B', 'b'],
        ['C', undefined],
        ['D', undefined],
      ]);
      expect(boxesOf(scene, figure).map((el) => el.id)).toEqual(ids);
      expect(arrowsOf(scene, figure)).toHaveLength(count);
      for (const el of boxesOf(scene, figure)) expect(inside(el.box, figure.box)).toBe(true);
    }
    expect(figure.template).toBe('list');
    expect(figure.arrangement).toBeUndefined();
  });

  it('sets a process to run down when it comes from boxes below each other', () => {
    const { figure } = slide('column', ['A', 'B']);
    setArrangement(figure, 'process');
    expect(figure.direction).toBe('down');
    setArrangement(figure, 'row');
    setArrangement(figure, 'process');
    expect(figure.direction).toBeUndefined();
  });
});

describe('a heading and text under it in every box', () => {
  it('draws one line as it is, and the first of more as a bold heading over smaller text', () => {
    expect(boxLines({ text: '', detail: '' })).toEqual([]);
    expect(boxLook({ text: '' }).hint).toBe(BOX_HINT);
    expect(boxLook({ text: 'A' }).content).toEqual(richText('A'));
    const look = boxLook({ text: 'A', detail: 'b\nc' });
    const [head, ...rest] = look.content!.paragraphs;
    expect(head!.runs).toEqual([{ text: 'A', bold: true }]);
    expect(rest.map((p) => [p.runs.map((r) => r.text).join(''), p.level])).toEqual([
      ['b', 1],
      ['c', 1],
    ]);
    expect(look.levelScale![1]).toBeLessThan(1);
    // A box written on several lines before format 26 reads its first line as the heading.
    expect(boxLines({ text: 'A\nB' })).toEqual(['A', 'B']);
    // What the editor is given, and what it gives back, are the same lines.
    expect(linesOf(boxText({ text: 'A', detail: 'b' }))).toEqual(['A', 'b']);
  });

  it('writes what is written on the slide back into the heading and the text under it', () => {
    const { scene, figure } = slide('column', ['A', 'B']);
    const box = boxesOf(scene, figure)[0]!;
    writePart(scene, box, boxText({ text: 'X', detail: 'y\nz' }));
    expect(figure.items[0]).toMatchObject({ text: 'X', detail: 'y\nz' });
    writePart(scene, box, richText('Q'));
    expect(figure.items[0]!.text).toBe('Q');
    expect(figure.items[0]!.detail).toBeUndefined();
  });

  it('gives every box of a list one size of text, the fitted one unless the lecturer has set one', () => {
    const { scene, figure } = slide('grid', ['A', 'B', 'C']);
    expect(boxesOf(scene, figure).map((el) => el.fontSize)).toEqual([36, 36, 36]);
    figure.fittedSize = 24;
    settle(scene);
    expect(boxesOf(scene, figure).map((el) => el.fontSize)).toEqual([24, 24, 24]);
    figure.fontSize = 30;
    settle(scene);
    expect(figureFontSize(figure)).toBe(30);
    expect(boxesOf(scene, figure).map((el) => el.fontSize)).toEqual([30, 30, 30]);
  });
});

describe('writing straight in the boxes', () => {
  const lines = (figure: FigureElement) => figure.items.map((item) => boxLines(item).join('/'));

  it('splits a box at the cursor with Enter, and goes into an empty box after it', () => {
    const figure = newFigure('list', FRAME, newId);
    const [a, b] = figure.items;
    // Written from the top: no new boxes, the next empty one is used.
    expect(splitBox(figure, a!.id, ['A'], [], newId)).toEqual({ item: b!.id, caret: 0 });
    expect(figure.items).toHaveLength(3);
    // In the middle of a box: what stands after the cursor becomes a new box.
    const made = splitBox(figure, b!.id, ['B'], ['x', 'y'], newId)!;
    expect(made.made).toBe(true);
    expect(lines(figure)).toEqual(['A', 'B', 'x/y', '']);
    expect(figure.items[2]!.id).toBe(made.item);
  });

  it('joins a box with the one before (Backspace) or after (Delete), where the two meet', () => {
    const figure = newFigure('list', FRAME, newId);
    figure.items = [
      { id: 'a', text: 'A', detail: 'a' },
      { id: 'b', text: 'B' },
      { id: 'c', text: 'C' },
    ];
    expect(joinWithPrevious(figure, 'a', ['A'])).toBeUndefined();
    expect(joinWithPrevious(figure, 'b', ['B'])).toEqual({ item: 'a', caret: 3 });
    expect(lines(figure)).toEqual(['A/aB', 'C']);
    expect(joinWithNext(figure, 'c', ['C'])).toBeUndefined();
    expect(joinWithNext(figure, 'a', ['A', 'a'])).toEqual({ item: 'a', caret: 3 });
    expect(lines(figure)).toEqual(['A/aC']);
  });

  it('goes to the next box with Tab and back with Shift+Tab, and makes a new one after the last', () => {
    const figure = newFigure('list', FRAME, newId);
    figure.items = [
      { id: 'a', text: 'A' },
      { id: 'b', text: 'B', detail: 'b' },
    ];
    expect(goToBox(figure, 'a', ['A2'], false, newId)).toEqual({ item: 'b', caret: 3 });
    expect(goToBox(figure, 'a', ['A2'], true, newId)).toBeUndefined();
    expect(goToBox(figure, 'b', ['B', 'b'], true, newId)).toEqual({ item: 'a', caret: 2 });
    const made = goToBox(figure, 'b', ['B', 'b'], false, newId)!;
    expect(made.made).toBe(true);
    expect(lines(figure)).toEqual(['A2', 'B/b', '']);
  });

  it('brings a box made by Enter in at the step where the box it came from comes in', () => {
    const { scene, figure } = slide('column', ['A', 'B']);
    const [first, second] = boxesOf(scene, figure);
    scene.timeline.push(
      { id: 's1', actions: [{ target: first!.id, effect: 'fade', duration: 0.4 }] },
      { id: 's2', actions: [{ target: second!.id, effect: 'fade', duration: 0.4 }] },
    );
    const on = splitBox(figure, figure.items[0]!.id, ['A'], ['a'], newId)!;
    settle(scene);
    comeInWith(scene, figure.id, figure.items[0]!.id, on.item);
    const made = partOf(scene, figure.id, `box:${on.item}`)!;
    expect(scene.timeline[0]!.actions.map((action) => action.target)).toEqual([first!.id, made.id]);
  });
});

describe('loose boxes made into a list («Gjør om til liste»)', () => {
  const loose = (
    id: string,
    text: string,
    x: number,
    y: number,
    w = 300,
    h = 120,
  ): ShapeElement => ({
    id,
    type: 'shape',
    geometry: 'roundRect',
    fill: 'oransje',
    content: richText(text),
    fontSize: 30,
    box: at(x, y, w, h),
  });
  const arrow = (
    id: string,
    from: string,
    to: string,
    x: number,
    y: number,
    w: number,
    h: number,
  ): ShapeElement => ({
    id,
    type: 'shape',
    geometry: 'arrow',
    stroke: 'indigo',
    startAt: from,
    endAt: to,
    box: at(x, y, w, h),
  });
  const scene = (...elements: ShapeElement[]): Scene => {
    const made = newScene('content', 'A');
    made.elements.push(...elements);
    return made;
  };
  const colors = SERIES_ORDER;

  it('makes one column into a «Liste», read from the top', () => {
    const s = scene(
      loose('c', 'C', 100, 500),
      loose('a', 'A\na', 100, 100),
      loose('b', 'B', 100, 300),
    );
    expect(offersList(s, ['a', 'b', 'c'])).toBe(true);
    const figure = makeList(s, ['a', 'b', 'c'], newId, colors)!;
    expect(figure.template).toBe('list');
    expect(figure.arrangement).toBeUndefined();
    expect(figure.items.map((item) => [item.text, item.detail])).toEqual([
      ['A', 'a'],
      ['B', undefined],
      ['C', undefined],
    ]);
    // The boxes are the same elements, now parts of the figure; the frame is round them.
    expect(boxesOfIds(s, figure)).toEqual(['a', 'b', 'c']);
    expect(figure.box).toMatchObject({ x: 100, y: 100, w: 300, h: 520 });
    expect(figure.color).toBe('oransje');
    expect(figure.fontSize).toBe(30);
    // The figure lies where the first of them lay, behind them.
    expect(s.elements.indexOf(figure)).toBe(0);
  });

  it('makes one row with arrows between into a «Prosess», and takes the arrows out of the steps', () => {
    const s = scene(
      loose('a', 'A', 100, 300),
      loose('b', 'B', 500, 300),
      loose('c', 'C', 900, 300),
      arrow('l1', 'a', 'b', 400, 360, 100, 1),
      arrow('l2', 'b', 'c', 800, 360, 100, 1),
    );
    s.timeline.push(
      { id: 's1', actions: [{ target: 'a', effect: 'fade', duration: 0.4 }] },
      { id: 's2', actions: [{ target: 'l1', effect: 'draw', duration: 0.4 }] },
      {
        id: 's3',
        actions: [
          { target: 'b', effect: 'fade', duration: 0.4 },
          { target: 'l2', effect: 'draw', duration: 0.4 },
        ],
      },
    );
    const ids = ['a', 'b', 'c', 'l1', 'l2'];
    expect(listable(s, ids).ok).toBe(true);
    const figure = makeList(s, ids, newId, colors)!;
    expect(figure.template).toBe('process');
    expect(figure.direction).toBeUndefined();
    expect(s.elements.some((el) => el.id === 'l1' || el.id === 'l2')).toBe(false);
    expect(s.timeline.map((step) => step.actions.map((action) => action.target))).toEqual([
      ['a'],
      ['b'],
    ]);
    // The process draws arrows of its own.
    settle(s);
    expect(arrowsOf(s, figure)).toHaveLength(2);
    // Without arrows, the same row is a «Rad».
    const bare = scene(loose('a', 'A', 100, 300), loose('b', 'B', 500, 300));
    expect(makeList(bare, ['a', 'b'], newId, colors)).toMatchObject({
      template: 'list',
      arrangement: 'row',
    });
  });

  it('makes a 2 x 2 into a «Rutenett», read by rows, also when the rows do not line up exactly', () => {
    const s = scene(
      loose('d', 'D', 520, 330),
      loose('a', 'A', 100, 100),
      loose('c', 'C', 100, 310),
      loose('b', 'B', 500, 130),
    );
    const figure = makeList(s, ['a', 'b', 'c', 'd'], newId, colors)!;
    expect(figure.arrangement).toBe('grid');
    expect(figure.items.map((item) => item.text)).toEqual(['A', 'B', 'C', 'D']);
    expect(boxesOfIds(s, figure)).toEqual(['a', 'b', 'c', 'd']);
    expect(readingRows([{ box: at(0, 0, 10, 100) }, { box: at(50, 80, 10, 100) }])).toHaveLength(2);
  });

  it('keeps the steps of the boxes, and lays them out at once', () => {
    const s = scene(loose('a', 'A', 100, 100), loose('b', 'B', 100, 300));
    s.timeline.push({ id: 's1', actions: [{ target: 'b', effect: 'fade', duration: 0.4 }] });
    const figure = makeList(s, ['a', 'b'], newId, colors)!;
    settle(s);
    expect(s.timeline[0]!.actions[0]!.target).toBe('b');
    const [first, second] = boxesOfIds(s, figure).map((id) =>
      s.elements.find((el) => el.id === id)!,
    );
    expect(first!.box.w).toBe(second!.box.w);
    expect(inside(first!.box, figure.box)).toBe(true);
  });

  it('says why it cannot be done', () => {
    const s = scene(
      loose('a', 'A', 100, 100),
      loose('b', 'B', 100, 300),
      loose('c', 'C', 900, 900),
    );
    s.elements.push(
      {
        id: 't',
        type: 'text',
        role: 'body',
        content: richText('T'),
        box: at(0, 0, 100, 50),
      } as never,
      { ...loose('p', 'P', 500, 500), geometry: 'sign' },
      arrow('far', 'a', 'x', 1500, 900, 100, 1),
    );
    delete (s.elements.find((el) => el.id === 'far') as ShapeElement).endAt;
    const reason = (ids: string[]) => {
      const can = listable(s, ids);
      return can.ok ? '' : can.reason;
    };
    expect(reason(['a'])).toBe('Velg minst to bokser.');
    expect(reason(['a', 'b', 't'])).toBe(
      'Bare bokser kan bli en liste: rektangler, avrundede rektangler og ellipser.',
    );
    expect(reason(['a', 'b', 'p'])).toBe(
      'Bare bokser kan bli en liste: rektangler, avrundede rektangler og ellipser.',
    );
    expect(reason(['a', 'b', 'far'])).toBe('En strek eller pil går ikke mellom boksene.');
    expect(offersList(s, ['a'])).toBe(false);
    // A box that is part of a figure already is not offered.
    const { scene: other, figure } = slide('column', ['A', 'B']);
    expect(
      offersList(
        other,
        boxesOf(other, figure).map((el) => el.id),
      ),
    ).toBe(false);
  });

  function boxesOfIds(s: Scene, figure: FigureElement): string[] {
    return figure.items.map((item) => partOf(s, figure.id, `box:${item.id}`)!.id);
  }
});

describe('an empty box says what it is for where the slide is edited, and nowhere else', () => {
  const context = (project: Project, placeholders: boolean): RenderContext => ({
    doc: document,
    project,
    theme: THEME_REN,
    mode: placeholders ? 'edit' : 'play',
    assetUrl: () => undefined,
    logo: {},
    strings: SCENE_STRINGS.nb,
    ...(placeholders ? { placeholders: true } : {}),
  });

  it('draws «Tekst» in an empty box on the stage only', () => {
    const project = newProject('Testforelesning');
    const { scene, figure } = slide('column', ['A', '', '']);
    project.scenes.push(scene);
    const empty = boxesOf(scene, figure)[1]!;
    expect(empty.hint).toBe(BOX_HINT);
    expect(empty.content).toBeUndefined();
    const edited = renderScene(context(project, true), scene);
    expect([...edited.querySelectorAll('.ls-hint')].map((el) => el.textContent)).toEqual([
      'Tekst',
      'Tekst',
    ]);
    const played = renderScene(context(project, false), scene);
    expect(played.querySelectorAll('.ls-hint')).toHaveLength(0);
    expect(played.querySelector(`[data-el="${empty.id}"]`)!.textContent).toBe('');
    expect(played.textContent).not.toContain(BOX_HINT);
  });
});

describe('format 26', () => {
  it('reads a list with its layout and fitted size back, and a project of format 25', () => {
    const project = newProject('Testforelesning');
    const { scene, figure } = slide('cycle', ['A', 'B', 'C']);
    figure.fittedSize = 28;
    project.scenes.push(scene);
    const read = parseProject(JSON.parse(JSON.stringify(project)));
    expect(read.version).toBe(FORMAT_VERSION);
    expect(FORMAT_VERSION).toBe(26);
    const back = read.scenes[0]!.elements.find((el) => el.type === 'figure') as FigureElement;
    expect(back).toMatchObject({ template: 'list', arrangement: 'cycle', fittedSize: 28 });
    const old = { ...JSON.parse(JSON.stringify(project)), version: 25 };
    expect((migrateProject(old, FORMAT_VERSION) as Project).version).toBe(26);
  });
});
