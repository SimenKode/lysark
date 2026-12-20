// The order of the lecture: which chapter a slide is in, and moving slides
// and whole chapters about. A chapter is only a name on the slide it begins
// on (`Scene.chapter`), so a slide that is moved as a plain item of a list
// would take the chapter with it, or leave it behind in the wrong place.
// Here the lecture is a row of sections instead: the slides before the first
// chapter, and then the chapters, each with what stands in it. A heading
// stays where it is when slides move past it, and the name is put on
// whatever slide comes first under it afterwards.
//
// A slide that is shown once more in a recording (a "repeat", see
// repeats.ts) stands in a section like any other, but a chapter never begins
// on one: a repeat that comes first under a heading belongs to the section
// before it, as `chapters` in slides.ts counts too.
//
// The functions that move change the list they are given (the editor calls
// them on a draft, so each is one undo step). When nothing would change they
// leave the list alone and say so.
import type { Scene } from '../format/schema';
import { chapters } from './slides';

type Slide = Pick<Scene, 'id' | 'chapter' | 'repeat'>;

/** The name a chapter has until the lecturer types another. */
export const NEW_CHAPTER = 'Nytt kapittel';

export interface Section<S extends Slide = Slide> {
  /** The slide the chapter begins on; null for the slides before the first chapter. */
  chapter: string | null;
  /** Its name; empty for the slides before the first chapter. */
  name: string;
  /** What stands in it, in order, repeats included. */
  scenes: S[];
}

/**
 * The sections of the lecture, in order. The first is always what stands
 * before the first chapter, also when that is nothing (or everything).
 */
export function sections<S extends Slide>(scenes: ReadonlyArray<S>): Section<S>[] {
  const parts = chapters(scenes).map((part): Section<S> => {
    const first = scenes[part.first]!;
    const begins = !first.repeat && first.chapter !== undefined;
    return {
      chapter: begins ? first.id : null,
      name: part.name,
      scenes: scenes.slice(part.first, part.last + 1),
    };
  });
  if (parts[0]?.chapter === null) return parts;
  return [{ chapter: null, name: '', scenes: parts.length > 0 ? [] : scenes.slice() }, ...parts];
}

/** The section a slide stands in. */
export function sectionOf<S extends Slide>(
  scenes: ReadonlyArray<S>,
  id: string,
): Section<S> | undefined {
  return sections(scenes).find((part) => part.scenes.some((scene) => scene.id === id));
}

/** The slides the chapters begin on, in order. */
export function chapterStarts(scenes: ReadonlyArray<Slide>): string[] {
  return sections(scenes).flatMap((part) => (part.chapter === null ? [] : [part.chapter]));
}

// ---------- Moving a slide ----------

/** A place for a slide: a section, and a place in it. */
export interface Place {
  /** The slide the chapter begins on now; null for before the first chapter. */
  chapter: string | null;
  /** How many of those in the section stand before it, the slide that is moved not counted. */
  at: number;
}

export interface Moved {
  /** The name of the chapter that had nothing left in it, and is gone. */
  emptied?: string;
}

/** Moves a slide to a place. Undefined when that is where it stands. */
export function moveSlide(scenes: Slide[], id: string, to: Place): Moved | undefined {
  const parts = sections(scenes);
  const from = parts.find((part) => part.scenes.some((scene) => scene.id === id));
  const into = parts.find((part) => part.chapter === to.chapter);
  if (!from || !into) return undefined;
  const [slide] = from.scenes.splice(
    from.scenes.findIndex((scene) => scene.id === id),
    1,
  );
  into.scenes.splice(Math.max(0, Math.min(into.scenes.length, to.at)), 0, slide!);

  // Every chapter begins on the first slide of its own that stands in it now.
  const begins = new Map<string, string>();
  const moved: Moved = {};
  for (const part of parts) {
    if (part.chapter === null) continue;
    const first = part.scenes.find((scene) => !scene.repeat);
    if (first) begins.set(first.id, part.name);
    else moved.emptied = part.name;
  }
  const order = parts.flatMap((part) => part.scenes);
  const sameOrder = order.every((scene, index) => scene.id === scenes[index]!.id);
  const marked = order.filter((scene) => !scene.repeat && scene.chapter !== begins.get(scene.id));
  if (sameOrder && marked.length === 0) return undefined;
  for (const scene of marked) {
    const name = begins.get(scene.id);
    if (name === undefined) delete scene.chapter;
    else scene.chapter = name;
  }
  if (!sameOrder) scenes.splice(0, scenes.length, ...order);
  return moved;
}

/**
 * The place one step up or down from where a slide stands: past its
 * neighbour, or, at the edge of its chapter, over the heading and into the
 * chapter beside it. Undefined when there is nowhere to go.
 */
export function stepPlace(
  scenes: ReadonlyArray<Slide>,
  id: string,
  delta: -1 | 1,
): Place | undefined {
  const parts = sections(scenes);
  const number = parts.findIndex((part) => part.scenes.some((scene) => scene.id === id));
  const part = parts[number];
  if (!part) return undefined;
  const at = part.scenes.findIndex((scene) => scene.id === id);
  if (delta < 0) {
    if (at > 0) return { chapter: part.chapter, at: at - 1 };
    const before = parts[number - 1];
    return before && { chapter: before.chapter, at: before.scenes.length };
  }
  if (at < part.scenes.length - 1) return { chapter: part.chapter, at: at + 1 };
  const after = parts[number + 1];
  // A repeat cannot come first in a chapter: it goes past the slide that does.
  return after && { chapter: after.chapter, at: part.scenes[at]!.repeat ? 1 : 0 };
}

// ---------- Moving a chapter ----------

/**
 * The chapter another chapter is to stand before to be one step up or down;
 * null for last. Undefined when there is nowhere to go.
 */
function stepBefore(
  scenes: ReadonlyArray<Slide>,
  chapter: string,
  delta: -1 | 1,
): string | null | undefined {
  const starts = chapterStarts(scenes);
  const at = starts.indexOf(chapter);
  if (at < 0) return undefined;
  if (delta < 0) return at > 0 ? starts[at - 1]! : undefined;
  if (at >= starts.length - 1) return undefined;
  return starts[at + 2] ?? null;
}

/** True when a chapter has another chapter to change places with, above it or below it. */
export function canMoveChapter(
  scenes: ReadonlyArray<Slide>,
  chapter: string,
  delta: -1 | 1,
): boolean {
  return stepBefore(scenes, chapter, delta) !== undefined;
}

/**
 * Moves a chapter with everything in it: one step up (-1) or down (1), to
 * stand before another chapter (the slide that one begins on), or last
 * (null). What stands before the first chapter always stays first. Returns
 * false when the chapter stands there already.
 */
export function moveChapter(scenes: Slide[], chapter: string, to: -1 | 1 | string | null): boolean {
  const before = typeof to === 'number' ? stepBefore(scenes, chapter, to) : to;
  if (before === undefined || before === chapter) return false;
  const parts = sections(scenes);
  const from = parts.findIndex((part) => part.chapter === chapter);
  if (from < 0) return false;
  const [moved] = parts.splice(from, 1);
  const into = before === null ? parts.length : parts.findIndex((part) => part.chapter === before);
  if (into < 0 || into === from) return false;
  parts.splice(into, 0, moved!);
  scenes.splice(0, scenes.length, ...parts.flatMap((part) => part.scenes));
  return true;
}

// ---------- A new chapter ----------

/**
 * Where a new chapter is to begin when the lecturer stands on the slide with
 * this index: on a slide that is there (`on`), or on a new one that is put in
 * at an index (`at`). It begins on the slide one is on; from a repeat, on the
 * next slide. Where a chapter begins already, the new one gets a new slide
 * at the end of the chapter one is in, so no chapter is emptied by it.
 */
export function newChapterPlace(
  scenes: ReadonlyArray<Slide>,
  index: number,
): { on: string } | { at: number } {
  const scene = scenes[index];
  if (!scene) return { at: scenes.length };
  const own = scene.repeat ? scenes.slice(index).find((s) => !s.repeat) : scene;
  if (own && own.chapter === undefined) return { on: own.id };
  const part = sectionOf(scenes, scene.id)!;
  const last = part.scenes[part.scenes.length - 1]!;
  return { at: scenes.findIndex((s) => s.id === last.id) + 1 };
}

// ---------- Chapters that are folded in the list ----------

/**
 * Which chapters are folded after a change to the lecture. A chapter is
 * known by the slide it begins on, and that can be another one now: the
 * chapter is found again by its name and by what stands in it. The slide
 * the lecturer is on is never put out of sight by a change: if it has landed
 * in a folded chapter, that chapter is opened.
 */
export function foldsAfter(
  before: ReadonlyArray<Slide>,
  after: ReadonlyArray<Slide>,
  folded: ReadonlyArray<string>,
  current: string | null,
): ReadonlyArray<string> {
  if (folded.length === 0 || before === after) return folded;
  const was = sections(before);
  const now = sections(after).filter((part) => part.chapter !== null);
  const asMany = was.length - 1 === now.length;
  const kept = new Set<string>();
  for (const part of was) {
    if (part.chapter === null || !folded.includes(part.chapter)) continue;
    const mine = new Set(part.scenes.map((scene) => scene.id));
    const shared = (other: Section): number =>
      other.scenes.filter((scene) => mine.has(scene.id)).length;
    const named = now
      .filter((other) => other.name === part.name && shared(other) > 0)
      .sort((a, b) => shared(b) - shared(a));
    const same = named.find((other) => other.chapter === part.chapter) ?? named[0];
    // With another name it is the same chapter only when no chapter has come or gone.
    const found = same ?? (asMany ? now.find((o) => o.chapter === part.chapter) : undefined);
    if (found) kept.add(found.chapter!);
  }
  if (current !== null) {
    const stood = sectionOf(before, current)?.chapter;
    const stands = sectionOf(after, current)?.chapter;
    if (stands && !(stood && folded.includes(stood))) kept.delete(stands);
  }
  return kept.size === folded.length && folded.every((id) => kept.has(id)) ? folded : [...kept];
}
