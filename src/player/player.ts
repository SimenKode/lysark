// The HTML player: shows one scene at a time, steps through its timeline,
// and offers a time line to drag in, contents, "Lær mer" panels, help, full
// screen and print. The manuscript is never shown: it is what the lecturer
// reads while recording, in the program (the owner, 20.12.2026). It has no dependencies beyond the shared render code.
import type { Element as SceneElement, Project, Scene } from '../shared/format/schema';
import { getTheme, sceneSurface, setThemeVars } from '../shared/theme/theme';
import {
  collectCredits,
  fitDrawings,
  placePopover,
  popoverWidth,
  popoverWish,
  renderCredit,
  renderMore,
} from '../shared/render/more';
import {
  SCENE_STRINGS,
  activateWebFrames,
  moreOf,
  moreTitle,
  renderScene,
  type RenderContext,
} from '../shared/render/scene';
import {
  hasSound,
  isPlayed,
  moreAt,
  schedule,
  sceneDuration,
  sceneMovesAt,
  stepTimes,
  stepsShownAt,
  stepsShownBefore,
  videosAt,
} from '../shared/render/clock';
import { chapters, ownIndex, slideCount, slideNumbers, slideSpan } from '../shared/layout/slides';
import {
  applySceneMoves as drawMoves,
  sceneMoves,
  stepDuration,
  type Moves,
} from '../shared/render/timeline';
import { answerOf, quizFontsReady } from '../shared/render/quiz';
import { clearQuizzes, endAnew, keepFocus, quizPress, renderAnswers } from './quiz';
import { PLAYER_STRINGS } from './strings';

/** How the player finds the bytes of an asset. */
export interface PlayerAssetRef {
  mime: string;
  /** Base64 in <script id="ls-asset-ID" type="application/base64">. */
  inline?: true;
  /** A file next to the HTML file (large videos). */
  href?: string;
}

/** Where the exported file keeps the brand's closing animation (base64). */
export const CLOSING_SCRIPT_ID = 'ls-brand-closing';

export interface PlayerData {
  project: Project;
  assets: Record<string, PlayerAssetRef>;
  logo: { light?: string; dark?: string };
  /** The brand's closing animation lies in the file, with this type. */
  closing?: { mime: string };
  /**
   * The asset that holds the lecture's own tracks (music, other sound) as
   * one sound from the start of the lecture. "Spill av" plays it beside the
   * voice, so the music runs on over the change of slide.
   */
  under?: string;
}

type Attrs = Record<string, string | boolean | undefined>;

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  ...children: Array<Node | string>
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === false) continue;
    if (key === 'class') el.className = String(value);
    else if (key === 'hidden') el.hidden = true;
    else el.setAttribute(key, value === true ? '' : value);
  }
  el.append(...children);
  return el;
}

function decodeBase64(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text.trim());
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function createAssetStore(data: PlayerData): (id: string) => string | undefined {
  const cache = new Map<string, string | undefined>();
  return (id) => {
    if (cache.has(id)) return cache.get(id);
    const ref = data.assets[id];
    let url: string | undefined;
    if (ref?.href) {
      url = ref.href;
    } else if (ref?.inline) {
      const holder = document.getElementById(`ls-asset-${id}`);
      if (holder?.textContent) {
        url = URL.createObjectURL(new Blob([decodeBase64(holder.textContent)], { type: ref.mime }));
      }
    }
    cache.set(id, url);
    return url;
  };
}

export function mountPlayer(root: HTMLElement, data: PlayerData): void {
  const { project } = data;
  const scenes = project.scenes;
  const lang = project.meta.language;
  const t = PLAYER_STRINGS[lang];
  const theme = getTheme(project);
  const assetUrl = createAssetStore(data);
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  /** The lecture carries the lecturer's voice and can play itself. */
  const hasVoice = scenes.some((scene) => hasSound(scene) && isPlayed(scene)) || !!data.under;

  document.documentElement.lang = lang;
  document.title = project.meta.title;
  // The "Lær mer" box is outside the slides, and is drawn in the same style.
  setThemeVars(root, theme);

  const ctx: RenderContext = {
    doc: document,
    project,
    theme,
    mode: 'play',
    assetUrl,
    logo: data.logo,
    strings: SCENE_STRINGS[lang],
    closing: closingFilm(),
  };

  /** The address of the closing animation that lies in the file, if it does. */
  function closingFilm(): string | undefined {
    const holder = data.closing ? document.getElementById(CLOSING_SCRIPT_ID) : null;
    if (!data.closing || !holder?.textContent) return undefined;
    return URL.createObjectURL(
      new Blob([decodeBase64(holder.textContent)], { type: data.closing.mime }),
    );
  }

  // A slide that is shown once more in the recording is played by "Spill
  // av", where the lecturer went back to it. It is not a slide of its own:
  // it has the number of the slide it shows, and nobody goes to it by hand.
  const numbers = slideNumbers(scenes);
  const slides = slideCount(scenes);
  const sceneTitle = (scene: Scene, index: number): string =>
    scene.title.trim() || t.untitled(numbers[index] ?? index + 1);
  /** The slide after or before a scene, repeats not counted; -1 when there is none. */
  /** The next scene "Spill av" shows after `from` (slides left out are passed); -1 at the end. */
  const nextPlayed = (from: number): number => {
    for (let at = from + 1; at < scenes.length; at++) if (isPlayed(scenes[at]!)) return at;
    return -1;
  };
  const neighbour = (from: number, direction: 1 | -1): number => {
    for (let at = from + direction; at >= 0 && at < scenes.length; at += direction) {
      if (!scenes[at]!.repeat) return at;
    }
    return -1;
  };

  /** Where on the time line the slide with this number stands, from 0 to 1. */
  function placeOf(number: number): number {
    return slides < 2 ? 0 : (number - 1) / (slides - 1);
  }

  // ---------- State ----------
  let index = 0;
  let stepsShown = 0;
  let frame = 0;
  let moreOpener: HTMLElement | null = null;
  /** How wide the box that is open would like to be. */
  let panelWish = popoverWish(undefined);
  /** Videos the voice has started, so they can be stopped with it. */
  const voiceVideos = new Set<HTMLVideoElement>();
  /** When (on the slide) the box the student put away during "Spill av" was opened. */
  let dismissedBox: number | null = null;
  /** The slide that is on screen, to know which way a change goes. */
  let shownIndex = 0;
  /** The slide on screen was only passed over while the time line was dragged. */
  let passedOver = false;
  const rendered = new Map<string, HTMLElement>();
  /** "Spill av": the voice plays, and steps and slides follow it. */
  let playing = false;
  let playFrame = 0;
  /** For a slide without sound: when its time started, by the page's clock. */
  let silentStart = 0;
  const voice = new Audio();
  // The voice itself also says when it has moved on. A window that is not in
  // front draws seldom, and steps, boxes and videos must still follow.
  voice.addEventListener('timeupdate', () => void catchUp());
  voice.addEventListener('ended', () => void catchUp());
  voice.preload = 'auto';
  // The lecture's music and other sound, as one sound from the start of the
  // lecture. While it plays it is the clock of "Spill av": it runs on over
  // the change of slide, and the voice of each slide keeps to it.
  const underUrl = data.under ? assetUrl(data.under) : undefined;
  const music = underUrl ? new Audio() : null;
  if (music) {
    music.preload = 'auto';
    music.addEventListener('timeupdate', () => void catchUp());
  }
  /** When each slide starts in the lecture, as the music counts. */
  const plan = schedule(scenes);
  /** "Spill av" goes on to the next slide by itself: the music is not moved. */
  let continuing = false;

  // ---------- Structure ----------
  const stage = h('div', { class: 'lp-stage' });
  stage.style.width = `${theme.stage.width}px`;
  stage.style.height = `${theme.stage.height}px`;
  const stageBox = h('div', { class: 'lp-stagebox' }, stage);
  const viewport = h(
    'main',
    { class: 'lp-viewport', tabindex: '-1', 'aria-label': t.stage },
    stageBox,
  );

  // The large round arrows, one on each side of the slide.
  const navButton = (direction: 'prev' | 'next', label: string): HTMLButtonElement => {
    const button = h('button', {
      class: `lp-nav lp-nav-${direction}`,
      type: 'button',
      'aria-label': label,
      title: label,
    });
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('viewBox', '0 0 24 24');
    icon.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', direction === 'prev' ? 'M15 4 7 12l8 8' : 'm9 4 8 8-8 8');
    icon.appendChild(path);
    button.appendChild(icon);
    return button;
  };
  const prevButton = navButton('prev', t.previous);
  const nextButton = navButton('next', t.next);

  const tocList = h('ol');
  const toc = h(
    'nav',
    { class: 'lp-toc', hidden: true, 'aria-label': t.contents },
    h('h2', {}, t.contents),
    tocList,
  );
  /** One button for every slide; none for a slide that is shown once more. */
  const tocButtons: Array<HTMLButtonElement | null> = scenes.map(() => null);
  const tocParts = chapters(scenes);
  for (const part of tocParts.length > 0
    ? tocParts
    : [{ name: '', first: 0, last: scenes.length - 1 }]) {
    // Each chapter is a heading with its slides under it.
    let list = tocList;
    if (tocParts.length > 0) {
      list = h('ol');
      tocList.appendChild(
        h(
          'li',
          { class: 'lp-toc-chapter' },
          part.name.trim() ? h('h3', {}, part.name) : h('span', {}),
          list,
        ),
      );
    }
    for (let i = part.first; i <= part.last; i++) {
      const scene = scenes[i]!;
      if (scene.repeat) continue;
      const button = h(
        'button',
        { class: 'lp-toc-item', type: 'button' },
        h('span', { class: 'lp-toc-num' }, `${numbers[i]}`),
        h('span', {}, sceneTitle(scene, i)),
      );
      button.addEventListener('click', () => {
        show(i, 0, false);
        if (window.matchMedia('(max-width: 900px)').matches) toggleToc(false);
      });
      list.appendChild(h('li', {}, button));
      tocButtons[i] = button;
    }
  }

  const panelTitle = h('h2', { id: 'lp-panel-title', tabindex: '-1' });
  const panelClose = h('button', { class: 'lp-btn lp-btn-light', type: 'button' }, t.close);
  const panelWiden = h(
    'button',
    { class: 'lp-btn lp-btn-light', type: 'button', 'aria-pressed': 'false' },
    t.widen,
  );
  const panelBody = h('div', { class: 'lp-panel-body' });
  const panel = h(
    'aside',
    {
      class: 'lp-panel',
      hidden: true,
      // Focusable by a click, so that the scroll keys scroll it after one.
      tabindex: '-1',
      role: 'dialog',
      'aria-modal': 'false',
      'aria-labelledby': 'lp-panel-title',
    },
    h(
      'div',
      { class: 'lp-panel-head' },
      panelTitle,
      h('div', { class: 'lp-panel-tools' }, panelWiden, panelClose),
    ),
    panelBody,
  );

  const tocButton = h(
    'button',
    { class: 'lp-btn', type: 'button', 'aria-expanded': 'false' },
    t.contents,
  );
  const playButton = h(
    'button',
    { class: 'lp-btn lp-btn-strong lp-play', type: 'button', hidden: !hasVoice },
    t.play,
  );
  const counter = h('span', { class: 'lp-counter' });
  // The time line: where one is in the lecture, and what is dragged (or
  // clicked) to go somewhere else. The line is broken where a chapter begins.
  const seekTrack = h('div', { class: 'lp-seek-track' }, h('div', { class: 'lp-seek-fill' }));
  const seekTip = h('div', { class: 'lp-seek-tip', hidden: true, 'aria-hidden': 'true' });
  const seek = h(
    'div',
    {
      class: 'lp-seek',
      role: 'slider',
      tabindex: '0',
      'aria-label': t.progress,
      'aria-valuemin': '1',
      'aria-valuemax': String(Math.max(1, slides)),
      hidden: slides < 2,
    },
    seekTrack,
    h('div', { class: 'lp-seek-knob' }),
    seekTip,
  );
  for (const part of tocParts.slice(1)) {
    const mark = h('div', { class: 'lp-seek-chapter' });
    mark.style.left = `${placeOf(numbers[part.first] ?? 1) * 100}%`;
    seekTrack.appendChild(mark);
  }
  const credits = collectCredits(project);
  const creditsButton = h(
    'button',
    { class: 'lp-btn', type: 'button', hidden: credits.length === 0 },
    t.credits,
  );
  // The help is a sign only: it takes little room, and has its name for the
  // pointer and for screen readers.
  const helpButton = h(
    'button',
    { class: 'lp-btn lp-btn-round', type: 'button', 'aria-label': t.help, title: t.help },
    '?',
  );
  const fullscreenButton = h(
    'button',
    { class: 'lp-btn', type: 'button', hidden: !document.fullscreenEnabled },
    t.fullscreen,
  );
  const bar = h(
    'footer',
    { class: 'lp-bar' },
    tocButton,
    playButton,
    counter,
    h('span', { class: 'lp-gap' }),
    creditsButton,
    helpButton,
    fullscreenButton,
  );

  const helpClose = h('button', { class: 'lp-btn lp-btn-light', type: 'button' }, t.close);
  const helpList = h('dl');
  const hasQuiz = scenes.some((scene) => scene.elements.some((el) => el.type === 'quiz'));
  for (const [keys, what] of [
    ...t.keys,
    ...(hasQuiz ? [t.quizKey] : []),
    ...(hasVoice ? [t.playKey] : []),
  ]) {
    helpList.append(h('dt', {}, keys), h('dd', {}, what));
  }
  const helpBox = h(
    'div',
    { class: 'lp-help', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'lp-help-title' },
    h('h2', { id: 'lp-help-title', tabindex: '-1' }, t.helpTitle),
    helpList,
    h('p', {}, t.dragNote),
    h('p', {}, t.printNote),
    helpClose,
  );
  const help = h('div', { class: 'lp-help-back', hidden: true }, helpBox);

  // "Bildekilder": who made each picture, and on what terms it is used.
  const creditsClose = h('button', { class: 'lp-btn lp-btn-light', type: 'button' }, t.close);
  const creditsList = h('ul', { class: 'lp-credits-list' });
  for (const entry of credits) {
    creditsList.append(
      h(
        'li',
        {},
        renderCredit(document, entry.credit, ctx.strings, {
          cropped: entry.cropped,
          interactive: true,
        }),
        h('span', { class: 'lp-credits-where' }, t.usedOn(entry.scenes)),
      ),
    );
  }
  const creditsBox = h(
    'div',
    {
      class: 'lp-help lp-credits',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-labelledby': 'lp-credits-title',
    },
    h('h2', { id: 'lp-credits-title', tabindex: '-1' }, t.credits),
    creditsList,
    creditsClose,
  );
  const creditsBack = h('div', { class: 'lp-help-back', hidden: true }, creditsBox);

  const live = h('div', { class: 'lp-sr', 'aria-live': 'polite' });
  /** Says something to those who hear the page, also when it is what was said last. */
  function say(text: string): void {
    if (text) live.textContent = live.textContent === text ? `${text}\u00a0` : text;
  }
  const printArea = h('div', { class: 'lp-print' });

  root.className = 'lp-app';
  const upright = theme.orientation === 'portrait';
  if (upright) {
    // An upright lecture is printed on upright paper.
    root.classList.add('lp-upright');
    const paper = document.createElement('style');
    paper.textContent = '@media print { @page { size: A4 portrait; margin: 12mm; } }';
    document.head.appendChild(paper);
  }
  root.replaceChildren(
    h(
      'div',
      { class: 'lp-body' },
      toc,
      h(
        'div',
        { class: 'lp-center' },
        h('div', { class: 'lp-stagerow' }, prevButton, viewport, nextButton),
      ),
      panel,
      help,
      creditsBack,
    ),
    seek,
    bar,
    live,
    printArea,
  );

  // ---------- Rendering ----------
  function sceneElement(scene: Scene): HTMLElement {
    let el = rendered.get(scene.id);
    if (!el) {
      el = renderScene(ctx, scene);
      rendered.set(scene.id, el);
    }
    return el;
  }

  /**
   * The slide as large as the window allows, centred: a lying slide fills
   * the width of a wide window, an upright one is as tall as the window is
   * (and fills the screen of a phone held upright).
   */
  function fit(): void {
    const size = theme.stage;
    const scale = Math.max(
      0.05,
      Math.min(viewport.clientWidth / size.width, viewport.clientHeight / size.height),
    );
    stageBox.style.width = `${size.width * scale}px`;
    stageBox.style.height = `${size.height * scale}px`;
    stage.style.transform = `scale(${scale})`;
    // The "+" mark is 56 px on the stage; on screen it never gets smaller than 28 px.
    stage.style.setProperty('--ls-badge-scale', String(Math.max(1, 28 / (56 * scale))));
    placePanel();
  }

  /**
   * Draws how the slide stands. A "Lær mer" box that is open goes along to
   * where its element is seen: a step can zoom while it is open.
   */
  function applySceneMoves(el: Element, moves: Moves): void {
    // A step that shows the answer of a quiz takes away the buttons it was answered with.
    keepFocus(el, () => drawMoves(el, moves));
    if (!panel.hidden) placePanel();
  }

  /**
   * Puts the "Lær mer" box beside the element it belongs to, where the
   * element is seen (the slide can be zoomed in). The box lies on top of the
   * slide; the slide keeps its size and its place.
   */
  function placePanel(): void {
    if (panel.hidden || !moreOpener || panel.classList.contains('lp-panel-wide')) return;
    const body = panel.parentElement!.getBoundingClientRect();
    // The box keeps to the slide's own area, so the round arrows stay free.
    let area = viewport.getBoundingClientRect();
    const owner = moreOpener.closest<HTMLElement>('[data-el]') ?? moreOpener;
    // Where the element is seen: its drawn place, inside the part of the slide that shows.
    const drawn = owner.getBoundingClientRect();
    const slide = stageBox.getBoundingClientRect();
    const clampX = (x: number): number => Math.max(slide.left, Math.min(slide.right, x));
    const clampY = (y: number): number => Math.max(slide.top, Math.min(slide.bottom, y));
    const anchor = {
      left: clampX(drawn.left),
      right: clampX(drawn.right),
      top: clampY(drawn.top),
      bottom: clampY(drawn.bottom),
    };
    // With no room beside the element the box lies over the slide, and then it stays inside it.
    const beside = Math.max(anchor.left - area.left, area.right - anchor.right) - 32;
    if (beside < panelWish.least && slide.width - 32 >= panelWish.least) {
      area = new DOMRect(slide.left, area.top, slide.width, area.height);
    }
    const mark = moreOpener.getBoundingClientRect();
    const width = popoverWidth(
      { left: anchor.left - area.left, right: anchor.right - area.left },
      area.width,
      panelWish.preferred,
      panelWish.least,
    );
    panel.style.setProperty('--lp-pop-w', `${width}px`);
    panel.style.setProperty('--lp-pop-h', `${area.height - 32}px`);
    const place = placePopover(
      {
        left: anchor.left - area.left,
        top: anchor.top - area.top,
        right: anchor.right - area.left,
        bottom: anchor.bottom - area.top,
      },
      {
        x: clampX(mark.left + mark.width / 2) - area.left,
        y: clampY(mark.top + mark.height / 2) - area.top,
      },
      { width: area.width, height: area.height },
      { width, height: Math.min(panel.offsetHeight, area.height - 32) },
    );
    panel.style.setProperty('--lp-pop-x', `${place.left + area.left - body.left}px`);
    panel.style.setProperty('--lp-pop-y', `${place.top + area.top - body.top}px`);
    panel.style.transformOrigin = `${place.originX}px ${place.originY}px`;
  }

  function animateStep(scene: Scene, el: HTMLElement): void {
    cancelAnimationFrame(frame);
    const step = scene.timeline[stepsShown - 1];
    const total = step ? stepDuration(step) : 0;
    if (!step || reducedMotion || total <= 0) {
      applySceneMoves(el, sceneMoves(scene, stepsShown, Infinity, theme.stage));
      return;
    }
    const start = performance.now();
    const tick = (now: number): void => {
      const elapsed = (now - start) / 1000;
      applySceneMoves(el, sceneMoves(scene, stepsShown, elapsed, theme.stage));
      if (elapsed < total) frame = requestAnimationFrame(tick);
    };
    applySceneMoves(el, sceneMoves(scene, stepsShown, 0, theme.stage));
    frame = requestAnimationFrame(tick);
  }

  /**
   * Shows a slide, with so many of its steps. `passing`: the time line is
   * being dragged over it. It is then only seen: nothing on it starts by
   * itself or is fetched from the web, and it does not glide in. Where the
   * lecturer lets go, the slide is shown again, for good.
   */
  function show(newIndex: number, newSteps: number, animate: boolean, passing = false): void {
    if (scenes.length === 0) return;
    const previous = scenes[index];
    const stepsBefore = stepsShown;
    index = Math.max(0, Math.min(scenes.length - 1, newIndex));
    const scene = scenes[index]!;
    stepsShown = Math.max(0, Math.min(scene.timeline.length, newSteps));
    const el = sceneElement(scene);
    const changed = stage.firstElementChild !== el || passedOver;
    passedOver = passing;

    if (changed) {
      // The new slide glides in from the side one is going towards.
      el.classList.remove('lp-enter-next', 'lp-enter-prev');
      if (stage.firstElementChild && stage.firstElementChild !== el && !passing) {
        el.classList.add(index >= shownIndex ? 'lp-enter-next' : 'lp-enter-prev');
      }
      shownIndex = index;
      if (previous) {
        for (const video of Array.from(stage.querySelectorAll('video'))) video.pause();
        // A scene where web content was fetched is drawn afresh next time,
        // so nothing plays on, or starts by itself, when the viewer returns.
        if (stage.querySelector('iframe')) rendered.delete(previous.id);
      }
      closeMore(false);
      dismissedBox = null;
      voiceVideos.clear();
      // What was answered on a slide is gone when it is left.
      if (stage.firstElementChild) clearQuizzes(stage.firstElementChild);
      if (stage.firstElementChild !== el) stage.replaceChildren(el);
      // A YouTube video the owner has put on the slide is fetched now, when
      // the slide is shown, and never before.
      if (!passing) activateWebFrames(el);
      // The closing animation starts by itself, from its beginning, once.
      // It has no sound, so the browser lets it. For those who have asked
      // for less motion, its last picture stands instead.
      const film = passing ? null : el.querySelector<HTMLVideoElement>('video.ls-closing');
      if (film) {
        if (reducedMotion) {
          const toEnd = (): void => {
            if (Number.isFinite(film.duration))
              film.currentTime = Math.max(0, film.duration - 0.05);
          };
          if (film.readyState >= 1) toEnd();
          else film.addEventListener('loadedmetadata', toEnd, { once: true });
        } else {
          film.currentTime = 0;
          void film.play().catch(() => undefined);
        }
      }
      viewport.style.background = theme.colors.area[sceneSurface(theme, scene)];
      viewport.setAttribute(
        'aria-label',
        t.announce(numbers[index]!, slides, sceneTitle(scene, index)),
      );
      if (!passing)
        live.textContent = t.announce(numbers[index]!, slides, sceneTitle(scene, index));
      const own = ownIndex(scenes, index);
      tocButtons.forEach((button, i) => {
        if (i === own) button?.setAttribute('aria-current', 'true');
        else button?.removeAttribute('aria-current');
      });
      if (!passing) {
        try {
          history.replaceState(null, '', `#${numbers[index]}`);
        } catch {
          // Some embedding frames do not allow changing the address.
        }
      }
    }

    if (!changed && stepsShown !== stepsBefore) {
      endAnew(el);
      // The step that shows the answer of a quiz is told too, when one goes on by hand.
      const step = stepsShown > stepsBefore ? scene.timeline[stepsShown - 1] : undefined;
      if (step?.kind === 'answer' && !playing) {
        const quizzes = step.actions.map(({ target }) =>
          el.querySelector(`[data-el="${CSS.escape(target)}"] .ls-quiz`),
        );
        say(
          quizzes
            .map((quiz) => (quiz ? answerOf(quiz) : ''))
            .join(' ')
            .trim(),
        );
      }
    }

    if (playing && !isPlayed(scene)) {
      // A slide that is left out of "Spill av" is only seen by hand: the voice stops.
      setPlaying(false);
    } else if (playing) {
      // While the voice plays, going to a step or a slide by hand moves the voice there.
      cancelAnimationFrame(frame);
      startVoice(stepsShown > 0 ? (stepTimes(scene)[stepsShown - 1] ?? 0) : 0);
    } else if (animate) animateStep(scene, el);
    else {
      cancelAnimationFrame(frame);
      applySceneMoves(el, sceneMoves(scene, stepsShown, Infinity, theme.stage));
    }
    updateChrome();
  }

  function updateChrome(): void {
    const scene = scenes[index]!;
    counter.textContent = t.sceneOf(numbers[index]!, slides);
    const number = numbers[index]!;
    const within = scene.timeline.length ? stepsShown / (scene.timeline.length + 1) : 0;
    seek.style.setProperty('--lp-at', String(Math.min(1, placeOf(number + within))));
    seek.setAttribute('aria-valuenow', String(number));
    seek.setAttribute('aria-valuetext', t.announce(number, slides, sceneTitle(scene, index)));
    prevButton.disabled = neighbour(index, -1) < 0 && stepsShown === 0;
    nextButton.disabled = neighbour(index, 1) < 0 && stepsShown === scene.timeline.length;
  }

  // ---------- "Spill av": the voice, with steps and slides at the recorded times ----------
  /** True while the music plays and is the clock. */
  function musicLive(): boolean {
    return !!music && playing && !music.paused && !music.ended && music.readyState >= 2;
  }

  /** Where the slide that is shown starts in the lecture. */
  function slideStart(): number {
    return plan.entries[index]?.start ?? 0;
  }

  function voiceTime(scene: Scene): number {
    if (musicLive()) return music!.currentTime - slideStart();
    return hasSound(scene) ? voice.currentTime : (performance.now() - silentStart) / 1000;
  }

  /** Starts (or moves) the voice on the slide that is shown, `from` seconds in. */
  function startVoice(from: number): void {
    const scene = scenes[index]!;
    cancelAnimationFrame(playFrame);
    // Going on by itself, the music is where the slide is: it is not moved.
    const keepMusic = continuing && musicLive();
    const at = keepMusic ? Math.max(0, music!.currentTime - slideStart()) : from;
    voice.pause();
    silentStart = performance.now() - at * 1000;
    const clip = scene.audio?.clips.find((c) => c.kind === 'sound');
    const url = clip && clip.kind === 'sound' ? assetUrl(clip.asset) : undefined;
    if (hasSound(scene) && url) {
      if (voice.dataset.scene !== scene.id) {
        voice.src = url;
        voice.dataset.scene = scene.id;
      }
      voice.currentTime = at;
      void voice.play().catch(() => setPlaying(false));
    }
    if (music && underUrl && !keepMusic) {
      if (!music.src) music.src = underUrl;
      music.currentTime = slideStart() + from;
      if (!(music.currentTime >= music.duration)) void music.play().catch(() => undefined);
    }
    playFrame = requestAnimationFrame(followVoice);
  }

  /** While the music is the clock, the voice of the slide keeps to it. */
  function keepVoiceWithMusic(scene: Scene, now: number): void {
    silentStart = performance.now() - now * 1000;
    if (!hasSound(scene) || voice.readyState < 1 || voice.paused) return;
    if (now < voice.duration && Math.abs(voice.currentTime - now) > 0.25) {
      voice.currentTime = Math.max(0, now);
    }
  }

  /** The video of an element on the slide, or of a block in the open box. */
  function videoOf(key: string): HTMLVideoElement | null {
    const [element, block] = key.split('/');
    if (block === undefined) {
      return stage.querySelector<HTMLVideoElement>(`[data-el="${element}"] video:not(.ls-closing)`);
    }
    if (panel.hidden || moreOpener?.dataset.more !== element) return null;
    return panelBody.querySelector<HTMLVideoElement>(`[data-block="${block}"] video`);
  }

  /**
   * While the voice plays, the slide does what the lecturer did when it was
   * read in: the "Lær mer" box is opened and put away, and videos start and
   * stop, at the same times.
   */
  function followEvents(scene: Scene, now: number): void {
    if (!scene.events?.length) return;
    const open = moreAt(scene, now);
    // A box the student has put away stays away until the lecturer opens the next one.
    if (open && dismissedBox !== null && Math.abs(now - open.since - dismissedBox) < 0.01) {
      // Nothing to do: it was opened at this time, and the student closed it.
    } else if (open) {
      dismissedBox = null;
      if (panel.hidden || moreOpener?.dataset.more !== open.element) {
        const element = scene.elements.find((e) => e.id === open.element);
        const opener = stage.querySelector<HTMLElement>(`[data-more="${open.element}"]`);
        if (element && opener) openMore(element, opener, true);
      }
    } else if (!panel.hidden) {
      closeMore(false, true);
    }
    for (const [key, state] of videosAt(scene, now)) {
      const video = videoOf(key);
      if (!video || video.readyState < 1) continue;
      if (state.playing) {
        // A video that has come out of step with the voice is moved to where it should be.
        if (video.paused || Math.abs(video.currentTime - state.time) > 0.4) {
          video.currentTime = state.time;
        }
        if (video.paused) {
          voiceVideos.add(video);
          void video.play().catch(() => undefined);
        }
      } else if (voiceVideos.has(video)) {
        if (!video.paused) video.pause();
        if (Math.abs(video.currentTime - state.time) > 0.4) video.currentTime = state.time;
        voiceVideos.delete(video);
      }
    }
  }

  /** Stops the videos the voice started. */
  function stopVoiceVideos(): void {
    for (const video of voiceVideos) video.pause();
    voiceVideos.clear();
  }

  /**
   * Brings the slide to where the voice is: steps, boxes and videos, and the
   * next slide when the voice has finished. Returns false when the lecture
   * went on to another slide or stopped.
   */
  function catchUp(): boolean {
    if (!playing) return false;
    const scene = scenes[index]!;
    const el = sceneElement(scene);
    const now = voiceTime(scene);
    const duration = sceneDuration(scene);
    const byMusic = musicLive();
    if (byMusic) keepVoiceWithMusic(scene, now);
    const done = hasSound(scene) && !byMusic ? voice.ended || now >= duration : now >= duration;
    if (done) {
      const to = nextPlayed(index);
      if (to >= 0) {
        // Goes on with the voice of the next slide that is in "Spill av",
        // and the music runs on. Where the lecturer came back to a slide,
        // the steps that were there are there from the start.
        continuing = true;
        try {
          show(to, stepsShownBefore(scenes[to]!), false);
        } finally {
          continuing = false;
        }
      } else {
        stepsShown = scene.timeline.length;
        applySceneMoves(el, sceneMoves(scene, stepsShown, Infinity, theme.stage));
        updateChrome();
        setPlaying(false);
      }
      return false;
    }
    const shown = stepsShownAt(scene, now);
    if (shown !== stepsShown) endAnew(el);
    applySceneMoves(el, sceneMovesAt(scene, now, theme.stage));
    followEvents(scene, now);
    if (shown !== stepsShown) {
      stepsShown = shown;
      updateChrome();
    }
    return true;
  }

  function followVoice(): void {
    if (catchUp()) playFrame = requestAnimationFrame(followVoice);
  }

  function setPlaying(on: boolean): void {
    if (!hasVoice || on === playing) return;
    // On a slide that is left out, "Spill av" starts on the next one that is in.
    const skipTo = on && !isPlayed(scenes[index]!) ? nextPlayed(index) : index;
    if (skipTo < 0) return;
    playing = on;
    playButton.textContent = on ? t.pause : t.play;
    playButton.setAttribute('aria-pressed', String(on));
    const scene = scenes[index]!;
    if (skipTo !== index) {
      show(skipTo, stepsShownBefore(scenes[skipTo]!), false);
    } else if (on) {
      cancelAnimationFrame(frame);
      const times = stepTimes(scene);
      // Go on from the step that is shown; a finished slide starts again.
      const atEnd = stepsShown >= scene.timeline.length && scene.timeline.length > 0;
      startVoice(stepsShown > 0 && !atEnd ? (times[stepsShown - 1] ?? 0) : 0);
    } else {
      cancelAnimationFrame(playFrame);
      voice.pause();
      music?.pause();
      stopVoiceVideos();
      // What has come in stays; the rest waits for the keys again.
      applySceneMoves(sceneElement(scene), sceneMoves(scene, stepsShown, Infinity, theme.stage));
    }
  }

  function next(): void {
    const scene = scenes[index];
    if (!scene) return;
    // By hand one goes from slide to slide; only "Spill av" shows a slide once more.
    const to = neighbour(index, 1);
    if (stepsShown < scene.timeline.length) show(index, stepsShown + 1, true);
    else if (to >= 0) show(to, 0, false);
  }

  function previous(): void {
    const to = neighbour(index, -1);
    if (stepsShown > 0) show(index, stepsShown - 1, false);
    else if (to >= 0) show(to, scenes[to]!.timeline.length, false);
  }

  // ---------- Panels ----------
  function toggleToc(open?: boolean): void {
    const willOpen = open ?? toc.hidden;
    toc.hidden = !willOpen;
    tocButton.setAttribute('aria-expanded', String(willOpen));
    if (willOpen) tocButtons[index]?.focus();
    fit();
  }

  function toggleHelp(open?: boolean): void {
    const willOpen = open ?? help.hidden;
    help.hidden = !willOpen;
    if (willOpen) helpBox.querySelector<HTMLElement>('h2')?.focus();
    else helpButton.focus();
  }

  function toggleCredits(open?: boolean): void {
    const willOpen = open ?? creditsBack.hidden;
    creditsBack.hidden = !willOpen;
    if (willOpen) creditsBox.querySelector<HTMLElement>('h2')?.focus();
    else creditsButton.focus();
  }

  function setPanelWide(wide: boolean): void {
    panel.classList.toggle('lp-panel-wide', wide);
    panelWiden.setAttribute('aria-pressed', String(wide));
    panelWiden.textContent = wide ? t.narrow : t.widen;
    fit();
  }

  /**
   * Opens the "Lær mer" panel of an element. `opener` gets the focus back
   * when it closes. `byVoice`: the lecturer opened it while reading the
   * slide in, and the voice goes on.
   */
  function openMore(element: SceneElement, opener: HTMLElement, byVoice = false): void {
    const more = moreOf(element);
    if (!more) return;
    if (!byVoice) setPlaying(false); // the voice waits while the student reads more
    if (moreOpener && moreOpener !== opener) moreOpener.setAttribute('aria-expanded', 'false');
    moreOpener = opener;
    panelTitle.textContent = moreTitle(ctx, element);
    panelWish = popoverWish(more);
    panelBody.replaceChildren(renderMore(ctx, more));
    activateWebFrames(panelBody);
    panel.hidden = false;
    panel.scrollTop = 0;
    opener.setAttribute('aria-expanded', 'true');
    placePanel();
    fitDrawings(panelBody);
    // The box pops out of the mark each time it is opened.
    panel.classList.remove('lp-pop-in');
    void panel.offsetWidth;
    panel.classList.add('lp-pop-in');
    if (!byVoice) panelTitle.focus({ preventScroll: true });
  }

  function closeMore(restoreFocus: boolean, byVoice = false): void {
    if (panel.hidden) return;
    if (playing && !byVoice) {
      // The student put away a box the voice had opened: it is not opened again by itself.
      const scene = scenes[index];
      const open = scene ? moreAt(scene, voiceTime(scene)) : undefined;
      if (scene && open) dismissedBox = voiceTime(scene) - open.since;
    }
    for (const video of Array.from(panel.querySelectorAll('video'))) video.pause();
    panel.hidden = true;
    // Removing the content also stops anything fetched from the web.
    panelBody.replaceChildren();
    setPanelWide(false);
    moreOpener?.setAttribute('aria-expanded', 'false');
    if (restoreFocus) moreOpener?.focus();
    moreOpener = null;
  }

  function toggleFullscreen(): void {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen().catch(() => undefined);
  }

  // ---------- Events ----------
  let lastQuizButton: Element | null = null;
  root.addEventListener('click', (event) => {
    const target = event.target as HTMLElement;
    const sceneLink = target.closest<HTMLElement>('a[data-scene]');
    if (sceneLink) {
      event.preventDefault();
      const to = scenes.findIndex((s) => s.id === sceneLink.dataset.scene);
      if (to >= 0) show(to, 0, false);
      return;
    }
    // An answer or a button of a quiz. The voice waits while the student
    // answers, as for "Lær mer"; a press on a quiz never opens that box.
    const press = quizPress(target);
    if (press) {
      // The second click of a double click does not count where another
      // button has come in the place of the one that was pressed.
      const twice = event.detail > 1 && target.closest('button') !== lastQuizButton;
      lastQuizButton = target.closest('button');
      if (press.counts && !twice) {
        setPlaying(false);
        say(press.run());
      }
      if (!panel.hidden) closeMore(false);
      return;
    }
    // The "+" mark and the "Lær mer" button open the panel; so does a click
    // anywhere else on an element that has a mark, unless the click was on
    // something that does a job of its own (a link, a player).
    let opener = target.closest<HTMLElement>('[data-more]');
    if (!opener && stage.contains(target) && !target.closest('a, button, video, audio, iframe')) {
      if (!window.getSelection()?.toString()) {
        opener =
          target.closest<HTMLElement>('.ls-has-more')?.querySelector<HTMLElement>('[data-more]') ??
          null;
      }
    }
    if (opener) {
      const element = scenes[index]?.elements.find((e) => e.id === opener.dataset.more);
      if (element) {
        if (!panel.hidden && moreOpener === opener) closeMore(true);
        else openMore(element, opener);
      }
    } else if (!panel.hidden && !panel.contains(target) && viewport.contains(target)) {
      // A click on the slide beside the box puts the box away.
      closeMore(false);
    }
    // A click on the slide itself does nothing: slides hold things to click
    // on. The arrows, the keyboard and a swipe go on.
  });

  tocButton.addEventListener('click', () => toggleToc());
  playButton.addEventListener('click', () => setPlaying(!playing));
  prevButton.addEventListener('click', previous);
  nextButton.addEventListener('click', next);
  helpButton.addEventListener('click', () => toggleHelp());
  helpClose.addEventListener('click', () => toggleHelp(false));
  help.addEventListener('click', (event) => {
    if (event.target === help) toggleHelp(false);
  });
  panelClose.addEventListener('click', () => closeMore(true));
  panelWiden.addEventListener('click', () =>
    setPanelWide(!panel.classList.contains('lp-panel-wide')),
  );
  creditsButton.addEventListener('click', () => toggleCredits());
  creditsClose.addEventListener('click', () => toggleCredits(false));
  creditsBack.addEventListener('click', (event) => {
    if (event.target === creditsBack) toggleCredits(false);
  });
  fullscreenButton.addEventListener('click', toggleFullscreen);
  document.addEventListener('fullscreenchange', () => {
    fullscreenButton.textContent = document.fullscreenElement ? t.exitFullscreen : t.fullscreen;
  });

  // An embedded frame (YouTube's player) that has been clicked in keeps the
  // keyboard: the arrows would go to it and not turn pages. The keyboard is
  // given back to the player when the pointer leaves the frame, and on any
  // press on the player outside it.
  const reclaimKeys = (event: Event): void => {
    const active = document.activeElement;
    if (active?.tagName !== 'IFRAME' || (event.target as Element | null)?.closest?.('iframe')) {
      return;
    }
    (active as HTMLElement).blur();
    viewport.focus({ preventScroll: true });
  };
  root.addEventListener('pointerover', reclaimKeys);
  root.addEventListener('pointerdown', reclaimKeys, true);

  document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target as HTMLElement;
    const tag = target.tagName;
    if (event.key === 'Escape') {
      if (!help.hidden) toggleHelp(false);
      else if (!creditsBack.hidden) toggleCredits(false);
      else if (!panel.hidden) closeMore(true);
      else if (!toc.hidden) {
        toggleToc(false);
        tocButton.focus();
      }
      return;
    }
    if (!help.hidden || !creditsBack.hidden) return;
    if (
      tag === 'INPUT' ||
      tag === 'TEXTAREA' ||
      tag === 'SELECT' ||
      tag === 'VIDEO' ||
      tag === 'AUDIO'
    ) {
      return;
    }
    const onControl = tag === 'BUTTON' || tag === 'A';
    // The keys that scroll (up, down, Page Up, Page Down, Home, End) scroll a
    // panel when the focus is in one; elsewhere they navigate.
    const inScroller = target.closest('.lp-panel, .lp-toc') !== null;
    // In the contents list Home and End still mean the first and the last slide.
    const inReader = target.closest('.lp-panel') !== null;
    switch (event.key) {
      case 'ArrowDown':
        if (inScroller) return;
        next();
        break;
      case 'ArrowUp':
        if (inScroller) return;
        previous();
        break;
      case 'PageDown':
        if (inReader) return;
        next();
        break;
      case 'PageUp':
        if (inReader) return;
        previous();
        break;
      case 'ArrowRight':
        next();
        break;
      case 'ArrowLeft':
        previous();
        break;
      case ' ':
      case 'Enter':
        if (onControl) return; // let the button or link do its own thing
        next();
        break;
      case 'Home':
        if (inReader) return;
        show(0, 0, false);
        break;
      case 'End':
        if (inReader) return;
        show(Math.max(0, neighbour(scenes.length, -1)), 0, false);
        break;
      case 'i':
      case 'I':
        toggleToc();
        break;
      case 'p':
      case 'P':
        if (!hasVoice) return;
        setPlaying(!playing);
        break;
      case 'f':
      case 'F':
        if (document.fullscreenEnabled) toggleFullscreen();
        break;
      case '?':
        toggleHelp();
        break;
      default:
        return;
    }
    event.preventDefault();
  });

  // ---------- The time line ----------
  /** The slide (its number) under a place on the time line. */
  const numberAt = (clientX: number): number => {
    const box = seekTrack.getBoundingClientRect();
    const part = box.width > 0 ? (clientX - box.left) / box.width : 0;
    return Math.round(Math.max(0, Math.min(1, part)) * (slides - 1)) + 1;
  };
  const indexOf = (number: number): number => slideSpan(scenes, number, number)?.[0] ?? 0;
  /** Says which slide is under the pointer: its number, its name and its chapter. */
  const tellSlide = (number: number): void => {
    const at = indexOf(number);
    const part = tocParts.find((p) => at >= p.first && at <= p.last);
    const name = part?.name.trim();
    seekTip.replaceChildren(
      ...(name ? [h('span', { class: 'lp-seek-part' }, name)] : []),
      h('span', {}, `${number}. ${sceneTitle(scenes[at]!, at)}`),
    );
    seekTip.hidden = false;
    // The box stays inside the window at both ends.
    const track = seekTrack.getBoundingClientRect();
    const row = seek.getBoundingClientRect();
    const middle = track.left - row.left + placeOf(number) * track.width;
    const half = seekTip.offsetWidth / 2;
    seekTip.style.left = `${Math.max(half + 8, Math.min(row.width - half - 8, middle))}px`;
  };
  /** While the time line is dragged: the pointer, and whether the voice was on. */
  let drag: { pointer: number; playing: boolean } | null = null;
  const seekTo = (number: number, passing: boolean): void => {
    const at = indexOf(number);
    if (passing && at === index) return;
    show(at, 0, false, passing);
  };
  const endDrag = (): void => {
    if (!drag) return;
    const { playing: goOn } = drag;
    drag = null;
    seek.classList.remove('lp-seeking');
    seekTip.hidden = true;
    // The slide one let go on is shown for good, as if one had gone to it.
    if (passedOver) show(index, 0, false);
    if (goOn) setPlaying(true);
  };
  seek.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    // The keys go on working on the slide: a drag does not give the line the focus.
    event.preventDefault();
    viewport.focus({ preventScroll: true });
    drag = { pointer: event.pointerId, playing };
    setPlaying(false);
    seek.setPointerCapture?.(event.pointerId);
    seek.classList.add('lp-seeking');
    const number = numberAt(event.clientX);
    tellSlide(number);
    seekTo(number, true);
  });
  seek.addEventListener('pointermove', (event) => {
    if (drag && event.pointerId !== drag.pointer) return;
    const number = numberAt(event.clientX);
    tellSlide(number);
    if (drag) seekTo(number, true);
  });
  seek.addEventListener('pointerup', endDrag);
  seek.addEventListener('pointercancel', endDrag);
  seek.addEventListener('lostpointercapture', endDrag);
  seek.addEventListener('pointerleave', () => {
    if (!drag) seekTip.hidden = true;
  });
  // With the keyboard on the time line, the arrows go from slide to slide.
  seek.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const forward = event.key === 'ArrowRight' || event.key === 'ArrowUp';
    if (!forward && event.key !== 'ArrowLeft' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    const to = neighbour(index, forward ? 1 : -1);
    if (to >= 0) show(to, 0, false);
  });

  // Swipe on touch screens.
  let touchStart: { x: number; y: number } | null = null;
  viewport.addEventListener(
    'touchstart',
    (event) => {
      const touch = event.touches[0];
      touchStart =
        touch && event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
    },
    { passive: true },
  );
  viewport.addEventListener(
    'touchend',
    (event) => {
      const touch = event.changedTouches[0];
      if (!touchStart || !touch) return;
      const dx = touch.clientX - touchStart.x;
      const dy = touch.clientY - touchStart.y;
      touchStart = null;
      if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) {
        if (dx < 0) next();
        else previous();
      }
    },
    { passive: true },
  );

  // Print: every scene on its own page, with all steps shown; but a quiz is
  // there as it is before it is answered, and the answers come last.
  window.addEventListener('beforeprint', () => {
    if (printArea.childElementCount > 0) return;
    scenes.forEach((scene) => {
      // On paper each slide is there once.
      if (scene.repeat) return;
      const el = renderScene(ctx, scene);
      printArea.append(
        h('div', { class: 'lp-print-page' }, h('div', { class: 'lp-print-scene' }, el)),
      );
    });
    const answers = renderAnswers(ctx, project, t);
    if (answers) printArea.append(answers);
  });
  // The text of a quiz is made to fit: its typeface is fetched from the file
  // at once, so it is there when a slide with a quiz is drawn, and on paper.
  if (hasQuiz) void quizFontsReady(ctx);

  new ResizeObserver(fit).observe(viewport);
  // The box grows when its pictures arrive; it is then put in place again.
  new ResizeObserver(placePanel).observe(panel);
  for (const node of [stage, root]) {
    node.addEventListener('animationend', (event) => {
      (event.target as HTMLElement).classList?.remove('lp-enter-next', 'lp-enter-prev');
    });
  }
  fit();

  // The address carries the number of a slide, as the viewer counts them.
  const fromHash = parseInt(location.hash.replace('#', ''), 10);
  const span = Number.isFinite(fromHash) ? slideSpan(scenes, fromHash, fromHash) : undefined;
  show(span ? span[0] : 0, 0, false);
}
