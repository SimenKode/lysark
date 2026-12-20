// The HTML file is what the lecturer opens, edits and saves (the owner,
// 20.12.2026). Behind each HTML file Lysark keeps a work folder: the
// project with its recordings, cuts and original media, which the HTML file
// itself only carries put together. The lecturer never has to say where it
// is. An HTML file that comes from another machine has none, and is then
// unpacked into a new one.
//
// What ties the two together is a mark in the head of the file: a random
// word, new each time the file is written. The work folder remembers the
// mark it wrote (or read) last. The same mark: the folder holds exactly
// what the file was made from. Another mark: the file has been changed
// somewhere else, and the file is what counts.
import { app } from 'electron';
import { createHash, randomBytes } from 'node:crypto';
import {
  closeSync,
  constants,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { cp } from 'node:fs/promises';
import { basename, extname, join, resolve } from 'node:path';
import type { Project } from '../shared/format/schema';
import { hasSound } from '../shared/render/clock';
import { restoreSound } from './audio';
import {
  PROJECT_FILE,
  readHtmlExport,
  readProject,
  saveProject,
  writeHtmlExport,
} from './projectIo';
import { knownFolders, rememberFolder } from './settings';

/** Lies in a work folder: which HTML file it belongs to. Never in the file itself. */
const LINK_FILE = 'html-fil.json';
const MARK = /<meta name="lysark-lagring" content="([a-z0-9]{8,64})">/;
/** The mark stands among the first lines of the file. */
const HEAD_BYTES = 4096;

export interface HtmlLink {
  /** The HTML file, as an absolute path. */
  file: string;
  /** The mark of the file when it was last read or written here; empty until it is written. */
  mark: string;
}

export function newMark(): string {
  return randomBytes(12).toString('hex');
}

/** The folder that holds the work folders Lysark makes itself. */
function workRoot(): string {
  return join(app.getPath('userData'), 'arbeid');
}

/** A new work folder for an HTML file. Not made yet: what makes the project makes it. */
export function newWorkFolder(file: string): string {
  const name = basename(file, extname(file))
    .replace(/[^\p{L}\p{N} _-]/gu, '')
    .trim()
    .slice(0, 60);
  return join(workRoot(), `${name || 'forelesning'}-${randomBytes(4).toString('hex')}`);
}

export function readLink(dir: string): HtmlLink | undefined {
  try {
    const link = JSON.parse(readFileSync(join(dir, LINK_FILE), 'utf8')) as Partial<HtmlLink>;
    if (typeof link.file !== 'string' || typeof link.mark !== 'string') return undefined;
    return { file: link.file, mark: link.mark };
  } catch {
    return undefined;
  }
}

/** Ties a work folder (or a project folder from before) to its HTML file. */
export function writeLink(dir: string, link: HtmlLink): void {
  writeFileSync(join(dir, LINK_FILE), JSON.stringify(link, null, 2), 'utf8');
  if (!resolve(dir).startsWith(resolve(workRoot()))) rememberFolder(dir);
}

/**
 * The mark of an HTML file. A file without one (made before version 0.7.0)
 * is known by its content. Undefined when the file cannot be read.
 */
export function markOf(file: string): string | undefined {
  try {
    const head = Buffer.alloc(HEAD_BYTES);
    const handle = openSync(file, 'r');
    let read: number;
    try {
      read = readSync(handle, head, 0, HEAD_BYTES, 0);
    } finally {
      closeSync(handle);
    }
    const found = MARK.exec(head.subarray(0, read).toString('latin1'));
    if (found) return found[1];
    return createHash('sha256').update(readFileSync(file)).digest('hex');
  } catch {
    return undefined;
  }
}

/** True when somebody else has written the HTML file since it was last read or written here. */
export function changedElsewhere(link: HtmlLink): boolean {
  return link.mark !== '' && existsSync(link.file) && markOf(link.file) !== link.mark;
}

/** Every folder that can belong to an HTML file: the work folders, and project folders from before. */
function candidates(): Array<{ dir: string; link: HtmlLink }> {
  const root = workRoot();
  const own = existsSync(root)
    ? readdirSync(root, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => join(root, entry.name))
    : [];
  return [...own, ...knownFolders()].flatMap((dir) => {
    const link = readLink(dir);
    return link && existsSync(join(dir, PROJECT_FILE)) ? [{ dir, link }] : [];
  });
}

/** Copies a work folder, so that a copy of an HTML file gets one of its own. */
export async function copyWorkFolder(dir: string, target: string): Promise<void> {
  mkdirSync(workRoot(), { recursive: true });
  // Where the disk can, the copy shares the bytes of the recordings with the original.
  await cp(dir, target, { recursive: true, mode: constants.COPYFILE_FICLONE });
}

export interface OpenedDocument {
  dir: string;
  project: Project;
  /** What the lecturer should know, in Norwegian bokmål. */
  notes: string[];
}

/**
 * Opens an HTML file made by Lysark: in the work folder it belongs to, with
 * everything that was there, or unpacked into a new one. Throws with a
 * readable message when Lysark did not make the file.
 */
export async function openHtmlDocument(file: string): Promise<OpenedDocument> {
  const mark = markOf(file);
  if (mark === undefined) throw new Error('HTML-fila kan ikke leses.');
  const all = candidates();
  const same = all.filter((c) => c.link.mark === mark);
  const here = same.find((c) => resolve(c.link.file) === resolve(file));
  if (here) {
    const project = readable(here.dir);
    if (project) return { dir: here.dir, project, notes: [] };
  }
  for (const other of same) {
    const project = readable(other.dir);
    if (!project) continue;
    if (existsSync(other.link.file) && markOf(other.link.file) === mark) {
      // A copy of a file that is still there: each of them gets a folder of its own.
      const dir = newWorkFolder(file);
      await copyWorkFolder(other.dir, dir);
      writeLink(dir, { file, mark });
      return { dir, project, notes: [] };
    }
    // The file has been moved or given a new name.
    writeLink(other.dir, { file, mark });
    return { dir: other.dir, project, notes: [] };
  }

  const read = readHtmlExport(file);
  const dir = newWorkFolder(file);
  // A file with the lecturer's voice carries it as AAC; the project keeps WAV.
  const restored = await restoreSound(dir, writeHtmlExport(read, dir));
  if (restored.project !== read.content.project) saveProject(dir, restored.project);
  writeLink(dir, { file, mark });
  // There were recordings here, but the file has been changed on another machine since.
  const before = all.find((c) => resolve(c.link.file) === resolve(file));
  const had = before && readable(before.dir)?.scenes.some(hasSound);
  return {
    dir,
    project: restored.project,
    notes: [
      ...(had
        ? [
            'HTML-fila er endret et annet sted siden du sist lagret den her, så Lysark bruker det som står i fila. Opptakene slik de var før det, ligger fortsatt på denne maskinen.',
          ]
        : []),
      ...read.content.notes,
      ...restored.notes,
    ],
  };
}

function readable(dir: string): Project | undefined {
  try {
    return readProject(dir);
  } catch {
    return undefined;
  }
}

/** A work folder whose HTML file is gone, or has been changed elsewhere and opened anew. */
export interface LeftFolder {
  dir: string;
  bytes: number;
}

/** The work folders no HTML file needs any more. Project folders the lecturer made are never among them. */
export function leftFolders(current: string | null): LeftFolder[] {
  const root = workRoot();
  if (!existsSync(root)) return [];
  const left: LeftFolder[] = [];
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const dir = join(root, entry.name);
    if (current && resolve(dir) === resolve(current)) continue;
    const link = readLink(dir);
    if (link && existsSync(link.file) && !changedElsewhere(link)) continue;
    left.push({ dir, bytes: folderBytes(dir) });
  }
  return left;
}

function folderBytes(dir: string): number {
  let sum = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) sum += folderBytes(path);
    else if (entry.isFile()) sum += statSync(path).size;
  }
  return sum;
}
