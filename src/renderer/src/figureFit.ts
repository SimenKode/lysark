// The size of the text in the boxes of a list, a process and layers, when
// the lecturer has chosen none: the largest, not above the template's own,
// at which the text of every box fits its box without a word being broken.
// It is found here, where the slide is edited, by measuring a copy out of
// sight in fixed steps (as the quiz is fitted, src/shared/render/quiz.ts),
// and kept on the figure (`fittedSize`), so that the HTML file, the video
// and paper draw exactly the same without measuring anything. The store
// asks for it after every change (./store.ts).
import type { FigureElement, Project, Scene, ShapeElement } from '../../shared/format/schema';
import { isBoxForm } from '../../shared/layout/lists';
import { figureParts, ownFontSize } from '../../shared/layout/templates';
import { SCENE_STRINGS, renderScene, type RenderContext } from '../../shared/render/scene';
import { getTheme } from '../../shared/theme/theme';

/** The smallest the text is made. Text that does not fit even so is let be. */
const LEAST = 12;
/** Few and fixed steps, so that a hair's breadth one way or the other gives the same answer everywhere. */
const STEP = 2;

const known = new Map<string, number>();
const KNOWN_KEPT = 400;
/** Typefaces that have been asked for, whatever came of it. */
const asked = new Set<string>();

function fontsThere(family: string): boolean {
  const fonts = document.fonts as FontFaceSet | undefined;
  if (typeof fonts?.check !== 'function' || asked.has(family)) return true;
  return ['400 32px', '700 32px'].every((face) => fonts.check(`${face} ${family}`));
}

/** Calls `then` once the typeface can be measured. */
function whenFontsThere(family: string, then: () => void): void {
  void Promise.all(
    ['400 32px', '700 32px'].map((face) =>
      document.fonts.load(`${face} ${family}`).catch(() => undefined),
    ),
  ).then(() => {
    asked.add(family);
    then();
  });
}

type Look = Pick<Project, 'theme' | 'orientation' | 'meta'>;

/** What the size depends on: the text of the boxes, how they stand, the frame and the typeface. */
function keyOf(project: Look, figure: FigureElement, family: string, lineHeight: number): string {
  return JSON.stringify([
    family,
    lineHeight,
    project.orientation ?? '',
    figure.template,
    figure.arrangement ?? '',
    figure.direction ?? '',
    figure.box.w,
    figure.box.h,
    figure.items.map((item) => [item.text, item.detail ?? '']),
  ]);
}

/** Measures the boxes of a figure at each size, from its own down, and gives the largest that fits. */
function measure(project: Look, figure: FigureElement): number {
  const own = ownFontSize(figure);
  const plain: FigureElement = { ...figure, fittedSize: undefined, fontSize: own };
  const boxes = figureParts(plain).filter(
    (spec) => spec.part.startsWith('box:') && spec.look?.content && spec.box,
  );
  if (boxes.length === 0) return own;
  const theme = getTheme(project);
  const elements: ShapeElement[] = boxes.map((spec, i) => ({
    ...spec.look!,
    id: `fit_${i}`,
    type: 'shape',
    box: { x: 0, y: 0, w: spec.box!.w, h: spec.box!.h, rotation: 0 },
  }));
  const scene: Scene = {
    id: 'fit',
    title: '',
    kind: 'content',
    decoration: false,
    shapeVariant: 0,
    showLogo: false,
    elements,
    timeline: [],
    script: '',
  };
  const ctx: RenderContext = {
    doc: document,
    project: project as Project,
    theme,
    mode: 'edit',
    assetUrl: () => undefined,
    logo: {},
    strings: SCENE_STRINGS[project.meta.language],
  };
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText =
    'position:fixed;left:-40000px;top:0;visibility:hidden;pointer-events:none;contain:layout;';
  host.appendChild(renderScene(ctx, scene));
  document.body.appendChild(host);
  const contents = elements.map((el) => {
    const node = host.querySelector<HTMLElement>(`[data-el="${el.id}"] .ls-shape-content`)!;
    // As tall as its text, from the top, and a word too long for a line stands out of it.
    node.style.bottom = 'auto';
    node.style.height = 'auto';
    node.style.justifyContent = 'flex-start';
    node.style.overflowWrap = 'normal';
    return { node, h: el.box.h };
  });
  const fitsAt = (size: number): boolean => {
    for (const { node } of contents) node.style.fontSize = `${size}px`;
    return contents.every(
      ({ node, h }) => node.offsetHeight <= h + 0.5 && node.scrollWidth <= node.clientWidth + 0.5,
    );
  };
  const sizes: number[] = [];
  for (let size = own; size >= LEAST; size -= STEP) sizes.push(size);
  let found = sizes[sizes.length - 1]!;
  if (fitsAt(own)) found = own;
  else {
    // The largest that fits, of those there are.
    let low = 1;
    let high = sizes.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (fitsAt(sizes[middle]!)) high = middle;
      else low = middle + 1;
    }
    if (low < sizes.length) found = sizes[low]!;
  }
  host.remove();
  return found;
}

/** A change of the size the boxes of a figure are fitted to. `size` is absent for the template's own. */
export interface Fit {
  scene: string;
  figure: string;
  size: number | undefined;
}

/**
 * What is to change in the project for the text of every list, process and
 * layers to be fitted to its boxes; nothing when it is so already. A figure
 * whose lecturer has chosen a size keeps no fitted size. When the typeface
 * cannot be measured yet, the figures are let be, and `later` is called when
 * it can.
 */
export function fitsFor(project: Project, later: () => void): Fit[] {
  const fits: Fit[] = [];
  const theme = getTheme(project);
  const family = theme.fonts.body;
  let waiting = false;
  for (const scene of project.scenes) {
    for (const el of scene.elements) {
      if (el.type !== 'figure') continue;
      if (!isBoxForm(el) || el.fontSize !== undefined) {
        if (el.fittedSize !== undefined)
          fits.push({ scene: scene.id, figure: el.id, size: undefined });
        continue;
      }
      if (!fontsThere(family)) {
        waiting = true;
        continue;
      }
      const key = keyOf(project, el, family, theme.roles.body.lineHeight);
      let size = known.get(key);
      if (size === undefined) {
        size = measure(project, el);
        known.set(key, size);
        if (known.size > KNOWN_KEPT) known.delete(known.keys().next().value!);
      }
      const wanted = size === ownFontSize(el) ? undefined : size;
      if (wanted !== el.fittedSize) fits.push({ scene: scene.id, figure: el.id, size: wanted });
    }
  }
  if (waiting) whenFontsThere(family, later);
  return fits;
}

/** Gives the figures the sizes found. */
export function applyFits(project: Project, fits: readonly Fit[]): void {
  for (const fit of fits) {
    const scene = project.scenes.find((one) => one.id === fit.scene);
    const figure = scene?.elements.find((el) => el.id === fit.figure);
    if (figure?.type !== 'figure') continue;
    if (fit.size === undefined) delete figure.fittedSize;
    else figure.fittedSize = fit.size;
  }
}
