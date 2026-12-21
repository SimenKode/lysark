// The main window: welcome screen, top bar, scene list, stage, side panel
// and script panel.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { MenuCommand, RecentFile } from '../../shared/api';
import { newId } from '../../shared/format/factory';
import type { ShapeElement, TextRole } from '../../shared/format/schema';
import { withGroups } from '../../shared/layout/groups';
import { isBoxForm } from '../../shared/layout/lists';
import { newFigure, newFigureSize, partOf } from '../../shared/layout/templates';
import { getTheme, roomWidth } from '../../shared/theme/theme';
import { formatTime, sceneDuration } from '../../shared/render/clock';
import { Timeline } from './Timeline';
import { AudioPanel } from './AudioPanel';
import { FigureGallery, type FigureChoice } from './FigureGallery';
import { Icon } from './Icon';
import { ImportReportDialog, LookDialog, PdfImportDialog, SettingsDialog } from './Dialogs';
import { Inspector } from './Inspector';
import { MediaDialog } from './MediaDialog';
import { MoreBuilder } from './MoreBuilder';
import { Recorder } from './Recorder';
import { RepeatInspector, RepeatStage } from './RepeatStage';
import { VideoDialog } from './VideoDialog';
import { SceneList } from './SceneList';
import { Stage } from './Stage';
import {
  importPdf,
  tidyProjectFolder,
  importPptx,
  insertImage,
  insertVideoFile,
  insertVideoLink,
  nameOf,
  newProject,
  openHtmlFile,
  openProject,
  packProject,
  preview,
  refreshLogo,
  refreshStartTheme,
  save,
  saveAs,
  showInFolder,
  showWorkFolder,
  unpackProject,
} from './actions';
import {
  GEOMETRY_NAMES,
  ROLE_NAMES,
  addAnswerStep,
  addCopies,
  cloneElements,
  deleteElements,
  newDeepDiveElement,
  newQuizElement,
  newShapeElement,
  newTableElement,
  newTextElement,
  placeNew,
} from './ops';
import { WAIT_FOR_SAVING, currentScene, isDirty, useStore } from './store';

function isTextInput(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    (el as HTMLElement).isContentEditable
  );
}

/** A field with nothing to undo in it: a choice, a tick or a colour in «Innstillinger». */
function isChoice(el: Element | null): boolean {
  return el instanceof HTMLInputElement && ['radio', 'checkbox', 'color'].includes(el.type);
}

/** Opens an HTML file, or a project folder from before. */
function openFile({ path, kind }: RecentFile): Promise<void> {
  return kind === 'html' ? openHtmlFile(path) : openProject(path);
}

/**
 * The first thing the lecturer meets: the HTML file is what is opened and
 * edited. PowerPoint and PDF are where a lecture can come from, once.
 */
function Welcome({ onSettings }: { onSettings: () => void }) {
  const [recent, setRecent] = useState<RecentFile[]>([]);
  useEffect(() => {
    void window.lysark.recentFiles().then(setRecent, () => setRecent([]));
  }, []);
  return (
    <main className="welcome">
      <div className="welcome-box">
        <h1>Lysark</h1>
        <p>
          Lag og rediger forelesninger som åpnes i nettleseren. Forelesningen er én HTML-fil: du
          åpner den her, endrer den og lagrer.
        </p>
        <div className="welcome-actions">
          <button
            type="button"
            className="strong big with-icon"
            onClick={() => void openHtmlFile()}
          >
            <Icon name="folder" />
            Åpne HTML-fil
          </button>
          <button type="button" className="big with-icon" onClick={() => void newProject()}>
            <Icon name="newFile" />
            Ny forelesning
          </button>
          <button type="button" className="big with-icon" onClick={onSettings}>
            <Icon name="settings" />
            Innstillinger
          </button>
        </div>
        {recent.length > 0 && (
          <section className="recent">
            <h2>Sist brukt</h2>
            <ul>
              {recent.map((item) => (
                <li key={item.path}>
                  <button
                    type="button"
                    className="link-button"
                    onClick={() => void openFile(item)}
                    title={item.path}
                  >
                    {nameOf(item.path)}
                  </button>
                  <span className="hint">
                    {item.kind === 'html'
                      ? item.path.slice(0, -nameOf(item.path).length - 1)
                      : `Prosjektmappe, ${item.path}`}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
        <section className="welcome-import">
          <h2>Har du forelesningen i PowerPoint eller PDF?</h2>
          <p>Gjør den om til HTML én gang. Etterpå er det HTML-fila du redigerer.</p>
          <div className="welcome-actions">
            <button type="button" className="with-icon" onClick={() => void importPptx()}>
              <Icon name="slides" />
              Importer PowerPoint
            </button>
            <button type="button" className="with-icon" onClick={() => void importPdf()}>
              <Icon name="pdf" />
              Importer PDF
            </button>
          </div>
        </section>
      </div>
    </main>
  );
}

function TopBar({ onSettings }: { onSettings: () => void }) {
  const project = useStore((s) => s.project)!;
  const html = useStore((s) => s.html);
  const dirty = useStore(isDirty);
  const savingFile = useStore((s) => s.savingFile);
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const update = useStore((s) => s.update);
  const saving = useStore((s) => s.savingRecording);
  /** What an export button says about itself while it must wait for the recording. */
  const waits = (title: string) =>
    saving ? { 'aria-disabled': true, title: WAIT_FOR_SAVING } : { title };
  return (
    <header className="topbar">
      <span className="brand">Lysark</span>
      <input
        className="project-title"
        aria-label="Forelesningens tittel"
        value={project.meta.title}
        onChange={(e) =>
          update((d) => {
            d.meta.title = e.target.value;
          }, 'meta-title')
        }
      />
      <span className="file-name" title={html ?? undefined}>
        {html ? nameOf(html) : 'Uten HTML-fil'}
      </span>
      <div className="topbar-actions">
        <button
          type="button"
          className="icon-only"
          onClick={() => useStore.getState().undo()}
          disabled={!canUndo}
          aria-label="Angre"
          title="Angre (Ctrl+Z)"
        >
          <Icon name="undo" />
        </button>
        <button
          type="button"
          className="icon-only"
          onClick={() => useStore.getState().redo()}
          disabled={!canRedo}
          aria-label="Gjør om"
          title="Gjør om (Ctrl+Shift+Z)"
        >
          <Icon name="redo" />
        </button>
        <span className="gap" />
        <span className="topbar-status" role="status" aria-live="polite">
          {(saving || savingFile) && (
            <>
              <Icon name="save" />
              {saving ? 'Lagrer opptaket' : 'Lagrer'}
            </>
          )}
        </span>
        <button
          type="button"
          className={html ? 'strong with-icon' : 'with-icon'}
          onClick={() => void save()}
          title={html ? 'Lagre i HTML-fila (Ctrl+S)' : 'Lagre i prosjektmappa (Ctrl+S)'}
        >
          <Icon name="save" />
          {dirty ? 'Lagre •' : 'Lagret'}
        </button>
        <button type="button" className="with-icon" onClick={onSettings}>
          <Icon name="settings" />
          Innstillinger
        </button>
        <button
          type="button"
          className="with-icon"
          onClick={() => void preview()}
          title="Forhåndsvis (F5)"
        >
          <Icon name="eye" />
          Forhåndsvis
        </button>
        {!html && (
          <button
            type="button"
            className="strong with-icon"
            onClick={() => void saveAs()}
            {...waits('Lag HTML-fila til denne forelesningen. Etterpå lagrer «Lagre» rett i den.')}
          >
            <Icon name="export" />
            Lag HTML-fil
          </button>
        )}
        <button
          type="button"
          className="with-icon"
          onClick={() => useStore.getState().setVideoDialog(true)}
          {...waits('Eksporter video eller GIF (Ctrl+Shift+E)')}
        >
          <Icon name="film" />
          Eksporter video
        </button>
      </div>
    </header>
  );
}

function InsertBar() {
  const project = useStore((s) => s.project)!;
  const scene = useStore(currentScene);
  const showGrid = useStore((s) => s.showGrid);
  const [menu, setMenu] = useState<'text' | 'shape' | 'figure' | 'video' | null>(null);
  const figureButton = useRef<HTMLButtonElement>(null);
  if (!scene) return null;
  const theme = getTheme(project);
  const add = (make: () => ReturnType<typeof newTextElement>, edit: boolean): void => {
    const element = make();
    const state = useStore.getState();
    state.updateScene((s) => {
      s.elements.push(element);
    });
    state.select([element.id]);
    if (edit) state.setEditing({ elementId: element.id });
    setMenu(null);
  };
  /**
   * A figure that draws itself from a form: put in with an empty form, and
   * chosen as a whole. In a list, a process and layers the writing begins in
   * the first box at once, as one would write the first line of a list.
   */
  const addFigure = ({ template, arrangement }: FigureChoice): void => {
    const size = newFigureSize(template, roomWidth(theme), arrangement);
    const figure = newFigure(
      template,
      placeNew(scene, theme, size.w, size.h),
      () => newId('e'),
      arrangement,
    );
    const state = useStore.getState();
    state.updateScene((s) => {
      s.elements.push(figure);
    });
    const after = currentScene(useStore.getState());
    if (after) state.select(withGroups(after, [figure.id]));
    const first = figure.items[0];
    const box = after && first && isBoxForm(figure) && partOf(after, figure.id, `box:${first.id}`);
    if (box) state.setEditing({ elementId: box.id });
    setMenu(null);
  };
  /** A quiz: empty, with the step that shows its answer last on the slide, and its form open. */
  const addQuiz = (): void => {
    const quiz = newQuizElement(scene, theme);
    const state = useStore.getState();
    state.updateScene((s) => {
      s.elements.push(quiz);
      addAnswerStep(s, quiz.id);
    });
    state.select([quiz.id]);
    state.askForField({ elementId: quiz.id, field: 'question' });
    setMenu(null);
  };
  const toggle = (name: typeof menu) => () => setMenu(menu === name ? null : name);
  return (
    <div className="insertbar" role="toolbar" aria-label="Sett inn">
      <span className="bar-label">Sett inn</span>
      <div className="menu-anchor">
        <button
          type="button"
          className="with-icon"
          aria-expanded={menu === 'text'}
          onClick={toggle('text')}
        >
          <Icon name="text" />
          Tekst
        </button>
        {menu === 'text' && (
          <div className="menu" role="menu">
            {(Object.keys(ROLE_NAMES) as TextRole[]).map((role) => (
              <button
                key={role}
                type="button"
                role="menuitem"
                onClick={() => add(() => newTextElement(scene, theme, role), true)}
              >
                {ROLE_NAMES[role]}
              </button>
            ))}
          </div>
        )}
      </div>
      <button type="button" className="with-icon" onClick={() => void insertImage()}>
        <Icon name="image" />
        Bilde
      </button>
      <div className="menu-anchor">
        <button
          type="button"
          className="with-icon"
          aria-expanded={menu === 'shape'}
          onClick={toggle('shape')}
        >
          <Icon name="shape" />
          Form
        </button>
        {menu === 'shape' && (
          <div className="menu" role="menu">
            {(Object.keys(GEOMETRY_NAMES) as ShapeElement['geometry'][])
              // A curve is drawn by a diagram, not put in by hand.
              .filter((g) => g !== 'curve')
              .map((g) => (
                <button
                  key={g}
                  type="button"
                  role="menuitem"
                  onClick={() => add(() => newShapeElement(scene, theme, g), false)}
                >
                  {GEOMETRY_NAMES[g]}
                </button>
              ))}
          </div>
        )}
      </div>
      <div className="menu-anchor">
        <button
          ref={figureButton}
          type="button"
          className="with-icon"
          aria-expanded={menu === 'figure'}
          aria-haspopup="menu"
          onClick={toggle('figure')}
          title="En figur som tegner seg selv fra et skjema du fyller ut"
        >
          <Icon name="figure" />
          Figur
        </button>
        {menu === 'figure' && (
          <FigureGallery
            anchor={figureButton.current}
            onChoose={addFigure}
            onClose={() => setMenu(null)}
          />
        )}
      </div>
      <button
        type="button"
        className="with-icon"
        onClick={() => add(() => newTableElement(scene, theme), false)}
      >
        <Icon name="table" />
        Tabell
      </button>
      <div className="menu-anchor">
        <button
          type="button"
          className="with-icon"
          aria-expanded={menu === 'video'}
          onClick={toggle('video')}
        >
          <Icon name="film" />
          Video
        </button>
        {menu === 'video' && (
          <div className="menu" role="menu">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenu(null);
                void insertVideoFile();
              }}
            >
              Fra fil
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenu(null);
                insertVideoLink();
              }}
            >
              Lenke
            </button>
          </div>
        )}
      </div>
      <button
        type="button"
        className="with-icon"
        onClick={addQuiz}
        title="Et spørsmål studentene svarer på i HTML-fila: flervalg, eller sant eller usant"
      >
        <Icon name="quiz" />
        Quiz
      </button>
      <button
        type="button"
        onClick={() => {
          // The simple way in: a button in the scene, and straight into the builder.
          const element = newDeepDiveElement(scene, theme);
          add(() => element, false);
          useStore.getState().openBuilder(element.id);
        }}
        title="Knapp som åpner en boks med mer stoff. Du kan også høyreklikke på et element i lysarket."
      >
        + Lær mer
      </button>
      <span className="gap" />
      <button
        type="button"
        aria-pressed={showGrid}
        onClick={() => useStore.getState().toggleGrid()}
        className="with-icon"
        title="Vis rutenett (Ctrl+G)"
      >
        <Icon name="grid" />
        Rutenett
      </button>
    </div>
  );
}

/** Under the slide: its manuscript, or its sound. */
function BottomPanel() {
  const scene = useStore(currentScene);
  const tab = useStore((s) => s.bottomTab);
  const setTab = useStore((s) => s.setBottomTab);
  if (!scene) return null;
  return (
    <section className="bottom-panel">
      <div className="bottom-tabs" role="tablist" aria-label="Manus, lyd og tidslinje">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'script'}
          onClick={() => setTab('script')}
        >
          Manus
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'sound'}
          onClick={() => setTab('sound')}
        >
          Lyd ({formatTime(sceneDuration(scene))})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'timeline'}
          onClick={() => setTab('timeline')}
        >
          Tidslinje
        </button>
      </div>
      {tab === 'script' ? <ScriptPanel /> : tab === 'sound' ? <AudioPanel /> : <Timeline />}
    </section>
  );
}

function ScriptPanel() {
  const scene = useStore(currentScene);
  const updateScene = useStore((s) => s.updateScene);
  if (!scene) return null;
  return (
    <section className="script-panel">
      <label>
        <span className="field-label">
          Manus for lysarket (det du leser når du spiller inn; vises ikke i HTML-visningen)
        </span>
        <textarea
          rows={4}
          value={scene.script}
          onChange={(e) =>
            updateScene((s) => {
              s.script = e.target.value;
            }, 'script')
          }
        />
      </label>
    </section>
  );
}

function NoticeBar() {
  const notice = useStore((s) => s.notice);
  const setNotice = useStore((s) => s.setNotice);
  if (!notice) return null;
  return (
    <div
      className={`notice notice-${notice.kind}`}
      role={notice.kind === 'error' ? 'alert' : 'status'}
    >
      <span>{notice.text}</span>
      {notice.path && (
        <button type="button" onClick={() => showInFolder(notice.path!)}>
          Vis i mappe
        </button>
      )}
      <button type="button" onClick={() => setNotice(null)}>
        Lukk
      </button>
    </div>
  );
}

export function App() {
  const project = useStore((s) => s.project);
  const dirty = useStore(isDirty);
  const title = project?.meta.title ?? '';
  const saving = useStore((s) => s.savingRecording);
  const report = useStore((s) => s.report);
  const builder = useStore((s) => s.builder);
  const mediaRequest = useStore((s) => s.mediaRequest);
  const recorder = useStore((s) => s.recorder);
  const videoDialog = useStore((s) => s.videoDialog);
  const pdfProgress = useStore((s) => s.pdfProgress);
  const lookRequest = useStore((s) => s.lookRequest);
  /** The current slide is another slide shown once more: nothing on it is edited here. */
  const repeat = useStore((s) => currentScene(s)?.repeat !== undefined);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // The program is neutral. It has USN's colours while a lecture in USN's style is open.
  const usn = project !== null && getTheme(project).brand;
  useLayoutEffect(() => {
    document.documentElement.dataset.look = usn ? 'usn' : 'neutral';
  }, [usn]);

  useEffect(() => {
    void refreshLogo();
    void refreshStartTheme();
    void window.lysark.initialFile().then((file) => {
      if (file && !useStore.getState().project) void openFile(file);
    });
  }, []);

  // The main process keeps the program open while a recording is being saved.
  useEffect(() => {
    window.lysark.setDocumentState({ dirty, title, saving });
  }, [dirty, title, saving]);

  // Commands from the application menu.
  useEffect(() => {
    const run = async (command: MenuCommand): Promise<void> => {
      const state = useStore.getState();
      const active = document.activeElement;
      // While a PDF is being imported, the menu waits. Closing the window still works.
      if (state.pdfProgress && command !== 'save-then-close') return;
      switch (command) {
        case 'new':
          return newProject();
        case 'open':
          return openProject();
        case 'import':
          return importPptx();
        case 'save':
          state.setEditing(null);
          await save();
          return;
        case 'save-then-close':
          state.setEditing(null);
          if (await save()) window.lysark.closeWindow();
          return;
        case 'preview':
          state.setEditing(null);
          return preview();
        case 'save-as':
          state.setEditing(null);
          await saveAs();
          return;
        case 'export-video':
          if (state.project && !state.recorder) state.setVideoDialog(true);
          return;
        case 'record':
          if (state.savingRecording) {
            state.openRecorder({});
            return;
          }
          if (state.project && currentScene(state) && !state.builder && !state.videoProgress) {
            state.setBottomTab('sound');
            // A slide that is shown once more is read in from the slide itself.
            if (!currentScene(state)!.repeat) state.openRecorder({});
          }
          return;
        case 'settings':
          setSettingsOpen(true);
          return;
        case 'undo':
        case 'redo':
          // In a text field, the field's own undo applies.
          if (isTextInput(active) && !isChoice(active)) document.execCommand(command);
          else if (command === 'undo') state.undo();
          else state.redo();
          return;
        case 'delete':
          if (!isTextInput(active) && state.selection.length && !state.builder) {
            state.updateScene((s) => deleteElements(s, state.selection));
          }
          return;
        case 'duplicate': {
          const scene = currentScene(state);
          if (!scene || isTextInput(active) || state.selection.length === 0 || state.builder) {
            return;
          }
          const copies = cloneElements(
            scene.elements.filter((e) => state.selection.includes(e.id)),
            24,
          );
          state.updateScene((s) => {
            addCopies(s, copies);
          });
          state.select(copies.map((c) => c.id));
          return;
        }
        case 'toggle-grid':
          state.toggleGrid();
          return;
        case 'pack':
          state.setEditing(null);
          return packProject();
        case 'unpack':
          return unpackProject();
        case 'open-html':
          return openHtmlFile();
        case 'import-pdf':
          return importPdf();
        case 'show-folder':
          return showWorkFolder();
        case 'tidy':
          state.setEditing(null);
          return tidyProjectFolder();
        case 'close-while-saving':
          state.setNotice({
            kind: 'info',
            text: 'Opptaket lagres ennå. Lysark avslutter ikke før det er ferdig; prøv igjen om litt.',
          });
          return;
      }
    };
    return window.lysark.onCommand((command) => void run(command));
  }, []);

  return (
    <>
      {project ? (
        // While the builder is open, nothing behind it can be reached by keyboard or screen reader.
        <div className="app" inert={!!builder || !!recorder}>
          <TopBar onSettings={() => setSettingsOpen(true)} />
          <div className="workspace">
            <SceneList />
            <div className="centre">
              {repeat ? (
                <RepeatStage />
              ) : (
                <>
                  <InsertBar />
                  <Stage />
                </>
              )}
              <BottomPanel />
            </div>
            {repeat ? <RepeatInspector /> : <Inspector onLogo={() => setSettingsOpen(true)} />}
          </div>
        </div>
      ) : (
        <Welcome onSettings={() => setSettingsOpen(true)} />
      )}
      <NoticeBar />
      {report && (
        <ImportReportDialog
          closingSlides={report.closingSlides}
          report={report.report}
          sourceName={report.sourceName}
          onClose={() => useStore.getState().setReport(null)}
        />
      )}
      {project && builder && <MoreBuilder elementId={builder} />}
      {project && mediaRequest && <MediaDialog request={mediaRequest} />}
      {project && recorder && <Recorder keepBefore={recorder.keepBefore} />}
      {project && videoDialog && <VideoDialog />}
      {settingsOpen && <SettingsDialog onClose={() => setSettingsOpen(false)} />}
      {lookRequest && <LookDialog request={lookRequest} />}
      {pdfProgress && <PdfImportDialog />}
    </>
  );
}
