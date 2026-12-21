// The gallery of layouts and own templates for a new slide, opened by the
// arrow beside «Nytt lysark» and by «Nytt lysark fra mal» in the menu of a
// slide. Each is shown as a small picture in the lecture's own style and
// shape, with the boxes that say what they are for. «Dine maler» stand
// first when there are any; each has a menu to rename or delete it. The
// arrow keys go through the pictures, Enter or a click puts the slide in,
// and Escape, a click elsewhere or leaving it puts the gallery away.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { templateMediaUrl, type SlideTemplate } from '../../shared/api';
import { orientationOf } from '../../shared/format/constants';
import type { Scene } from '../../shared/format/schema';
import { LAYOUTS, LAYOUT_NAMES, type Layout } from '../../shared/layout/layouts';
import { sceneFromTemplate } from '../../shared/layout/slideTemplates';
import { ContextMenu, menuPoint } from './ContextMenu';
import { Icon } from './Icon';
import { SceneView } from './SceneView';
import {
  deleteSlideTemplate,
  loadTemplates,
  renameSlideTemplate,
  saveSlideTemplate,
} from './actions';
import { layoutScene } from './ops';
import { useStage, useStore } from './store';

/** What is chosen in the gallery. */
export type GalleryChoice = { layout: Layout } | { template: SlideTemplate };

/** How near the edges of the window the gallery may stand. */
const MARGIN = 8;

/** Ids for the small pictures only: they never reach the lecture. */
function counter(): (prefix: string) => string {
  let n = 0;
  return (prefix) => `${prefix}_vis${++n}`;
}

export function Gallery({
  anchor,
  onChoose,
  onClose,
}: {
  /** What the gallery stands under. */
  anchor: HTMLElement | null;
  onChoose: (choice: GalleryChoice) => void;
  onClose: () => void;
}) {
  const project = useStore((s) => s.project)!;
  const logo = useStore((s) => s.logo);
  const stage = useStage();
  const style = project.theme.style;
  const upright = stage.height > stage.width;
  const shape = orientationOf(project);
  const box = useRef<HTMLDivElement>(null);
  const [opener] = useState(() => document.activeElement);
  const [templates, setTemplates] = useState<SlideTemplate[] | null>(null);
  const [place, setPlace] = useState({ left: MARGIN, top: MARGIN, maxHeight: 400 });
  const [menu, setMenu] = useState<{ id: string; x: number; y: number; anchor?: HTMLElement }>();
  const [renaming, setRenaming] = useState<SlideTemplate | null>(null);
  const close = useRef(onClose);
  close.current = onClose;

  const reload = (): void => void loadTemplates().then(setTemplates);
  useEffect(reload, []);

  const giveBackFocus = (): void => {
    if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
  };

  // The layouts, as they would be put in: in the style and the shape of the lecture.
  const layouts = useMemo(
    () =>
      LAYOUTS.map((layout) => ({
        layout,
        scene: layoutScene(layout, stage, style, logo.closing?.seconds),
      })),
    [stage, style, logo.closing?.seconds],
  );
  const mine = (templates ?? []).filter((template) => template.orientation === shape);
  const others = (templates ?? []).length - mine.length;
  const own = useMemo(() => {
    const make = counter();
    return mine.map((template) => ({ template, scene: sceneFromTemplate(template.scene, make) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [templates, shape]);

  // Under its button, whole inside the window; what does not fit is scrolled.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const at = anchor?.getBoundingClientRect() ?? { left: MARGIN, bottom: MARGIN };
    const top = Math.max(MARGIN, at.bottom + 4);
    setPlace({
      left: Math.max(MARGIN, Math.min(at.left, window.innerWidth - el.offsetWidth - MARGIN)),
      top,
      maxHeight: Math.max(200, window.innerHeight - top - MARGIN),
    });
  }, [anchor]);

  // The first picture has focus when the gallery opens: the arrow keys go on from there.
  const focused = useRef(false);
  useLayoutEffect(() => {
    if (focused.current || templates === null) return;
    focused.current = true;
    box.current?.querySelector<HTMLElement>('.gallery-item')?.focus({ preventScroll: true });
  }, [templates]);

  useEffect(() => {
    const away = (event: Event): void => {
      const target = event.target as Node;
      if (box.current?.contains(target) || anchor?.contains(target)) return;
      close.current();
    };
    const gone = (): void => close.current();
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('resize', gone);
    return () => {
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('resize', gone);
    };
  }, [anchor]);

  const choose = (choice: GalleryChoice): void => {
    giveBackFocus();
    onClose();
    onChoose(choice);
  };

  /** The arrow keys go through the pictures, row by row as they stand. */
  const onKeyDown = (event: React.KeyboardEvent): void => {
    if (menu || renaming) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      giveBackFocus();
      onClose();
      return;
    }
    const items = [...(box.current?.querySelectorAll<HTMLElement>('.gallery-item') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLElement);
    if (at < 0) return;
    const here = items[at]!.getBoundingClientRect();
    const middle = (el: HTMLElement): number => {
      const r = el.getBoundingClientRect();
      return r.left + r.width / 2;
    };
    let to: HTMLElement | undefined;
    if (event.key === 'ArrowRight') to = items[at + 1];
    else if (event.key === 'ArrowLeft') to = items[at - 1];
    else if (event.key === 'Home') to = items[0];
    else if (event.key === 'End') to = items[items.length - 1];
    else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      // The nearest picture in the row below or above.
      const down = event.key === 'ArrowDown';
      const rows = items.filter((el) => {
        const r = el.getBoundingClientRect();
        return down ? r.top > here.top + 4 : r.top < here.top - 4;
      });
      const row = down
        ? Math.min(...rows.map((el) => el.getBoundingClientRect().top))
        : Math.max(...rows.map((el) => el.getBoundingClientRect().top));
      const x = here.left + here.width / 2;
      to = rows
        .filter((el) => Math.abs(el.getBoundingClientRect().top - row) < 4)
        .sort((a, b) => Math.abs(middle(a) - x) - Math.abs(middle(b) - x))[0];
    } else return;
    event.preventDefault();
    to?.focus();
    to?.scrollIntoView({ block: 'nearest' });
  };

  const remove = async (template: SlideTemplate): Promise<void> => {
    const sure = window.confirm(
      `Slette malen «${template.name}»? Den blir borte fra alle forelesninger, og kan ikke hentes tilbake. Lysark du har laget av den, blir stående.`,
    );
    if (!sure) return;
    if (await deleteSlideTemplate(template.id)) reload();
    box.current?.querySelector<HTMLElement>('.gallery-item')?.focus({ preventScroll: true });
  };

  const menuFor = mine.find((template) => template.id === menu?.id);
  const picture = (scene: Scene, template?: SlideTemplate) => (
    <span className={`gallery-thumb${upright ? ' is-upright' : ''}`} aria-hidden="true">
      <span
        className="gallery-thumb-inner"
        style={{
          width: stage.width,
          height: stage.height,
          transform: `scale(${(upright ? 96 : 168) / stage.width})`,
        }}
      >
        <SceneView
          scene={scene}
          project={template ? { ...project, assets: template.assets } : project}
          logo={logo}
          placeholders
          assetUrl={
            template
              ? (id) => {
                  const asset = template.assets[id];
                  return asset ? templateMediaUrl(asset.file) : undefined;
                }
              : undefined
          }
        />
      </span>
    </span>
  );

  return (
    <div
      ref={box}
      className={`gallery${upright ? ' is-upright' : ''}`}
      role="dialog"
      aria-label="Velg oppsett for nytt lysark"
      style={place}
      onKeyDown={onKeyDown}
    >
      {own.length > 0 && (
        <section aria-labelledby="gallery-mine">
          <h3 id="gallery-mine">Dine maler</h3>
          <div className="gallery-grid">
            {own.map(({ template, scene }) => (
              <div key={template.id} className="gallery-cell">
                <button
                  type="button"
                  className="gallery-item"
                  onClick={() => choose({ template })}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    setMenu({ id: template.id, ...menuPoint(event) });
                  }}
                >
                  {picture(scene, template)}
                  <span className="gallery-name">{template.name}</span>
                </button>
                <button
                  type="button"
                  className="gallery-more"
                  aria-label={`Valg for malen «${template.name}»`}
                  title="Valg for malen"
                  aria-haspopup="menu"
                  aria-expanded={menu?.id === template.id}
                  onClick={(event) => {
                    const button = event.currentTarget;
                    const r = button.getBoundingClientRect();
                    setMenu(
                      menu?.id === template.id
                        ? undefined
                        : { id: template.id, x: r.left, y: r.bottom + 4, anchor: button },
                    );
                  }}
                >
                  <Icon name="more" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
      {others > 0 && (
        <p className="gallery-note">
          {others === 1 ? 'Én mal' : `${others} maler`} er for {upright ? 'liggende' : 'stående'}{' '}
          lysark og vises bare i forelesninger med den formen.
        </p>
      )}
      <section aria-labelledby="gallery-layouts">
        <h3 id="gallery-layouts">Oppsett</h3>
        <div className="gallery-grid">
          {layouts.map(({ layout, scene }) => (
            <div key={layout} className="gallery-cell">
              <button type="button" className="gallery-item" onClick={() => choose({ layout })}>
                {picture(scene)}
                <span className="gallery-name">{LAYOUT_NAMES[layout]}</span>
              </button>
            </div>
          ))}
        </div>
      </section>
      {menu && menuFor && (
        <ContextMenu
          key={`${menu.id}-${menu.x}-${menu.y}`}
          label={`Valg for malen «${menuFor.name}»`}
          x={menu.x}
          y={menu.y}
          anchor={menu.anchor}
          entries={[
            { label: 'Gi nytt navn', run: () => setRenaming(menuFor) },
            {
              label: 'Slett malen',
              note: 'Kan ikke angres',
              divided: true,
              run: () => void remove(menuFor),
            },
          ]}
          onClose={() => setMenu(undefined)}
        />
      )}
      {renaming && (
        <RenameDialog
          template={renaming}
          onDone={(renamed) => {
            setRenaming(null);
            if (renamed) reload();
            box.current
              ?.querySelector<HTMLElement>('.gallery-item')
              ?.focus({ preventScroll: true });
          }}
        />
      )}
    </div>
  );
}

/** «Gi nytt navn» to an own template. */
function RenameDialog({
  template,
  onDone,
}: {
  template: SlideTemplate;
  onDone: (renamed: boolean) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(template.name);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  const submit = async (): Promise<void> => {
    onDone(await renameSlideTemplate(template.id, name));
  };
  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby="rename-template-title"
      onCancel={(event) => {
        event.preventDefault();
        onDone(false);
      }}
    >
      <form
        method="dialog"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <h2 id="rename-template-title">Gi malen nytt navn</h2>
        <label className="field">
          <span className="field-label">Navn på malen</span>
          <input
            type="text"
            value={name}
            autoFocus
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <div className="dialog-actions">
          <button type="button" onClick={() => onDone(false)}>
            Avbryt
          </button>
          <button type="submit" className="strong" disabled={name.trim() === ''}>
            Gi nytt navn
          </button>
        </div>
      </form>
    </dialog>
  );
}

/**
 * «Lagre som mal»: the name of the template, and whether the text and the
 * pictures are kept. Without them, each text box says what it said, and
 * each picture is a place for a picture.
 */
export function SaveTemplateDialog({ scene, onClose }: { scene: Scene; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const stage = useStage();
  const upright = stage.height > stage.width;
  const [name, setName] = useState(scene.title.trim());
  const [keep, setKeep] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  const submit = async (): Promise<void> => {
    setBusy(true);
    const saved = await saveSlideTemplate(scene.id, name, keep);
    setBusy(false);
    if (saved) onClose();
  };
  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby="save-template-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <form
        method="dialog"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <h2 id="save-template-title">Lagre som mal</h2>
        <p>
          Malen står under «Dine maler» når du lager et nytt lysark, i alle forelesninger med{' '}
          {upright ? 'stående' : 'liggende'} lysark.
        </p>
        <label className="field">
          <span className="field-label">Navn på malen</span>
          <input
            type="text"
            value={name}
            autoFocus
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={keep}
            onChange={(event) => setKeep(event.target.checked)}
          />
          Behold tekst og bilder
        </label>
        <p className="hint">
          {keep
            ? 'Teksten og bildene blir med som de er.'
            : 'Tekstboksene blir tomme og viser det som sto i dem som hjelpetekst. Bildene blir steder der du velger et bilde.'}{' '}
          Malen tar med det som står på lysarket og hvordan det ser ut, ikke lyd, manus, trinn eller
          kapittel.
        </p>
        <div className="dialog-actions">
          <button type="button" onClick={onClose}>
            Avbryt
          </button>
          <button type="submit" className="strong" disabled={busy || name.trim() === ''}>
            Lagre malen
          </button>
        </div>
      </form>
    </dialog>
  );
}
