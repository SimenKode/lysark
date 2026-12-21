// The list of scenes with small live pictures of each. Chapters are
// headings in the list, and can be folded; a slide that is shown once more
// in a recording stands where that happened, marked "igjen" and with the
// number of the slide it shows. Slides and chapters are moved by buttons,
// by the keyboard (Alt and an arrow key), from the menu that comes with a
// right-click, or by being dragged (listDrag.ts). What a move means for the
// chapters is decided in one place, src/shared/layout/order.ts.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { newScene } from '../../shared/format/factory';
import { releaseScene } from '../../shared/audio/tracks';
import type { Asset, Scene } from '../../shared/format/schema';
import { DEFAULT_LAYOUT, type Layout } from '../../shared/layout/layouts';
import {
  NEW_CHAPTER,
  canMoveChapter,
  chapterStarts,
  moveChapter,
  moveSlide,
  newChapterPlace,
  sectionOf,
  sections,
  stepPlace,
  type Moved,
  type Place,
} from '../../shared/layout/order';
import { handOnChapter } from '../../shared/layout/repeats';
import { slideCount, slideNumbers } from '../../shared/layout/slides';
import { ContextMenu, menuPoint, type MenuEntry } from './ContextMenu';
import { Icon } from './Icon';
import { chapterRow, slideRow, useListDrag, type Spot } from './listDrag';
import { SceneView } from './SceneView';
import { Gallery, SaveTemplateDialog, type GalleryChoice } from './Gallery';
import { slideFromTemplate } from './actions';
import { cloneScene, layoutScene } from './ops';
import { useStage, useStore } from './store';

/** The sign on a slide that is left out of the video and "Spill av". */
export const SKIPPED = 'Ikke med i videoen';

/** A chapter in a sentence. */
const chapterName = (name: string): string =>
  name.trim() ? `kapittelet «${name.trim()}»` : 'et kapittel uten navn';
const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** The class of a row that what is dragged will land at. */
const landsAt = (row: string, spot: Spot | null): string =>
  spot?.row === row ? ` drop-${spot.side}` : '';

export function SceneList() {
  const project = useStore((s) => s.project)!;
  const sceneId = useStore((s) => s.sceneId);
  const folded = useStore((s) => s.folded);
  const logo = useStore((s) => s.logo);
  const setScene = useStore((s) => s.setScene);
  const setFolded = useStore((s) => s.setFolded);
  const update = useStore((s) => s.update);
  /** The gallery of layouts and own templates is open. */
  const [galleryOpen, setGalleryOpen] = useState(false);
  /** The slide that is being kept as a template. */
  const [keeping, setKeeping] = useState<string | null>(null);
  const newSlide = useRef<HTMLDivElement>(null);
  /** The menu for a slide or a chapter: where it is, and for which. */
  const [menu, setMenu] = useState<{
    kind: 'slide' | 'chapter';
    id: string;
    x: number;
    y: number;
    anchor?: HTMLElement;
  } | null>(null);
  /** What is said to those who cannot see where something was moved to. */
  const [said, setSaid] = useState('');
  /** The chapter whose name is to be typed now. */
  const [naming, setNaming] = useState<string | null>(null);
  const current = useRef<HTMLLIElement>(null);
  const list = useRef<HTMLOListElement>(null);
  // The thumbnails fill the width the list has left after margins, the
  // number column and the scrollbar (whose width differs between systems).
  const [thumbScale, setThumbScale] = useState(0);
  const stage = useStage();
  const upright = stage.height > stage.width;

  useEffect(() => {
    const ol = list.current;
    if (!ol) return;
    const measure = (): void => {
      const width = ol.querySelector<HTMLElement>('.scene-thumb')?.clientWidth ?? 0;
      if (width > 0) setThumbScale(width / stage.width);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(ol);
    return () => observer.disconnect();
  }, [project.scenes.length, stage, folded]);

  useEffect(() => {
    current.current?.scrollIntoView({ block: 'nearest' });
  }, [sceneId]);

  const { scenes } = project;
  const index = scenes.findIndex((s) => s.id === sceneId);
  const scene = scenes[index];
  const numbers = slideNumbers(scenes);
  const parts = sections(scenes);
  const starts = chapterStarts(scenes);

  /** Brings a row of the list into view, and gives it focus when the keyboard is to go on from it. */
  const show = (selector: string, focus: boolean): void => {
    const row = list.current?.querySelector<HTMLElement>(selector);
    row?.closest('li')?.scrollIntoView({ block: 'nearest' });
    if (focus) row?.focus({ preventScroll: true });
  };
  const slideItem = (id: string): string => `li[data-scene="${id}"] .scene-item`;
  /** True when the keyboard is at work in the list, and is to stay there. */
  const keysInList = (): boolean => list.current?.contains(document.activeElement) ?? false;

  // ---------- Slides ----------

  /**
   * Puts a new slide in after the one the lecturer is on, with the assets it
   * brings (from an own template), as one step. A page for a chapter is the
   * first slide of one, whose name is typed straight away.
   */
  const addScene = (scene: Scene, assets: Record<string, Asset> = {}): void => {
    const section = scene.kind === 'section';
    if (section) scene.chapter = NEW_CHAPTER;
    const focus = keysInList() && !section;
    flushSync(() => {
      update((draft) => {
        Object.assign(draft.assets, assets);
        draft.scenes.splice(index + 1, 0, scene);
      });
      setScene(scene.id);
      if (section) setNaming(scene.id);
    });
    show(slideItem(scene.id), focus);
  };

  /** A new slide from a layout; a closing slide plays USN's closing animation when there is one. */
  const add = (layout: Layout = DEFAULT_LAYOUT): void =>
    addScene(layoutScene(layout, stage, project.theme.style, logo.closing?.seconds));

  const choose = async (choice: GalleryChoice): Promise<void> => {
    if ('layout' in choice) return add(choice.layout);
    const made = await slideFromTemplate(choice.template);
    if (made) addScene(made.scene, made.assets);
  };

  const duplicate = (): void => {
    if (!scene || scene.repeat) return;
    const copy = cloneScene(scene);
    const focus = keysInList();
    flushSync(() => {
      update((draft) => {
        draft.scenes.splice(index + 1, 0, copy);
      });
      setScene(copy.id);
    });
    show(slideItem(copy.id), focus);
  };

  const remove = (): void => {
    if (!scene) return;
    const name = scene.title.trim() || `lysark ${numbers[index]}`;
    const again = scenes.filter((s) => s.repeat?.of === scene.id).length;
    const question = scene.repeat
      ? `Slette stedet der lysark ${numbers[index]} vises igjen? Lyden som hører til, blir borte fra forelesningen. Du kan angre etterpå.`
      : again > 0
        ? `Slette «${name}»? Det vises igjen ${again === 1 ? 'ett sted' : `${again} steder`} i opptaket; de blir også borte. Du kan angre etterpå.`
        : `Slette «${name}»? Du kan angre etterpå.`;
    if (!window.confirm(question)) return;
    const left = scenes.filter(
      (s, i) => i !== index && s.id !== scene.id && s.repeat?.of !== scene.id,
    );
    const next = left.find((s) => scenes.indexOf(s) > index) ?? left[left.length - 1];
    const focus = keysInList();
    flushSync(() => {
      update((draft) => {
        // Music fastened to the slide moves to its neighbour instead of going with it,
        // and a chapter that began on it begins on the next slide.
        releaseScene(draft, scene.id);
        handOnChapter(draft.scenes, index);
        draft.scenes.splice(index, 1);
      });
      if (next) setScene(next.id);
    });
    if (next) show(slideItem(next.id), focus);
  };

  /** Says where a slide stands now. */
  const sayPlace = (id: string): void => {
    const now = useStore.getState().project!.scenes;
    const at = now.findIndex((s) => s.id === id);
    const part = sectionOf(now, id);
    if (!part) return;
    const count = slideNumbers(now);
    const chapter =
      part.chapter !== null
        ? `, i ${chapterName(part.name)}`
        : chapterStarts(now).length > 0
          ? ', før det første kapittelet'
          : '';
    setSaid(
      !now[at]!.repeat
        ? `Lysarket er nummer ${count[at]}${chapter}`
        : at > 0
          ? `Lysark ${count[at]} igjen står etter lysark ${count[at - 1]}${chapter}`
          : `Lysark ${count[at]} igjen står først`,
    );
  };

  /** Moves a slide, which becomes the one the lecturer is on. */
  const moveTo = (id: string, place: Place | undefined, focus: boolean, dropped = false): void => {
    if (!place) return;
    const done: { moved?: Moved } = {};
    // Dropped on a chapter that is folded, the slide goes out of sight and the
    // chapter stays folded, so several can be put there one after the other.
    const into =
      dropped && place.chapter !== null && folded.includes(place.chapter) ? place.chapter : null;
    flushSync(() => {
      update((draft) => {
        done.moved = moveSlide(draft.scenes, id, place);
      });
      if (!done.moved) return;
      if (into !== null) {
        const state = useStore.getState();
        if (!state.folded.includes(into)) setFolded([...state.folded, into]);
        return;
      }
      setScene(id);
      useStore.getState().unfoldAround(id);
    });
    if (!done.moved) return;
    if (into === null) show(slideItem(id), focus);
    else show(`li[data-chapter="${into}"]`, false);
    sayPlace(id);
    const { emptied } = done.moved;
    if (emptied !== undefined) {
      useStore.getState().setNotice({
        kind: 'info',
        text: `${capital(chapterName(emptied))} ble tomt og er tatt bort. Du kan angre.`,
      });
    }
  };
  const step = (delta: -1 | 1): Place | undefined => scene && stepPlace(scenes, scene.id, delta);

  // ---------- Chapters ----------

  /**
   * «Nytt kapittel»: a chapter page is put in where the new chapter begins
   * (see newChapterPlace): in front of the slide one is on, which follows it,
   * or as a slide of its own. Its number and name follow the chapter, whose
   * name is typed in the list.
   */
  const newChapter = (): void => {
    const place = newChapterPlace(scenes, index);
    const page = layoutScene('chapter', stage, project.theme.style);
    page.chapter = NEW_CHAPTER;
    const at = 'at' in place ? place.at : scenes.findIndex((s) => s.id === place.on);
    flushSync(() => {
      update((draft) => {
        draft.scenes.splice(at, 0, page);
      });
      setScene(page.id);
      setNaming(page.id);
    });
    show(slideItem(page.id), false);
  };

  /** «Start kapittel her»: a chapter begins on the slide one is on (see newChapterPlace); no page. */
  const startChapter = (): void => {
    const place = newChapterPlace(scenes, index);
    const fresh = 'at' in place ? newScene('content') : undefined;
    const id = 'on' in place ? place.on : fresh!.id;
    flushSync(() => {
      update((draft) => {
        if ('at' in place) draft.scenes.splice(place.at, 0, fresh!);
        draft.scenes.find((s) => s.id === id)!.chapter = NEW_CHAPTER;
      });
      setScene(id);
      setNaming(id);
    });
    show(slideItem(id), false);
  };

  const removeChapter = (id: string): void => {
    const focus = keysInList();
    flushSync(() => {
      update((draft) => {
        const target = draft.scenes.find((s) => s.id === id);
        if (target) delete target.chapter;
      });
      // The slides stay, and are seen to stay: the chapter they are in now is open.
      useStore.getState().unfoldAround(id);
    });
    show(slideItem(id), focus);
  };

  const shiftChapter = (id: string, to: -1 | 1 | string | null, button?: string): void => {
    let moved = false;
    flushSync(() =>
      update((draft) => {
        moved = moveChapter(draft.scenes, id, to);
      }),
    );
    if (!moved) return;
    show(`li[data-chapter="${id}"] ${button ?? ''}`.trim(), button !== undefined);
    const now = chapterStarts(useStore.getState().project!.scenes);
    const name = scenes.find((s) => s.id === id)?.chapter ?? '';
    setSaid(`${capital(chapterName(name))} er nummer ${now.indexOf(id) + 1} av ${now.length}`);
  };

  const fold = (id: string): void =>
    setFolded(folded.includes(id) ? folded.filter((one) => one !== id) : [...folded, id]);

  // ---------- Dragging ----------

  const { dragged, spot, grab } = useListDrag(list, (what, landing) => {
    if ('slide' in landing) moveTo(what.id, landing.slide, true, true);
    else shiftChapter(what.id, landing.chapter);
  });
  const draggedRows = new Set(
    dragged?.kind === 'slide'
      ? [dragged.id]
      : dragged
        ? parts.find((part) => part.chapter === dragged.id)?.scenes.map((s) => s.id)
        : [],
  );

  // ---------- Keyboard ----------

  const onKeyDown = (event: React.KeyboardEvent): void => {
    const target = event.target as HTMLElement;
    // In the name of a chapter the arrow keys belong to the text.
    if (target.tagName === 'INPUT') return;
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const delta = event.key === 'ArrowDown' ? 1 : -1;
    const heading = target.closest<HTMLElement>('li[data-chapter]')?.dataset.chapter;
    event.preventDefault();
    if (event.altKey) {
      if (heading === undefined) moveTo(scene?.id ?? '', step(delta), true);
      else {
        const button = target.closest('.chapter-more') ? '.chapter-more' : '.chapter-fold';
        shiftChapter(heading, delta, button);
      }
      return;
    }
    // To the next slide that is shown, past chapters that are folded.
    const shown = scenes.flatMap((s, i) => {
      const chapter = parts.find((part) => part.scenes.includes(s))!.chapter;
      return chapter !== null && folded.includes(chapter) ? [] : [{ id: s.id, i }];
    });
    const from = heading === undefined ? index : scenes.findIndex((s) => s.id === heading) - 0.5;
    const to =
      delta > 0 ? shown.find(({ i }) => i > from) : shown.filter(({ i }) => i < from).pop();
    if (!to) return;
    flushSync(() => setScene(to.id));
    show(slideItem(to.id), true);
  };

  // ---------- The menus ----------

  const slideEntries = (): MenuEntry[] => {
    if (!scene) return [];
    const moves: MenuEntry[] = [
      {
        label: 'Flytt opp',
        divided: !scene.repeat,
        disabled: !step(-1),
        run: () => moveTo(scene.id, step(-1), true),
      },
      { label: 'Flytt ned', disabled: !step(1), run: () => moveTo(scene.id, step(1), true) },
    ];
    const end: MenuEntry = { label: 'Slett', divided: true, run: remove };
    // What a repeat shows belongs to the slide it repeats; only where it stands is its own.
    if (scene.repeat) return [...moves, end];
    return [
      { label: 'Nytt lysark under', run: () => add() },
      { label: 'Nytt lysark fra mal', run: () => setGalleryOpen(true) },
      { label: 'Lag kopi', run: duplicate },
      {
        label: 'Lagre som mal',
        title: 'Lysarket står under «Dine maler» når du lager et nytt lysark',
        run: () => setKeeping(scene.id),
      },
      scene.chapter === undefined
        ? { label: 'Start kapittel her', run: startChapter }
        : {
            label: 'Fjern kapittelet',
            title: 'Lysarkene blir stående',
            run: () => removeChapter(scene.id),
          },
      ...moves,
      {
        label: scene.skip ? 'Ta med i videoen' : 'Ta ut av videoen',
        title: scene.skip
          ? 'Lysarket blir med i videoen og i «Spill av» igjen.'
          : 'Lysarket blir ikke med i videoen og i «Spill av». Den som blar i HTML-fila for hånd, ser det likevel.',
        run: () =>
          update((draft) => {
            const target = draft.scenes.find((s) => s.id === scene.id);
            if (!target) return;
            if (target.skip) delete target.skip;
            else target.skip = true;
          }),
      },
      end,
    ];
  };

  const chapterEntries = (id: string): MenuEntry[] => {
    const hidden = folded.includes(id);
    return [
      { label: 'Gi nytt navn', run: () => setNaming(id) },
      { label: hidden ? 'Vis lysarkene' : 'Skjul lysarkene', run: () => fold(id) },
      {
        label: hidden ? 'Vis alle kapitler' : 'Skjul alle kapitler',
        run: () => setFolded(hidden ? [] : starts),
      },
      {
        label: 'Flytt kapittelet opp',
        divided: true,
        disabled: !canMoveChapter(scenes, id, -1),
        run: () => shiftChapter(id, -1, '.chapter-more'),
      },
      {
        label: 'Flytt kapittelet ned',
        disabled: !canMoveChapter(scenes, id, 1),
        run: () => shiftChapter(id, 1, '.chapter-more'),
      },
      {
        label: 'Fjern kapittelet',
        note: 'Lysarkene blir stående',
        divided: true,
        run: () => removeChapter(id),
      },
    ];
  };
  /** A menu whose slide or chapter is gone meanwhile is not shown. */
  const entries = !menu
    ? []
    : menu.kind === 'slide'
      ? menu.id === sceneId
        ? slideEntries()
        : []
      : starts.includes(menu.id)
        ? chapterEntries(menu.id)
        : [];

  // ---------- The rows ----------

  const rows = parts.flatMap((part) => {
    const id = part.chapter;
    const hidden = id !== null && folded.includes(id);
    const heading =
      id === null
        ? []
        : [
            <li
              key={`kapittel-${id}`}
              data-chapter={id}
              className={`scene-chapter${hidden ? ' is-folded' : ''}${
                hidden && part.scenes.some((s) => s.id === sceneId) ? ' has-current' : ''
              }${dragged?.kind === 'chapter' && dragged.id === id ? ' is-dragged' : ''}${landsAt(
                chapterRow(id),
                spot,
              )}`}
            >
              <ChapterHeading
                id={id}
                name={part.name}
                slides={slideCount(part.scenes)}
                folded={hidden}
                naming={naming === id}
                onNaming={() => setNaming(null)}
                onNamed={() =>
                  show(
                    !hidden && id === sceneId
                      ? slideItem(id)
                      : `li[data-chapter="${id}"] .chapter-fold`,
                    true,
                  )
                }
                onFold={() => fold(id)}
                onGrab={(event) => grab(event, { kind: 'chapter', id })}
                menuOpen={menu?.kind === 'chapter' && menu.id === id}
                onMenu={(at) => {
                  setGalleryOpen(false);
                  setMenu(at && { kind: 'chapter', id, ...at });
                }}
              />
            </li>,
          ];
    if (hidden) return heading;
    return [
      ...heading,
      ...part.scenes.map((scene) => {
        const i = scenes.indexOf(scene);
        const warnings = scene.imported?.warnings.length ?? 0;
        const selected = scene.id === sceneId;
        const repeat = scene.repeat !== undefined;
        return (
          <li
            key={scene.id}
            ref={selected ? current : undefined}
            data-scene={scene.id}
            className={`scene-row${draggedRows.has(scene.id) ? ' is-dragged' : ''}${landsAt(
              slideRow(scene.id),
              spot,
            )}`}
          >
            <button
              type="button"
              className={`scene-item${repeat ? ' is-repeat' : ''}${scene.skip ? ' is-skipped' : ''}`}
              aria-current={selected ? 'true' : undefined}
              title={scene.skip ? SKIPPED : undefined}
              onClick={() => setScene(scene.id)}
              onPointerDown={(event) => grab(event, { kind: 'slide', id: scene.id })}
              onContextMenu={(event) => {
                event.preventDefault();
                const at = menuPoint(event);
                setScene(scene.id);
                setGalleryOpen(false);
                setMenu({ kind: 'slide', id: scene.id, ...at });
              }}
            >
              <span className="scene-number">{repeat ? '↩' : numbers[i]}</span>
              <span className={`scene-thumb${upright ? ' is-upright' : ''}`}>
                {thumbScale > 0 && (
                  <span
                    className="scene-thumb-inner"
                    style={{
                      width: stage.width,
                      height: stage.height,
                      transform: `scale(${thumbScale})`,
                    }}
                  >
                    <SceneView scene={scene} project={project} logo={logo} />
                  </span>
                )}
              </span>
              <span className="scene-caption">
                {repeat ? (
                  <span className="scene-title">Lysark {numbers[i]} igjen</span>
                ) : (
                  <span className="scene-title">{scene.title.trim() || 'Uten navn'}</span>
                )}
                {scene.skip && (
                  <span className="scene-skip" aria-label={SKIPPED} title={SKIPPED}>
                    {SKIPPED}
                  </span>
                )}
                {warnings > 0 && !repeat && (
                  <span className="scene-warning" title="Merknader fra importen">
                    {warnings} å ordne
                  </span>
                )}
              </span>
            </button>
          </li>
        );
      }),
    ];
  });

  return (
    <nav className="scene-list" aria-label="Lysark">
      <div className="scene-tools">
        <div className="scene-tools-new">
          <div className="split-button" ref={newSlide}>
            <button
              type="button"
              className="strong with-icon"
              title="Et nytt lysark med tittel og tekst. Pila ved siden av gir flere oppsett."
              onClick={() => {
                setGalleryOpen(false);
                add();
              }}
            >
              <Icon name="plus" />
              Nytt lysark
            </button>
            <button
              type="button"
              className="strong icon-only split-arrow"
              aria-label="Velg oppsett for nytt lysark"
              title="Velg oppsett for nytt lysark"
              aria-haspopup="dialog"
              aria-expanded={galleryOpen}
              onClick={() => setGalleryOpen(!galleryOpen)}
            >
              <Icon name="open" />
            </button>
          </div>
          <button
            type="button"
            className="with-icon"
            title="Setter inn en kapittelside der det nye kapittelet begynner, foran lysarket du står på. Studentene ser kapitlene i «Innhold»."
            onClick={() => {
              setGalleryOpen(false);
              newChapter();
            }}
          >
            <Icon name="chapter" />
            Nytt kapittel
          </button>
        </div>
        <button
          type="button"
          className="icon-only"
          aria-label="Lag kopi av lysarket"
          title="Lag kopi av lysarket"
          disabled={!scene || scene.repeat !== undefined}
          onClick={duplicate}
        >
          <Icon name="copy" />
        </button>
        <button
          type="button"
          className="icon-only"
          aria-label="Flytt lysarket opp"
          title="Flytt lysarket opp (Alt+pil opp)"
          disabled={!step(-1)}
          onClick={() => moveTo(scene!.id, step(-1), false)}
        >
          <Icon name="up" />
        </button>
        <button
          type="button"
          className="icon-only"
          aria-label="Flytt lysarket ned"
          title="Flytt lysarket ned (Alt+pil ned)"
          disabled={!step(1)}
          onClick={() => moveTo(scene!.id, step(1), false)}
        >
          <Icon name="down" />
        </button>
        <button
          type="button"
          className="icon-only danger"
          aria-label="Slett lysarket"
          title="Slett lysarket"
          disabled={!scene}
          onClick={remove}
        >
          <Icon name="trash" />
        </button>
      </div>
      <ol ref={list} className={dragged ? 'is-dragging' : undefined} onKeyDown={onKeyDown}>
        {rows}
      </ol>
      <p className="only-read" role="status">
        {said}
      </p>
      {galleryOpen && (
        <Gallery
          anchor={newSlide.current}
          onChoose={(choice) => void choose(choice)}
          onClose={() => setGalleryOpen(false)}
        />
      )}
      {keeping && project.scenes.some((s) => s.id === keeping) && (
        <SaveTemplateDialog
          scene={project.scenes.find((s) => s.id === keeping)!}
          onClose={() => setKeeping(null)}
        />
      )}
      {menu && entries.length > 0 && (
        <ContextMenu
          key={`${menu.kind}-${menu.id}-${menu.x}-${menu.y}`}
          label={menu.kind === 'slide' ? 'Valg for lysarket' : 'Valg for kapittelet'}
          x={menu.x}
          y={menu.y}
          anchor={menu.anchor}
          entries={entries}
          onClose={() => setMenu(null)}
        />
      )}
    </nav>
  );
}

/**
 * The heading of a chapter in the list: a button that folds it, its name,
 * which is typed right there, how many slides it has when they are out of
 * sight, and its menu. The heading is what one drags to move the chapter,
 * the name too as long as it is not being typed in.
 */
function ChapterHeading({
  id,
  name,
  slides,
  folded,
  naming,
  onNaming,
  onNamed,
  onFold,
  onGrab,
  menuOpen,
  onMenu,
}: {
  id: string;
  name: string;
  slides: number;
  folded: boolean;
  /** The name is to be typed now: the field is opened with the name chosen. */
  naming: boolean;
  onNaming: () => void;
  /** Enter or Escape has ended the typing. */
  onNamed: () => void;
  onFold: () => void;
  onGrab: (event: React.PointerEvent) => void;
  menuOpen: boolean;
  onMenu: (at: { x: number; y: number; anchor?: HTMLElement } | null) => void;
}) {
  const field = useRef<HTMLInputElement>(null);
  /** The typing that is going on: what the name was before it, and what makes it one undo step. */
  const typing = useRef({ before: name, number: 0 });
  const step = (): string => `chapter-${id}-${typing.current.number}`;
  const isTyping = (): boolean => document.activeElement === field.current;

  useLayoutEffect(() => {
    if (!naming) return;
    field.current?.focus();
    field.current?.select();
    onNaming();
  }, [naming]);

  const rename = (text: string): void =>
    useStore.getState().update(
      (draft) => {
        const target = draft.scenes.find((s) => s.id === id);
        if (target) target.chapter = text;
      },
      step(),
      true,
    );

  const onKeyDown = (event: React.KeyboardEvent): void => {
    if (event.key === 'Escape' && name !== typing.current.before) {
      // The name is as it was; when nothing else has happened, the typing is simply undone.
      const state = useStore.getState();
      if (state.coalesce?.key === step()) state.undo();
      else rename(typing.current.before);
    }
    if (event.key !== 'Enter' && event.key !== 'Escape') return;
    event.preventDefault();
    field.current?.blur();
    onNamed();
  };

  return (
    <div
      className="chapter-head"
      onPointerDown={(event) => {
        if (event.target !== field.current || !isTyping()) onGrab(event);
      }}
      onContextMenu={(event) => {
        // Where one is typing, the system's own menu for text stays.
        if (event.target === field.current && isTyping()) return;
        event.preventDefault();
        onMenu(menuPoint(event));
      }}
    >
      <button
        type="button"
        className="chapter-fold"
        aria-expanded={!folded}
        aria-label={folded ? 'Vis lysarkene i kapittelet' : 'Skjul lysarkene i kapittelet'}
        title={folded ? 'Vis lysarkene i kapittelet' : 'Skjul lysarkene i kapittelet'}
        onClick={onFold}
      >
        <Icon name={folded ? 'folded' : 'open'} />
      </button>
      <span className="chapter-name">
        <input
          ref={field}
          type="text"
          aria-label="Navn på kapittelet"
          title={`${name.trim() ? `«${name.trim()}». ` : ''}Klikk for å endre navnet, dra for å flytte kapittelet.`}
          value={name}
          placeholder="Kapittel uten navn"
          // The pointer going down is perhaps the start of a drag: the field opens when it is a click.
          onMouseDown={(event) => {
            if (!isTyping()) event.preventDefault();
          }}
          onClick={() => {
            if (isTyping()) return;
            field.current?.focus();
            field.current?.select();
          }}
          onFocus={() => {
            typing.current = { before: name, number: typing.current.number + 1 };
          }}
          onChange={(event) => rename(event.target.value)}
          onKeyDown={onKeyDown}
        />
        {folded && <span className="chapter-count">{slides} lysark</span>}
      </span>
      <button
        type="button"
        className="chapter-more"
        aria-label="Valg for kapittelet"
        title="Valg for kapittelet"
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        onClick={(event) => {
          const button = event.currentTarget;
          const box = button.getBoundingClientRect();
          onMenu(menuOpen ? null : { x: box.left, y: box.bottom + 4, anchor: button });
        }}
      >
        <Icon name="more" />
      </button>
    </div>
  );
}
