// Makes an HTML file of a project the way the program does, with the built
// player, so a test can open it as a student or a lecturer would. Needs
// `npm run build` first.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { buildHtml, type FontFace } from '../../src/exporter/html';
import type { Project } from '../../src/shared/format/schema';

const root = resolve(__dirname, '..', '..');
const FONTS: Record<FontFace, string> = {
  'sans-regular': 'LiberationSans-Regular',
  'sans-bold': 'LiberationSans-Bold',
  'sans-italic': 'LiberationSans-Italic',
  'sans-bolditalic': 'LiberationSans-BoldItalic',
  'serif-regular': 'LiberationSerif-Regular',
  'serif-italic': 'LiberationSerif-Italic',
};

/** The HTML file as text. `media` holds the content of the project's media files, by their path. */
export function htmlFile(
  project: Project,
  media: Record<string, Uint8Array> = {},
  mark?: string,
): string {
  return buildHtml(
    project,
    {
      playerJs: readFileSync(join(root, 'out/player/player.js'), 'utf8'),
      readFont: (face) => readFileSync(join(root, 'resources/fonts', `${FONTS[face]}.ttf`)),
      readAsset: (file) => media[file]!,
      logo: {},
      sidecarHref: () => undefined,
    },
    mark,
  ).html;
}

/** The project that lies in an HTML file. */
export function projectIn(html: string): Project {
  const data = /<script type="application\/json" id="lysark-data">([\s\S]*?)<\/script>/.exec(html);
  return (JSON.parse(data![1]!) as { project: Project }).project;
}
