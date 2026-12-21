// The layouts a new slide can be made from, as in PowerPoint (the owner,
// 21.12.2026: «at man kan få standardbokser for hjelp hvis man vil»). A
// layout is empty text boxes that say what they are for (`hint`), places
// for a picture, and thin bars to mark with: upright lines as thick as the
// bar, since a line colour is one every style keeps seen on its ground
// (`pairsOf` in src/shared/theme/own.ts). Content refers to roles and
// palette names only, so a layout follows the style; sizes come from the
// roles. Every layout exists for a lying and an upright slide.
//
// The owner's talk about AI is the model. The front page, the chapter page
// and the closing page are chosen by the style of the lecture when the slide
// is put in, and are never changed after (switching style changes no
// content). In USN's style the front page and the chapter page carry the
// brand shapes (the right half of a lying slide, the lower half of an upright
// one), and every slide the logo at the bottom on the left: no box lies
// across them. In every other style the three pages are laid out as in the
// owner's talk, over the whole slide, and ask for no brand shapes, so that a
// later switch to USN's style lays none over them.
// Types only from the format; nothing here checks anything at run time.
import type {
  Element,
  PaletteColor,
  SceneKind,
  TextElement,
  TextRole,
  ThemeStyle,
} from '../format/schema';
import type { Stage } from '../format/constants';

export const LAYOUTS = [
  'titleText',
  'front',
  'chapter',
  'twoColumns',
  'threePoints',
  'pictureText',
  'bigNumbers',
  'question',
  'titleOnly',
  'closing',
  'empty',
] as const;
export type Layout = (typeof LAYOUTS)[number];

/** What «Nytt lysark» gives at once. */
export const DEFAULT_LAYOUT: Layout = 'titleText';

/** What the layouts are called in the gallery. */
export const LAYOUT_NAMES: Record<Layout, string> = {
  titleText: 'Tittel og tekst',
  front: 'Forside',
  chapter: 'Kapittelside',
  twoColumns: 'To kolonner',
  threePoints: 'Tre punkter',
  pictureText: 'Bilde og tekst',
  bigNumbers: 'Store tall',
  question: 'Spørsmål til salen',
  titleOnly: 'Bare tittel',
  closing: 'Avslutning',
  empty: 'Tom',
};

/** The kind of slide each layout makes. */
export const LAYOUT_KINDS: Record<Layout, SceneKind> = {
  titleText: 'content',
  front: 'title',
  chapter: 'section',
  twoColumns: 'content',
  threePoints: 'content',
  pictureText: 'content',
  bigNumbers: 'content',
  question: 'content',
  titleOnly: 'content',
  closing: 'closing',
  empty: 'content',
};

type Rect = readonly [x: number, y: number, w: number, h: number];

/** One thing a layout puts on the slide. */
type Part =
  | {
      kind: 'text';
      role: TextRole;
      at: Rect;
      hint: string;
      valign?: TextElement['valign'];
      field?: TextElement['field'];
    }
  | { kind: 'bar'; at: Rect; color: PaletteColor }
  | { kind: 'slot'; at: Rect };

const text = (
  role: TextRole,
  at: Rect,
  hint: string,
  more: { valign?: TextElement['valign']; field?: TextElement['field'] } = {},
): Part => ({ kind: 'text', role, at, hint, ...more });
const bar = (at: Rect, color: PaletteColor): Part => ({ kind: 'bar', at, color });

// The words in the boxes.
const TITLE = 'Tittel';
const SUBTITLE = 'Undertittel';
const HEADING = 'Overskrift';
const TEXT = 'Tekst';
const NAME = 'Navn';

/** Three points with a bar beside each, as on the owner's chapter pages. */
function points(
  ys: readonly number[],
  x: number,
  w: number,
  bar_: { w: number; h: number; color: PaletteColor },
  heading: number,
  body: number,
  gap: number,
): Part[] {
  return ys.flatMap((y) => [
    bar([x, y, bar_.w, bar_.h], bar_.color),
    text('heading', [x + bar_.w + gap, y - 4, w - bar_.w - gap, heading], HEADING),
    text('body', [x + bar_.w + gap, y - 4 + heading, w - bar_.w - gap, body], TEXT),
  ]);
}

// ---------- Lying (1920 x 1080) ----------
// In USN's style the front page and the chapter page keep to the five
// columns on the left (to x 1161): the brand shapes begin at x 1185, from
// y 185 to 865. Nothing goes below y 930: the logo stands there.

const LYING_TITLE = text('title', [120, 70, 1680, 110], TITLE, { valign: 'middle' });

const LYING: Record<Layout, Part[]> = {
  titleText: [LYING_TITLE, text('body', [120, 230, 1680, 690], TEXT)],
  front: [
    bar([120, 300, 12, 330], 'syregronn'),
    text('title', [170, 250, 990, 250], TITLE, { valign: 'middle' }),
    text('subtitle', [176, 520, 990, 140], SUBTITLE),
    text('body', [176, 800, 990, 110], NAME),
  ],
  chapter: [
    text('title', [370, 150, 791, 264], 'Navn på kapittelet', {
      valign: 'bottom',
      field: 'chapterName',
    }),
    text('number', [120, 150, 230, 264], 'Nr.', { valign: 'bottom', field: 'chapterNumber' }),
    text('subtitle', [120, 440, 1041, 70], SUBTITLE),
    ...points([560, 685, 810], 120, 1041, { w: 8, h: 105, color: 'syregronn' }, 52, 60, 28),
  ],
  twoColumns: [
    LYING_TITLE,
    text('heading', [120, 230, 816, 60], HEADING),
    text('heading', [984, 230, 816, 60], HEADING),
    text('body', [120, 300, 816, 620], TEXT),
    text('body', [984, 300, 816, 620], TEXT),
  ],
  threePoints: [
    LYING_TITLE,
    ...points([240, 460, 680], 120, 1680, { w: 10, h: 160, color: 'oransje' }, 64, 96, 40),
  ],
  pictureText: [
    LYING_TITLE,
    { kind: 'slot', at: [120, 230, 816, 690] },
    text('body', [984, 230, 816, 690], TEXT),
  ],
  bigNumbers: [
    LYING_TITLE,
    text('number', [120, 240, 816, 190], 'Tall', { valign: 'bottom' }),
    text('number', [984, 240, 816, 190], 'Tall', { valign: 'bottom' }),
    text('body', [120, 445, 760, 150], TEXT),
    text('body', [984, 445, 760, 150], TEXT),
    text('caption', [120, 860, 1680, 50], 'Kilde'),
  ],
  question: [
    text('title', [120, 340, 1560, 420], 'Spørsmål'),
    text('heading', [120, 250, 1680, 60], HEADING),
  ],
  titleOnly: [LYING_TITLE],
  closing: [
    bar([120, 250, 12, 250], 'syregronn'),
    text('title', [170, 240, 1500, 270], 'Spørsmål?', { valign: 'middle' }),
    text('body', [176, 600, 1500, 60], NAME),
    text('body', [176, 665, 1500, 80], 'Nettside'),
  ],
  empty: [],
};

// ---------- Upright (1080 x 1920) ----------
// The same, stacked: one column from x 120 to 960, read from the top. In
// USN's style the front page and the chapter page keep above y 1010, where
// the brand shapes begin; nothing goes below y 1770, where the logo stands.

const UPRIGHT_TITLE = text('title', [120, 110, 840, 200], TITLE, { valign: 'middle' });

const UPRIGHT: Record<Layout, Part[]> = {
  titleText: [UPRIGHT_TITLE, text('body', [120, 350, 840, 1400], TEXT)],
  front: [
    bar([120, 330, 12, 470], 'syregronn'),
    text('title', [170, 290, 790, 400], TITLE, { valign: 'middle' }),
    text('subtitle', [176, 710, 784, 140], SUBTITLE),
    text('body', [176, 880, 784, 100], NAME),
  ],
  chapter: [
    text('title', [120, 266, 840, 264], 'Navn på kapittelet', { field: 'chapterName' }),
    text('number', [120, 96, 840, 160], 'Nr.', { valign: 'bottom', field: 'chapterNumber' }),
    text('subtitle', [120, 545, 840, 65], SUBTITLE),
    ...points([640, 760, 880], 120, 840, { w: 8, h: 105, color: 'syregronn' }, 52, 57, 28),
  ],
  twoColumns: [
    UPRIGHT_TITLE,
    text('heading', [120, 350, 840, 60], HEADING),
    text('body', [120, 420, 840, 560], TEXT),
    text('heading', [120, 1030, 840, 60], HEADING),
    text('body', [120, 1100, 840, 620], TEXT),
  ],
  threePoints: [
    UPRIGHT_TITLE,
    ...points([350, 820, 1290], 120, 840, { w: 10, h: 400, color: 'oransje' }, 64, 335, 40),
  ],
  pictureText: [
    UPRIGHT_TITLE,
    { kind: 'slot', at: [120, 350, 840, 700] },
    text('body', [120, 1100, 840, 640], TEXT),
  ],
  bigNumbers: [
    UPRIGHT_TITLE,
    text('number', [120, 350, 840, 190], 'Tall', { valign: 'bottom' }),
    text('body', [120, 555, 840, 190], TEXT),
    text('number', [120, 820, 840, 190], 'Tall', { valign: 'bottom' }),
    text('body', [120, 1025, 840, 190], TEXT),
    text('caption', [120, 1690, 840, 60], 'Kilde'),
  ],
  question: [
    text('title', [120, 610, 840, 700], 'Spørsmål'),
    text('heading', [120, 520, 840, 60], HEADING),
  ],
  titleOnly: [UPRIGHT_TITLE],
  closing: [
    bar([120, 520, 12, 380], 'syregronn'),
    text('title', [170, 500, 790, 420], 'Spørsmål?', { valign: 'middle' }),
    text('body', [176, 960, 784, 60], NAME),
    text('body', [176, 1030, 784, 80], 'Nettside'),
  ],
  empty: [],
};

// ---------- The three pages in every style but USN's ----------
// As in the owner's talk: the big number above the name of the chapter, and
// three points beside them on the right of a lying slide, below them on an
// upright one. The name has room for two lines in the size of its role, so
// the subtitle stands below that.

type OwnPages = Pick<Record<Layout, Part[]>, 'front' | 'chapter' | 'closing'>;

const LYING_PLAIN: OwnPages = {
  front: [
    bar([120, 300, 12, 330], 'syregronn'),
    text('title', [170, 270, 1500, 190], TITLE, { valign: 'middle' }),
    text('subtitle', [176, 480, 1500, 150], SUBTITLE),
    text('body', [176, 800, 1200, 120], NAME),
  ],
  chapter: [
    text('title', [120, 500, 760, 264], 'Navn på kapittelet', { field: 'chapterName' }),
    text('number', [120, 265, 400, 220], 'Nr.', { valign: 'bottom', field: 'chapterNumber' }),
    text('subtitle', [120, 775, 720, 155], SUBTITLE),
    ...points([210, 430, 650], 980, 820, { w: 8, h: 140, color: 'syregronn' }, 56, 100, 36),
  ],
  closing: LYING.closing,
};

const UPRIGHT_PLAIN: OwnPages = {
  front: UPRIGHT.front,
  chapter: [
    text('title', [120, 435, 840, 264], 'Navn på kapittelet', { field: 'chapterName' }),
    text('number', [120, 200, 400, 220], 'Nr.', { valign: 'bottom', field: 'chapterNumber' }),
    text('subtitle', [120, 715, 840, 120], SUBTITLE),
    ...points([900, 1160, 1420], 120, 840, { w: 8, h: 180, color: 'syregronn' }, 56, 140, 36),
  ],
  closing: UPRIGHT.closing,
};

/**
 * The order the boxes are read in, as a slide is read out (`readingOrder` in
 * src/shared/render/scene.ts): the title first, then row by row.
 */
function asRead(p: Part, q: Part): number {
  const rank = (part: Part): number => (part.kind === 'text' && part.role === 'title' ? 0 : 1);
  if (rank(p) !== rank(q)) return rank(p) - rank(q);
  const [px, py] = p.at;
  const [qx, qy] = q.at;
  return Math.abs(py - qy) > 40 ? py - qy : px - qx;
}

/** The parts of a layout, for the shape and the style of the lecture. */
function partsOf(layout: Layout, stage: Stage, style: ThemeStyle): Part[] {
  const upright = stage.height > stage.width;
  if (style !== 'ren' && (layout === 'front' || layout === 'chapter' || layout === 'closing')) {
    return (upright ? UPRIGHT_PLAIN : LYING_PLAIN)[layout];
  }
  return (upright ? UPRIGHT : LYING)[layout];
}

/**
 * Whether a slide made from a layout asks for USN's brand shapes: the front
 * page and the chapter page in USN's style, and nothing in any other style.
 */
export function layoutDecoration(layout: Layout, style: ThemeStyle): boolean {
  const kind = LAYOUT_KINDS[layout];
  return style === 'ren' && (kind === 'title' || kind === 'section');
}

/**
 * The elements of a layout, for a stage (lying or upright by its shape) and
 * the style of the lecture. Bars lie behind; the boxes come in the order
 * they are read. `newId` gives each its id.
 */
export function layoutElements(
  layout: Layout,
  stage: Stage,
  style: ThemeStyle,
  newId: (prefix: string) => string,
): Element[] {
  const parts = partsOf(layout, stage, style);
  const box = ([x, y, w, h]: Rect) => ({ x, y, w, h, rotation: 0 });
  const bars = parts.filter((part) => part.kind === 'bar');
  const rest = parts.filter((part) => part.kind !== 'bar').sort(asRead);
  return [...bars, ...rest].map((part): Element => {
    if (part.kind === 'bar') {
      // Drawn through the middle of a box one pixel wide, as thick as the bar.
      const [x, y, w, h] = part.at;
      return {
        id: newId('e'),
        type: 'shape',
        geometry: 'line',
        stroke: part.color,
        strokeWidth: w,
        box: box([x + w / 2 - 0.5, y, 1, h]),
      };
    }
    if (part.kind === 'slot') return { id: newId('e'), type: 'slot', box: box(part.at) };
    return {
      id: newId('e'),
      type: 'text',
      role: part.role,
      content: { paragraphs: [{ level: 0, list: 'none', runs: [] }] },
      align: 'left',
      valign: part.valign ?? 'top',
      hint: part.hint,
      ...(part.field ? { field: part.field } : {}),
      box: box(part.at),
    };
  });
}
