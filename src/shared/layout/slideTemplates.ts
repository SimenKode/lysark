// The lecturer's own templates: a slide they have made, kept so that it stands
// in the gallery of every lecture of the same shape (the owner, 21.12.2026:
// «Ferdige og egne maler»). A template holds what stands on the slide and
// how it looks, never its sound, manuscript, steps, events, camera, chapter
// or whether it is in the video. The program's settings folder keeps them
// (src/main/slideTemplates.ts); here is what is made of a slide, and of a
// template when it is used. Types only from the format.
import type { Element, Paragraph, RichText, Scene, SlotElement } from '../format/schema';
import { answerStep } from './quiz';

/** What a template keeps of a slide. */
export type TemplateScene = Pick<
  Scene,
  'kind' | 'background' | 'decoration' | 'shapeVariant' | 'showLogo' | 'elements'
>;

/** How long a hint made from a text can be. */
const HINT_LENGTH = 40;

/**
 * What a text says, made into a hint: its first line that has something in
 * it, cut after a whole word when it is long.
 */
export function hintOf(text: string): string {
  const line =
    text
      .split('\n')
      .map((one) => one.replace(/\s+/g, ' ').trim())
      .find((one) => one !== '') ?? '';
  if (line.length <= HINT_LENGTH) return line;
  const cut = line.slice(0, HINT_LENGTH - 1);
  const word = cut.lastIndexOf(' ');
  return `${(word > HINT_LENGTH / 2 ? cut.slice(0, word) : cut).trimEnd()}…`;
}

function plain(content: RichText): string {
  return content.paragraphs.map((p) => p.runs.map((run) => run.text).join('')).join('\n');
}

/** An empty text that goes on as the first paragraph did: a list stays a list. */
function emptied(content: RichText): RichText {
  const first: Paragraph | undefined = content.paragraphs[0];
  return {
    paragraphs: [
      {
        level: first?.level ?? 0,
        list: first?.list ?? 'none',
        ...(first?.numberStyle ? { numberStyle: first.numberStyle } : {}),
        runs: [],
      },
    ],
  };
}

/**
 * What a template keeps of a slide. With `keep`, everything on it stays as
 * it is. Without, every text box is emptied and says what it said as its
 * hint, and every picture becomes a place for a picture with the same box
 * (its marks go with it). The parts of a figure with a form are its form's.
 */
export function templateOf(scene: Scene, keep: boolean): TemplateScene {
  let elements = structuredClone(scene.elements);
  if (!keep) {
    const places = new Set<string>();
    elements = elements.map((el): Element => {
      if (el.type === 'image') {
        places.add(el.id);
        const hint = hintOf(el.alt);
        const slot: SlotElement = {
          id: el.id,
          type: 'slot',
          box: el.box,
          ...(hint ? { hint } : {}),
          ...(el.name !== undefined ? { name: el.name } : {}),
          ...(el.group !== undefined ? { group: el.group } : {}),
          ...(el.more !== undefined ? { more: el.more } : {}),
        };
        return slot;
      }
      if (el.type !== 'text' || el.of) return el;
      const said = hintOf(plain(el.content));
      if (said === '' && el.field === undefined) return el;
      const text = { ...el, content: emptied(el.content) };
      if (said !== '' && el.field === undefined) text.hint = said;
      return text;
    });
    // The marks and the legend of a picture belong to that picture.
    elements = elements.filter(
      (el) => !((el.type === 'mark' || el.type === 'legend') && places.has(el.on)),
    );
  }
  return {
    kind: scene.kind,
    ...(scene.background !== undefined ? { background: scene.background } : {}),
    decoration: scene.decoration,
    shapeVariant: scene.shapeVariant,
    showLogo: scene.showLogo,
    elements,
  };
}

/** Calls `visit` with every asset id the elements use, also in their "Lær mer" content. */
function eachAsset(
  elements: Element[],
  visit: (id: string, set: (id: string) => void) => void,
): void {
  for (const el of elements) {
    if (el.type === 'image') visit(el.asset, (id) => (el.asset = id));
    else if (el.type === 'video') {
      const { source } = el;
      if (source.kind === 'asset') visit(source.asset, (id) => (source.asset = id));
      if (el.poster) visit(el.poster, (id) => (el.poster = id));
    }
    for (const block of el.more?.blocks ?? []) {
      if (block.kind === 'image') visit(block.asset, (id) => (block.asset = id));
      else if (block.kind === 'video') {
        const { source } = block;
        if (source.kind === 'asset') visit(source.asset, (id) => (source.asset = id));
        if (block.poster) visit(block.poster, (id) => (block.poster = id));
      } else if (block.kind === 'figure') {
        for (const part of block.elements) {
          if (part.type === 'image') visit(part.asset, (id) => (part.asset = id));
        }
      }
    }
  }
}

/** The assets the elements of a template use, each once. */
export function templateAssets(elements: Element[]): string[] {
  const ids = new Set<string>();
  eachAsset(elements, (id) => ids.add(id));
  return [...ids];
}

/**
 * A new slide made from a template. Every element gets a new id, and so does
 * every group; what points at another element of the slide points at the new
 * one (a fastened line, a mark, a part of a figure). `assets` says what the
 * template's assets are called in the lecture. A quiz gets a step of its own
 * that shows its answer, as every quiz that is put in does.
 */
export function sceneFromTemplate(
  template: TemplateScene,
  newId: (prefix: string) => string,
  assets: ReadonlyMap<string, string> = new Map(),
): Scene {
  const elements = structuredClone(template.elements);
  const ids = new Map(elements.map((el) => [el.id, newId('e')]));
  const groups = new Map<string, string>();
  for (const el of elements) {
    el.id = ids.get(el.id)!;
    if (el.group !== undefined) {
      if (!groups.has(el.group)) groups.set(el.group, newId('g'));
      el.group = groups.get(el.group)!;
    }
    if (el.of) el.of = { ...el.of, figure: ids.get(el.of.figure) ?? el.of.figure };
    if (el.type === 'mark' || el.type === 'legend') el.on = ids.get(el.on) ?? el.on;
    if (el.type === 'shape') {
      if (el.startAt) el.startAt = ids.get(el.startAt) ?? el.startAt;
      if (el.endAt) el.endAt = ids.get(el.endAt) ?? el.endAt;
    }
  }
  eachAsset(elements, (id, set) => {
    const now = assets.get(id);
    if (now !== undefined) set(now);
  });
  return {
    id: newId('s'),
    title: '',
    kind: template.kind,
    ...(template.background !== undefined ? { background: template.background } : {}),
    decoration: template.decoration,
    shapeVariant: template.shapeVariant,
    showLogo: template.showLogo,
    elements,
    timeline: elements
      .filter((el) => el.type === 'quiz')
      .map((quiz) => answerStep([quiz.id], newId('t'))),
    script: '',
  };
}
