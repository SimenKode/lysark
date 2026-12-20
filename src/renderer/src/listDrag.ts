// Dragging a slide, or a whole chapter by its heading, to another place in
// the list of slides. It begins when the pointer has moved a little, so that
// a click still chooses. Where the thing will land is worked out from the
// rows of the list as they stand on the screen, and is said as a spot: over
// a row, under the last one, or in a folded chapter. Nothing is changed
// before it is let go. A finger scrolls the list, as it does elsewhere; for
// those who use one, the buttons and the menus move things.
//
// A row of the list is an `li` with `data-scene` (a slide) or
// `data-chapter` (a heading), and the id in it.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Scene } from '../../shared/format/schema';
import { moveChapter, moveSlide, sections, type Place } from '../../shared/layout/order';
import { useStore } from './store';

export interface Dragged {
  kind: 'slide' | 'chapter';
  /** The slide, or the slide the chapter begins on. */
  id: string;
}

/** Where what is dragged will land, as it is shown: by the row it stands at. */
export interface Spot {
  row: string;
  side: 'before' | 'after' | 'into';
}

/** The same, as it is done: a place for a slide, or the chapter to stand before (null: last). */
export type Landing = { slide: Place } | { chapter: string | null };

/** How far the pointer moves before it is a drag and not a click, in pixels. */
const THRESHOLD = 6;
/** How near the top and the bottom of the list it scrolls by itself, and how fast, in pixels. */
const EDGE = 48;
const FASTEST = 14;

type Slide = Pick<Scene, 'id' | 'chapter' | 'repeat'>;

/** The name of a row, as a spot knows it. */
export const slideRow = (id: string): string => `slide:${id}`;
export const chapterRow = (id: string): string => `chapter:${id}`;

const copies = (scenes: ReadonlyArray<Slide>): Slide[] =>
  scenes.map(({ id, chapter, repeat }) => ({
    id,
    ...(chapter === undefined ? {} : { chapter }),
    ...(repeat === undefined ? {} : { repeat }),
  }));

/** Where a slide lands with the pointer at `y`; undefined where it stands already. */
function slideLanding(
  list: HTMLElement,
  scenes: ReadonlyArray<Slide>,
  folded: ReadonlyArray<string>,
  id: string,
  y: number,
): { spot: Spot; landing: Landing } | undefined {
  const parts = sections(scenes);
  const slide = scenes.find((scene) => scene.id === id);
  if (!slide) return undefined;
  /** Last in a section: under its last row, which is over the next heading. */
  const lastIn = (number: number): { spot: Spot; place: Place } => {
    const part = parts[number]!;
    const place = { chapter: part.chapter, at: part.scenes.length };
    if (part.chapter !== null && folded.includes(part.chapter)) {
      return { spot: { row: chapterRow(part.chapter), side: 'into' }, place };
    }
    const next = parts[number + 1];
    return {
      spot: next
        ? { row: chapterRow(next.chapter!), side: 'before' }
        : { row: slideRow(part.scenes[part.scenes.length - 1]!.id), side: 'after' },
      place,
    };
  };

  let found: { spot: Spot; place: Place } | undefined;
  for (const row of list.querySelectorAll<HTMLElement>('li[data-scene], li[data-chapter]')) {
    const { top, height, bottom } = row.getBoundingClientRect();
    const heading = row.dataset.chapter;
    if (heading !== undefined) {
      const number = parts.findIndex((part) => part.chapter === heading);
      if (number < 1) return undefined;
      if (y >= top && y <= bottom && folded.includes(heading)) found = lastIn(number);
      else if (y < top + height / 2) found = lastIn(number - 1);
    } else if (y < top + height / 2) {
      const before = row.dataset.scene!;
      const number = parts.findIndex((part) => part.scenes.some((scene) => scene.id === before));
      const part = parts[number];
      if (!part) return undefined;
      const at = part.scenes
        .filter((scene) => scene.id !== id || before === id)
        .findIndex((scene) => scene.id === before);
      // A chapter never begins on a repeat: over its first slide is last in the section before.
      found =
        slide.repeat && at === 0 && number > 0
          ? lastIn(number - 1)
          : {
              spot: { row: slideRow(before), side: 'before' },
              place: { chapter: part.chapter, at },
            };
    }
    if (found) break;
  }
  found ??= lastIn(parts.length - 1);
  if (!moveSlide(copies(scenes), id, found.place)) return undefined;
  return { spot: found.spot, landing: { slide: found.place } };
}

/** Where a chapter lands with the pointer at `y`: only between chapters. */
function chapterLanding(
  list: HTMLElement,
  scenes: ReadonlyArray<Slide>,
  id: string,
  y: number,
): { spot: Spot; landing: Landing } | undefined {
  const headings = [...list.querySelectorAll<HTMLElement>('li[data-chapter]')];
  const rows = list.querySelectorAll<HTMLElement>('li[data-scene], li[data-chapter]');
  const last = rows[rows.length - 1];
  if (!last) return undefined;
  let before: string | null = null;
  for (const [index, heading] of headings.entries()) {
    const top = heading.getBoundingClientRect().top;
    const next = headings[index + 1];
    const bottom = next ? next.getBoundingClientRect().top : last.getBoundingClientRect().bottom;
    if (y < (top + bottom) / 2) {
      before = heading.dataset.chapter!;
      break;
    }
  }
  if (!moveChapter(copies(scenes), id, before)) return undefined;
  const spot: Spot =
    before !== null
      ? { row: chapterRow(before), side: 'before' }
      : {
          row:
            last.dataset.scene !== undefined
              ? slideRow(last.dataset.scene)
              : chapterRow(last.dataset.chapter!),
          side: 'after',
        };
  return { spot, landing: { chapter: before } };
}

/** A click that comes of letting go at the end of a drag is not a choice. */
function swallowClick(): void {
  const stop = (event: Event): void => {
    event.stopPropagation();
    event.preventDefault();
    done();
  };
  const done = (): void => {
    window.removeEventListener('click', stop, true);
    window.removeEventListener('pointerdown', done, true);
  };
  window.addEventListener('click', stop, true);
  // It comes at once if it comes: a click that begins after this is one of its own.
  window.addEventListener('pointerdown', done, true);
  window.setTimeout(done, 0);
}

export function useListDrag(
  list: React.RefObject<HTMLElement | null>,
  onDrop: (what: Dragged, landing: Landing) => void,
): {
  dragged: Dragged | null;
  spot: Spot | null;
  /** To be called when the pointer goes down on a row. */
  grab: (event: React.PointerEvent, what: Dragged) => void;
} {
  const [dragged, setDragged] = useState<Dragged | null>(null);
  const [spot, setSpot] = useState<Spot | null>(null);
  const drop = useRef(onDrop);
  drop.current = onDrop;
  /** Puts an end to a drag that is going on, without doing anything. */
  const breakOff = useRef<(() => void) | null>(null);
  useEffect(() => () => breakOff.current?.(), []);

  const grab = useCallback(
    (event: React.PointerEvent, what: Dragged): void => {
      if (event.button !== 0 || event.pointerType === 'touch' || breakOff.current) return;
      const { pointerId, clientX: startX, clientY: startY } = event;
      let y = startY;
      let going = false;
      let cancelled = false;
      let landing: Landing | undefined;
      let timer: number | undefined;

      /** Works out again where it will land: the pointer has moved, or the list under it. */
      const look = (): void => {
        const el = list.current;
        const { project, folded } = useStore.getState();
        if (!el || !project) return;
        const found =
          what.kind === 'slide'
            ? slideLanding(el, project.scenes, folded, what.id, y)
            : chapterLanding(el, project.scenes, what.id, y);
        landing = found?.landing;
        const next = found?.spot ?? null;
        setSpot((was) => (was?.row === next?.row && was?.side === next?.side ? was : next));
      };
      /** Near its edges the list scrolls by itself, faster the nearer. */
      const scroll = (): void => {
        const el = list.current;
        if (!el) return;
        const { top, bottom } = el.getBoundingClientRect();
        const up = Math.min(1, (top + EDGE - y) / EDGE);
        const down = Math.min(1, (y - (bottom - EDGE)) / EDGE);
        const by = up > 0 ? -up : down > 0 ? down : 0;
        if (by === 0) return;
        const was = el.scrollTop;
        el.scrollTop += Math.sign(by) * Math.max(1, Math.abs(by) * FASTEST);
        if (el.scrollTop !== was) look();
      };
      const stopShowing = (): void => {
        window.clearInterval(timer);
        going = false;
        setDragged(null);
        setSpot(null);
      };
      const end = (): void => {
        if (going) stopShowing();
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', end);
        window.removeEventListener('blur', end);
        window.removeEventListener('keydown', onKey, true);
        breakOff.current = null;
      };
      const onMove = (move: PointerEvent): void => {
        if (move.pointerId !== pointerId || cancelled) return;
        y = move.clientY;
        if (!going) {
          if (Math.hypot(move.clientX - startX, y - startY) < THRESHOLD) return;
          going = true;
          // The pointer is followed outside the list too, and lights up nothing on its way.
          list.current?.setPointerCapture(pointerId);
          timer = window.setInterval(scroll, 16);
          setDragged(what);
        }
        look();
      };
      const onUp = (up: PointerEvent): void => {
        if (up.pointerId !== pointerId) return;
        const landed = going ? landing : undefined;
        if (going || cancelled) swallowClick();
        end();
        if (landed) drop.current(what, landed);
      };
      const onKey = (key: KeyboardEvent): void => {
        if (!going) return;
        // While something is held, the keyboard can only let go of it.
        key.preventDefault();
        key.stopPropagation();
        if (key.key !== 'Escape') return;
        cancelled = true;
        stopShowing();
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', end);
      window.addEventListener('blur', end);
      window.addEventListener('keydown', onKey, true);
      breakOff.current = end;
    },
    [list],
  );

  return { dragged, spot, grab };
}
