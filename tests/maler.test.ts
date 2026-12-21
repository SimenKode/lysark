// @vitest-environment happy-dom
// Layouts for a new slide, text boxes with a hint, places for a picture,
// chapter pages whose number and name follow the chapters, and the
// lecturer's own templates (format 25). The content is test content.
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { newId, newProject, newScene, plainText, richText } from '../src/shared/format/factory';
import { stageFor, type Orientation, type Stage } from '../src/shared/format/constants';
import {
  FORMAT_VERSION,
  parseProject,
  type Element,
  type ImageElement,
  type Project,
  type Scene,
  type SlotElement,
  type TextElement,
  type ThemeStyle,
} from '../src/shared/format/schema';
import {
  canLetChaptersFollow,
  chapterValues,
  followChapters,
  letChaptersFollow,
  renameFromBox,
} from '../src/shared/layout/chapters';
import {
  LAYOUTS,
  LAYOUT_KINDS,
  layoutDecoration,
  layoutElements,
  type Layout,
} from '../src/shared/layout/layouts';
import { moveChapter, moveSlide, sections } from '../src/shared/layout/order';
import { followRepeats, handOnChapter } from '../src/shared/layout/repeats';
import {
  hintOf,
  sceneFromTemplate,
  templateAssets,
  templateOf,
} from '../src/shared/layout/slideTemplates';
import { pictureInSlot } from '../src/shared/layout/slots';
import { SCENE_STRINGS, renderScene, type RenderContext } from '../src/shared/render/scene';
import { THEME_REN, THEME_REN_UPRIGHT, getTheme, logoArea } from '../src/shared/theme/theme';
import { testQuiz } from './fixtures/quiz';

type Rect = { x: number; y: number; w: number; h: number };
const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

let counter = 0;
const id = (prefix: string): string => `${prefix}_${++counter}`;

const text = (
  role: TextElement['role'],
  said: string,
  more: Partial<TextElement> = {},
): TextElement => ({
  id: id('e'),
  type: 'text',
  role,
  content: richText(said),
  align: 'left',
  valign: 'top',
  box: { x: 120, y: 120, w: 600, h: 100, rotation: 0 },
  ...more,
});

// ---------- Layouts ----------

describe('the layouts of a new slide', () => {
  /** USN's style, and one that stands for every other (they all have the same layouts). */
  const STYLES = ['ren', 'lys'] as const;
  /** The parts of a layout with ids that do not depend on what was made before. */
  const counted = (layout: Layout, stage: Stage, style: ThemeStyle): Element[] => {
    let made = 0;
    return layoutElements(layout, stage, style, (prefix) => `${prefix}_${++made}`);
  };
  for (const orientation of ['landscape', 'portrait'] as Orientation[]) {
    const stage = stageFor(orientation);
    const usn = orientation === 'portrait' ? THEME_REN_UPRIGHT : THEME_REN;
    for (const style of STYLES) {
      for (const layout of LAYOUTS) {
        it(`${layout}, ${orientation}, ${style}: inside the stage, in reading order, nothing on top of anything`, () => {
          const elements = layoutElements(layout, stage, style, id);
          for (const el of elements) {
            expect(el.box.x).toBeGreaterThanOrEqual(usn.grid.marginX);
            expect(el.box.x + el.box.w).toBeLessThanOrEqual(stage.width - usn.grid.marginX);
            expect(el.box.y).toBeGreaterThanOrEqual(60);
            expect(el.box.y + el.box.h).toBeLessThanOrEqual(stage.height);
          }
          // Text refers to roles only: no size and no colour of its own, and it says what it is for.
          const texts = elements.filter((el): el is TextElement => el.type === 'text');
          for (const box of texts) {
            expect(box.fontSize).toBeUndefined();
            expect(box.color).toBeUndefined();
            expect(box.hint?.trim()).toBeTruthy();
            expect(plainText(box.content)).toBe('');
          }
          // No two boxes lie on each other, and a bar stands beside its text.
          for (const [i, a] of elements.entries()) {
            for (const b of elements.slice(i + 1))
              expect(overlaps(a.box, b.box), `${a.id} ${b.id}`).toBe(false);
          }
          // The bars lie behind, and the boxes come as they are read: the title first, then by rows.
          const kinds = elements.map((el) => el.type);
          const firstBox = kinds.findIndex((kind) => kind !== 'shape');
          if (firstBox >= 0) expect(kinds.slice(firstBox)).not.toContain('shape');
          const read = elements.filter((el) => el.type !== 'shape');
          const rank = (el: Element): number => (el.type === 'text' && el.role === 'title' ? 0 : 1);
          const sorted = [...read].sort((p, q) =>
            rank(p) !== rank(q)
              ? rank(p) - rank(q)
              : Math.abs(p.box.y - q.box.y) > 40
                ? p.box.y - q.box.y
                : p.box.x - q.box.x,
          );
          expect(read.map((el) => el.id)).toEqual(sorted.map((el) => el.id));
        });
      }

      it(`${orientation}, ${style}: a number of two digits and a chapter name of two lines have room`, () => {
        // In the largest sizes the roles have: USN's, on a page for a chapter.
        const { number, title } = usn.roles;
        const chapter = layoutElements('chapter', stage, style, id).filter(
          (el): el is TextElement => el.type === 'text',
        );
        const numberBox = chapter.find((el) => el.field === 'chapterNumber')!.box;
        const nameBox = chapter.find((el) => el.field === 'chapterName')!.box;
        // «12»: two figures, each a little more than half as wide as they are high.
        expect(numberBox.w).toBeGreaterThanOrEqual(2 * 0.6 * number.size);
        expect(numberBox.h).toBeGreaterThanOrEqual(number.size * number.lineHeight);
        const line = title.size * usn.titleSceneScale * title.lineHeight;
        expect(nameBox.h).toBeGreaterThanOrEqual(Math.floor(2 * line));
        // The number stands above the name, or beside it.
        expect(
          numberBox.y + numberBox.h <= nameBox.y || numberBox.x + numberBox.w <= nameBox.x,
        ).toBe(true);
      });
    }

    it(`${orientation}: in USN's style nothing lies across the brand shapes or the logo`, () => {
      for (const layout of LAYOUTS) {
        const kind = LAYOUT_KINDS[layout];
        for (const el of layoutElements(layout, stage, 'ren', id)) {
          // The front page and the chapter page carry the brand shapes.
          if (kind === 'title' || kind === 'section') {
            expect(overlaps(el.box, usn.decoration), `${layout} ${el.id}`).toBe(false);
          }
          for (const language of ['nb', 'en'] as const) {
            expect(overlaps(el.box, logoArea(usn, language)), `${layout} ${el.id}`).toBe(false);
          }
        }
      }
    });

    it(`${orientation}: is the same in every style but USN's, and asks there for no brand shapes`, () => {
      for (const layout of LAYOUTS) {
        const kind = LAYOUT_KINDS[layout];
        expect(layoutDecoration(layout, 'ren'), layout).toBe(
          kind === 'title' || kind === 'section',
        );
        for (const style of ['lys', 'mork', 'egen'] as const) {
          expect(layoutDecoration(layout, style), `${layout} ${style}`).toBe(false);
          expect(counted(layout, stage, style)).toEqual(counted(layout, stage, 'lys'));
        }
        // Only the front, chapter and closing pages are laid out for the style.
        const own = !['title', 'section', 'closing'].includes(kind);
        if (own) expect(counted(layout, stage, 'lys')).toEqual(counted(layout, stage, 'ren'));
      }
      // The chapter page of the other styles is the owner's: the number above the name.
      const chapter = layoutElements('chapter', stage, 'lys', id).filter(
        (el): el is TextElement => el.type === 'text',
      );
      const numberBox = chapter.find((el) => el.field === 'chapterNumber')!.box;
      const nameBox = chapter.find((el) => el.field === 'chapterName')!.box;
      expect(numberBox.y + numberBox.h).toBeLessThanOrEqual(nameBox.y);
      expect(numberBox.x).toBe(nameBox.x);
    });
  }

  it('makes the kind of slide each layout is, with new ids every time', () => {
    const one = layoutElements('front', stageFor('landscape'), 'lys', newId);
    const two = layoutElements('front', stageFor('landscape'), 'lys', newId);
    expect(one.map((el) => el.id)).not.toEqual(two.map((el) => el.id));
    expect(LAYOUT_KINDS.chapter).toBe('section');
    expect(LAYOUT_KINDS.closing).toBe('closing');
    expect(layoutElements('empty', stageFor('portrait'), 'ren', newId)).toEqual([]);
    for (const style of STYLES) {
      const chapter = layoutElements('chapter', stageFor('landscape'), style, newId);
      const texts = chapter.filter((el): el is TextElement => el.type === 'text');
      expect(texts.filter((el) => el.field).map((el) => [el.role, el.field])).toEqual([
        ['title', 'chapterName'],
        ['number', 'chapterNumber'],
      ]);
      // Three points: a heading and a text beside each bar.
      expect(chapter.filter((el) => el.type === 'shape').length).toBe(3);
      expect(texts.filter((el) => el.role === 'heading').length).toBe(3);
    }
    const picture = layoutElements('pictureText', stageFor('portrait'), 'lys', newId);
    expect(picture.some((el) => el.type === 'slot')).toBe(true);
  });
});

// ---------- The format ----------

describe('format 25', () => {
  it('reads a lecture of format 24 as it was', () => {
    const old = { ...newProject('A'), version: 24 } as unknown as Project;
    old.scenes.push(newScene('content', 'A'));
    expect(FORMAT_VERSION).toBe(26);
    expect(parseProject(structuredClone(old))).toEqual({ ...old, version: 26 });
  });

  it('takes hints, boxes that follow the chapter, and places for a picture', () => {
    const project = newProject('A');
    const scene = newScene('section', 'A');
    scene.chapter = 'A';
    scene.elements = layoutElements('chapter', stageFor('landscape'), 'lys', newId);
    scene.elements.push({
      id: 'p',
      type: 'slot',
      hint: 'B',
      box: { x: 1, y: 1, w: 2, h: 2, rotation: 0 },
    });
    project.scenes.push(scene);
    expect(parseProject(structuredClone(project))).toEqual(project);
    const wrong = structuredClone(project);
    const named = wrong.scenes[0]!.elements.find((el) => el.type === 'text')!;
    (named as unknown as { field: string }).field = 'chapterTitle';
    expect(() => parseProject(wrong)).toThrow(/skadet/);
  });
});

// ---------- What is drawn ----------

describe('a hint and a place for a picture, drawn', () => {
  const project = newProject('A');
  const context = (more: Partial<RenderContext> = {}): RenderContext => ({
    doc: document,
    project,
    theme: getTheme(project),
    mode: 'edit',
    assetUrl: () => undefined,
    logo: {},
    strings: SCENE_STRINGS.nb,
    ...more,
  });
  const scene = newScene('content', 'A');
  const empty = text('body', '', {
    id: 'tom',
    hint: 'Tekst',
    content: { paragraphs: [{ level: 0, list: 'bullet', runs: [] }] },
  });
  const written = text('body', 'A', { id: 'skrevet', hint: 'Tekst' });
  const slot: SlotElement = {
    id: 'sted',
    type: 'slot',
    hint: 'B',
    box: { x: 900, y: 200, w: 600, h: 400, rotation: 0 },
  };
  scene.elements.push(empty, written, slot);

  it('says what a box is for where the slide is edited, and nothing to a student', () => {
    const edited = renderScene(context({ placeholders: true }), scene);
    expect(edited.querySelector('[data-el="tom"] .ls-hint')?.textContent).toBe('Tekst');
    expect(edited.querySelector('[data-el="skrevet"] .ls-hint')).toBeNull();
    expect(edited.querySelector('[data-el="skrevet"]')?.textContent).toBe('A');
    expect(edited.querySelector('[data-el="sted"] .ls-slot-label')?.textContent).toBe('Velg bilde');
    expect(edited.querySelector('[data-el="sted"] .ls-slot-hint')?.textContent).toBe('B');
    for (const mode of ['edit', 'play'] as const) {
      const shown = renderScene(context({ mode }), scene);
      // Not even the bullet of the empty list, and nothing to read.
      expect(shown.querySelector('[data-el="tom"]')!.textContent).toBe('');
      expect(shown.querySelector('[data-el="tom"] .ls-marker, [data-el="tom"] li')).toBeNull();
      // Hidden on the box itself, since the steps show and hide what is round it.
      expect(shown.querySelectorAll('[data-el="tom"] > [aria-hidden="true"]').length).toBe(1);
      expect(shown.querySelector('[data-el="sted"]')!.textContent).toBe('');
      expect(shown.querySelector('[data-el="sted"] svg')).toBeNull();
      expect(shown.querySelectorAll('[data-el="sted"] > [aria-hidden="true"]').length).toBe(1);
      expect(shown.querySelector('[data-el="skrevet"] [aria-hidden]')).toBeNull();
    }
  });

  it("puts the chosen picture in the place, whole and in the middle, with the place's id", () => {
    const grouped: SlotElement = {
      ...slot,
      group: 'g',
      name: 'N',
      more: { title: 'A', blocks: [] },
    };
    const wide = pictureInSlot(grouped, 'a_1', { w: 1200, h: 400 });
    expect(wide).toEqual({
      id: 'sted',
      type: 'image',
      asset: 'a_1',
      alt: '',
      box: { x: 900, y: 300, w: 600, h: 200, rotation: 0 },
      name: 'N',
      group: 'g',
      more: { title: 'A', blocks: [] },
    });
    const tall = pictureInSlot(slot, 'a_1', { w: 100, h: 400 });
    expect(tall.box).toEqual({ x: 1150, y: 200, w: 100, h: 400, rotation: 0 });
  });
});

// ---------- Chapter pages ----------

/** A lecture: slides by name, "[X]" begins chapter X, "X*" is a chapter page, "X+" one without a number. */
function chaptered(line: string): Scene[] {
  const scenes: Scene[] = [];
  let chapter: string | undefined;
  for (const word of line.split(' ')) {
    const begins = /^\[(.*)\]$/.exec(word);
    if (begins) {
      chapter = begins[1];
      continue;
    }
    const name = word.replace(/[*+]$/, '');
    const scene = newScene(word.endsWith('*') || word.endsWith('+') ? 'section' : 'content', '');
    scene.id = `s_${name}`;
    if (word.endsWith('*'))
      scene.elements = layoutElements('chapter', stageFor('landscape'), 'lys', id);
    if (word.endsWith('+')) {
      scene.elements = [text('title', '', { field: 'chapterName', hint: 'Navn' })];
    }
    if (chapter !== undefined) {
      scene.chapter = chapter;
      chapter = undefined;
    }
    scenes.push(scene);
  }
  followChapters(scenes);
  return scenes;
}

/** What the chapter pages show: "name: number/name". */
function shows(scenes: Scene[]): string {
  return scenes
    .filter((scene) => scene.elements.some((el) => el.type === 'text' && el.field))
    .map((scene) => {
      const box = (field: TextElement['field']): string => {
        const found = scene.elements.find(
          (el): el is TextElement => el.type === 'text' && el.field === field,
        );
        return found ? plainText(found.content) : '-';
      };
      return `${scene.id.slice(2)}:${box('chapterNumber')}/${box('chapterName')}`;
    })
    .join(' ');
}

describe('a chapter page follows its chapter', () => {
  it('numbers the chapters that have a page with a number, and names each', () => {
    const scenes = chaptered('A [Ett] B* C [Pause] D+ [To] E* F [Tre] G* H');
    expect(shows(scenes)).toBe('B:1/Ett D:-/Pause E:2/To G:3/Tre');
    // A slide's own name follows its name box while it was the box's.
    expect(scenes.find((s) => s.id === 's_E')!.title).toBe('To');
    expect(chapterValues(scenes).get('s_A')).toEqual({ number: '', name: '' });
  });

  it('keeps number and name right when chapters are moved, renamed and taken away', () => {
    const scenes = chaptered('A [Ett] B* C [To] E* F [Tre] G* H');
    moveChapter(scenes, 's_G', 's_B');
    followChapters(scenes);
    expect(shows(scenes)).toBe('G:1/Tre B:2/Ett E:3/To');
    scenes.find((s) => s.id === 's_B')!.chapter = 'Nytt';
    followChapters(scenes);
    expect(shows(scenes)).toBe('G:1/Tre B:2/Nytt E:3/To');
    expect(scenes.find((s) => s.id === 's_B')!.title).toBe('Nytt');
    // The page of chapter "Tre" is deleted: its chapter goes on from the next slide.
    const at = scenes.findIndex((s) => s.id === 's_G');
    handOnChapter(scenes, at);
    scenes.splice(at, 1);
    followChapters(scenes);
    expect(shows(scenes)).toBe('B:1/Nytt E:2/To');
  });

  it('a page moved into the middle of a chapter shows that chapter', () => {
    const scenes = chaptered('A [Ett] B* C [To] E* F G [Tre] H* I');
    moveSlide(scenes, 's_H', { chapter: 's_B', at: 2 });
    followChapters(scenes);
    // Chapter "Tre" begins on I now, and has no page with a number.
    expect(sections(scenes).map((part) => part.name)).toEqual(['', 'Ett', 'To', 'Tre']);
    expect(shows(scenes)).toBe('B:1/Ett H:1/Ett E:2/To');
    // Out of every chapter: empty, and the hint says what it is for.
    moveSlide(scenes, 's_H', { chapter: null, at: 0 });
    followChapters(scenes);
    expect(shows(scenes)).toBe('H:/ B:1/Ett E:2/To');
  });

  it('a repeat of a chapter page shows what the page shows', () => {
    const scenes = chaptered('A [Ett] B* C [To] E* F');
    const page = scenes.find((s) => s.id === 's_E')!;
    scenes.push({ ...structuredClone(page), id: 's_E2', repeat: { of: 's_E', shown: [] } });
    delete scenes[scenes.length - 1]!.chapter;
    scenes.find((s) => s.id === 's_E')!.chapter = 'Annet';
    followChapters(scenes);
    const project = { ...newProject('A'), scenes };
    const after = followRepeats(project);
    expect(shows(after.scenes)).toBe('B:1/Ett E:2/Annet E2:2/Annet');
  });

  it('changes nothing where nothing is to change', () => {
    const scenes = chaptered('A [Ett] B* C');
    const before = JSON.stringify(scenes);
    followChapters(scenes);
    expect(JSON.stringify(scenes)).toBe(before);
    // Bold text in a name box stays bold as long as it says the name.
    const box = scenes[1]!.elements.find(
      (el): el is TextElement => el.type === 'text' && el.field === 'chapterName',
    )!;
    box.content = {
      paragraphs: [{ level: 0, list: 'none', runs: [{ text: 'Et', bold: true }, { text: 't' }] }],
    };
    followChapters(scenes);
    expect(box.content.paragraphs[0]!.runs).toEqual([{ text: 'Et', bold: true }, { text: 't' }]);
  });

  it('renames the chapter from its name box, and begins one where there is none', () => {
    const scenes = chaptered('A* [Ett] B* C');
    renameFromBox(scenes, 's_B', 'To\nmer');
    followChapters(scenes);
    expect(shows(scenes)).toBe('A:/ B:1/To');
    renameFromBox(scenes, 's_A', 'Null');
    followChapters(scenes);
    expect(shows(scenes)).toBe('A:1/Null B:2/To');
  });

  it('lets the pages of a lecture from before follow the chapters, on a word', () => {
    const page = (name: string, number?: string): Scene => {
      const scene = newScene('section', name);
      scene.id = `s_${name}`;
      scene.chapter = name;
      if (number)
        scene.elements.push(
          text('number', number, { box: { x: 120, y: 100, w: 200, h: 200, rotation: 0 } }),
        );
      scene.elements.push(
        text('title', name, { box: { x: 120, y: 400, w: 600, h: 100, rotation: 0 } }),
      );
      scene.elements.push(
        text('title', 'Annen', { box: { x: 120, y: 600, w: 600, h: 100, rotation: 0 } }),
      );
      return scene;
    };
    const divider = newScene('section', 'Skille');
    divider.elements.push(text('title', 'Skille'));
    const scenes = [page('Ett', '7'), divider, page('Pause'), page('To', '9')];
    expect(canLetChaptersFollow(scenes)).toBe(true);
    expect(letChaptersFollow(scenes)).toBe(3);
    followChapters(scenes);
    // A section page that begins no chapter is left alone; the pause keeps only its name.
    expect(divider.elements.some((el) => el.type === 'text' && el.field)).toBe(false);
    expect(shows(scenes)).toBe('Ett:1/Ett Pause:-/Pause To:2/To');
    // The second title on a page stays ordinary text.
    expect(scenes[0]!.elements.filter((el) => el.type === 'text' && el.field).length).toBe(2);
    expect(canLetChaptersFollow(scenes)).toBe(false);
  });
});

// ---------- Own templates ----------

describe('a slide kept as a template, and used', () => {
  function slide(): Scene {
    const scene = newScene('content', 'A');
    scene.background = 'lysIndigo';
    scene.script = 'Manus';
    scene.chapter = 'Ett';
    scene.skip = true;
    const picture: ImageElement = {
      id: 'bilde',
      type: 'image',
      asset: 'a_bilde',
      alt: 'Bilde av A og B, som er et langt alternativ',
      group: 'g1',
      box: { x: 100, y: 100, w: 400, h: 300, rotation: 0 },
    };
    const label = text('body', 'Første linje som er ganske lang og fortsetter\nAndre linje', {
      id: 'tekst',
      group: 'g1',
      box: { x: 600, y: 100, w: 400, h: 300, rotation: 0 },
    });
    const list = text('body', '', {
      id: 'liste',
      content: { paragraphs: [{ level: 1, list: 'bullet', runs: [{ text: 'A' }] }] },
    });
    const arrow: Element = {
      id: 'pil',
      type: 'shape',
      geometry: 'arrow',
      startAt: 'bilde',
      endAt: 'tekst',
      box: { x: 500, y: 250, w: 100, h: 1, rotation: 0 },
    };
    const mark: Element = {
      id: 'merke',
      type: 'mark',
      on: 'bilde',
      text: 'M',
      point: { x: 200, y: 200 },
      anchor: { x: 100, y: 100, w: 400, h: 300 },
      box: { x: 180, y: 180, w: 40, h: 40, rotation: 0 },
    };
    const quiz = { ...testQuiz(1, [1]), id: 'quiz' };
    const film: Element = {
      id: 'film',
      type: 'video',
      source: { kind: 'asset', asset: 'a_film' },
      title: 'F',
      poster: 'a_bilde',
      box: { x: 1, y: 1, w: 160, h: 90, rotation: 0 },
    };
    scene.elements.push(picture, label, list, arrow, mark, quiz, film);
    scene.timeline.push({
      id: 't1',
      actions: [{ target: 'tekst', effect: 'fade', duration: 0.5 }],
    });
    return scene;
  }

  it('makes a hint of the first line of a text', () => {
    expect(hintOf('  \n  A   B \nC')).toBe('A B');
    expect(hintOf('Første linje som er ganske lang og fortsetter')).toBe(
      'Første linje som er ganske lang og…',
    );
    expect(hintOf('A'.repeat(60))).toBe(`${'A'.repeat(39)}…`);
  });

  it('keeps what stands on the slide and its look, nothing else', () => {
    const kept = templateOf(slide(), true);
    expect(Object.keys(kept).sort()).toEqual([
      'background',
      'decoration',
      'elements',
      'kind',
      'shapeVariant',
      'showLogo',
    ]);
    expect(kept.elements.map((el) => el.type)).toEqual([
      'image',
      'text',
      'text',
      'shape',
      'mark',
      'quiz',
      'video',
    ]);
    expect(templateAssets(kept.elements).sort()).toEqual(['a_bilde', 'a_film']);
  });

  it('empties the text, which says what it said, and makes the pictures places', () => {
    const emptied = templateOf(slide(), false);
    const [place, label, list] = emptied.elements as [SlotElement, TextElement, TextElement];
    expect(place).toEqual({
      id: 'bilde',
      type: 'slot',
      hint: 'Bilde av A og B, som er et langt…',
      group: 'g1',
      box: { x: 100, y: 100, w: 400, h: 300, rotation: 0 },
    });
    expect(plainText(label.content)).toBe('');
    expect(label.hint).toBe('Første linje som er ganske lang og…');
    // A list stays a list.
    expect(list.content.paragraphs).toEqual([{ level: 1, list: 'bullet', runs: [] }]);
    expect(list.hint).toBe('A');
    // The marks of a picture go with it.
    expect(emptied.elements.some((el) => el.type === 'mark')).toBe(false);
    expect(templateAssets(emptied.elements).sort()).toEqual(['a_bilde', 'a_film']);
  });

  it('gives a slide made from it new ids that still point at each other, and a step for the answer', () => {
    const template = templateOf(slide(), true);
    const scene = sceneFromTemplate(template, newId, new Map([['a_bilde', 'a_ny']]));
    const byType = (type: string) => scene.elements.find((el) => el.type === type)!;
    const picture = byType('image') as ImageElement;
    const label = scene.elements.find((el) => el.type === 'text')!;
    const arrow = byType('shape') as Extract<Element, { type: 'shape' }>;
    const mark = byType('mark') as Extract<Element, { type: 'mark' }>;
    const quiz = byType('quiz');
    const film = byType('video') as Extract<Element, { type: 'video' }>;
    expect(new Set(scene.elements.map((el) => el.id)).size).toBe(7);
    for (const old of ['bilde', 'tekst', 'pil', 'merke', 'quiz', 'film']) {
      expect(scene.elements.some((el) => el.id === old)).toBe(false);
    }
    expect([arrow.startAt, arrow.endAt]).toEqual([picture.id, label.id]);
    expect(mark.on).toBe(picture.id);
    expect(picture.group).toBe(label.group);
    expect(picture.group).not.toBe('g1');
    expect(picture.asset).toBe('a_ny');
    expect(film.poster).toBe('a_ny');
    expect(film.source).toEqual({ kind: 'asset', asset: 'a_film' });
    // Nothing of the slide's own, and the quiz has its answer step.
    expect([scene.title, scene.script, scene.chapter, scene.skip]).toEqual([
      '',
      '',
      undefined,
      undefined,
    ]);
    expect(scene.timeline).toEqual([
      {
        id: expect.any(String),
        kind: 'answer',
        actions: [{ target: quiz.id, effect: 'fade', duration: expect.any(Number) }],
      },
    ]);
    expect(scene.background).toBe('lysIndigo');
    // A second slide from the same template has ids of its own.
    const again = sceneFromTemplate(template, newId);
    expect(again.elements.some((el) => scene.elements.some((one) => one.id === el.id))).toBe(false);
    expect(() => parseProject({ ...newProject('A'), scenes: [scene, again] })).not.toThrow();
  });

  it('keeps the parts of a figure with their figure', () => {
    const scene = newScene('content', 'A');
    scene.elements.push(
      {
        id: 'fig',
        type: 'figure',
        template: 'process',
        items: [{ id: 'i1', text: 'A' }],
        group: 'gf',
        box: { x: 0, y: 0, w: 100, h: 100, rotation: 0 },
      },
      { ...text('body', 'A'), id: 'del', of: { figure: 'fig', part: 'i1' }, group: 'gf' },
    );
    const made = sceneFromTemplate(templateOf(scene, false), newId);
    const [figure, part] = made.elements as [Element, TextElement];
    expect(part.of).toEqual({ figure: figure.id, part: 'i1' });
    // A part's text is its form's: it is not emptied.
    expect(plainText(part.content)).toBe('A');
  });
});

// ---------- Kept in the settings folder ----------

describe('own templates in the settings folder', () => {
  let userData: string;
  let work: string;
  let store: typeof import('../src/main/slideTemplates');

  beforeAll(async () => {
    userData = mkdtempSync(join(tmpdir(), 'lysark-maler-'));
    work = mkdtempSync(join(tmpdir(), 'lysark-maler-arbeid-'));
    mkdirSync(join(work, 'media'), { recursive: true });
    writeFileSync(join(work, 'media', 'bilde.png'), Buffer.from('A'));
    vi.doMock('electron', () => ({ app: { getPath: () => userData } }));
    store = await import('../src/main/slideTemplates');
  });
  afterAll(() => {
    vi.doUnmock('electron');
    rmSync(userData, { recursive: true, force: true });
    rmSync(work, { recursive: true, force: true });
  });

  const asset = { kind: 'image' as const, file: 'media/bilde.png', mime: 'image/png', bytes: 1 };
  const request = (name: string, orientation: Orientation = 'landscape') => {
    const scene = newScene('content', 'A');
    scene.elements.push({
      id: 'b',
      type: 'image',
      asset: 'a_b',
      alt: '',
      box: { x: 0, y: 0, w: 10, h: 10, rotation: 0 },
    });
    return { name, orientation, scene: templateOf(scene, true), assets: { a_b: asset } };
  };

  it('keeps a template with its pictures named by their content, and reads it back', () => {
    const saved = store.saveTemplate(work, request('  B  '));
    expect(saved.name).toBe('B');
    expect(saved.assets.a_b!.file).toMatch(/^media\/[0-9a-f]{16}\.png$/);
    expect(readFileSync(join(userData, 'maler', saved.assets.a_b!.file), 'utf8')).toBe('A');
    store.saveTemplate(work, request('A', 'portrait'));
    expect(store.listTemplates().map((t) => [t.name, t.orientation])).toEqual([
      ['A', 'portrait'],
      ['B', 'landscape'],
    ]);
    const file = JSON.parse(readFileSync(join(userData, 'maler', `${saved.id}.json`), 'utf8'));
    expect([file.format, file.version]).toEqual(['lysark-mal', FORMAT_VERSION]);
  });

  it('leaves a damaged template out without a word', () => {
    const folder = join(userData, 'maler');
    writeFileSync(join(folder, 'm_skadet01.json'), '{ ikke json');
    writeFileSync(
      join(folder, 'm_skadet02.json'),
      JSON.stringify({
        format: 'lysark-mal',
        version: FORMAT_VERSION,
        name: 'X',
        orientation: 'landscape',
        scene: { kind: 'tull' },
        assets: {},
      }),
    );
    // One that needs a file that is not there.
    const good = JSON.parse(
      readFileSync(
        join(
          folder,
          readdirSync(folder).find((n) => n.endsWith('.json') && !n.includes('skadet'))!,
        ),
        'utf8',
      ),
    );
    good.assets.a_b.file = 'media/finnes-ikke.png';
    writeFileSync(join(folder, 'm_skadet03.json'), JSON.stringify(good));
    // A name that is not one of its own is not read at all.
    writeFileSync(join(folder, '..json'), JSON.stringify(good));
    expect(store.listTemplates().map((t) => t.name)).toEqual(['A', 'B']);
  });

  it('copies the pictures into a lecture, renames, and deletes for good with what no one needs', () => {
    const [a, b] = store.listTemplates();
    const other = mkdtempSync(join(tmpdir(), 'lysark-maler-annen-'));
    const used = store.useTemplate(other, b!.id);
    expect(readFileSync(join(other, used.a_b!.file), 'utf8')).toBe('A');
    rmSync(other, { recursive: true, force: true });
    expect(store.renameTemplate(b!.id, 'C\nD').name).toBe('C D');
    store.deleteTemplate(a!.id);
    // The picture is still needed by the other template.
    expect(existsIn('media')).toHaveLength(1);
    store.deleteTemplate(b!.id);
    expect(existsIn('media')).toHaveLength(0);
    expect(store.listTemplates()).toEqual([]);
    expect(() => store.deleteTemplate('../innstillinger')).toThrow();
  });

  const existsIn = (sub: string): string[] => readdirSync(join(userData, 'maler', sub));
});
