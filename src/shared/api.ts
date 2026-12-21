// The narrow, named set of calls the user interface can make to the main
// process. The interface itself has no access to files or to Node.
import type { PptxSlide } from '../importer/pptxSlides';
import type { Asset, Credit, Orientation, Project, ProjectTheme } from './format/schema';
import type { ImportReport } from '../importer/pptx';
import type { TemplateScene } from './layout/slideTemplates';

export type { ImportReport };

export interface OpenedProject {
  /** Absolute path of the work folder: the project, with its recordings and media. */
  dir: string;
  project: Project;
  /** The HTML file it is saved in. Absent for a project folder that has none yet. */
  html?: string;
}

/** Something that was opened lately: an HTML file, or a project folder from before. */
export interface RecentFile {
  path: string;
  kind: 'html' | 'folder';
}

/** What became of «Lagre». */
export interface SavedProject {
  /** The HTML file that was written; absent for a project folder that has none. */
  html?: ExportSummary;
  /**
   * The HTML file had been changed somewhere else, and the lecturer would
   * not write over it: he chose another file, or to wait.
   */
  instead?: 'save-as' | 'nothing';
}

/** The lecture has been saved as another HTML file, and goes on there. */
export interface SavedAs {
  dir: string;
  html: ExportSummary;
}

export interface ImportedProject extends OpenedProject {
  report: ImportReport;
  sourceName: string;
  /** Slides (numbered from 1) that were set to play USN's closing animation by themselves. */
  closingSlides?: number[];
}

/** An HTML file made by Lysark, opened for editing. */
export interface OpenedHtml extends OpenedProject {
  html: string;
  /** What could not be taken along, in Norwegian bokmål. */
  notes: string[];
}

/** A PDF of a PowerPoint file the owner has picked, and where it came from. */
export interface PptxPdf extends PickedPdf {
  by: 'powerpoint' | 'beside' | 'libreoffice';
  /** The name of the PDF that lay next to the PowerPoint file, when that was used. */
  file?: string;
}

/** A PDF the owner has picked for import. Its pages are read and drawn in the interface. */
export interface PickedPdf {
  name: string;
  data: Uint8Array;
}

export interface AddedMedia {
  id: string;
  asset: Asset;
}

/** A picture found in Wikimedia Commons. */
export interface CommonsPicture {
  /** The file's name on Commons. */
  title: string;
  /** Address of a picture the interface can show (handed out by the main process). */
  thumbUrl: string;
  /** Size of the original, in pixels. */
  width: number;
  height: number;
  credit: Credit;
}

export interface CommonsResult {
  hits: CommonsPicture[];
  /** Offset of the next page, when there is one. */
  next?: number;
}

/** A picture found in Openverse. */
export interface OpenversePicture {
  /** Openverse's own name for the picture. */
  id: string;
  /** Address of a picture the interface can show (handed out by the main process). */
  thumbUrl: string;
  credit: Credit;
}

export interface OpenverseResult {
  hits: OpenversePicture[];
  /** Number of the next page, when there is one. */
  next?: number;
}

/** A picture as bytes, with its type. */
export interface PictureBytes {
  data: Uint8Array;
  mime: string;
}

export interface ExportSummary {
  path: string;
  bytes: number;
  /** Folder with large videos placed next to the HTML file, if any. */
  sidecarDir?: string;
  sidecarFiles: number;
  logoMissing: boolean;
  /** The file carries the owner's voice, and can play itself ("Spill av"). */
  hasSound: boolean;
}

/** A sound file that has been added to the project. */
export interface AddedSound extends AddedMedia {
  /** Its length. */
  seconds: number;
}

/** What to export as video: which slides, and as what kind of file. */
export interface VideoRequest {
  /** MP4 with sound and captions, or a GIF (short clips, no sound). */
  format: 'mp4' | 'gif';
  /** The first and the last slide to take, counted from 0. */
  from: number;
  to: number;
  /** Width of a GIF in pixels; the height follows (16:9). */
  gifWidth: number;
}

export interface VideoProgress {
  phase: 'sound' | 'frames' | 'finishing' | 'gif';
  /** Pictures handed to FFmpeg so far, and how many there will be. */
  frame: number;
  frames: number;
}

export interface VideoSummary {
  format: 'mp4' | 'gif';
  path: string;
  bytes: number;
  seconds: number;
  /** The captions file (WebVTT) written next to the video, when any slide has a manuscript. */
  captions?: string;
}

export type LogoVariant = 'light' | 'dark';
export type LogoLanguage = 'nb' | 'en';

/** Which of USN's logo files have been found in the owner's logo package. */
export interface LogoStatus {
  nb: Record<LogoVariant, boolean>;
  en: Record<LogoVariant, boolean>;
  /** Changes whenever a logo file changes, to defeat caching. */
  version: number;
  /** USN's closing animation is in place; `seconds` is its length. */
  closing?: { seconds: number };
}

/** True when a logo can be shown for the language (English falls back to Norwegian). */
export function hasLogo(status: LogoStatus, language: LogoLanguage, variant: LogoVariant): boolean {
  return status[language][variant] || status.nb[variant];
}

/** What «Rydd i arbeidsmappa» found and did. */
export interface TidyResult {
  /** Files that nothing uses, and how large they are together. */
  found: number;
  bytes: number;
  /** The owner said yes: these files (`media/…`) are in the waste bin now. */
  trashed: string[];
  /** Files that could not be moved to the waste bin. */
  failed: number;
}

/**
 * One of the lecturer's own templates, as the settings folder keeps it. Its
 * assets' files lie in the folder of the templates (`templateMediaUrl`).
 */
export interface SlideTemplate {
  /** The name of its file. */
  id: string;
  name: string;
  /** It is shown in lectures of this shape only. */
  orientation: Orientation;
  scene: TemplateScene;
  assets: Record<string, Asset>;
}

/** A slide to keep as a template; its assets are those of the lecture it stands in. */
export interface TemplateRequest {
  name: string;
  orientation: Orientation;
  scene: TemplateScene;
  assets: Record<string, Asset>;
}

/** Commands sent from the application menu to the interface. */
export type MenuCommand =
  | 'new'
  | 'open'
  | 'import'
  | 'save'
  | 'save-then-close'
  | 'preview'
  | 'save-as'
  | 'export-video'
  | 'record'
  | 'settings'
  | 'undo'
  | 'redo'
  | 'delete'
  | 'duplicate'
  | 'toggle-grid'
  | 'pack'
  | 'unpack'
  | 'open-html'
  | 'import-pdf'
  | 'tidy'
  | 'show-folder'
  /** The program was asked to close while a recording is being saved: it stays open. */
  | 'close-while-saving';

export interface LysarkApi {
  /**
   * Lets the owner say what the HTML file of a new, empty lecture is to be
   * called and where it is to lie. It is made by `newProject` once the look
   * of its slides is chosen. Null when the owner breaks off.
   */
  pickNewFolder(): Promise<{ name: string } | null>;
  /** Makes the new, empty lecture just named, with slides of the shape and the style. */
  newProject(orientation: Orientation, theme: ProjectTheme): Promise<OpenedProject | null>;
  /** Opens a project folder (lectures from before version 0.7.0). */
  openProject(dir?: string): Promise<OpenedProject | null>;
  /**
   * Lets the owner pick a PowerPoint file for import. What happens to it is
   * chosen afterwards: `importPptx` makes it over into the theme;
   * `pptxAsPdf` and `pptxSlides` let it keep its look.
   */
  pickPptx(): Promise<{ name: string; shape: Orientation } | null>;
  /** Makes the picked PowerPoint file into a new lecture, made over into the style, on slides of the shape. */
  importPptx(orientation: Orientation, theme: ProjectTheme): Promise<ImportedProject | null>;
  /**
   * A PDF of the picked PowerPoint file, to be imported like any PDF: made
   * by PowerPoint, found next to the file, or made by LibreOffice. Null when
   * there is none to be had.
   */
  pptxAsPdf(): Promise<PptxPdf | null>;
  /** The names, notes and chapters of the slides of the picked PowerPoint file. */
  pptxSlides(): Promise<PptxSlide[]>;
  /**
   * Saves the project in its work folder and writes its HTML file, if it
   * has one. When the file has been changed somewhere else since, the owner
   * is asked first.
   */
  saveProject(dir: string, project: Project): Promise<SavedProject>;
  /**
   * Asks for a name and a place, writes the lecture as a new HTML file, and
   * goes on in that one. A project folder without an HTML file gets one.
   * Null when the owner breaks off.
   */
  saveAs(dir: string, project: Project): Promise<SavedAs | null>;
  addMedia(dir: string, kind: 'image' | 'video'): Promise<AddedMedia | null>;
  /** Sends the owner's search words to Wikimedia Commons. Contacts the network. */
  searchCommons(query: string, offset: number): Promise<CommonsResult>;
  /** A larger picture of one search hit. Contacts the network. */
  commonsPreview(title: string): Promise<CommonsPicture>;
  /** Downloads the chosen picture into the project, with its credit. Contacts the network. */
  addCommonsPicture(dir: string, title: string): Promise<AddedMedia>;
  /** Sends the owner's search words to Openverse. `page` counts from 1. Contacts the network. */
  searchOpenverse(query: string, page: number): Promise<OpenverseResult>;
  /**
   * Fetches the chosen picture from Openverse and hands it over, so the
   * interface can see how large it is. Contacts the network.
   */
  fetchOpenversePicture(id: string): Promise<PictureBytes>;
  /**
   * Puts the picture that was just fetched into the project, with its
   * credit. `scaled` is the same picture made smaller, when it was too wide.
   */
  addOpenversePicture(dir: string, id: string, scaled?: PictureBytes): Promise<AddedMedia>;
  /** Fetches YouTube's still picture of a video into the project. Contacts the network. */
  addYouTubeStill(dir: string, url: string): Promise<AddedMedia>;
  /**
   * Exports the lecture as an MP4 video with captions next to it. Resolves
   * with null when the owner cancels. Progress arrives through onVideoProgress.
   */
  exportVideo(dir: string, project: Project, request: VideoRequest): Promise<VideoSummary | null>;
  cancelVideo(): void;
  onVideoProgress(listener: (progress: VideoProgress) => void): () => void;
  /** True when FFmpeg, which video and sound export need, is in place. */
  hasFfmpeg(): Promise<boolean>;
  /** Stores a recording (a WAV file: mono, 48 kHz, 16 bit) in the project folder. */
  addRecording(dir: string, wav: Uint8Array, name: string): Promise<AddedSound>;
  /**
   * The film the camera takes while the lecture is read in. It is handed
   * over a piece at a time (as the interface makes it), and stored in the
   * project folder, in the project's own form, when it ends. `endCameraFilm`
   * resolves with null when the film has no pictures.
   */
  beginCameraFilm(dir: string): Promise<string>;
  appendCameraFilm(film: string, piece: Uint8Array): Promise<void>;
  endCameraFilm(film: string, name: string): Promise<AddedMedia | null>;
  dropCameraFilm(film: string): Promise<void>;
  /** Lets the owner pick a sound file; it is converted and stored in the project folder. */
  importSound(dir: string): Promise<AddedSound | null>;
  /** Packs the saved project folder into one zip file. */
  packProject(dir: string): Promise<{ path: string; bytes: number } | null>;
  /** Unpacks a packed project into a new folder and opens it. */
  unpackProject(): Promise<OpenedProject | null>;
  /**
   * «Rydd i arbeidsmappa»: counts the files in the project's media folder
   * that are not in `keep`, asks the owner, and on a yes moves them to the
   * system's waste bin. Never deletes anything outright.
   */
  tidyMedia(dir: string, keep: string[]): Promise<TidyResult>;
  /** Opens an HTML file made by Lysark for editing; asks which when no path is given. */
  openHtmlFile(path?: string): Promise<OpenedHtml | null>;
  /** Lets the owner pick a PDF and hands over its bytes. */
  pickPdf(): Promise<PickedPdf | null>;
  /**
   * Asks where the HTML file made from the picked PDF is to lie, and makes
   * its work folder. False when the owner cancels.
   */
  beginPdfImport(): Promise<boolean>;
  /**
   * Stores a picture (WebP) from one page in the folder of the import that is
   * under way: a picture that stands on the page, what lies behind its text
   * and pictures, or the whole page.
   */
  addPdfPage(page: number, data: Uint8Array): Promise<AddedMedia>;
  /** Writes the project of the import that is under way, and opens it. */
  finishPdfImport(project: Project): Promise<OpenedProject>;
  /** Drops the import that is under way and takes away what it has written. */
  cancelPdfImport(): Promise<void>;
  preview(dir: string, project: Project, sceneIndex: number): Promise<void>;
  recentFiles(): Promise<RecentFile[]>;
  /** An HTML file or a project folder the program was started with, if any. */
  initialFile(): Promise<RecentFile | null>;
  /**
   * «Rydd i gamle arbeidsmapper»: work folders no HTML file needs any more
   * are counted, the owner is asked, and on a yes they go to the system's
   * waste bin. Resolves with how many were found and moved.
   */
  tidyWorkFolders(): Promise<{ found: number; trashed: number; failed: number }>;
  /** The lecturer's own templates that can be read, of both shapes, by name. */
  listTemplates(): Promise<SlideTemplate[]>;
  /** Keeps a slide of the lecture in this work folder as a template; its pictures are copied. */
  saveTemplate(dir: string, request: TemplateRequest): Promise<SlideTemplate>;
  renameTemplate(id: string, name: string): Promise<SlideTemplate>;
  /** Deletes a template for good (the lecturer has said yes). */
  deleteTemplate(id: string): Promise<void>;
  /**
   * Copies the pictures and films a template needs into the lecture's media
   * folder, and says what its assets are called there, by the template's ids.
   */
  useTemplate(dir: string, id: string): Promise<Record<string, Asset>>;
  /** The style new lectures and imports begin with, until the lecturer says otherwise. */
  startTheme(): Promise<ProjectTheme>;
  setStartTheme(theme: ProjectTheme): Promise<void>;
  logoStatus(): Promise<LogoStatus>;
  /** Lets the owner pick the folder with USN's unpacked logo package. */
  chooseLogoFolder(): Promise<LogoStatus>;
  clearLogos(): Promise<LogoStatus>;
  /** Lets the owner pick USN's closing animation (a video file); a copy is kept in the settings. */
  chooseClosingAnimation(): Promise<LogoStatus>;
  clearClosingAnimation(): Promise<LogoStatus>;
  showInFolder(path: string): Promise<void>;
  /** What the main process must know to close the window: `saving` keeps it open. */
  setDocumentState(state: { dirty: boolean; title: string; saving?: boolean }): void;
  /** Closes the window after "save, then close". */
  closeWindow(): void;
  /**
   * Asks what is to be done with the unsaved changes before the project is
   * left for another: save them, throw them away, or stay.
   */
  askUnsaved(): Promise<UnsavedAnswer>;
  onCommand(listener: (command: MenuCommand) => void): () => void;
}

/** URL of a file in the open project's media folder. */
export function mediaUrl(file: string): string {
  return `lysark-media://project/${encodeURIComponent(file.replace(/^media\//, ''))}`;
}

/** URL of a picture or a film of one of the lecturer's own templates. */
export function templateMediaUrl(file: string): string {
  return `lysark-media://maler/${encodeURIComponent(file.replace(/^media\//, ''))}`;
}

/** URL of one of the owner's logo files. */
export function logoUrl(language: LogoLanguage, variant: LogoVariant, version: number): string {
  return `lysark-media://brand/${language}-${variant}?v=${version}`;
}

/** URL of USN's closing animation, from the owner's settings. */
export function closingUrl(version: number): string {
  return `lysark-media://brand/closing?v=${version}`;
}

/** Address the interface uses to show a gallery picture; the main process fetches it. */
export function webPictureUrl(address: string): string {
  return `lysark-web://picture/${encodeURIComponent(address)}`;
}

/** What the lecturer answers when a project with unsaved changes is about to be left. */
export type UnsavedAnswer = 'save' | 'discard' | 'cancel';
