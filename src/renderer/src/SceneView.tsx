// Shows a scene using the shared render code. Nodes of elements that have
// not changed are kept between renders, so images do not reload while the
// owner edits something else.
import { memo, useLayoutEffect, useRef } from 'react';
import { closingUrl, hasLogo, logoUrl, mediaUrl, type LogoStatus } from '../../shared/api';
import type { Element, Project, Scene } from '../../shared/format/schema';
import { stageOf } from '../../shared/format/constants';
import { SCENE_STRINGS, renderScene, type RenderContext } from '../../shared/render/scene';
import { applySceneMoves, sceneMoves, visibility, type Move } from '../../shared/render/timeline';
import { standsOnColor, standsOnPicture } from '../../shared/layout/pictures';
import { getTheme, sceneSurface } from '../../shared/theme/theme';

export function renderContext(project: Project, logo: LogoStatus): RenderContext {
  const language = project.meta.language;
  return {
    doc: document,
    project,
    theme: getTheme(project),
    mode: 'edit',
    assetUrl: (id) => {
      const asset = project.assets[id];
      return asset ? mediaUrl(asset.file) : undefined;
    },
    logo: {
      light: hasLogo(logo, language, 'light')
        ? logoUrl(language, 'light', logo.version)
        : undefined,
      dark: hasLogo(logo, language, 'dark') ? logoUrl(language, 'dark', logo.version) : undefined,
    },
    strings: SCENE_STRINGS[project.meta.language],
    closing: logo.closing ? closingUrl(logo.version) : undefined,
  };
}

/** What of the text being written in follows the element while it is written in. */
const WRITING_STYLE = [
  'fontSize',
  'fontFamily',
  'fontWeight',
  'lineHeight',
  'color',
  'textAlign',
  'justifyContent',
] as const;

/**
 * The element being written in is drawn anew while the writing goes on (a
 * box of a list that is laid out anew when another box is made, and whose
 * text is fitted anew): the text being written stays where it is, with its
 * cursor, and what is around it is the new drawing.
 */
function keepWriting(old: HTMLElement, fresh: HTMLElement): void {
  old.style.cssText = fresh.style.cssText;
  const drawing = (node: HTMLElement): SVGElement | null =>
    node.querySelector<SVGElement>(':scope > .ls-shape > svg');
  const before = drawing(old);
  const after = drawing(fresh);
  if (before && after) before.replaceWith(after);
  const text = (node: HTMLElement): HTMLElement | null =>
    node.querySelector<HTMLElement>('.ls-shape-content, .ls-text');
  const mount = text(old);
  const now = text(fresh);
  if (mount && now) for (const key of WRITING_STYLE) mount.style[key] = now.style[key];
}

/** True when the old node still shows the element correctly (only the box may differ). */
function canReuse(before: Element, after: Element): boolean {
  // A mark shows its number and follows its picture's choice of marks, and a
  // legend lists the marks: how they look depends on other elements than themselves.
  if (after.type === 'mark' || after.type === 'legend') return false;
  if (before === after) return true;
  if (before.type !== after.type || after.type === 'shape') return false;
  const a = before as unknown as Record<string, unknown>;
  const b = after as unknown as Record<string, unknown>;
  // The text of a quiz is fitted to its box.
  if (after.type === 'quiz' && (before.box.w !== after.box.w || before.box.h !== after.box.h)) {
    return false;
  }
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const key of keys) {
    if (key !== 'box' && a[key] !== b[key]) return false;
  }
  return true;
}

/**
 * What an element stands on, where that decides how it is drawn: on the dark
 * style what stands on a picture has other colours than what does not.
 */
function standing(project: Project, scene: Scene, index: number): string {
  const theme = getTheme(project);
  if (!theme.onPicture) return '';
  if (standsOnPicture(scene.elements, index)) return 'picture';
  return scene.elements[index]!.type === 'image'
    ? standsOnColor(scene.elements, index, sceneSurface(theme, scene))
    : '';
}

interface Kept {
  key: string;
  editingId: string | null;
  nodes: Map<string, { element: Element; node: HTMLElement; stands: string }>;
}

interface Props {
  scene: Scene;
  project: Project;
  logo: LogoStatus;
  /** The element being edited in place; its node is never reused. */
  editingId?: string | null;
  /** Show the scene as it is after this many steps; later elements are dimmed. */
  previewSteps?: number | null;
  /**
   * With `previewSteps`: also show the part of the slide a step has zoomed
   * in on, as the video will. Where the slide is edited it is left whole,
   * so what is chosen stands where its frame is drawn.
   */
  zoomed?: boolean;
  /** Without `previewSteps`: show the answers of the quizzes that a step shows. */
  answers?: boolean;
  /** What is missing is said on the slide. Not where the lecture is read in or only shown. */
  hints?: boolean;
  /**
   * Empty text boxes say what they are for, and places for a picture ask for
   * one: where the slide is edited, and in the gallery of layouts. Never on
   * the small pictures of the slides.
   */
  placeholders?: boolean;
  /** Where the pictures are found, when they are not the lecture's own (a template's). */
  assetUrl?: (assetId: string) => string | undefined;
}

export const SceneView = memo(function SceneView({
  scene,
  project,
  logo,
  editingId = null,
  previewSteps = null,
  zoomed = false,
  answers = false,
  hints = true,
  placeholders = false,
  assetUrl,
}: Props) {
  const host = useRef<HTMLDivElement>(null);
  const kept = useRef<Kept | null>(null);
  const { assets, theme, meta } = project;

  useLayoutEffect(() => {
    if (!host.current) return;
    const context = renderContext(project, logo);
    const root = renderScene(
      { ...context, hints, placeholders, assetUrl: assetUrl ?? context.assetUrl },
      scene,
    );
    // The whole theme: an own style can change its colours and still be the same style.
    const look = JSON.stringify(theme);
    const key = [
      scene.kind,
      scene.background,
      look,
      meta.language,
      logo.version,
      placeholders,
    ].join('|');
    const before = kept.current;
    const nodes: Kept['nodes'] = new Map();

    for (const [index, element] of scene.elements.entries()) {
      const fresh = root.querySelector<HTMLElement>(`[data-el="${element.id}"]`);
      if (!fresh) continue;
      const old = before?.nodes.get(element.id);
      const stands = standing(project, scene, index);
      const editingNow = element.id === editingId || element.id === before?.editingId;
      const same = old?.stands === stands && before?.key === key;
      if (old && same && editingId === element.id && before?.editingId === editingId) {
        keepWriting(old.node, fresh);
        fresh.replaceWith(old.node);
        nodes.set(element.id, { element, node: old.node, stands });
      } else if (old && same && !editingNow && canReuse(old.element, element)) {
        old.node.style.cssText = fresh.style.cssText;
        fresh.replaceWith(old.node);
        nodes.set(element.id, { element, node: old.node, stands });
      } else {
        nodes.set(element.id, { element, node: fresh, stands });
      }
    }

    // After some of the steps: what a step has marked is marked, what has
    // not come yet (or has been taken away) is dimmed, not hidden.
    const moves =
      previewSteps === null ? null : sceneMoves(scene, previewSteps, Infinity, stageOf(project));
    const state = moves && visibility(moves);
    const elements = new Map<string, Move>();
    if (moves) {
      for (const [id, move] of moves.elements) elements.set(id, { ...move, shown: 1, gone: 0 });
    } else if (answers) {
      // Everything on the slide as it is edited, save that the quizzes are answered.
      for (const [id, { answered }] of sceneMoves(scene, scene.timeline.length, Infinity)
        .elements) {
        if (answered)
          elements.set(id, { shown: 1, effect: 'appear', gone: 0, marked: 0, answered });
      }
    }
    applySceneMoves(root, { elements, view: zoomed ? moves?.view : undefined });
    for (const [id, { node }] of nodes) {
      node.style.opacity = state && (state.get(id) ?? 1) < 1 ? '0.16' : '';
    }

    host.current.replaceChildren(root);
    kept.current = { key, editingId, nodes };
    // `project` itself is deliberately not a dependency: only these parts matter here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    scene,
    assets,
    theme,
    meta.language,
    logo,
    editingId,
    previewSteps,
    zoomed,
    answers,
    hints,
    placeholders,
    assetUrl,
  ]);

  return <div ref={host} className="scene-host" />;
});
