// The lecturer's own templates (`src/shared/layout/slideTemplates.ts`), kept
// in the program's settings folder beside innstillinger.json: a folder
// "maler" with one JSON file for each template, and the pictures and films
// they need in "maler/media", named by their content. A template is shown
// in every lecture of its shape.
//
// The files are read as untrusted input, like any project file: each is
// validated as a slide of a project would be (and lifted from an older
// format the same way), and one that cannot be read is left out of the
// gallery without a word.
import { app } from 'electron';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { extname, join } from 'node:path';
import { z } from 'zod';
import type { SlideTemplate, TemplateRequest } from '../shared/api';
import { newId } from '../shared/format/factory';
import { FORMAT_VERSION, parseProject, type Asset } from '../shared/format/schema';
import { templateAssets, type TemplateScene } from '../shared/layout/slideTemplates';
import { mediaPath } from './projectIo';

const FORMAT = 'lysark-mal';
/** A template's own file is small; a larger one is not read. */
const FILE_LIMIT_BYTES = 16 * 1024 * 1024;
/** What `newId('m')` makes, and nothing else, is the name of a template's file. */
const SAFE_ID = /^m_[a-z0-9]{8}$/;
const SAFE_MEDIA = /^media\/[A-Za-z0-9_-][A-Za-z0-9._-]*$/;
const NAME_LENGTH = 120;

function folder(): string {
  return join(app.getPath('userData'), 'maler');
}

function fileOf(id: string): string {
  if (!SAFE_ID.test(id)) throw new Error('Malen finnes ikke.');
  return join(folder(), `${id}.json`);
}

/** Where a template's picture or film lies, refusing anything outside the folder for them. */
export function templateMediaPath(file: string): string {
  if (!SAFE_MEDIA.test(file)) throw new Error('Ugyldig filnavn i malen.');
  return join(folder(), file);
}

/** A name for a template: one line, not empty, not too long. */
function cleanName(name: unknown): string {
  const line = typeof name === 'string' ? name.replace(/\s+/g, ' ').trim() : '';
  return line.slice(0, NAME_LENGTH) || 'Mal uten navn';
}

const Head = z.object({
  format: z.literal(FORMAT),
  version: z.number().int().min(1),
  name: z.string(),
  orientation: z.enum(['landscape', 'portrait']),
  scene: z.record(z.string(), z.unknown()),
  assets: z.record(z.string(), z.unknown()),
});

/** What a template keeps of a slide; nothing else of it is read. */
const SCENE_KEYS = ['kind', 'background', 'decoration', 'shapeVariant', 'showLogo', 'elements'];

/**
 * A template read from a file, validated. Its slide is checked as the slide
 * of a project, lifted from the format it was written in. Throws when it
 * cannot be read, is of a newer format, or lacks a file it needs.
 */
function validated(id: string, data: unknown): SlideTemplate {
  const head = Head.parse(data);
  if (head.version > FORMAT_VERSION) throw new Error('Malen er laget med en nyere utgave.');
  const scene = Object.fromEntries(SCENE_KEYS.map((key) => [key, head.scene[key]]));
  const project = parseProject({
    format: 'lysark',
    version: head.version,
    meta: { title: '', language: 'nb' },
    theme: { style: 'lys' },
    export: { keepScript: true },
    ...(head.orientation === 'portrait' ? { orientation: 'portrait' } : {}),
    assets: head.assets,
    scenes: [{ ...scene, id: 's_mal', title: '', timeline: [], script: '' }],
  });
  const read = project.scenes[0]!;
  const template: TemplateScene = {
    kind: read.kind,
    ...(read.background !== undefined ? { background: read.background } : {}),
    decoration: read.decoration,
    shapeVariant: read.shapeVariant,
    showLogo: read.showLogo,
    elements: read.elements,
  };
  const assets: Record<string, Asset> = {};
  for (const asset of templateAssets(template.elements)) {
    const found = project.assets[asset];
    if (!found || !existsSync(templateMediaPath(found.file))) {
      throw new Error('Malen mangler en fil.');
    }
    assets[asset] = found;
  }
  return { id, name: cleanName(head.name), orientation: head.orientation, scene: template, assets };
}

function readTemplate(id: string): SlideTemplate {
  const file = fileOf(id);
  if (statSync(file).size > FILE_LIMIT_BYTES) throw new Error('Malen er for stor.');
  return validated(id, JSON.parse(readFileSync(file, 'utf8')));
}

/** Writes a template's file in one step, so that a crash cannot leave half of it. */
function writeTemplate(template: SlideTemplate): void {
  mkdirSync(folder(), { recursive: true });
  const target = fileOf(template.id);
  const temp = `${target}.ny`;
  const data = {
    format: FORMAT,
    version: FORMAT_VERSION,
    name: template.name,
    orientation: template.orientation,
    scene: template.scene,
    assets: template.assets,
  };
  writeFileSync(temp, JSON.stringify(data, null, 2), 'utf8');
  renameSync(temp, target);
}

/** Every template that can be read, by name. */
export function listTemplates(): SlideTemplate[] {
  let names: string[];
  try {
    names = readdirSync(folder());
  } catch {
    return [];
  }
  const found: SlideTemplate[] = [];
  for (const name of names) {
    const id = name.replace(/\.json$/, '');
    if (!name.endsWith('.json') || !SAFE_ID.test(id)) continue;
    try {
      found.push(readTemplate(id));
    } catch {
      // A damaged template is left out of the gallery, with no error box.
    }
  }
  return found.sort((a, b) => a.name.localeCompare(b.name, 'nb'));
}

/**
 * Keeps a slide as a template. Its pictures and films are copied from the
 * lecture's work folder, under names made from their content.
 */
export function saveTemplate(dir: string, request: TemplateRequest): SlideTemplate {
  let id = newId('m');
  while (existsSync(fileOf(id))) id = newId('m');
  const elements = Array.isArray(request?.scene?.elements) ? request.scene.elements : [];
  const assets: Record<string, Asset> = {};
  mkdirSync(join(folder(), 'media'), { recursive: true });
  for (const asset of templateAssets(elements)) {
    const own = request.assets?.[asset];
    if (!own || typeof own.file !== 'string') throw new Error('Et bilde på lysarket mangler.');
    const data = readFileSync(mediaPath(dir, own.file));
    const hash = createHash('sha256').update(data).digest('hex').slice(0, 16);
    const ending = extname(own.file).toLowerCase();
    const file = `media/${hash}${/^\.[a-z0-9]{1,5}$/.test(ending) ? ending : ''}`;
    const target = templateMediaPath(file);
    if (!existsSync(target)) writeFileSync(target, data);
    assets[asset] = { ...own, file };
  }
  // What is written is read back as any template is, so a damaged one is never kept.
  const template = validated(id, {
    format: FORMAT,
    version: FORMAT_VERSION,
    name: cleanName(request?.name),
    orientation: request?.orientation === 'portrait' ? 'portrait' : 'landscape',
    scene: request?.scene ?? {},
    assets,
  });
  writeTemplate(template);
  return template;
}

export function renameTemplate(id: string, name: string): SlideTemplate {
  const template = { ...readTemplate(id), name: cleanName(name) };
  writeTemplate(template);
  return template;
}

/**
 * Deletes a template for good, and the pictures and films no other template
 * needs. The lecturer has been asked first, and told that it cannot be taken back.
 */
export function deleteTemplate(id: string): void {
  rmSync(fileOf(id), { force: true });
  const media = join(folder(), 'media');
  if (!existsSync(media)) return;
  const used = new Set(
    listTemplates().flatMap((one) => Object.values(one.assets).map((a) => a.file)),
  );
  for (const name of readdirSync(media)) {
    const file = `media/${name}`;
    if (SAFE_MEDIA.test(file) && !used.has(file)) rmSync(join(media, name), { force: true });
  }
}

/**
 * Copies what a template needs into the media folder of a lecture, under
 * the same names, and says what its assets are there.
 */
export function useTemplate(dir: string, id: string): Record<string, Asset> {
  const template = readTemplate(id);
  mkdirSync(join(dir, 'media'), { recursive: true });
  for (const asset of Object.values(template.assets)) {
    const target = mediaPath(dir, asset.file);
    if (!existsSync(target)) copyFileSync(templateMediaPath(asset.file), target);
  }
  return template.assets;
}
