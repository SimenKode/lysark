// Writes the exported HTML file, and the preview that shows exactly what
// an export would contain.
import { app } from 'electron';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, extname, join } from 'node:path';
import { buildHtml, type ExportSources, type FontFace } from '../exporter/html';
import type { Project } from '../shared/format/schema';
import type { ExportSummary, LogoVariant } from '../shared/api';
import { hasSound, schedule } from '../shared/render/clock';
import {
  encodeLectureTracks,
  encodeSceneSound,
  encodedSeconds,
  hasTracks,
  keepEncoded,
  lectureTracksSeconds,
  pruneEncoded,
  readEncoded,
  sampleReader,
  sceneSoundKey,
  tracksKey,
} from './audio';
import { requireFfmpeg } from './ffmpeg';
import { mediaPath } from './projectIo';
import { closingAnimation, logoFile } from './settings';

const FONT_FILES: Record<FontFace, string> = {
  'sans-regular': 'LiberationSans-Regular.ttf',
  'sans-bold': 'LiberationSans-Bold.ttf',
  'sans-italic': 'LiberationSans-Italic.ttf',
  'sans-bolditalic': 'LiberationSans-BoldItalic.ttf',
  'serif-regular': 'LiberationSerif-Regular.ttf',
  'serif-italic': 'LiberationSerif-Italic.ttf',
};

/** The id of the lecture's tracks in an exported file, put together as one sound file. */
const UNDER_ASSET = 'a_tracks';
/** The clip that holds it, on the track for other sound, so the file can be opened again. */
const UNDER_CLIP = 'k_tracks';

/**
 * The project as it goes into an HTML file. The sound of each slide is put
 * together (cuts, pauses, loudness) and encoded as one small AAC file; the
 * slide then points at that file instead of at the recordings, which are
 * left out. The lecture's own tracks (music, other sound) become one file
 * of their own for the whole lecture (`under`), so that "Spill av" can let
 * the music run on over the change of slide. Returns the bytes of the new
 * files by their media path, and the names of the sound it used, so that
 * sound that has not been changed is not encoded again (src/main/audio.ts).
 */
async function withEncodedSound(
  dir: string,
  project: Project,
): Promise<{
  project: Project;
  generated: Map<string, Uint8Array>;
  keys: Set<string>;
  under?: string;
}> {
  const generated = new Map<string, Uint8Array>();
  const keys = new Set<string>();
  const tracks = hasTracks(project);
  if (!tracks && !project.scenes.some(hasSound)) {
    // No sound, and so nothing but the choice of manuscript to see to.
    return { project: withoutScript(project), generated, keys };
  }
  /** The sound with this name, as it was encoded last, or encoded now. */
  const encodedOnce = async (
    key: string,
    encode: () => Promise<Uint8Array | undefined>,
  ): Promise<Uint8Array | undefined> => {
    keys.add(key);
    const kept = readEncoded(dir, key);
    if (kept) return kept;
    requireFfmpeg();
    const data = await encode();
    if (data) keepEncoded(dir, key, data);
    return data;
  };
  const samplesOf = sampleReader(dir, project);
  const out = structuredClone(withoutScript(project));
  for (const scene of out.scenes) {
    if (!hasSound(scene)) continue;
    const key = sceneSoundKey(project, scene);
    const seconds = encodedSeconds(scene);
    const sound = (await encodedOnce(key, () => encodeSceneSound(scene, samplesOf)))!;
    const id = `a_voice_${scene.id}`;
    const file = `media/stemme-${key.slice(0, 16)}.m4a`;
    out.assets[id] = { kind: 'audio', file, mime: 'audio/mp4', bytes: sound.byteLength };
    generated.set(file, sound);
    // The loudness change is in the encoded sound; the slide carries one clip.
    scene.audio = {
      clips: [{ id: `c_voice_${scene.id}`, kind: 'sound', asset: id, from: 0, to: seconds }],
    };
  }
  // Music and other sound on the lecture's own tracks: one file from the
  // start of the lecture. (The sound of a film is not: the film plays itself
  // in the page.)
  let lecture: { data: Uint8Array; seconds: number } | undefined;
  if (tracks && out.scenes.length > 0) {
    const plan = schedule(project.scenes);
    const data = await encodedOnce(tracksKey(project, plan), () =>
      encodeLectureTracks(project, plan, samplesOf),
    );
    if (data) lecture = { data, seconds: lectureTracksSeconds(project, plan) };
  }
  // The recordings themselves are not part of an exported file, and the
  // tracks are in that one file now. What is left of the clips themselves is
  // only who is to be credited: clips whose sound file carries a credit stay
  // as names in the list of sources, without their sound.
  const credited = new Set<string>();
  if (out.tracks) {
    const keep = (clips: NonNullable<Project['tracks']>['music']): typeof clips =>
      clips.filter((clip) => {
        const credit = out.assets[clip.asset]?.credit;
        const named = !!(
          credit?.author?.trim() ||
          credit?.license?.trim() ||
          credit?.title?.trim()
        );
        if (named) credited.add(clip.asset);
        return named;
      });
    out.tracks = { music: keep(out.tracks.music), sound: keep(out.tracks.sound) };
    if (credited.size === 0) delete out.tracks;
  }
  let under: string | undefined;
  if (lecture) {
    const key = createHash('sha256').update(lecture.data).digest('hex');
    const file = `media/lydspor-${key.slice(0, 16)}.m4a`;
    out.assets[UNDER_ASSET] = {
      kind: 'audio',
      file,
      mime: 'audio/mp4',
      bytes: lecture.data.byteLength,
      name: 'Musikk og lyd',
    };
    generated.set(file, lecture.data);
    // The clip lets the file be opened as a project again with its music.
    out.tracks ??= { music: [], sound: [] };
    out.tracks.sound.push({
      id: UNDER_CLIP,
      asset: UNDER_ASSET,
      scene: out.scenes[0]!.id,
      offset: 0,
      from: 0,
      to: lecture.seconds,
    });
    under = UNDER_ASSET;
  }
  for (const [id, asset] of Object.entries(out.assets)) {
    if (asset.kind === 'audio' && !generated.has(asset.file) && !credited.has(id)) {
      delete out.assets[id];
    }
  }
  withoutCamera(out);
  return { project: out, generated, keys, ...(under ? { under } : {}) };
}

/**
 * The manuscript is never shown in the HTML file. It lies in it, so that the
 * file can be edited on another machine too, unless the lecturer has said
 * that it is to stay in Lysark.
 */
function withoutScript(project: Project): Project {
  if (project.export.keepScript) return project;
  return { ...project, scenes: project.scenes.map((scene) => ({ ...scene, script: '' })) };
}

/**
 * The camera circle is part of the video, not of the HTML file (the owner's
 * choice, 25.11.2026): the films, where the circle stood and how it was
 * moved are left out of what is exported.
 */
function withoutCamera(project: Project): void {
  for (const [id, asset] of Object.entries(project.assets)) {
    if (asset.kind === 'camera') delete project.assets[id];
    else delete asset.camera;
  }
  for (const scene of project.scenes) {
    delete scene.camera;
    if (!scene.events) continue;
    scene.events = scene.events.filter((event) => event.kind !== 'camera-move');
    if (scene.events.length === 0) delete scene.events;
  }
}

function sources(
  dir: string,
  project: Project,
  sidecarHref: ExportSources['sidecarHref'],
  generated: Map<string, Uint8Array>,
  under: string | undefined,
): ExportSources {
  const logo: ExportSources['logo'] = {};
  for (const variant of ['light', 'dark'] as LogoVariant[]) {
    const file = logoFile(project.meta.language, variant);
    if (file) logo[variant] = { mime: file.mime, data: readFileSync(file.file) };
  }
  const film = closingAnimation();
  return {
    ...(film ? { closing: { mime: film.mime, data: readFileSync(film.file) } } : {}),
    playerJs: readFileSync(join(__dirname, '../player/player.js'), 'utf8'),
    readFont: (face) => readFileSync(join(app.getAppPath(), 'resources/fonts', FONT_FILES[face])),
    readAsset: (file) => generated.get(file) ?? readFileSync(mediaPath(dir, file)),
    logo,
    sidecarHref,
    ...(under ? { under } : {}),
  };
}

/** Why a file could not be written, in the lecturer's words. */
function refused(error: unknown): Error {
  const code = (error as NodeJS.ErrnoException | null)?.code;
  if (code === 'ENOENT') {
    return new Error(
      'HTML-fila ble ikke lagret: mappa den lå i, finnes ikke lenger. Det du har gjort, er tatt ' +
        'vare på i Lysark. Koble til disken igjen, eller velg «Lagre som» i Fil-menyen.',
    );
  }
  if (code === 'EPERM' || code === 'EACCES' || code === 'EBUSY' || code === 'EROFS') {
    return new Error(
      'HTML-fila ble ikke lagret: Lysark får ikke skrive der. Fila kan være skrivebeskyttet eller ' +
        'åpen i et annet program. Det du har gjort, er tatt vare på i Lysark. Prøv igjen, eller ' +
        'velg «Lagre som» i Fil-menyen.',
    );
  }
  if (code === 'ENOSPC') return new Error('HTML-fila ble ikke lagret: disken er full.');
  return error instanceof Error ? error : new Error(String(error));
}

/** Writes a file beside the old one and puts it in its place in one step, so it is never half written. */
function replaceFile(file: string, text: string): void {
  // A link to a file stays a link; what it leads to is replaced.
  const target = existsSync(file) ? realpathSync(file) : file;
  const temp = `${target}.ny`;
  try {
    writeFileSync(temp, text, 'utf8');
    renameSync(temp, target);
  } catch (error) {
    rmSync(temp, { force: true });
    throw refused(error);
  }
}

/** Copies a large video, unless it is there already (its name is made from its content). */
function copyOnce(source: string, target: string): void {
  if (existsSync(target) && statSync(target).size === statSync(source).size) return;
  copyFileSync(source, target);
}

/** Writes the HTML file. `mark` goes into its head (see src/main/documents.ts). */
export async function exportHtml(
  dir: string,
  source: Project,
  outFile: string,
  mark?: string,
): Promise<ExportSummary> {
  const { project, generated, keys, under } = await withEncodedSound(dir, source);
  const stem = basename(outFile, extname(outFile));
  const sidecarName = `${stem}_filer`;
  const result = buildHtml(
    project,
    sources(
      dir,
      project,
      (_id, file) => `${encodeURIComponent(sidecarName)}/${basename(file)}`,
      generated,
      under,
    ),
    mark,
  );
  // The large videos first: a file that is in place always has what it needs.
  let sidecarDir: string | undefined;
  if (result.sidecar.length > 0) {
    sidecarDir = join(dirname(outFile), sidecarName);
    try {
      mkdirSync(sidecarDir, { recursive: true });
      for (const item of result.sidecar) {
        copyOnce(mediaPath(dir, item.file), join(sidecarDir, basename(item.file)));
      }
    } catch (error) {
      throw refused(error);
    }
  }
  replaceFile(outFile, result.html);
  pruneEncoded(dir, keys);
  return {
    path: outFile,
    bytes: Buffer.byteLength(result.html, 'utf8'),
    sidecarDir,
    sidecarFiles: result.sidecar.length,
    logoMissing: result.logoMissing,
    hasSound: generated.size > 0,
  };
}

/**
 * Builds the preview: exactly what an export would contain. Large videos are
 * not copied; the preview server hands them out from the project's folder.
 */
export async function buildPreview(dir: string, source: Project): Promise<string> {
  const { project, generated, under } = await withEncodedSound(dir, source);
  return buildHtml(
    project,
    sources(dir, project, (_id, file) => `media/${basename(file)}`, generated, under),
  ).html;
}
