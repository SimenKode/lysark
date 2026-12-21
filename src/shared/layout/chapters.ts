// Text boxes that follow the chapter, as on a chapter page: one shows the
// number of the chapter its slide stands in, another its name (the owner,
// 21.12.2026: «Siden følger kapittelet»). The name lives on the slide the
// chapter begins on (`Scene.chapter`); the boxes only show it. One function
// writes their text after every change (`followChapters`, called from the
// store's `update`), so the render code, the HTML player and the video never
// work out a number or a name: they draw what was written.
//
// A chapter is numbered when a slide in it has a box for the number: the
// first such chapter is 1, the next 2, and a chapter without one (a pause)
// is not counted, as in the owner's talk about AI. Every page in the same
// chapter shows the same number and name. A page before the first chapter
// stands in none, and its boxes are empty.
import type { Paragraph, RichText, Scene, TextElement } from '../format/schema';
import { sections } from './order';

type Slide = Pick<Scene, 'id' | 'chapter' | 'repeat' | 'elements' | 'title' | 'kind'>;

function plain(content: RichText): string {
  return content.paragraphs.map((p) => p.runs.map((run) => run.text).join('')).join('\n');
}

/** The boxes of a slide that follow the chapter, of one kind or of both. */
function fieldBoxes(scene: Pick<Scene, 'elements'>, field?: TextElement['field']): TextElement[] {
  return scene.elements.filter(
    (el): el is TextElement =>
      el.type === 'text' && el.field !== undefined && (field === undefined || el.field === field),
  );
}

/** What the boxes of each slide are to show: by the slide's id, the number and the name of its chapter. */
export function chapterValues(
  scenes: ReadonlyArray<Slide>,
): Map<string, { number: string; name: string }> {
  const values = new Map<string, { number: string; name: string }>();
  let count = 0;
  for (const part of sections(scenes)) {
    const own = part.scenes.filter((scene) => !scene.repeat);
    const numbered =
      part.chapter !== null && own.some((scene) => fieldBoxes(scene, 'chapterNumber').length > 0);
    if (numbered) count += 1;
    const value = {
      number: numbered ? String(count) : '',
      name: part.chapter !== null ? part.name : '',
    };
    for (const scene of own) values.set(scene.id, value);
  }
  return values;
}

/**
 * The text a box is to have when it shows `text`. A box that shows it
 * already keeps what it has (bold, a list); otherwise it gets one paragraph
 * with the text, in the place and the look of its first.
 */
function written(content: RichText, text: string): RichText | undefined {
  if (plain(content) === text) return undefined;
  const first: Paragraph | undefined = content.paragraphs[0];
  const run = first?.runs[0];
  const look = {
    ...(run?.bold ? { bold: true } : {}),
    ...(run?.italic ? { italic: true } : {}),
  };
  return {
    paragraphs: [
      {
        level: first?.level ?? 0,
        list: first?.list ?? 'none',
        ...(first?.numberStyle ? { numberStyle: first.numberStyle } : {}),
        runs: text ? [{ text, ...look }] : [],
      },
    ],
  };
}

/**
 * Writes the number and the name of its chapter into every box that follows
 * the chapter. A slide's own name (shown in the list and in "Innhold")
 * follows its name box too, as long as it was the name the box showed, or
 * empty. Repeats are left to `followRepeats`, which shows what their slide
 * shows. Nothing is touched where nothing is to change, so the function can
 * run after every change without making one.
 */
export function followChapters(scenes: Slide[]): void {
  if (!scenes.some((scene) => !scene.repeat && fieldBoxes(scene).length > 0)) return;
  const values = chapterValues(scenes);
  for (const scene of scenes) {
    if (scene.repeat) continue;
    const boxes = fieldBoxes(scene);
    const value = values.get(scene.id);
    if (boxes.length === 0 || !value) continue;
    for (const box of boxes) {
      const text = box.field === 'chapterNumber' ? value.number : value.name;
      const was = plain(box.content);
      const content = written(box.content, text);
      if (!content) continue;
      box.content = content;
      if (box.field === 'chapterName' && (scene.title === '' || scene.title === was)) {
        scene.title = text;
      }
    }
  }
}

/**
 * What is typed in a name box renames the chapter the slide stands in. A
 * slide that stands in no chapter begins one with that name. Only the first
 * line counts: a chapter's name is one line.
 */
export function renameFromBox(scenes: Slide[], sceneId: string, text: string): void {
  const name = text.split('\n')[0]!.trim();
  const part = sections(scenes).find((one) => one.scenes.some((scene) => scene.id === sceneId));
  if (!part) return;
  const target = scenes.find((scene) => scene.id === (part.chapter ?? sceneId));
  if (!target || target.repeat) return;
  if (part.chapter === null && name === '') return;
  target.chapter = name;
}

/**
 * The chapter pages of a lecture made before boxes could follow the
 * chapter: pages of the kind «Kapittelside» that begin a chapter, with a
 * title (or a number) that does not follow it yet.
 */
function olderPages(scenes: ReadonlyArray<Slide>): Slide[] {
  return scenes.filter(
    (scene) =>
      !scene.repeat &&
      scene.kind === 'section' &&
      scene.chapter !== undefined &&
      fieldBoxes(scene).length === 0 &&
      scene.elements.some(
        (el) => el.type === 'text' && (el.role === 'title' || el.role === 'number'),
      ),
  );
}

/** True when «La nummer og navn følge kapitlene» would change something. */
export function canLetChaptersFollow(scenes: ReadonlyArray<Slide>): boolean {
  return olderPages(scenes).length > 0;
}

/** The first box of a role on a slide, from the top. */
function firstOfRole(scene: Slide, role: TextElement['role']): TextElement | undefined {
  return scene.elements
    .filter((el): el is TextElement => el.type === 'text' && el.role === role && !el.of)
    .sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x)[0];
}

/**
 * «La nummer og navn følge kapitlene»: on every chapter page that begins a
 * chapter, the text box with the role `number` becomes the box for the
 * number, and the one with the role `title` the box for the name. A page
 * without a number box keeps only its name. Returns how many pages were
 * changed; their text is written by `followChapters` afterwards.
 */
export function letChaptersFollow(scenes: Slide[]): number {
  const pages = olderPages(scenes);
  for (const scene of pages) {
    const number = firstOfRole(scene, 'number');
    const title = firstOfRole(scene, 'title');
    if (number) number.field = 'chapterNumber';
    if (title) title.field = 'chapterName';
  }
  return pages.length;
}
