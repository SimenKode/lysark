// The editing surface: the scene, drawn by the shared render code, with
// selection, moving, resizing, lining up with the slide and the other
// elements (./snapping.ts) and in-place text editing on top.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { EditorState } from 'prosemirror-state';
import { isEmptyRichText, plainText, richText } from '../../shared/format/factory';
import type {
  Box,
  Element,
  FigureElement,
  RichText,
  ShapeElement,
} from '../../shared/format/schema';
import {
  SIDES,
  addPathPoint,
  canGroup,
  drawnPath,
  fastenEnd,
  groupElements,
  letGoMoved,
  linePath,
  membersOf,
  nearestOnPath,
  removePathPoint,
  scaleInto,
  setLinePath,
  sidePoint,
  snapPathPoint,
  ungroupElements,
  unionBox,
  withGroups,
  type PathSnap,
} from '../../shared/layout/groups';
import { renameFromBox } from '../../shared/layout/chapters';
import { markStyle, pictureOf } from '../../shared/layout/marks';
import { takeLinkEnds } from '../../shared/layout/network';
import {
  boxText,
  comeInWith,
  figureOf,
  followTemplates,
  partOf,
  wholeFigure,
  writePart,
} from '../../shared/layout/templates';
import {
  DETAIL_SCALE,
  goToBox,
  isBoxForm,
  joinWithNext,
  joinWithPrevious,
  linesOf,
  listable,
  offersList,
  splitBox,
  type WriteOn,
} from '../../shared/layout/lists';
import { partSource } from '../../shared/layout/rows';
import { refitQuiz } from '../../shared/render/quiz';
import { columnEdges, getTheme } from '../../shared/theme/theme';
import { ContextMenu, type MenuEntry } from './ContextMenu';
import { SceneView } from './SceneView';
import { StageCamera } from './StageCamera';
import { ZoomFrame } from './ZoomFrame';
import { newId } from '../../shared/format/factory';
import { NUMBER_FOLLOWS, addCopies, cloneElements, deleteElements, stepOf } from './ops';
import { createTextEditor, type BoxKeys, type TextEditor } from './richtext/editor';
import { TextToolbar } from './TextToolbar';
import {
  EDGES,
  marksAt,
  snapEdge,
  snapMove,
  targetsFor,
  type Edge,
  type Marks,
  type Rect,
  type Targets,
} from './snapping';
import { currentScene, useStore } from './store';
import { fillSlot, makeListOfChosen } from './actions';

type Point = { x: number; y: number };
/**
 * A handle: on the frame of a box; at a point of a line's path (its ends are
 * the first and the last, and `insert` makes a new point there, in the
 * middle of the stretch before it); or what a label points at.
 */
type Handle =
  { hx: -1 | 0 | 1; hy: -1 | 0 | 1 } | { index: number; insert?: boolean } | { point: true };

interface Drag {
  /**
   * 'point' is what a label on a picture points at; 'resize-many' changes
   * the size of everything that is chosen, as one.
   */
  kind: 'move' | 'resize' | 'resize-many' | 'path' | 'point';
  start: Point;
  boxes: Map<string, Box>;
  handle?: Handle;
  /** For 'resize-many': the frame round what is chosen, as the drag began. */
  frame?: Box;
  /**
   * A line that is not itself dragged is fastened to something that is: the
   * change is made as the pointer goes, so the line is seen to follow.
   */
  live: boolean;
  /** The whole group was chosen already: a click that does not drag chooses this part of it. */
  enter?: string;
  /** What what is dragged can be lined up with, worked out when the drag begins. */
  targets?: Targets;
  /** For 'move': the frame round what is chosen as the drag began, which is lined up. */
  chosen?: { id: string; frame: Rect };
  moved: boolean;
  seq: number;
}

const HANDLES: Array<{ hx: -1 | 0 | 1; hy: -1 | 0 | 1; cursor: string }> = [
  { hx: -1, hy: -1, cursor: 'nwse-resize' },
  { hx: 0, hy: -1, cursor: 'ns-resize' },
  { hx: 1, hy: -1, cursor: 'nesw-resize' },
  { hx: 1, hy: 0, cursor: 'ew-resize' },
  { hx: 1, hy: 1, cursor: 'nwse-resize' },
  { hx: 0, hy: 1, cursor: 'ns-resize' },
  { hx: -1, hy: 1, cursor: 'nesw-resize' },
  { hx: -1, hy: 0, cursor: 'ew-resize' },
];

const isLine = (el: Element): boolean =>
  el.type === 'shape' && (el.geometry === 'line' || el.geometry === 'arrow');
/** The element as a line or an arrow, when it is one. */
const asLine = (el: Element | undefined): ShapeElement | undefined =>
  el && el.type === 'shape' && isLine(el) ? el : undefined;

function rotate(p: Point, degrees: number): Point {
  const a = (degrees * Math.PI) / 180;
  return { x: p.x * Math.cos(a) - p.y * Math.sin(a), y: p.x * Math.sin(a) + p.y * Math.cos(a) };
}

function hits(el: Element, p: Point, tolerance: number): boolean {
  const { x, y, w, h, rotation } = el.box;
  const line = asLine(el);
  if (line) return nearestOnPath(linePath(line), p).distance <= tolerance * 1.5;
  const centre = { x: x + w / 2, y: y + h / 2 };
  const local = rotate({ x: p.x - centre.x, y: p.y - centre.y }, -rotation);
  return Math.abs(local.x) <= w / 2 + tolerance / 2 && Math.abs(local.y) <= h / 2 + tolerance / 2;
}

/** The lines of a box that are lined up while it is moved: all of them. */
const ALL_EDGES: Record<'x' | 'y', readonly Edge[]> = { x: EDGES, y: EDGES };

/** The edge that a handle drags along each axis, when it drags one. */
function draggedEdges(hx: -1 | 0 | 1, hy: -1 | 0 | 1): Record<'x' | 'y', Edge[]> {
  const edge = (h: -1 | 0 | 1): Edge[] => (h < 0 ? ['start'] : h > 0 ? ['end'] : []);
  return { x: edge(hx), y: edge(hy) };
}

/**
 * The size a box comes to when a handle is dragged, from the size the
 * pointer asks for: with the edges the handle drags lined up with what is
 * near (`snap`), and, when it keeps its proportions, only the edge of the
 * axis that moves most, the other following. The side opposite the handle
 * stays where it is.
 */
function fitSize(
  from: Rect,
  asked: { w: number; h: number },
  hx: -1 | 0 | 1,
  hy: -1 | 0 | 1,
  keep: boolean,
  snap: { targets: Targets; threshold: number } | null,
  min: number,
): { w: number; h: number } {
  /** The length along an axis that puts the dragged edge where it snaps, or the length asked for. */
  const snapped = (axis: 'x' | 'y', length: number): number => {
    const h1 = axis === 'x' ? hx : hy;
    if (!snap || h1 === 0) return length;
    const start = axis === 'x' ? from.x : from.y;
    const size = axis === 'x' ? from.w : from.h;
    const edge = h1 > 0 ? start + length : start + size - length;
    const to = snapEdge(edge, axis, snap.targets, snap.threshold);
    if (to === null) return length;
    return Math.max(min, h1 > 0 ? to - start : start + size - to);
  };
  if (keep) {
    const byWidth = asked.w / from.w >= asked.h / from.h;
    const k = byWidth
      ? snapped('x', from.w * (asked.w / from.w)) / from.w
      : snapped('y', from.h * (asked.h / from.h)) / from.h;
    const least = Math.max(min / from.w, min / from.h);
    return { w: from.w * Math.max(k, least), h: from.h * Math.max(k, least) };
  }
  return { w: snapped('x', asked.w), h: snapped('y', asked.h) };
}

export function Stage() {
  const project = useStore((s) => s.project)!;
  const scene = useStore(currentScene);
  const selection = useStore((s) => s.selection);
  const editing = useStore((s) => s.editing);
  const showGrid = useStore((s) => s.showGrid);
  const previewSteps = useStore((s) => s.previewSteps);
  const stepsOpen = useStore((s) => s.stepsOpen);
  const logo = useStore((s) => s.logo);
  const theme = getTheme(project);
  const stage = theme.stage;

  const area = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  const [transient, setTransient] = useState<Map<string, Box> | null>(null);
  /** While an end or a point of a line is dragged: the grid lines it snaps to. */
  const [guides, setGuides] = useState<{ x?: number; y?: number }>({});
  /** While something is moved or changed in size: what it is lined up with. */
  const [marks, setMarks] = useState<Marks | null>(null);
  /** Something is being moved: its handles are out of the way of what it is lined up with. */
  const [moving, setMoving] = useState(false);
  /** While an end or a point of a line is dragged: what it snaps to. */
  const [snap, setSnap] = useState<PathSnap | null>(null);
  const drag = useRef<Drag | null>(null);
  const dragSeq = useRef(0);
  const editor = useRef<TextEditor | null>(null);
  const [editorState, setEditorState] = useState<EditorState | null>(null);
  /** The right-click menu: where it is, and for which element. */
  const [menu, setMenu] = useState<{ x: number; y: number; id: string } | null>(null);

  // Fit the stage to the space available.
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    const fit = (): void => {
      const s = Math.min(
        (el.clientWidth - 32) / stage.width,
        (el.clientHeight - 32) / stage.height,
      );
      setScale(Math.max(0.1, s));
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
  }, [stage]);

  const toStage = useCallback(
    (event: { clientX: number; clientY: number }): Point => {
      const rect = inner.current!.getBoundingClientRect();
      return {
        x: ((event.clientX - rect.left) / rect.width) * stage.width,
        y: ((event.clientY - rect.top) / rect.height) * stage.height,
      };
    },
    [stage],
  );

  // ---------- In-place text editing ----------
  const editingKey = editing ? `${editing.elementId}|${editing.cell ?? ''}` : '';
  const sceneId = scene?.id;
  /**
   * The writing has gone on in another box of the same figure, and what was
   * written in this one is in the form already: it is not written again when
   * its editor goes.
   */
  const handedOn = useRef(false);
  useLayoutEffect(() => {
    const state = useStore.getState();
    const current = currentScene(state);
    const target = state.editing;
    if (!target || !current || !inner.current) return;
    const element = current.elements.find((e) => e.id === target.elementId);
    const host = inner.current.querySelector<HTMLElement>(`[data-el="${target.elementId}"]`);
    if (!element || !host) return;

    let mount: HTMLElement | null = null;
    let content: RichText | undefined;
    let allowBold = true;
    /** A box of a list, a process or layers: its own keys, and its text as the form has it. */
    let box: { figure: string; item: string } | undefined;
    if (element.type === 'text') {
      mount = host.querySelector('.ls-text');
      content = element.content;
      allowBold = theme.roles[element.role].font === 'body';
    } else if (element.type === 'shape') {
      mount = host.querySelector('.ls-shape-content');
      content = element.content;
      const figure = figureOf(current, element);
      const source = element.of ? partSource(element.of.part) : undefined;
      const item = figure?.items.find((one) => one.id === source?.item);
      if (figure && item && isBoxForm(figure) && source?.kind === 'box') {
        box = { figure: figure.id, item: item.id };
        content = boxText(item);
      }
    } else if (element.type === 'table' && target.cell) {
      mount = host.querySelector(`[data-cell="${target.cell}"]`);
      const [r, c] = target.cell.split(':').map(Number);
      content = element.rows[r!]?.[c!]?.content;
    }
    if (!mount || !content) {
      state.setEditing(null);
      return;
    }

    const original = content;
    mount.replaceChildren();
    mount.classList.add('is-editing');
    // A box is written in as it is drawn: the heading bold over smaller text, which is not moved in.
    if (box) mount.classList.add('ls-box-editing');
    // List levels get the same sizes while editing as when the scene is drawn.
    const levels = box
      ? [1, DETAIL_SCALE, DETAIL_SCALE, DETAIL_SCALE, DETAIL_SCALE]
      : (element.type === 'text' || element.type === 'shape') && element.levelScale
        ? element.levelScale
        : theme.levelScale;
    levels.forEach((factor, level) => mount.style.setProperty(`--ls-lvl${level}`, String(factor)));
    const instance = createTextEditor({
      mount,
      content: original,
      allowBold,
      onState: setEditorState,
      onEscape: () => useStore.getState().setEditing(null),
      box: box && boxKeys(box.figure, box.item),
      // What is written in a part of a figure with a form goes into the form, as plain lines.
      plain: !!element.of && !!figureOf(current, element),
    });
    editor.current = instance;
    if (target.caret !== undefined) instance.setCaret(target.caret);
    instance.view.focus();

    return () => {
      const next = instance.getContent();
      instance.destroy();
      editor.current = null;
      setEditorState(null);
      if (handedOn.current) {
        handedOn.current = false;
        return;
      }
      const changed = JSON.stringify(next) !== JSON.stringify(original);
      const empty = isEmptyRichText(next);
      useStore.getState().update((draft) => {
        const s = draft.scenes.find((x) => x.id === current.id);
        const el = s?.elements.find((x) => x.id === target.elementId);
        if (!s || !el) return;
        if (el.type === 'text') {
          if (el.of) {
            // The text of a part of a figure with a form lives in the form.
            if (changed) writePart(s, el, next);
          }
          // The name of a chapter lives on the slide it begins on; the box shows it.
          else if (el.field === 'chapterName') {
            if (changed) renameFromBox(draft.scenes, s.id, plainText(next));
          }
          // A box that says what it is for stays, empty, and says it again.
          else if (empty && el.hint?.trim()) {
            if (changed) el.content = richText();
          }
          // A text box left empty is removed rather than kept as an invisible box.
          else if (empty) deleteElements(s, [el.id]);
          else if (changed) el.content = next;
        } else if (el.type === 'shape') {
          if (empty) delete el.content;
          else if (changed && !el.of) el.content = next;
          // What is written in a part of a figure with a form goes into the form.
          if (changed) writePart(s, el, next);
        } else if (el.type === 'table' && target.cell && changed) {
          const [r, c] = target.cell.split(':').map(Number);
          const cell = el.rows[r!]?.[c!];
          if (cell) cell.content = next;
        }
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingKey, sceneId]);

  // The slide is drawn anew round the text being written in (another box of
  // its list was made, its text was fitted): the text keeps its cursor, but
  // was out of the page for a moment and lost the keyboard. It gets it back,
  // unless the lecturer has gone on to something else.
  useLayoutEffect(() => {
    const instance = editor.current;
    const active = document.activeElement;
    if (instance && (active === null || active === document.body)) instance.view.focus();
  }, [scene]);

  /**
   * The keys of a box of a list, a process or layers being written in: Enter
   * makes a new box, Backspace at the start and Delete at the end join two,
   * and Tab goes on to the next box (and makes one after the last). Each is
   * one change, and the writing goes on in the box it says, with the cursor
   * where it says. A box made this way comes in where the one it came from does.
   */
  function boxKeys(figureId: string, itemId: string): BoxKeys {
    const write = (how: (figure: FigureElement) => WriteOn | undefined): boolean => {
      const state = useStore.getState();
      // The whole figure stays chosen when it was, so its form stays in the panel.
      const whole = wholeFigure(currentScene(state)!, state.selection)?.id === figureId;
      let on: WriteOn | undefined;
      handedOn.current = true;
      state.updateScene((s) => {
        const figure = s.elements.find((e) => e.id === figureId);
        if (figure?.type !== 'figure') return;
        on = how(figure);
        if (on?.made) {
          followTemplates(s);
          comeInWith(s, figureId, itemId, on.item);
        }
      });
      const after = currentScene(useStore.getState());
      const el = on && after ? partOf(after, figureId, `box:${on.item}`) : undefined;
      if (!el) {
        handedOn.current = false;
        return false;
      }
      if (el.id === state.editing?.elementId) {
        // The writing goes on in the same box (another came into it): it shows what it holds now.
        handedOn.current = false;
        const figure = after!.elements.find((e) => e.id === figureId);
        const item =
          figure?.type === 'figure' ? figure.items.find((i) => i.id === on!.item) : undefined;
        if (item) editor.current?.setContent(boxText(item));
        editor.current?.setCaret(on!.caret);
        return true;
      }
      state.select(whole ? withGroups(after!, [figureId]) : [el.id]);
      state.setEditing({ elementId: el.id, caret: on!.caret });
      return true;
    };
    const id = (): string => newId('e');
    return {
      split: (before, after) =>
        write((f) => splitBox(f, itemId, linesOf(before), linesOf(after), id)),
      joinBack: (content) => write((f) => joinWithPrevious(f, itemId, linesOf(content))),
      joinNext: (content) => write((f) => joinWithNext(f, itemId, linesOf(content))),
      go: (content, back) => write((f) => goToBox(f, itemId, linesOf(content), back, id)),
    };
  }

  // ---------- Pointer ----------
  const boxOf = (el: Element): Box => transient?.get(el.id) ?? el.box;

  function applyTransient(boxes: Map<string, Box>): void {
    for (const [id, box] of boxes) {
      const node = inner.current?.querySelector<HTMLElement>(`[data-el="${id}"]`);
      if (!node) continue;
      node.style.left = `${box.x}px`;
      node.style.top = `${box.y}px`;
      node.style.width = `${box.w}px`;
      node.style.height = `${box.h}px`;
      refitQuiz(node, box);
    }
    setTransient(new Map(boxes));
  }

  /** True when a line that is not among the ids is fastened to one of them. */
  function pullsLines(ids: ReadonlySet<string> | ReadonlyMap<string, unknown>): boolean {
    return (scene?.elements ?? []).some(
      (e) =>
        e.type === 'shape' &&
        !ids.has(e.id) &&
        ((e.startAt !== undefined && ids.has(e.startAt)) ||
          (e.endAt !== undefined && ids.has(e.endAt))),
    );
  }

  /** Shows the boxes a drag has come to: in the project when lines follow them, otherwise only on screen. */
  function place(d: Drag, boxes: Map<string, Box>): void {
    if (!d.live) {
      applyTransient(boxes);
      return;
    }
    useStore.getState().updateScene(
      (s) => {
        for (const [id, box] of boxes) {
          const el = s.elements.find((e) => e.id === id);
          if (el) el.box = box;
        }
        if (d.kind === 'move') letGoMoved(s, [...boxes.keys()]);
      },
      `drag-${d.seq}`,
      true,
    );
  }

  /** What the elements given can be lined up with while they are dragged. */
  function targetsOf(ids: Iterable<string>): Targets {
    const { starts, ends } = columnEdges(theme);
    return targetsFor(scene?.elements ?? [], ids, stage, {
      x: [...starts, ...ends],
      y: [theme.grid.marginTop, stage.height - theme.grid.marginBottom],
    });
  }

  /** What changes size when everything that is chosen does: marks and legends follow their picture. */
  function resizable(ids: string[]): Element[] {
    return (scene?.elements ?? []).filter(
      (e) =>
        ids.includes(e.id) && !((e.type === 'mark' || e.type === 'legend') && ids.includes(e.on)),
    );
  }

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>): void {
    if (!scene || event.button !== 0) return;
    const state = useStore.getState();
    const target = event.target as HTMLElement;

    if (state.editing) {
      const host = inner.current?.querySelector(`[data-el="${state.editing.elementId}"]`);
      if (host?.contains(target) && target.closest('.is-editing')) return; // typing in the text
      state.setEditing(null);
    }

    const p = toStage(event);
    const handleEl = target.closest<HTMLElement>('[data-handle]');
    const tolerance = 10 / scale;

    if (handleEl?.dataset.handle?.startsWith('m:') && state.selection.length > 1) {
      const [hx, hy] = handleEl.dataset.handle.slice(2).split(',').map(Number);
      const members = resizable(state.selection);
      const boxes = new Map(members.map((e) => [e.id, e.box]));
      drag.current = {
        kind: 'resize-many',
        start: p,
        boxes,
        handle: { hx: hx as -1 | 0 | 1, hy: hy as -1 | 0 | 1 },
        frame: unionBox(members.map((e) => e.box)),
        live: pullsLines(boxes),
        targets: targetsOf(boxes.keys()),
        moved: false,
        seq: ++dragSeq.current,
      };
      event.currentTarget.setPointerCapture(event.pointerId);
      event.preventDefault();
      return;
    }

    if (handleEl && state.selection.length === 1) {
      const el = scene.elements.find((e) => e.id === state.selection[0]);
      if (!el) return;
      const raw = handleEl.dataset.handle!;
      const handle: Handle =
        raw === 'point'
          ? { point: true }
          : raw === 'start'
            ? { index: 0 }
            : raw === 'end'
              ? { index: -1 }
              : raw.startsWith('p:')
                ? { index: Number(raw.slice(2)) }
                : raw.startsWith('mid:')
                  ? { index: Number(raw.slice(4)) + 1, insert: true }
                  : {
                      hx: Number(raw.split(',')[0]) as -1 | 0 | 1,
                      hy: Number(raw.split(',')[1]) as -1 | 0 | 1,
                    };
      drag.current = {
        kind: 'point' in handle ? 'point' : 'index' in handle ? 'path' : 'resize',
        start: p,
        boxes: new Map([[el.id, el.box]]),
        handle,
        live: 'hx' in handle && pullsLines(new Set([el.id])),
        targets: 'hx' in handle ? targetsOf([el.id]) : undefined,
        moved: false,
        seq: ++dragSeq.current,
      };
      event.currentTarget.setPointerCapture(event.pointerId);
      event.preventDefault();
      return;
    }

    let hit: Element | undefined;
    for (let i = scene.elements.length - 1; i >= 0; i--) {
      if (hits(scene.elements[i]!, p, tolerance)) {
        hit = scene.elements[i];
        break;
      }
    }
    area.current?.focus();
    if (!hit) {
      if (!event.shiftKey) state.select([]);
      return;
    }
    let ids = state.selection;
    let enter: string | undefined;
    // A group is chosen as one. When some of it is chosen already (the owner
    // has gone into it), its parts are chosen one by one like anything else.
    const mates = hit.group ? membersOf(scene, hit.group).map((e) => e.id) : [];
    const whole = mates.length > 0 && mates.every((id) => ids.includes(id));
    const into = mates.length > 0 && !whole && mates.some((id) => ids.includes(id));
    if (mates.length > 0 && !into) {
      if (event.shiftKey) {
        ids = whole
          ? ids.filter((id) => !mates.includes(id))
          : [...ids, ...mates.filter((id) => !ids.includes(id))];
      } else if (!whole) {
        ids = mates;
      } else {
        enter = hit.id;
      }
    } else if (event.shiftKey) {
      ids = ids.includes(hit.id) ? ids.filter((id) => id !== hit!.id) : [...ids, hit.id];
    } else if (!ids.includes(hit.id)) {
      ids = [hit.id];
    }
    state.select(ids);
    if (!ids.includes(hit.id)) return;
    const boxes = new Map(
      scene.elements
        // What belongs to a picture that is moved (its marks, its legend) is seen to move with it.
        .filter(
          (e) =>
            ids.includes(e.id) ||
            ((e.type === 'mark' || e.type === 'legend') && ids.includes(e.on)),
        )
        .map((e) => [e.id, e.box]),
    );
    // What is lined up is the frame round what is chosen, the one the lecturer sees;
    // marks and a legend that go with a picture are not part of it.
    const framed = resizable(ids).filter((e) => boxes.has(e.id));
    const lead = framed[0] ?? hit;
    drag.current = {
      kind: 'move',
      start: p,
      boxes,
      live: pullsLines(boxes),
      targets: targetsOf(boxes.keys()),
      chosen: {
        id: lead.id,
        frame: unionBox((framed.length > 0 ? framed : [hit]).map((e) => e.box)),
      },
      enter,
      moved: false,
      seq: ++dragSeq.current,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  }

  function onPointerMove(event: React.PointerEvent<HTMLDivElement>): void {
    const d = drag.current;
    if (!d || !scene) return;
    const p = toStage(event);
    let dx = p.x - d.start.x;
    let dy = p.y - d.start.y;
    if (!d.moved && Math.hypot(dx, dy) * scale < 3) return;
    d.moved = true;
    if (d.kind === 'point') {
      // What a label points at follows the pointer; the line is drawn anew as it goes.
      const [id] = [...d.boxes.keys()];
      useStore.getState().updateScene(
        (s) => {
          const mark = s.elements.find((e) => e.id === id);
          if (mark?.type === 'mark') mark.point = { x: Math.round(p.x), y: Math.round(p.y) };
        },
        `point-${d.seq}`,
        true,
      );
      return;
    }
    const snapping = !event.altKey;
    const threshold = 8 / scale;
    let nextMarks: Marks | null = null;

    if (d.kind === 'move') {
      // Shift keeps the move to one axis, and only that axis is lined up.
      const free = { x: true, y: true };
      if (event.shiftKey) {
        if (Math.abs(dx) > Math.abs(dy)) {
          dy = 0;
          free.y = false;
        } else {
          dx = 0;
          free.x = false;
        }
      }
      const lined = snapping && d.targets && d.chosen ? d.chosen : undefined;
      if (lined) {
        const f = lined.frame;
        const shift = snapMove(
          { x: f.x + dx, y: f.y + dy, w: f.w, h: f.h },
          d.targets!,
          threshold,
          free,
        );
        dx += shift.dx;
        dy += shift.dy;
      }
      const boxes = new Map<string, Box>();
      for (const [id, box] of d.boxes) {
        boxes.set(id, { ...box, x: Math.round(box.x + dx), y: Math.round(box.y + dy) });
      }
      if (lined) {
        // What holds where the boxes came to, on whole pixels.
        const before = d.boxes.get(lined.id)!;
        const after = boxes.get(lined.id)!;
        const f = lined.frame;
        nextMarks = marksAt(
          { x: f.x + after.x - before.x, y: f.y + after.y - before.y, w: f.w, h: f.h },
          d.targets!,
          ALL_EDGES,
          true,
        );
      }
      place(d, boxes);
      setMoving(true);
    } else if (d.kind === 'resize-many' && d.handle && 'hx' in d.handle && d.frame) {
      const { hx, hy } = d.handle;
      const from = d.frame;
      // With pictures or video among them, the corners keep the proportions; Shift turns it around.
      const proportional = [...d.boxes.keys()].some((id) => {
        const type = scene.elements.find((e) => e.id === id)?.type;
        return type === 'image' || type === 'video';
      });
      const { w, h } = fitSize(
        from,
        { w: Math.max(16, from.w + hx * dx), h: Math.max(16, from.h + hy * dy) },
        hx,
        hy,
        hx !== 0 && hy !== 0 && proportional !== event.shiftKey,
        snapping && d.targets ? { targets: d.targets, threshold } : null,
        16,
      );
      // The opposite side stays where it is.
      const to: Box = {
        x: hx < 0 ? from.x + from.w - w : from.x,
        y: hy < 0 ? from.y + from.h - h : from.y,
        w,
        h,
        rotation: 0,
      };
      if (snapping && d.targets) nextMarks = marksAt(to, d.targets, draggedEdges(hx, hy), false);
      const boxes = new Map<string, Box>();
      for (const [id, box] of d.boxes) boxes.set(id, scaleInto(box, from, to));
      place(d, boxes);
    } else if (d.kind === 'resize' && d.handle && 'hx' in d.handle) {
      const [id, box] = [...d.boxes.entries()][0]!;
      const el = scene.elements.find((e) => e.id === id);
      const { hx, hy } = d.handle;
      const local = rotate({ x: dx, y: dy }, -box.rotation);
      // Images and video keep their proportions on the corners; Shift turns it around.
      const proportional = el?.type === 'image' || el?.type === 'video';
      // Only an upright box is lined up while its size changes.
      const lining = snapping && box.rotation === 0 && d.targets ? d.targets : undefined;
      const { w, h } = fitSize(
        box,
        { w: Math.max(8, box.w + hx * local.x), h: Math.max(8, box.h + hy * local.y) },
        hx,
        hy,
        hx !== 0 && hy !== 0 && proportional !== event.shiftKey,
        lining ? { targets: lining, threshold } : null,
        8,
      );
      // The opposite handle stays where it is.
      const centre = { x: box.x + box.w / 2, y: box.y + box.h / 2 };
      const anchorOffset = rotate({ x: (-hx * box.w) / 2, y: (-hy * box.h) / 2 }, box.rotation);
      const anchor = { x: centre.x + anchorOffset.x, y: centre.y + anchorOffset.y };
      const centreOffset = rotate({ x: (hx * w) / 2, y: (hy * h) / 2 }, box.rotation);
      const next = {
        x: Math.round(anchor.x + centreOffset.x - w / 2),
        y: Math.round(anchor.y + centreOffset.y - h / 2),
        w: Math.round(w),
        h: Math.round(h),
        rotation: box.rotation,
      };
      if (lining) nextMarks = marksAt(next, lining, draggedEdges(hx, hy), false);
      place(d, new Map([[id, next]]));
    } else if (d.kind === 'path' && d.handle && 'index' in d.handle) {
      dragPathPoint(d, d.handle, p, event);
      return;
    }
    setMarks(
      nextMarks && (nextMarks.guides.length > 0 || nextMarks.gaps.length > 0) ? nextMarks : null,
    );
  }

  /**
   * An end or a point of a line follows the pointer, and snaps (Alt switches
   * snapping off): to the fastening points of a box it comes near, to
   * another line, straight across or up from the points beside it, and to
   * the grid when it is shown. An end is fastened to what it snaps to; let
   * go on a box elsewhere, it is fastened to the box by itself. Dragging the
   * middle of a stretch makes a new point there first.
   */
  function dragPathPoint(
    d: Drag,
    handle: { index: number; insert?: boolean },
    p: Point,
    event: { altKey: boolean; shiftKey: boolean },
  ): void {
    const id = [...d.boxes.keys()][0]!;
    const now = currentScene(useStore.getState());
    const el = asLine(now?.elements.find((e) => e.id === id));
    if (!now || !el) return;
    const path = drawnPath(el);
    if (handle.insert) {
      const at = handle.index;
      if (at <= 0 || at >= path.length) return;
      path.splice(at, 0, {
        x: (path[at - 1]!.x + path[at]!.x) / 2,
        y: (path[at - 1]!.y + path[at]!.y) / 2,
      });
    }
    const index = handle.index < 0 ? path.length - 1 : handle.index;
    const isEnd = index === 0 || index === path.length - 1;
    let moving = { x: p.x, y: p.y };
    if (event.shiftKey) {
      // Hold Shift for horizontal, vertical or 45 degrees from the point before (or after) it.
      const fixed = path[index === 0 ? 1 : index - 1]!;
      const ddx = moving.x - fixed.x;
      const ddy = moving.y - fixed.y;
      if (Math.abs(ddx) > 2 * Math.abs(ddy)) moving.y = fixed.y;
      else if (Math.abs(ddy) > 2 * Math.abs(ddx)) moving.x = fixed.x;
      else {
        const m = Math.max(Math.abs(ddx), Math.abs(ddy));
        moving = { x: fixed.x + Math.sign(ddx) * m, y: fixed.y + Math.sign(ddy) * m };
      }
    }
    let found: PathSnap | null = null;
    if (!event.altKey && !event.shiftKey) {
      const { starts, ends } = columnEdges(theme);
      found = snapPathPoint(now, id, path, index, moving, {
        reach: 10 / scale,
        grid: useStore.getState().showGrid
          ? {
              x: [...starts, ...ends],
              y: [theme.grid.marginTop, stage.height - theme.grid.marginBottom],
            }
          : undefined,
      });
      moving = found.point;
    }
    path[index] = { x: Math.round(moving.x * 100) / 100, y: Math.round(moving.y * 100) / 100 };
    const fasten = found?.fasten ?? null;
    useStore.getState().updateScene(
      (s) => {
        const target = s.elements.find((e) => e.id === id);
        if (!target || target.type !== 'shape') return;
        setLinePath(target, path);
        if (isEnd) fastenEnd(target, index === 0 ? 'start' : 'end', fasten);
      },
      `path-${d.seq}`,
      true,
    );
    // The new point is there now: from here on it is that point that is dragged.
    if (handle.insert) d.handle = { index: handle.index };
    setSnap(found);
    setGuides(found ? found.grid : {});
  }

  function onPointerUp(): void {
    const d = drag.current;
    drag.current = null;
    setGuides({});
    setMarks(null);
    setMoving(false);
    if (d && !d.moved && d.enter) useStore.getState().select([d.enter]);
    setSnap(null);
    if (d?.moved && d.kind === 'path') {
      // An end of a connection of a network let go on another node goes to that node in the form too.
      const id = [...d.boxes.keys()][0]!;
      useStore.getState().updateScene((s) => takeLinkEnds(s, id), `path-${d.seq}`, true);
    }
    if (!d || !d.moved || d.kind === 'path' || d.kind === 'point') {
      setTransient(null);
      return;
    }
    const boxes = transient;
    setTransient(null);
    if (!boxes) return;
    useStore.getState().updateScene((s) => {
      for (const [id, box] of boxes) {
        const el = s.elements.find((e) => e.id === id);
        if (el) el.box = box;
      }
      // A line that was dragged away by itself is no longer fastened.
      if (d.kind === 'move') letGoMoved(s, [...boxes.keys()]);
    });
  }

  /** Right-click: a short menu for the element under the pointer. */
  function onContextMenu(event: React.MouseEvent<HTMLDivElement>): void {
    if (!scene) return;
    const state = useStore.getState();
    if (state.editing) return; // the text being edited keeps the system's own menu
    event.preventDefault();
    const p = toStage(event);
    let hit: Element | undefined;
    for (let i = scene.elements.length - 1; i >= 0; i--) {
      if (hits(scene.elements[i]!, p, 10 / scale)) {
        hit = scene.elements[i];
        break;
      }
    }
    if (!hit) {
      setMenu(null);
      return;
    }
    if (!state.selection.includes(hit.id)) state.select([hit.id]);
    setMenu({ x: event.clientX, y: event.clientY, id: hit.id });
  }

  /** What the right-click menu offers for an element: only what can be done with it. */
  function menuEntries(element: Element): MenuEntry[] {
    if (!scene) return [];
    const state = useStore.getState();
    const chosen = scene.elements.filter((e) => state.selection.includes(e.id));
    const entries: MenuEntry[] = [
      {
        label:
          element.type === 'deepdive'
            ? 'Bygg innholdet'
            : element.more && element.more.blocks.length > 0
              ? 'Rediger «Lær mer»'
              : 'Legg til «Lær mer»',
        run: () => state.openBuilder(element.id),
      },
      {
        label: 'Lag kopi',
        run: () => {
          const copies = cloneElements(chosen, 24);
          state.updateScene((sc) => {
            addCopies(sc, copies);
          });
          state.select(copies.map((c) => c.id));
        },
      },
    ];
    if (canGroup(scene, state.selection)) {
      entries.push({
        label: 'Grupper',
        run: () => {
          let members: string[] = [];
          state.updateScene((sc) => {
            members = groupElements(sc, state.selection, () => newId('g'));
          });
          if (members.length) state.select(members);
        },
      });
    }
    if (chosen.some((el) => el.group) && !wholeFigure(scene, state.selection)) {
      entries.push({
        label: 'Del opp gruppen',
        run: () => state.updateScene((sc) => ungroupElements(sc, state.selection)),
      });
    }
    if (offersList(scene, state.selection)) {
      // What cannot be made into a list says why.
      const can = listable(scene, state.selection);
      entries.push({
        label: 'Gjør om til liste',
        disabled: !can.ok,
        note: can.ok ? undefined : can.reason,
        run: makeListOfChosen,
      });
    }
    entries.push({
      label: 'Slett',
      run: () => state.updateScene((sc) => deleteElements(sc, state.selection)),
    });
    return entries;
  }

  function onDoubleClick(event: React.MouseEvent<HTMLDivElement>): void {
    if (!scene) return;
    const state = useStore.getState();
    if (state.editing) return;
    const p = toStage(event);
    // A double click on a point of a line takes it away; on the line, it puts a point there.
    // The stage holds the pointer while it is pressed, so the handle is found where the click was.
    const handleEl = document
      .elementFromPoint(event.clientX, event.clientY)
      ?.closest<HTMLElement>('[data-handle]');
    const chosen = state.selection.length === 1 ? state.selection[0]! : undefined;
    if (chosen && handleEl?.dataset.handle?.startsWith('p:')) {
      const index = Number(handleEl.dataset.handle.slice(2));
      state.updateScene((s) => {
        const target = asLine(s.elements.find((e) => e.id === chosen));
        if (target) removePathPoint(target, index);
      });
      return;
    }
    // A double click on the paler handle in the middle of a stretch puts a point there, as on the line.
    if (handleEl && !handleEl.dataset.handle?.startsWith('mid:')) return;
    let hit: Element | undefined;
    for (let i = scene.elements.length - 1; i >= 0; i--) {
      if (hits(scene.elements[i]!, p, 10 / scale)) {
        hit = scene.elements[i];
        break;
      }
    }
    if (!hit) return;
    if (isLine(hit)) {
      const id = hit.id;
      state.updateScene((s) => {
        const target = asLine(s.elements.find((e) => e.id === id));
        if (target) addPathPoint(target, p);
      });
      state.select([id]);
      return;
    }
    startEditing(hit, event);
  }

  function startEditing(el: Element, at?: { clientX: number; clientY: number }): void {
    const state = useStore.getState();
    if (el.type === 'text' && el.field === 'chapterNumber') {
      state.setNotice({ kind: 'info', text: NUMBER_FOLLOWS });
    } else if (el.type === 'text') {
      state.setEditing({ elementId: el.id });
    } else if (el.type === 'slot') {
      void fillSlot(el.id);
    } else if (el.type === 'shape' && !isLine(el) && el.geometry !== 'curve') {
      // An empty box that says what it is for has room for the writing already.
      if (!el.content && !el.hint) {
        state.updateScene((s) => {
          const target = s.elements.find((e) => e.id === el.id);
          if (target?.type === 'shape') target.content = richText();
        });
      }
      state.setEditing({ elementId: el.id });
    } else if (el.type === 'table') {
      let cell = '0:0';
      if (at) {
        const under = document
          .elementFromPoint(at.clientX, at.clientY)
          ?.closest<HTMLElement>('[data-cell]');
        if (under?.dataset.cell) cell = under.dataset.cell;
      }
      state.setEditing({ elementId: el.id, cell });
    } else if (el.type === 'quiz') {
      // A quiz is written in its form: the cursor goes to the answer that was pressed, or the question.
      const under = at && document.elementFromPoint(at.clientX, at.clientY);
      const choice = under?.closest<HTMLElement>('[data-choice]')?.dataset.choice;
      const field = under?.closest('.ls-quiz-why') ? 'explanation' : (choice ?? 'question');
      state.askForField({ elementId: el.id, field });
    }
  }

  // ---------- Keyboard, copy and paste ----------
  function onKeyDown(event: React.KeyboardEvent<HTMLDivElement>): void {
    const state = useStore.getState();
    if (state.editing || !scene) return;
    const selected = scene.elements.filter((e) => state.selection.includes(e.id));
    // An arrow key moves what is chosen a pixel, ten with Shift, and lines up with nothing.
    const step = event.shiftKey ? 10 : 1;
    const nudge = (dx: number, dy: number): void => {
      if (selected.length === 0) return;
      state.updateScene((s) => {
        for (const el of s.elements) {
          if (state.selection.includes(el.id)) {
            el.box.x += dx;
            el.box.y += dy;
          }
        }
        letGoMoved(s, state.selection);
      }, 'nudge');
    };
    switch (event.key) {
      case 'Delete':
      case 'Backspace':
        if (selected.length) state.updateScene((s) => deleteElements(s, state.selection));
        break;
      case 'ArrowLeft':
        nudge(-step, 0);
        break;
      case 'ArrowRight':
        nudge(step, 0);
        break;
      case 'ArrowUp':
        nudge(0, -step);
        break;
      case 'ArrowDown':
        nudge(0, step);
        break;
      case 'Escape':
        state.select([]);
        break;
      case 'Enter':
      case 'F2':
        if (selected.length === 1) startEditing(selected[0]!);
        break;
      case 'a':
        if (!(event.ctrlKey || event.metaKey)) return;
        state.select(scene.elements.map((e) => e.id));
        break;
      default:
        return;
    }
    event.preventDefault();
  }

  function onCopy(event: React.ClipboardEvent, cut: boolean): void {
    const state = useStore.getState();
    if (state.editing || !scene || state.selection.length === 0) return;
    state.setClipboard(scene.elements.filter((e) => state.selection.includes(e.id)));
    if (cut) state.updateScene((s) => deleteElements(s, state.selection));
    event.preventDefault();
  }

  function onPaste(event: React.ClipboardEvent): void {
    const state = useStore.getState();
    if (state.editing || !scene || state.clipboard.length === 0) return;
    const copies = cloneElements(state.clipboard, 24);
    state.updateScene((s) => {
      addCopies(s, copies);
    });
    state.select(copies.map((c) => c.id));
    event.preventDefault();
  }

  // Leave text editing when the scene loses the element (undo, scene change).
  useEffect(() => {
    if (editing && scene && !scene.elements.some((e) => e.id === editing.elementId)) {
      useStore.getState().setEditing(null);
    }
  }, [editing, scene]);

  if (!scene) {
    return (
      <div className="stage-area stage-empty" ref={area}>
        <p>
          Prosjektet har ingen lysark ennå. Legg til et lysark i lista til venstre, eller importer
          en PowerPoint-fil.
        </p>
      </div>
    );
  }

  const editingElement = editing
    ? scene.elements.find((e) => e.id === editing.elementId)
    : undefined;
  const editingAllowsBold =
    editingElement?.type !== 'text' || theme.roles[editingElement.role].font === 'body';
  // A part of a figure with a form keeps plain lines: the bar offers nothing that would be lost.
  const editingFigure = editingElement?.of ? figureOf(scene, editingElement) : undefined;
  const editingSource = editingElement?.of ? partSource(editingElement.of.part) : undefined;
  const plainNote = !editingFigure
    ? undefined
    : isBoxForm(editingFigure) && editingSource?.kind === 'box'
      ? 'Skriften i en figur følger figuren. Enter gir ny boks, Shift+Enter ny linje.'
      : 'Skriften i en figur følger figuren.';
  const handleSize = 14 / scale;
  const border = 2 / scale;
  const { starts, ends } = columnEdges(theme);
  const single =
    selection.length === 1 ? scene.elements.find((e) => e.id === selection[0]) : undefined;

  const menuElement = menu ? scene.elements.find((e) => e.id === menu.id) : undefined;
  const selected = scene.elements.filter((e) => selection.includes(e.id));
  // Several chosen elements get one frame round them all, and change size as one.
  const many = selected.length > 1 && !editing ? resizable(selection) : [];
  const frame = many.length > 1 ? unionBox(many.map(boxOf)) : undefined;
  const framePictures = many.some((el) => el.type === 'image' || el.type === 'video');
  // What the one chosen line is fastened to is shown, so it is seen why the line follows it.
  const fastenedTo =
    single?.type === 'shape' && isLine(single) && !editing
      ? scene.elements.filter((e) => e.id === single.startAt || e.id === single.endAt)
      : [];

  return (
    <div className="stage-column">
      {menu && menuElement && (
        <ContextMenu
          key={`${menu.id}-${menu.x}-${menu.y}`}
          label="Valg for elementet"
          x={menu.x}
          y={menu.y}
          entries={menuEntries(menuElement)}
          onClose={() => setMenu(null)}
        />
      )}
      <TextToolbar
        editor={editor}
        state={editorState}
        allowBold={editingAllowsBold}
        plain={plainNote}
        onDone={() => useStore.getState().setEditing(null)}
      />
      <div
        className="stage-area"
        ref={area}
        tabIndex={0}
        aria-label="Lysark"
        onKeyDown={onKeyDown}
        onCopy={(e) => onCopy(e, false)}
        onCut={(e) => onCopy(e, true)}
        onPaste={onPaste}
      >
        <div
          className="stage-frame"
          style={{ width: stage.width * scale, height: stage.height * scale }}
        >
          <div
            className="stage-inner"
            ref={inner}
            style={{ width: stage.width, height: stage.height, transform: `scale(${scale})` }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onDoubleClick={onDoubleClick}
            onContextMenu={onContextMenu}
          >
            <SceneView
              scene={scene}
              project={project}
              logo={logo}
              editingId={editing?.elementId ?? null}
              previewSteps={previewSteps}
              answers={stepsOpen}
              placeholders
            />
            <StageCamera scene={scene} />
            <div
              className={`stage-overlay${editing ? ' is-editing' : ''}${moving ? ' is-moving' : ''}`}
            >
              <ZoomFrame scene={scene} scale={scale} />
              {showGrid && (
                <>
                  {starts.map((start, i) => (
                    <div
                      key={i}
                      className="grid-column"
                      style={{
                        left: start,
                        width: ends[i]! - start,
                        top: theme.grid.marginTop,
                        height: stage.height - theme.grid.marginTop - theme.grid.marginBottom,
                      }}
                    />
                  ))}
                </>
              )}
              {guides.x !== undefined && (
                <div
                  className="guide"
                  style={{ left: guides.x, top: 0, width: border, height: stage.height }}
                />
              )}
              {guides.y !== undefined && (
                <div
                  className="guide"
                  style={{ top: guides.y, left: 0, height: border, width: stage.width }}
                />
              )}
              {marks && <LineUpMarks marks={marks} scale={scale} />}
              {snap && <SnapMarks snap={snap} scene={scene} border={border} />}
              {scene.elements.map((el) => {
                const index = stepOf(scene, el.id);
                if (index < 0) return null;
                const box = boxOf(el);
                const size = 30 / scale;
                return (
                  <div
                    key={`step-${el.id}`}
                    className="step-badge"
                    title={`Kommer inn i steg ${index + 1}`}
                    style={{
                      left: box.x - size * 0.8,
                      top: box.y - size * 0.8,
                      width: size,
                      height: size,
                      fontSize: size * 0.55,
                    }}
                  >
                    {index + 1}
                  </div>
                );
              })}
              {fastenedTo.map((el) => {
                const box = boxOf(el);
                return (
                  <div
                    key={`fastened-${el.id}`}
                    className="fasten-target"
                    style={{
                      left: box.x,
                      top: box.y,
                      width: box.w,
                      height: box.h,
                      outlineWidth: border,
                      outlineOffset: border * 2,
                      transform: box.rotation ? `rotate(${box.rotation}deg)` : undefined,
                    }}
                  />
                );
              })}
              {frame && (
                <div
                  className="selection selection-many"
                  style={{
                    left: frame.x,
                    top: frame.y,
                    width: frame.w,
                    height: frame.h,
                    outlineWidth: border,
                  }}
                >
                  {HANDLES.filter(
                    (handle) => !framePictures || (handle.hx !== 0 && handle.hy !== 0),
                  ).map((handle) => (
                    <div
                      key={`${handle.hx},${handle.hy}`}
                      className="handle"
                      data-handle={`m:${handle.hx},${handle.hy}`}
                      style={{
                        left: `calc(${((handle.hx + 1) / 2) * 100}% - ${handleSize / 2}px)`,
                        top: `calc(${((handle.hy + 1) / 2) * 100}% - ${handleSize / 2}px)`,
                        width: handleSize,
                        height: handleSize,
                        borderWidth: border,
                        cursor: handle.cursor,
                      }}
                    />
                  ))}
                </div>
              )}
              {scene.elements
                .filter((el) => selection.includes(el.id))
                // A whole figure with a form is one thing to the lecturer: the frame round
                // it is shown, not a frame round each of its many parts.
                .filter(() => !wholeFigure(scene, selection))
                .map((el) => {
                  const box = boxOf(el);
                  const line = asLine(el);
                  if (line) {
                    const path = linePath({ ...line, box });
                    const last = path.length - 1;
                    const fastened = {
                      start: line.startAt !== undefined,
                      end: line.endAt !== undefined,
                    };
                    const handle = (
                      key: string,
                      at: { x: number; y: number },
                      className: string,
                      title: string,
                      size = handleSize,
                    ) => (
                      <div
                        key={key}
                        className={className}
                        title={title}
                        data-handle={key}
                        style={{
                          left: at.x - size / 2,
                          top: at.y - size / 2,
                          width: size,
                          height: size,
                          borderWidth: border,
                          cursor: 'move',
                        }}
                      />
                    );
                    return (
                      <div key={el.id}>
                        {single && !editing && (
                          <>
                            {/* A paler handle in the middle of each stretch: dragged, it bends the line there. */}
                            {path.slice(1).map((to, i) => {
                              const from = path[i]!;
                              if (Math.hypot(to.x - from.x, to.y - from.y) < handleSize * 3)
                                return null;
                              return handle(
                                `mid:${i}`,
                                { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 },
                                'handle handle-mid',
                                'Dra for å bøye streken her.',
                                handleSize * 0.75,
                              );
                            })}
                            {path
                              .slice(1, last)
                              .map((at, i) =>
                                handle(
                                  `p:${i + 1}`,
                                  at,
                                  'handle handle-point',
                                  'Dra punktet for å flytte det. Dobbeltklikk for å ta det bort.',
                                ),
                              )}
                            {(['start', 'end'] as const).map((which) =>
                              handle(
                                which,
                                which === 'start' ? path[0]! : path[last]!,
                                `handle${fastened[which] ? ' handle-fastened' : ''}`,
                                fastened[which]
                                  ? 'Enden er festet. Dra den bort for å løsne den.'
                                  : 'Dra enden inn på en boks eller en annen strek for å feste den.',
                              ),
                            )}
                          </>
                        )}
                      </div>
                    );
                  }
                  // A numbered mark has one size; a label has a handle on what it points at.
                  const numbered =
                    el.type === 'mark' && markStyle(pictureOf(scene, el)) === 'numbers';
                  const pointed = el.type === 'mark' && !numbered;
                  return (
                    <div
                      key={el.id}
                      className="selection"
                      style={{
                        left: box.x,
                        top: box.y,
                        width: box.w,
                        height: box.h,
                        outlineWidth: border,
                        transform: box.rotation ? `rotate(${box.rotation}deg)` : undefined,
                      }}
                    >
                      {single && !editing && pointed && el.type === 'mark' && (
                        <div
                          className="handle point-handle"
                          data-handle="point"
                          title="Dra for å flytte det merket peker på"
                          style={{
                            left: el.point.x - box.x - handleSize,
                            top: el.point.y - box.y - handleSize,
                            width: handleSize * 2,
                            height: handleSize * 2,
                            borderWidth: border,
                            cursor: 'move',
                          }}
                        />
                      )}
                      {single &&
                        !editing &&
                        !numbered &&
                        HANDLES.map((handle) => (
                          <div
                            key={`${handle.hx},${handle.hy}`}
                            className="handle"
                            data-handle={`${handle.hx},${handle.hy}`}
                            style={{
                              left: `calc(${((handle.hx + 1) / 2) * 100}% - ${handleSize / 2}px)`,
                              top: `calc(${((handle.hy + 1) / 2) * 100}% - ${handleSize / 2}px)`,
                              width: handleSize,
                              height: handleSize,
                              borderWidth: border,
                              cursor: handle.cursor,
                            }}
                          />
                        ))}
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * What something that is moved or changed in size is lined up with, the way
 * Figma shows it: thin guides along the edges and middles that meet, small
 * crosses where they meet, and each gap that is equal to another as a short
 * bar with its size in stage pixels. Drawn in stage pixels, at sizes that
 * stay the same on the screen however large the slide is shown.
 */
function LineUpMarks({ marks, scale }: { marks: Marks; scale: number }) {
  const px = 1 / scale;
  const arm = 3.5 * px;
  const tick = 4 * px;
  return (
    <svg className="line-up-marks" aria-hidden="true">
      {marks.guides.map((g, i) => (
        <line
          key={`g${i}`}
          className="line-up-guide"
          x1={g.axis === 'x' ? g.at : g.from}
          y1={g.axis === 'x' ? g.from : g.at}
          x2={g.axis === 'x' ? g.at : g.to}
          y2={g.axis === 'x' ? g.to : g.at}
          strokeWidth={px}
        />
      ))}
      {marks.crosses.map((c, i) => (
        <path
          key={`c${i}`}
          className="line-up-guide"
          d={`M${c.x - arm} ${c.y - arm}L${c.x + arm} ${c.y + arm}M${c.x - arm} ${c.y + arm}L${c.x + arm} ${c.y - arm}`}
          strokeWidth={px * 1.25}
        />
      ))}
      {marks.gaps.map((gap, i) => {
        const across = gap.axis === 'x';
        const text = String(gap.size);
        const width = (text.length * 6.6 + 10) * px;
        const height = 16 * px;
        const mid = (gap.from + gap.to) / 2;
        // The size stands on the middle of its bar.
        const cx = across ? mid : gap.across;
        const cy = across ? gap.across : mid;
        const bar = across
          ? `M${gap.from} ${gap.across}H${gap.to}M${gap.from} ${gap.across - tick}v${2 * tick}M${gap.to} ${gap.across - tick}v${2 * tick}`
          : `M${gap.across} ${gap.from}V${gap.to}M${gap.across - tick} ${gap.from}h${2 * tick}M${gap.across - tick} ${gap.to}h${2 * tick}`;
        return (
          <g key={`s${i}`} className="line-up-gap">
            <path className="line-up-guide" d={bar} strokeWidth={px * 1.25} />
            <rect
              className="line-up-label"
              x={cx - width / 2}
              y={cy - height / 2}
              width={width}
              height={height}
              rx={3 * px}
            />
            <text
              className="line-up-size"
              x={cx}
              y={cy}
              fontSize={11 * px}
              textAnchor="middle"
              dominantBaseline="central"
            >
              {text}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/**
 * What an end or a point of a line that is dragged snaps to: the four
 * fastening points of a box (the one it takes is filled), another line
 * that is lit with a mark at the place, and thin guides straight across or
 * up from the points beside it.
 */
function SnapMarks({
  snap,
  scene,
  border,
}: {
  snap: PathSnap;
  scene: { elements: Element[] };
  border: number;
}) {
  const box = snap.box && scene.elements.find((e) => e.id === snap.box!.id);
  const line = asLine(snap.line && scene.elements.find((e) => e.id === snap.line!.id));
  const dot = border * 4;
  return (
    <svg className="snap-marks" aria-hidden="true">
      {snap.guides.map((guide, i) => (
        <line
          key={`guide-${i}`}
          className="snap-guide"
          x1={guide.from.x}
          y1={guide.from.y}
          x2={guide.to.x}
          y2={guide.to.y}
          strokeWidth={border * 0.75}
        />
      ))}
      {line && (
        <polyline
          className="snap-line"
          points={linePath(line)
            .map((p) => `${p.x},${p.y}`)
            .join(' ')}
          strokeWidth={border * 4}
        />
      )}
      {snap.line && (
        <circle
          className="snap-place"
          cx={snap.line.at.x}
          cy={snap.line.at.y}
          r={dot * 1.3}
          strokeWidth={border}
        />
      )}
      {box &&
        SIDES.map((side) => {
          const at = sidePoint(box, side, 0);
          return (
            <circle
              key={side}
              className={`fasten-dot${snap.box!.chosen === side ? ' is-chosen' : ''}`}
              cx={at.x}
              cy={at.y}
              // The one that is taken is larger, so it is seen round the handle of the end on it.
              r={snap.box!.chosen === side ? dot * 2.2 : dot}
              strokeWidth={border}
            />
          );
        })}
    </svg>
  );
}
