// Program state: the open project, what is selected, and undo history.
import { produce } from 'immer';
import { followChapters } from '../../shared/layout/chapters';
import { followFigures } from '../../shared/layout/groups';
import { followTemplates } from '../../shared/layout/templates';
import { followMarks } from '../../shared/layout/marks';
import { foldsAfter, sectionOf } from '../../shared/layout/order';
import { followRepeats } from '../../shared/layout/repeats';
import { create } from 'zustand';
import type { ImportReport, LogoStatus, VideoProgress } from '../../shared/api';
import {
  DEFAULT_STYLE,
  type Element,
  type Project,
  type ProjectTheme,
  type Scene,
} from '../../shared/format/schema';
import { stageOf, type Orientation, type Stage } from '../../shared/format/constants';
import { applyFits, fitsFor } from './figureFit';

export interface Notice {
  kind: 'info' | 'error';
  text: string;
  /** Path offered as "Vis i mappe". */
  path?: string;
}

/** Which rich text is being edited in place on the stage. */
export interface Editing {
  elementId: string;
  /** For tables: "row:cell". */
  cell?: string;
  /**
   * Where the cursor is put: this far into the text, with a line break
   * between paragraphs. At the start when absent.
   */
  caret?: number;
}

/**
 * A field in the form of an element that is to get the cursor: the side
 * panel opens the form, and the form takes the field. For a quiz: "question",
 * "explanation", or the id of an answer.
 */
export interface AskedField {
  elementId: string;
  field: string;
}

/** The media dialog is open, and something waits for what the owner picks. */
export interface MediaRequest {
  kind: 'image' | 'video';
  /** Called with the chosen asset's id, or undefined when the dialog is closed. */
  resolve: (assetId: string | undefined) => void;
}

/** How far the import of a PDF has come. */
export interface PdfProgress {
  name: string;
  page: number;
  pages: number;
  /** A PDF of a PowerPoint file is being made, before anything can be read. */
  preparing?: boolean;
}

/** How the slides of an imported file are to look. */
export type ImportLook = 'keep' | 'theme';

/** What the owner chose for the slides of a new project. */
export interface LookChoice {
  look: ImportLook;
  theme: ProjectTheme;
  orientation: Orientation;
}

/**
 * A file has been picked for import, and the owner is asked how its slides
 * are to look, which style and which shape they are to have; or a new, empty
 * project is being made, and only the style and the shape are asked.
 */
export interface LookRequest {
  kind: 'pptx' | 'pdf' | 'new';
  name: string;
  /** The shape the pages of the file have, recommended and chosen until the owner says otherwise. */
  recommended?: Orientation;
  /** Called with the choice, or undefined when the owner breaks off. */
  resolve: (choice: LookChoice | undefined) => void;
}

/** What the lecturer is told when something must wait for a recording to be saved. */
export const WAIT_FOR_SAVING = 'Opptaket lagres. Vent til det er ferdig.';

interface State {
  /** The work folder of the lecture that is open. */
  dir: string | null;
  /** The HTML file the lecture is saved in; null for a project folder that has none yet. */
  html: string | null;
  project: Project | null;
  /** The project as it was last saved; used to know if there are changes. */
  saved: Project | null;
  sceneId: string | null;
  /**
   * The chapters whose slides are out of sight in the list, by the slide
   * each begins on. Only how the list is shown: never in the project, and
   * not something "Angre" brings back.
   */
  folded: ReadonlyArray<string>;
  selection: string[];
  editing: Editing | null;
  past: Project[];
  future: Project[];
  coalesce: { key: string; time: number } | null;
  showGrid: boolean;
  /** Step preview in the editor: how many steps are shown; null = everything. */
  previewSteps: number | null;
  /** The steps of the slide are open in the side panel. */
  stepsOpen: boolean;
  askedField: AskedField | null;
  /** The step that zooms whose frame is shown on the slide, to be dragged into place. */
  zoomStep: string | null;
  /**
   * Where in the slide's sound the sound panel or the timeline stands, and
   * whether it is playing: the camera circle on the stage shows that moment.
   */
  soundAt: { t: number; playing: boolean } | null;
  clipboard: Element[];
  logo: LogoStatus;
  /** The style new lectures and imports begin with, as the program keeps it. */
  startTheme: ProjectTheme;
  report: { report: ImportReport; sourceName: string; closingSlides?: number[] } | null;
  notice: Notice | null;
  /** Id of the element whose "Lær mer" content is open in the builder. */
  builder: string | null;
  mediaRequest: MediaRequest | null;
  /** Which panel is open under the slide: the manuscript or the sound. */
  bottomTab: 'script' | 'sound' | 'timeline';
  /**
   * The recording window is open, starting on the current slide. With
   * `keepBefore`, the slide's sound before that time is kept and the rest
   * is recorded anew.
   */
  recorder: { keepBefore?: number } | null;
  /**
   * A recording is being saved after the recording window was closed: its
   * film is finished and its sound stored while the lecturer goes on
   * working. Until it is done, it is put on the project; a new recording,
   * an export, another project and closing the program wait for it.
   */
  savingRecording: boolean;
  /** The lecture is being saved: its sound is put together and its HTML file written. */
  savingFile: boolean;
  /** The dialog for exporting video is open. */
  videoDialog: boolean;
  /** How far a running video export has come. */
  videoProgress: VideoProgress | null;
  /** A PDF is being imported: how far it has come. `pages` is 0 until the file is read. */
  pdfProgress: PdfProgress | null;
  lookRequest: LookRequest | null;

  load(dir: string, project: Project, html?: string): void;
  close(): void;
  /**
   * Changes the project. Changes with the same `coalesce` key made shortly
   * after each other become one undo step (typing, dragging). With `held`,
   * however long after: a drag is one step even when the pointer rests in it.
   */
  update(recipe: (draft: Project) => void, coalesce?: string, held?: boolean): void;
  /**
   * Fits the text of the boxes of the lists, processes and layers anew,
   * without an undo step of its own: for when the typeface could not be
   * measured at the change that asked for it.
   */
  refit(): void;
  updateScene(
    recipe: (scene: Scene, draft: Project) => void,
    coalesce?: string,
    held?: boolean,
  ): void;
  undo(): void;
  redo(): void;
  markSaved(): void;
  /** Goes to a slide. A folded chapter it is in is opened. */
  setScene(id: string): void;
  setFolded(chapters: ReadonlyArray<string>): void;
  /** Opens the chapter a slide is in, if it is folded. */
  unfoldAround(id: string): void;
  select(ids: string[]): void;
  setEditing(editing: Editing | null): void;
  toggleGrid(): void;
  setPreviewSteps(steps: number | null): void;
  setStepsOpen(open: boolean): void;
  askForField(field: AskedField | null): void;
  setZoomStep(id: string | null): void;
  setSoundAt(at: { t: number; playing: boolean } | null): void;
  setClipboard(elements: Element[]): void;
  setLogo(logo: LogoStatus): void;
  setStartTheme(theme: ProjectTheme): void;
  setReport(report: State['report']): void;
  setNotice(notice: Notice | null): void;
  openBuilder(elementId: string | null): void;
  setMediaRequest(request: MediaRequest | null): void;
  setBottomTab(tab: 'script' | 'sound' | 'timeline'): void;
  /** Opens or closes the recording window. Not opened while a recording is being saved. */
  openRecorder(recorder: State['recorder']): void;
  setSavingRecording(saving: boolean): void;
  setSavingFile(saving: boolean): void;
  setVideoDialog(open: boolean): void;
  setVideoProgress(progress: VideoProgress | null): void;
  setPdfProgress(progress: PdfProgress | null): void;
  setLookRequest(request: LookRequest | null): void;
  /**
   * Takes the assets whose files are gone from the project folder (moved to
   * the waste bin by «Rydd i arbeidsmappa») out of the project, and out of
   * every state "Angre" and "Gjør om" can bring back. Nothing used them.
   */
  forgetMedia(files: readonly string[]): void;
}

const HISTORY_LIMIT = 100;
const COALESCE_WINDOW = 1200;

/** The project after a change, with everything that follows from it. */
function settle(project: Project, recipe: (draft: Project) => void): Project {
  // A slide that is shown once more shows what its slide shows, whatever was changed.
  return followRepeats(
    produce(project, (draft) => {
      recipe(draft);
      for (const scene of draft.scenes) {
        // Marks and legends go where their pictures go,
        followMarks(scene);
        // a figure with a form is what its form says,
        followTemplates(scene);
        // and a fastened line goes where what it is fastened to goes.
        followFigures(scene);
      }
      // A box that follows the chapter shows its number and its name.
      followChapters(draft.scenes);
    }),
  );
}

/**
 * The project with the text of the boxes of its lists, processes and layers
 * fitted to them, which is measured here, where the slide is edited, and
 * kept on each figure (./figureFit.ts). Part of the change that asked for it.
 */
function fitted(project: Project, later: () => void): Project {
  const fits = fitsFor(project, later);
  return fits.length === 0 ? project : settle(project, (draft) => applyFits(draft, fits));
}

export const useStore = create<State>((set, get) => ({
  dir: null,
  html: null,
  project: null,
  saved: null,
  sceneId: null,
  folded: [],
  selection: [],
  editing: null,
  past: [],
  future: [],
  coalesce: null,
  showGrid: false,
  previewSteps: null,
  stepsOpen: false,
  askedField: null,
  zoomStep: null,
  soundAt: null,
  clipboard: [],
  logo: { nb: { light: false, dark: false }, en: { light: false, dark: false }, version: 0 },
  startTheme: { style: DEFAULT_STYLE },
  report: null,
  notice: null,
  builder: null,
  mediaRequest: null,
  bottomTab: 'script',
  recorder: null,
  savingRecording: false,
  savingFile: false,
  videoDialog: false,
  videoProgress: null,
  pdfProgress: null,
  lookRequest: null,

  load(dir, opened, html) {
    // A lecture from before format 26, or written elsewhere, has lists whose
    // text was never fitted: they are fitted now, and that is no change of the lecturer's.
    const project = fitted(opened, () => get().refit());
    set({
      builder: null,
      recorder: null,
      videoDialog: false,
      dir,
      html: html ?? null,
      project,
      saved: project,
      sceneId: project.scenes[0]?.id ?? null,
      folded: [],
      selection: [],
      editing: null,
      past: [],
      future: [],
      coalesce: null,
      previewSteps: null,
    });
  },

  close() {
    set({
      builder: null,
      recorder: null,
      videoDialog: false,
      dir: null,
      html: null,
      project: null,
      saved: null,
      sceneId: null,
      folded: [],
      selection: [],
      editing: null,
      past: [],
      future: [],
    });
  },

  update(recipe, coalesce, held) {
    const { project, past, coalesce: last, folded, sceneId } = get();
    if (!project) return;
    const changed = settle(project, recipe);
    if (changed === project) return;
    const next = fitted(changed, () => get().refit());
    const now = Date.now();
    const merge =
      !!coalesce &&
      !!last &&
      last.key === coalesce &&
      (held === true || now - last.time < COALESCE_WINDOW);
    set({
      project: next,
      folded: foldsAfter(project.scenes, next.scenes, folded, sceneId),
      past: merge ? past : [...past, project].slice(-HISTORY_LIMIT),
      future: [],
      coalesce: coalesce ? { key: coalesce, time: now } : null,
    });
  },

  updateScene(recipe, coalesce, held) {
    const { sceneId } = get();
    get().update(
      (draft) => {
        const scene = draft.scenes.find((s) => s.id === sceneId);
        if (scene) recipe(scene, draft);
      },
      coalesce,
      held,
    );
  },

  refit() {
    const { project, saved } = get();
    if (!project) return;
    const next = fitted(project, () => get().refit());
    // Fitting is no change of the lecturer's: what was saved still is.
    if (next !== project) set({ project: next, ...(saved === project ? { saved: next } : {}) });
  },

  undo() {
    const { project, past, future, folded, sceneId } = get();
    const previous = past[past.length - 1];
    if (!project || !previous) return;
    set({
      project: previous,
      folded: foldsAfter(project.scenes, previous.scenes, folded, sceneId),
      past: past.slice(0, -1),
      future: [project, ...future],
      coalesce: null,
    });
    get().select(get().selection);
    fixScene(get, set);
  },

  redo() {
    const { project, past, future, folded, sceneId } = get();
    const next = future[0];
    if (!project || !next) return;
    set({
      project: next,
      folded: foldsAfter(project.scenes, next.scenes, folded, sceneId),
      past: [...past, project],
      future: future.slice(1),
      coalesce: null,
    });
    get().select(get().selection);
    fixScene(get, set);
  },

  markSaved() {
    set({ saved: get().project });
  },

  setScene(id) {
    if (get().sceneId === id) return;
    set({
      sceneId: id,
      selection: [],
      editing: null,
      previewSteps: null,
      coalesce: null,
      builder: null,
    });
    get().unfoldAround(id);
  },

  setFolded(chapters) {
    set({ folded: chapters });
  },

  unfoldAround(id) {
    const { project, folded } = get();
    if (!project || folded.length === 0) return;
    const chapter = sectionOf(project.scenes, id)?.chapter;
    if (chapter && folded.includes(chapter)) {
      set({ folded: folded.filter((one) => one !== chapter) });
    }
  },

  select(ids) {
    const scene = currentScene(get());
    const valid = scene ? ids.filter((id) => scene.elements.some((e) => e.id === id)) : [];
    set({ selection: valid });
  },

  setEditing(editing) {
    set({ editing, coalesce: null });
  },

  toggleGrid() {
    set({ showGrid: !get().showGrid });
  },

  setPreviewSteps(steps) {
    set({ previewSteps: steps });
  },

  setStepsOpen(open) {
    set({ stepsOpen: open });
  },

  askForField(field) {
    set({ askedField: field });
  },

  setZoomStep(id) {
    set({ zoomStep: id });
  },

  setSoundAt(at) {
    const before = get().soundAt;
    if (before === at) return;
    if (before && at && before.t === at.t && before.playing === at.playing) return;
    set({ soundAt: at });
  },

  setClipboard(elements) {
    set({ clipboard: elements });
  },

  setLogo(logo) {
    set({ logo });
  },

  setStartTheme(theme) {
    set({ startTheme: theme });
  },

  setReport(report) {
    set({ report });
  },

  setNotice(notice) {
    set({ notice });
  },

  openBuilder(elementId) {
    set({ builder: elementId, editing: null, coalesce: null });
  },

  setMediaRequest(request) {
    set({ mediaRequest: request });
  },

  setBottomTab(tab) {
    set({ bottomTab: tab });
  },

  openRecorder(recorder) {
    if (recorder && get().savingRecording) {
      set({ notice: { kind: 'info', text: WAIT_FOR_SAVING } });
      return;
    }
    set({ recorder, editing: null, coalesce: null, previewSteps: null });
  },

  setSavingRecording(saving) {
    set({ savingRecording: saving });
  },

  setSavingFile(saving) {
    set({ savingFile: saving });
  },

  setVideoDialog(open) {
    if (open && get().savingRecording) {
      set({ notice: { kind: 'info', text: WAIT_FOR_SAVING } });
      return;
    }
    set({ videoDialog: open, editing: null });
  },

  setVideoProgress(progress) {
    set({ videoProgress: progress });
  },

  setPdfProgress(progress) {
    set({ pdfProgress: progress });
  },

  setLookRequest(request) {
    set({ lookRequest: request });
  },

  forgetMedia(files) {
    const gone = new Set(files);
    const without = (project: Project): Project => {
      const ids = Object.keys(project.assets).filter((id) => gone.has(project.assets[id]!.file));
      if (ids.length === 0) return project;
      return produce(project, (draft) => {
        for (const id of ids) delete draft.assets[id];
      });
    };
    const { project, past, future } = get();
    if (!project) return;
    set({ project: without(project), past: past.map(without), future: future.map(without) });
  },
}));

/** After undo/redo the current scene may no longer exist. */
function fixScene(get: () => State, set: (partial: Partial<State>) => void): void {
  const { project, sceneId } = get();
  if (project && !project.scenes.some((s) => s.id === sceneId)) {
    const first = project.scenes[0]?.id ?? null;
    set({ sceneId: first, selection: [], editing: null });
    if (first) get().unfoldAround(first);
  }
}

export function currentScene(state: Pick<State, 'project' | 'sceneId'>): Scene | undefined {
  return state.project?.scenes.find((s) => s.id === state.sceneId);
}

export function isDirty(state: Pick<State, 'project' | 'saved'>): boolean {
  return state.project !== state.saved;
}

/** The stage of the open project: what size its slides are, in stage pixels. */
export function useStage(): Stage {
  return useStore((s) => stageOf(s.project ?? {}));
}
