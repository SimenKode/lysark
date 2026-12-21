// The project format. One format is read by the editor, the HTML player and
// the video export. Content refers to palette tokens and text roles,
// never to raw colours or fonts, so a theme change never touches content.
import { z } from 'zod';
import { migrateProject } from './migrate';

export const FORMAT_NAME = 'lysark';
/**
 * 2: every element can carry "Lær mer" content (`more`); assets can carry a credit.
 * 3: shapes can carry their own stroke width.
 * 4: slides can carry sound (a recording as a list of clips); assets can be
 *    sound files; the project carries its choices for video export.
 * 5: the "sign" shape (a rectangle with a point); a closing slide can play
 *    the brand's closing animation.
 * 6: slides remember what was opened and played while they were read in
 *    (events); the project has tracks for music and other sound.
 * 7: a recording can carry a film of the lecturer's face (the camera
 *    circle); a slide says where the circle stands, and events can move it.
 * 8: a picture can carry marks (numbered points with a legend, or labels
 *    with a line to what they point at).
 * 9: a slide can begin a chapter, and can be another slide shown once more.
 * 10: elements can be grouped, and the ends of a line or an arrow can be
 *    fastened to other elements.
 * 11: figures that draw themselves from a form (process, layers, comparison).
 * 12: the time axis among the figures with a form.
 * 13: bar and line diagrams, and the curve they draw.
 * 14: a "Lær mer" box can hold a figure fetched from a slide.
 * 15: a line diagram can have names along its axis.
 * 16: more ways for an element to come in at a step, and steps that mark,
 *    take away and zoom.
 * 17: tables keep PowerPoint's row heights, spacing, alignment and the
 *    font size of each cell.
 * 18: how long a slide without sound stands, and slides left out of the video.
 * 19: upright projects (9:16).
 * 20: a line or an arrow can bend through points, and its ends can be
 *    fastened to a fastening point of an element or to another line; the
 *    figure "network", with nodes and connections.
 * 21: the neutral styles, light and dark, beside USN's.
 * 22: the manuscript is never shown in the HTML file; the project says
 *    whether it is kept in it.
 * 23: a style of the lecturer's own: light or dark ground, two colours and
 *    the typeface of the titles ("own" in the theme).
 * 24: the quiz, and the step that shows its answer.
 * 25: a text box can carry a hint and can follow the chapter (its number or
 *    its name); a place for a picture that is not chosen yet.
 * 26: the figure "list", laid out as a list, a row, a grid or a cycle; every
 *    box of a list, a process and layers has a heading and text under it; a
 *    figure keeps the size its text was fitted to; a shape can carry a hint.
 */
export const FORMAT_VERSION = 26;

export { stageOf, stageFor, orientationOf, type Stage, type Orientation } from './constants';

export const PALETTE_COLORS = [
  'lilla',
  'mediumLilla',
  'lysLilla',
  'indigo',
  'mediumIndigo',
  'lysIndigo',
  'oransje',
  'beige',
  'mediumBeige',
  'lysBeige',
  'rosa',
  'mediumRosa',
  'syregronn',
  'mediumSyregronn',
  'sort',
  'hvit',
] as const;
export const PaletteColor = z.enum(PALETTE_COLORS);
export type PaletteColor = z.infer<typeof PaletteColor>;

/**
 * Colours the brand manual allows as large background surfaces: the light
 * colours and the purples. Orange, pink and acid green are never surfaces.
 */
export const SURFACES = [
  'hvit',
  'lysBeige',
  'mediumBeige',
  'beige',
  'lysLilla',
  'lysIndigo',
  'lilla',
  'mediumLilla',
  'indigo',
  'mediumIndigo',
] as const;
export const Surface = z.enum(SURFACES);
export type Surface = z.infer<typeof Surface>;

// ---------- Rich text ----------

export const Run = z.object({
  text: z.string(),
  bold: z.boolean().optional(),
  italic: z.boolean().optional(),
  /** The brand's text marking: a rectangular colour field behind running text. */
  mark: z.boolean().optional(),
  /** http(s):, mailto: or "#scene:<sceneId>". */
  link: z.string().optional(),
  /** Subscript or superscript, as in CO₂ and m². */
  script: z.enum(['sub', 'super']).optional(),
});
export type Run = z.infer<typeof Run>;

/** How a numbered paragraph is numbered, as its first marker would read. "1." when absent. */
export const NUMBER_STYLES = ['1)', 'a.', 'a)', 'A.', 'A)', 'i.', 'I.'] as const;

export const Paragraph = z.object({
  level: z.number().int().min(0).max(4),
  list: z.enum(['none', 'bullet', 'number']),
  numberStyle: z.enum(NUMBER_STYLES).optional(),
  runs: z.array(Run),
});
export type Paragraph = z.infer<typeof Paragraph>;

export const RichText = z.object({ paragraphs: z.array(Paragraph) });
export type RichText = z.infer<typeof RichText>;

// ---------- Elements ----------

export const Box = z.object({
  x: z.number(),
  y: z.number(),
  w: z.number().positive(),
  h: z.number().positive(),
  rotation: z.number(),
});
export type Box = z.infer<typeof Box>;

export const VideoSource = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('asset'), asset: z.string() }),
  z.object({ kind: z.literal('url'), url: z.string() }),
]);
export type VideoSource = z.infer<typeof VideoSource>;

export const TableCell = z.object({
  content: RichText,
  colSpan: z.number().int().min(1).optional(),
  rowSpan: z.number().int().min(1).optional(),
  /** Font size as a factor on the table's. Imported cells keep their own size from PowerPoint this way. */
  scale: z.number().positive().optional(),
  /** When absent the text stands to the left. */
  align: z.enum(['left', 'center', 'right']).optional(),
  /** When absent the text stands at the top. */
  valign: z.enum(['top', 'middle', 'bottom']).optional(),
});
export type TableCell = z.infer<typeof TableCell>;

/**
 * What every element has, save its "Lær mer" content. The elements are
 * first described without that content (the names in small letters), since
 * a "Lær mer" box can itself hold elements: a figure fetched from a slide.
 */
const elementBase = {
  id: z.string().min(1),
  box: Box,
  /** Optional label shown in the element and step lists. */
  name: z.string().optional(),
  /**
   * Elements of a slide that carry the same value here are a group: they
   * are chosen, moved, resized and copied as one, and each is still an
   * element of its own that can come in at a step. A group has at least two
   * members, and groups do not lie inside groups (src/shared/layout/groups.ts).
   */
  group: z.string().min(1).optional(),
  /**
   * The element is a part of a figure that draws itself from its form: the
   * figure it belongs to, and which part of it this is. What such a part
   * looks like and where it stands is worked out from the form after every
   * change (`followTemplates` in src/shared/layout/templates.ts); its step
   * and its "Lær mer" content are its own.
   */
  of: z.object({ figure: z.string().min(1), part: z.string().min(1) }).optional(),
};

/**
 * Font size per list level, as a factor on the element's size. Imported
 * text keeps the sizes PowerPoint gave each level this way.
 */
export const LevelScale = z.array(z.number().positive()).length(5);
export type LevelScale = z.infer<typeof LevelScale>;

/**
 * Spacing that imported text keeps from PowerPoint. When absent the
 * theme's spacing is used.
 */
const spacingFields = {
  /** Line height as a factor of the font size. */
  lineHeight: z.number().positive().optional(),
  /**
   * Space above a paragraph of each list level (0-4), as a factor of the
   * element's font size. The first paragraph never has space above it.
   */
  spaceBefore: z.array(z.number().min(0)).length(5).optional(),
  /**
   * Indents of each list level (0-4), as factors of the element's font
   * size: where the first line or its bullet starts, and where the text
   * starts. When absent the theme's indents are used.
   */
  indent: z
    .array(z.object({ start: z.number().min(0), text: z.number().min(0) }))
    .length(5)
    .optional(),
};

/** Margins between an edge and the text inside it, in stage pixels. */
export const Inset = z.object({
  l: z.number().min(0),
  t: z.number().min(0),
  r: z.number().min(0),
  b: z.number().min(0),
});
export type Inset = z.infer<typeof Inset>;

export const TEXT_ROLES = ['title', 'subtitle', 'heading', 'body', 'caption', 'number'] as const;
export const TextRole = z.enum(TEXT_ROLES);
export type TextRole = z.infer<typeof TextRole>;

/**
 * What a text box can follow: the number of the chapter its slide stands in,
 * or the chapter's name (`followChapters` in src/shared/layout/chapters.ts).
 */
export const TEXT_FIELDS = ['chapterNumber', 'chapterName'] as const;
export type TextField = (typeof TEXT_FIELDS)[number];

const textElement = z.object({
  ...elementBase,
  type: z.literal('text'),
  role: TextRole,
  content: RichText,
  /** Stage pixels. When absent the role's size from the theme is used. */
  fontSize: z.number().positive().optional(),
  /** Font size factor per list level (0-4). When absent the theme's is used. */
  levelScale: LevelScale.optional(),
  ...spacingFields,
  align: z.enum(['left', 'center', 'right']),
  valign: z.enum(['top', 'middle', 'bottom']),
  /** Optional override; must be allowed on the surface by the contrast table. */
  color: PaletteColor.optional(),
  /**
   * What the box is for, said where the slide is edited while nothing is
   * written in it (as in a layout or a template). Never shown to a student:
   * an empty box draws nothing in the HTML file, the video or on paper.
   */
  hint: z.string().optional(),
  /**
   * The box shows the number or the name of the chapter its slide stands
   * in, as a chapter page does. Its text is written by `followChapters`
   * after every change; what is drawn is only the text.
   */
  field: z.enum(TEXT_FIELDS).optional(),
});

export const Crop = z.object({ l: z.number(), t: z.number(), r: z.number(), b: z.number() });
export type Crop = z.infer<typeof Crop>;

export const MARK_STYLES = ['numbers', 'labels'] as const;
export type MarkStyle = (typeof MARK_STYLES)[number];

const imageElement = z.object({
  ...elementBase,
  type: z.literal('image'),
  asset: z.string(),
  /** Text alternative. Empty together with decorative=true for pure decoration. */
  alt: z.string(),
  decorative: z.boolean().optional(),
  /** Fractions (0..1) cut from each side of the source image. */
  crop: Crop.optional(),
  /**
   * "multiply" lets what lies under the picture show through, as PowerPoint
   * draws ink from its pen and highlighter.
   */
  blend: z.literal('multiply').optional(),
  /**
   * How the marks on this picture are drawn: numbered points that a legend
   * explains, or labels with a line to what they point at. Numbers when absent.
   */
  marks: z.enum(MARK_STYLES).optional(),
});

/**
 * A mark on a picture: something the lecturer points out in it. Marks are
 * elements of their own, so each can come in at a step and have "Lær mer"
 * content, but they belong to their picture: they follow it when it is
 * moved or resized, and go when it goes (src/shared/layout/marks.ts).
 *
 * With numbers, the mark is a numbered point: its box is the round mark,
 * `point` is its middle, and `text` is what the legend says about it. With
 * labels, the box is the label that shows `text`, and a line runs from it
 * to `point`.
 */
const markElement = z.object({
  ...elementBase,
  type: z.literal('mark'),
  /** The picture the mark belongs to. */
  on: z.string(),
  text: z.string(),
  /** What the mark points at, in stage pixels. */
  point: z.object({ x: z.number(), y: z.number() }),
  /**
   * The box of the picture when the mark was last put in place. When the
   * picture's box is another, `point` is moved the same way, and the mark's
   * own box is worked out from it anew.
   */
  anchor: z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() }),
  /** For a label: how far the middle of the label lies from `point`. */
  offset: z.object({ x: z.number(), y: z.number() }).optional(),
});

/** The list that explains the numbered marks of a picture. It writes itself from the marks. */
const legendElement = z.object({
  ...elementBase,
  type: z.literal('legend'),
  /** The picture whose marks it explains. */
  on: z.string(),
  /**
   * Where the picture's corner was when the legend was last put in place,
   * and how far from that corner the legend lay. When the picture has been
   * moved, the legend is put the same distance from it again.
   */
  anchor: z.object({ x: z.number(), y: z.number() }).optional(),
  offset: z.object({ x: z.number(), y: z.number() }).optional(),
});

/** The thinnest and thickest stroke a shape can be given. */
export const STROKE_WIDTH = { min: 1, max: 60 } as const;
/**
 * "sign" is a rectangle with a point on one side, like a road sign that
 * points the way (PowerPoint's "homePlate"). It points right, or left when
 * `flipH` is set. "curve" is a line through many points (`points`), as in a
 * line diagram; it is not drawn by hand, so it is not in the "Form" menu.
 */
export const SHAPE_GEOMETRIES = [
  'rect',
  'roundRect',
  'ellipse',
  'sign',
  'line',
  'arrow',
  'curve',
] as const;
const shapeElement = z.object({
  ...elementBase,
  type: z.literal('shape'),
  geometry: z.enum(SHAPE_GEOMETRIES),
  fill: PaletteColor.optional(),
  stroke: PaletteColor.optional(),
  /**
   * Thickness of a line, an arrow or an outline, in stage pixels. The head
   * of an arrow grows with it. When absent the theme's thickness is used.
   */
  strokeWidth: z.number().min(STROKE_WIDTH.min).max(STROKE_WIDTH.max).optional(),
  /**
   * For line and arrow without `points`: which diagonal of the box, and the
   * arrow direction. For sign: the point is on the left.
   */
  flipH: z.boolean().optional(),
  flipV: z.boolean().optional(),
  /**
   * For line and arrow: the element each end is fastened to, an element
   * with a box or another line or arrow. The end follows it wherever it
   * goes (`followFigures` in src/shared/layout/groups.ts). The head of an
   * arrow is at its end.
   */
  startAt: z.string().min(1).optional(),
  endAt: z.string().min(1).optional(),
  /**
   * For an end fastened to an element with a box: the fastening point it
   * lies at, the middle of one side. When absent the end lies by itself on
   * the edge, on the side that faces the line's next point.
   */
  startSide: z.enum(['top', 'right', 'bottom', 'left']).optional(),
  endSide: z.enum(['top', 'right', 'bottom', 'left']).optional(),
  /**
   * For an end fastened to another line: how far along that line's path it
   * lies, by length, from its start (0) to its end (1).
   */
  startAlong: z.number().min(0).max(1).optional(),
  endAlong: z.number().min(0).max(1).optional(),
  /**
   * For a curve: the points it runs through, each as fractions of the box
   * (x to the right, y down). `null` is a break: the curve stops there and
   * begins again at the next point.
   *
   * For a line or an arrow: the whole path, from its start (the first
   * point) to its end (the last), without breaks; the box is the smallest
   * that holds it. Without points a line is the diagonal of its box.
   */
  points: z.array(z.tuple([z.number(), z.number()]).nullable()).optional(),
  /** For a curve: a dot is drawn at each point. */
  dots: z.boolean().optional(),
  content: RichText.optional(),
  fontSize: z.number().positive().optional(),
  levelScale: LevelScale.optional(),
  ...spacingFields,
  /** Alignment of the shape's text. When absent it is centred. */
  align: z.enum(['left', 'center', 'right']).optional(),
  valign: z.enum(['top', 'middle', 'bottom']).optional(),
  /** Text running down (90) or up (270) inside the shape, which itself stays as it is. */
  textRotation: z.union([z.literal(90), z.literal(270)]).optional(),
  /** Margins between the shape's edge and its text, in stage pixels. When absent the theme's are used. */
  textInset: Inset.optional(),
  /**
   * What the shape is for, said where the slide is edited while nothing is
   * written in it (an empty box of a list). Never shown to a student: the
   * shape is drawn empty in the HTML file, the video and on paper.
   */
  hint: z.string().optional(),
});

const tableElement = z.object({
  ...elementBase,
  type: z.literal('table'),
  /** Relative column widths. */
  columns: z.array(z.number().positive()).min(1),
  headerRow: z.boolean(),
  /** Cells covered by a span of another cell are left out of their row. */
  rows: z.array(z.array(TableCell)).min(1),
  fontSize: z.number().positive().optional(),
  /** Margins inside each cell, in stage pixels. When absent the theme's are used. */
  cellInset: Inset.optional(),
  /**
   * The least height of each row, in stage pixels, as PowerPoint has it. A
   * row is taller when its text needs it. Rows without one are as tall as
   * their text.
   */
  rowHeights: z.array(z.number().min(0)).optional(),
  /** Line height as a factor of the font size. When absent the theme's is used. */
  lineHeight: z.number().positive().optional(),
  /**
   * Space above a paragraph of each list level (0-4) in a cell, as a factor
   * of the cell's font size. The first paragraph of a cell never has space
   * above it. When absent the theme's spacing is used.
   */
  spaceBefore: z.array(z.number().min(0)).length(5).optional(),
});

const videoElement = z.object({
  ...elementBase,
  type: z.literal('video'),
  source: VideoSource,
  /** Accessible name and visible caption. */
  title: z.string(),
  poster: z.string().optional(),
});

export const FIGURE_TEMPLATES = [
  'list',
  'process',
  'layers',
  'comparison',
  'timeAxis',
  'bars',
  'line',
  'network',
] as const;
export type FigureTemplate = (typeof FIGURE_TEMPLATES)[number];

/**
 * How the boxes of a list stand in its frame: below each other (as a list),
 * side by side (a row), in rows and columns (a grid), or round an ellipse
 * with an arrow from each to the next and from the last back to the first
 * (a cycle).
 */
export const LIST_ARRANGEMENTS = ['column', 'row', 'grid', 'cycle'] as const;
export type ListArrangement = (typeof LIST_ARRANGEMENTS)[number];

/**
 * One row of a figure's form: a box of a list or a process, a layer, a
 * column of a comparison, an event on a time axis.
 */
export const FigureItem = z.object({
  id: z.string().min(1),
  /** For a box of a list or a process, and a layer: its heading. For an event on a time axis: when it is. */
  text: z.string(),
  /**
   * For a box of a list or a process, and a layer: the text under its
   * heading, one line on each line. For a comparison: the points under the
   * heading, one on each line. For an event on a time axis: what it is.
   */
  detail: z.string().optional(),
  /**
   * For a row of a diagram: one number for each series, in the order of the
   * figure's `series`. `null` where nothing is written.
   */
  values: z.array(z.number().nullable()).optional(),
  /** For a row of a line diagram: where along the horizontal axis its points are. */
  x: z.number().nullable().optional(),
});
export type FigureItem = z.infer<typeof FigureItem>;

/**
 * One connection of a network: a line (or, with `arrow`, an arrow) from one
 * node to another, by the ids of their rows.
 */
export const FigureLink = z.object({
  id: z.string().min(1),
  from: z.string().min(1),
  to: z.string().min(1),
  arrow: z.boolean().optional(),
});
export type FigureLink = z.infer<typeof FigureLink>;

/** The shapes the nodes of a network can have. */
export const NODE_SHAPES = ['roundRect', 'ellipse', 'rect'] as const;
export type NodeShape = (typeof NODE_SHAPES)[number];

/** One series of a diagram: the bars of one colour, or one curve. */
export const FigureSeries = z.object({
  id: z.string().min(1),
  /** Shown in the legend. No legend entry when empty. */
  name: z.string(),
  /** The theme's colour for a series in this place when absent. */
  color: PaletteColor.optional(),
});
export type FigureSeries = z.infer<typeof FigureSeries>;

/**
 * A figure that draws itself from a form the lecturer fills in. The element
 * holds the form and the frame the figure fills; it shows nothing itself.
 * What is seen are ordinary shapes (and, on a time axis, text boxes), each
 * an element of its own that carries `of`, grouped with this one. They are made, laid out and taken away as
 * the form says, so they cannot be moved by hand until the figure is made
 * into a free one: then this element goes, and the shapes stay as a group.
 */
const figureElement = z.object({
  ...elementBase,
  type: z.literal('figure'),
  template: z.enum(FIGURE_TEMPLATES),
  items: z.array(FigureItem),
  /** For a list: how its boxes stand. Below each other when absent. */
  arrangement: z.enum(LIST_ARRANGEMENTS).optional(),
  /** For a process and a time axis: it runs across the frame, or down it. Across when absent. */
  direction: z.enum(['across', 'down']).optional(),
  /** The colour of the parts. The template's own when absent. */
  color: PaletteColor.optional(),
  /** Stage pixels, as the lecturer has chosen it. Otherwise `fittedSize`, or the template's own size. */
  fontSize: z.number().positive().optional(),
  /**
   * For a list, a process and layers whose lecturer has chosen no size: the
   * largest size, not above the template's own, at which the text of every
   * box fits it. It is found by measuring where the slide is edited, after
   * every change, and kept here, so that everything else draws the same
   * without measuring. The template's own size when absent.
   */
  fittedSize: z.number().positive().optional(),
  /**
   * For a diagram (bars, line): its series. The rows of the form (`items`)
   * are the names along the axis of a bar diagram (`text`), or the points
   * of a line diagram (`x`), each with a number for every series (`values`).
   */
  series: z.array(FigureSeries).optional(),
  /** For a diagram: what stands at the axes, with the unit the lecturer writes. */
  xTitle: z.string().optional(),
  yTitle: z.string().optional(),
  /**
   * For a diagram: where the axes begin and end, when the lecturer has said
   * so. Otherwise they follow the numbers (and bars always include zero).
   * The horizontal ones are for a line diagram only.
   */
  yMin: z.number().optional(),
  yMax: z.number().optional(),
  xMin: z.number().optional(),
  xMax: z.number().optional(),
  /** For a line diagram: a dot at each point. */
  dots: z.boolean().optional(),
  /**
   * For a line diagram: names stand along the horizontal axis instead of
   * numbers (the owner's choice, 26.11.2026). The rows then stand in the
   * order of the table, with the same distance between them, each over its
   * name (`text`), as PowerPoint's own line charts do. When absent, each
   * row's points stand where its `x` says.
   */
  along: z.literal('names').optional(),
  /**
   * For a network: its connections. The rows of the form (`items`) are its
   * nodes. The form says what there is; where each node stands, and how each
   * connection runs, is the lecturer's (the boxes and paths of the parts).
   */
  links: z.array(FigureLink).optional(),
  /** For a network: the shape of its nodes. Rounded rectangles when absent. */
  nodeShape: z.enum(NODE_SHAPES).optional(),
});

/**
 * A place for a picture that is not chosen yet, as in a layout or a
 * template. Where the slide is edited it is a frame that asks for a
 * picture; the picture that is chosen takes its place and its id, so steps
 * that brought the place in bring the picture in. A student sees nothing.
 */
const slotElement = z.object({
  ...elementBase,
  type: z.literal('slot'),
  /** What the picture is to show, said in the frame. */
  hint: z.string().optional(),
});

/**
 * The "+ Lær mer" button: an element whose only job is to open its `more`
 * content. The simple way in; any other element can carry `more` too.
 */
const deepDiveElement = z.object({
  ...elementBase,
  type: z.literal('deepdive'),
  /** Text on the button. The theme's "Lær mer" when empty. */
  label: z.string(),
});

export const QUIZ_FORMS = ['choice', 'trueFalse'] as const;
export type QuizForm = (typeof QUIZ_FORMS)[number];

/** One of the answers to choose from. One without text is not shown to the students. */
export const QuizOption = z.object({
  id: z.string().min(1),
  content: RichText,
  correct: z.boolean(),
});
export type QuizOption = z.infer<typeof QuizOption>;

/**
 * A question the students answer in the HTML file: one or more right among
 * several answers, or true or false. How many are right decides how it is
 * answered (src/shared/layout/quiz.ts). In the video, and when the lecturer
 * goes on, the right answer comes at a step of the kind "answer". What a
 * student answers is stored nowhere.
 */
const quizElement = z.object({
  ...elementBase,
  type: z.literal('quiz'),
  form: z.enum(QUIZ_FORMS),
  question: RichText,
  /** For 'choice'. Kept, and not shown, while the form is 'trueFalse'. */
  options: z.array(QuizOption),
  /** For 'trueFalse': whether what is said is true. Absent until the lecturer has said so. */
  answer: z.boolean().optional(),
  /** Shown with the right answer. */
  explanation: RichText.optional(),
  /** The size of the answers, in stage pixels; the question is larger. `QUIZ_FONT_SIZE` when absent. */
  fontSize: z.number().positive().optional(),
});

/**
 * An element as it is drawn inside a "Lær mer" box, as a part of a figure
 * fetched from a slide: any element that only shows something. It has no
 * "Lær mer" content of its own, and it is not a video, a quiz or a
 * "+ Lær mer" button.
 */
export const DrawnElement = z.discriminatedUnion('type', [
  textElement,
  imageElement,
  shapeElement,
  tableElement,
  markElement,
  legendElement,
  figureElement,
]);
export type DrawnElement = z.infer<typeof DrawnElement>;

// ---------- "Lær mer": content that elaborates on an element ----------

const blockId = z.string().min(1);

/** One building block of the panel that opens when a student asks for more. */
export const MoreBlock = z.discriminatedUnion('kind', [
  z.object({ id: blockId, kind: z.literal('heading'), text: z.string() }),
  z.object({ id: blockId, kind: z.literal('text'), content: RichText }),
  z.object({
    id: blockId,
    kind: z.literal('image'),
    asset: z.string(),
    alt: z.string(),
    caption: z.string().optional(),
  }),
  z.object({
    id: blockId,
    kind: z.literal('video'),
    source: VideoSource,
    title: z.string(),
    /** Still picture shown before a web video is fetched. */
    poster: z.string().optional(),
  }),
  z.object({
    id: blockId,
    kind: z.literal('table'),
    columns: z.array(z.number().positive()).min(1),
    headerRow: z.boolean(),
    rows: z.array(z.array(TableCell)).min(1),
  }),
  /** A web page shown inside the panel, fetched only when the student asks for it. */
  z.object({ id: blockId, kind: z.literal('embed'), url: z.string(), title: z.string() }),
  /**
   * A figure fetched from a slide (the owner's choice, 25.11.2026): a copy
   * of its elements, standing where they stood on the slide. `frame` is the
   * part of the slide they fill; the box shows that part, as wide as the box
   * allows. The copy is its own: the slide can change, or go, without it.
   */
  z.object({
    id: blockId,
    kind: z.literal('figure'),
    elements: z.array(DrawnElement).min(1),
    frame: z.object({
      x: z.number(),
      y: z.number(),
      w: z.number().positive(),
      h: z.number().positive(),
    }),
    /** What the figure shows, for those who cannot see it. Its own text is read as well. */
    alt: z.string(),
    caption: z.string().optional(),
  }),
]);
export type MoreBlock = z.infer<typeof MoreBlock>;
export type MoreBlockKind = MoreBlock['kind'];

export const MORE_CORNERS = ['tr', 'tl', 'br', 'bl'] as const;

export const More = z.object({
  /** Heading of the panel, and the name of the mark for screen readers. */
  title: z.string(),
  blocks: z.array(MoreBlock),
  /** Which corner of the element carries the "+" mark. Top right when absent. */
  corner: z.enum(MORE_CORNERS).optional(),
});
export type More = z.infer<typeof More>;

/** "Lær mer" content attached to an element. Any element can have it. */
const withMore = { more: More.optional() };

export const TextElement = textElement.extend(withMore);
export type TextElement = z.infer<typeof TextElement>;
export const ImageElement = imageElement.extend(withMore);
export type ImageElement = z.infer<typeof ImageElement>;
export const MarkElement = markElement.extend(withMore);
export type MarkElement = z.infer<typeof MarkElement>;
export const LegendElement = legendElement.extend(withMore);
export type LegendElement = z.infer<typeof LegendElement>;
export const ShapeElement = shapeElement.extend(withMore);
export type ShapeElement = z.infer<typeof ShapeElement>;
export const TableElement = tableElement.extend(withMore);
export type TableElement = z.infer<typeof TableElement>;
export const VideoElement = videoElement.extend(withMore);
export type VideoElement = z.infer<typeof VideoElement>;
export const FigureElement = figureElement.extend(withMore);
export type FigureElement = z.infer<typeof FigureElement>;
export const DeepDiveElement = deepDiveElement.extend(withMore);
export type DeepDiveElement = z.infer<typeof DeepDiveElement>;
export const QuizElement = quizElement.extend(withMore);
export type QuizElement = z.infer<typeof QuizElement>;
export const SlotElement = slotElement.extend(withMore);
export type SlotElement = z.infer<typeof SlotElement>;

export const Element = z.discriminatedUnion('type', [
  TextElement,
  ImageElement,
  ShapeElement,
  TableElement,
  VideoElement,
  DeepDiveElement,
  MarkElement,
  LegendElement,
  FigureElement,
  QuizElement,
  SlotElement,
]);
export type Element = z.infer<typeof Element>;
export type ElementType = Element['type'];

// ---------- Timeline ----------

/**
 * How an element comes in at a step (the owner's choices, 26.11.2026):
 * - "appear": it is there at once.
 * - "fade": it tones in, and glides up the last bit to its place.
 * - "slide": it glides in from the left.
 * - "grow": it grows out to its size; a bar of a diagram grows from the axis.
 * - "draw": a line, an arrow or a curve is drawn from its start to its end.
 * - "count": a number in a text counts up from zero.
 * The program proposes the one that suits the element, and the lecturer can
 * choose another (`src/shared/layout/steps.ts`).
 */
export const STEP_EFFECTS = ['appear', 'fade', 'slide', 'grow', 'draw', 'count'] as const;
export type StepEffect = (typeof STEP_EFFECTS)[number];
export const StepAction = z.object({
  target: z.string(),
  effect: z.enum(STEP_EFFECTS),
  /** Seconds. */
  duration: z.number().min(0),
  delay: z.number().min(0).optional(),
});
export type StepAction = z.infer<typeof StepAction>;

/** What a step does, other than bringing something in. */
export const STEP_KINDS = ['mark', 'hide', 'zoom', 'answer'] as const;
export type StepKind = (typeof STEP_KINDS)[number] | 'show';

/**
 * A step is "now this happens". In HTML a key press goes to the next step;
 * in video and in "Spill av" each step has a time, `at`, in seconds from the
 * start of the scene.
 *
 * Without `kind` a step brings its elements in; elements that no such step
 * brings in are visible from the start. A step can instead do one of four
 * other things (the owner's choices, 26.11 and 20.12.2026):
 * - "mark": its elements are marked, until the next step comes.
 * - "hide": its elements go away. A later step can bring them in again.
 * - "zoom": the picture glides in on a part of the slide (`zoom`), or out
 *   to the whole slide again (no `zoom`). Such a step has no elements.
 * - "answer": the right answers of its quizzes are shown. It holds nothing
 *   but quizzes.
 */
export const Step = z.object({
  id: z.string().min(1),
  at: z.number().min(0).optional(),
  actions: z.array(StepAction),
  kind: z.enum(STEP_KINDS).optional(),
  /**
   * For a zoom step: the part of the slide that comes to fill the picture,
   * in stage pixels, in the shape of the slide. The whole slide when absent.
   */
  zoom: z
    .object({ x: z.number(), y: z.number(), w: z.number().positive(), h: z.number().positive() })
    .optional(),
  /** For a zoom step: how many seconds the glide takes. */
  seconds: z.number().min(0).optional(),
});
export type Step = z.infer<typeof Step>;

// ---------- Sound ----------

/**
 * One piece of a slide's sound track. A track is a list of clips played one
 * after the other. Editing never changes a recording: a cut only changes
 * which parts of it the clips point at, so everything can be undone.
 */
export const AudioClip = z.discriminatedUnion('kind', [
  z.object({
    id: z.string().min(1),
    kind: z.literal('sound'),
    /** A sound asset: mono WAV, 48 kHz, 16 bit. */
    asset: z.string(),
    /** The part of the recording that is played, in seconds from its start. */
    from: z.number().min(0),
    to: z.number().positive(),
  }),
  /** Silence: the picture stands while nothing is said. */
  z.object({ id: z.string().min(1), kind: z.literal('pause'), duration: z.number().positive() }),
]);
export type AudioClip = z.infer<typeof AudioClip>;

/** Limits of the loudness change of a slide, in decibels. */
export const GAIN_DB = { min: -18, max: 18 } as const;

export const SceneAudio = z.object({
  clips: z.array(AudioClip),
  /** Loudness change for the whole slide, in decibels. 0 when absent. */
  gain: z.number().min(GAIN_DB.min).max(GAIN_DB.max).optional(),
});
export type SceneAudio = z.infer<typeof SceneAudio>;

/**
 * Something the lecturer did on a slide while reading it in, other than
 * going on to the next step: a "Lær mer" box that was opened or closed, a
 * video that was started or stopped. `at` is seconds from the start of the
 * slide, like the time of a step. The video export and "Spill av" do the
 * same things at the same times.
 */
export const SceneEvent = z.discriminatedUnion('kind', [
  /** The "Lær mer" box of an element pops out. */
  z.object({
    id: z.string().min(1),
    at: z.number().min(0),
    kind: z.literal('more-open'),
    element: z.string(),
  }),
  /** The box that is open is put away. */
  z.object({ id: z.string().min(1), at: z.number().min(0), kind: z.literal('more-close') }),
  /**
   * A video file starts playing: a video element on the slide, or (with
   * `block`) a video inside the element's "Lær mer" box.
   */
  z.object({
    id: z.string().min(1),
    at: z.number().min(0),
    kind: z.literal('video-play'),
    element: z.string(),
    block: z.string().optional(),
    /** Where in the film it starts, in seconds. */
    from: z.number().min(0),
    /** The length of the film, so the clock knows when it has run out. */
    duration: z.number().positive(),
  }),
  z.object({
    id: z.string().min(1),
    at: z.number().min(0),
    kind: z.literal('video-pause'),
    element: z.string(),
    block: z.string().optional(),
  }),
  /**
   * The camera circle is moved: from this time it glides to a new place.
   * `x` and `y` are the centre of the circle, in stage pixels.
   */
  z.object({
    id: z.string().min(1),
    at: z.number().min(0),
    kind: z.literal('camera-move'),
    x: z.number(),
    y: z.number(),
  }),
]);
export type SceneEvent = z.infer<typeof SceneEvent>;

export const CAMERA_SIZES = ['small', 'medium', 'large'] as const;
export type CameraSize = (typeof CAMERA_SIZES)[number];

/**
 * Where the camera circle (the film of the lecturer's face) stands when the
 * slide begins. The film itself belongs to the recording, not to the slide.
 */
export const CameraPlace = z.object({
  /** The centre of the circle, in stage pixels. */
  x: z.number(),
  y: z.number(),
  size: z.enum(CAMERA_SIZES),
  /** The circle is not shown on this slide, though it was filmed. */
  hidden: z.boolean().optional(),
});
export type CameraPlace = z.infer<typeof CameraPlace>;

/**
 * A piece of sound on one of the lecture's own tracks (music, other sound).
 * Unlike a slide's voice it belongs to the whole lecture and may run on
 * over several slides. It is fastened to a slide and a time on it, so it
 * follows along when slides are moved or change length.
 */
export const TrackClip = z.object({
  id: z.string().min(1),
  /** A sound asset: mono WAV, 48 kHz, 16 bit. */
  asset: z.string(),
  /** The slide it starts on, and how many seconds into that slide. */
  scene: z.string(),
  offset: z.number().min(0),
  /** The part of the file that is played, in seconds from its start. */
  from: z.number().min(0),
  to: z.number().positive(),
  /** Loudness change in decibels. 0 when absent. */
  gain: z.number().min(GAIN_DB.min).max(GAIN_DB.max).optional(),
  /** Seconds over which it comes in from, and goes out to, silence. */
  fadeIn: z.number().min(0).max(30).optional(),
  fadeOut: z.number().min(0).max(30).optional(),
});
export type TrackClip = z.infer<typeof TrackClip>;

export const TRACK_NAMES = ['music', 'sound'] as const;
export type TrackName = (typeof TRACK_NAMES)[number];

// ---------- Scenes ----------

export const IMPORT_WARNING_CODES = [
  'smartart',
  'chart',
  'animation',
  'image-format',
  'embedded-object',
  'media',
  'hidden',
  'background',
  'geometry',
  'text',
  'other',
] as const;
export const ImportWarning = z.object({
  code: z.enum(IMPORT_WARNING_CODES),
  /** Norwegian bokmål, shown to the owner in the import report. */
  message: z.string(),
});
export type ImportWarning = z.infer<typeof ImportWarning>;

export const SCENE_KINDS = ['title', 'section', 'content', 'closing'] as const;
export const SceneKind = z.enum(SCENE_KINDS);
export type SceneKind = z.infer<typeof SceneKind>;

export const Scene = z.object({
  id: z.string().min(1),
  /** Shown in the overview and table of contents. */
  title: z.string(),
  kind: SceneKind,
  /** Override of the theme's surface for this kind of scene. */
  background: Surface.optional(),
  /** Show the pair of overlapping brand shapes (title and section scenes). */
  decoration: z.boolean(),
  /** Which of the theme's shape pairs to use. */
  shapeVariant: z.number().int().min(0),
  showLogo: z.boolean(),
  /** Back to front. */
  elements: z.array(Element),
  timeline: z.array(Step),
  /** Voice-over manuscript; comes from the PPTX notes on import. */
  script: z.string(),
  /**
   * The slide's sound track. Its length is the length of the slide in
   * video and in "Spill av". A slide without one stands for a default time.
   */
  audio: SceneAudio.optional(),
  /**
   * The slide plays the brand's closing animation by itself when it is
   * shown: once, without controls and without sound. The film is the
   * owner's own file, kept in the program's settings like the logo and
   * never in a project; only its length, in seconds, is stored here.
   */
  closingAnimation: z.object({ seconds: z.number().positive().max(120) }).optional(),
  /**
   * How long the slide stands in video and in "Spill av" when it has no
   * sound, in seconds. Without it, a default time with a little for each
   * step. Not used on a repeat or a slide that plays the closing animation.
   */
  seconds: z.number().min(0.5).max(600).optional(),
  /**
   * The slide is left out of the video, the GIF and "Spill av", and takes no
   * time; a student who turns the pages of the HTML file by hand still sees
   * it. Set by the lecturer, and by a recording that jumped over the slide.
   */
  skip: z.boolean().optional(),
  /** What was opened and played while the slide was read in, in order of time. */
  events: z.array(SceneEvent).optional(),
  /** Where the camera circle stands on this slide, when a recording of it has a film. */
  camera: CameraPlace.optional(),
  /**
   * A chapter begins on this slide, and this is its name. Chapters come from
   * the sections of a PowerPoint file and the bookmarks of a PDF, and the
   * owner can make, rename and remove them.
   */
  chapter: z.string().optional(),
  /**
   * The slide is another slide shown once more: while recording, the
   * lecturer went back to it. It stands in the list where that happened, so
   * video and "Spill av" show what the lecturer did, in that order. What it
   * shows (elements, steps, surface) is always that of the slide it repeats
   * (`followRepeats` in src/shared/layout/repeats.ts); its sound, the times
   * of its steps, its events, its manuscript and the place of the camera
   * circle are its own. `shown` holds the steps that were already on the
   * slide when the lecturer came back to it.
   */
  repeat: z.object({ of: z.string().min(1), shown: z.array(z.string()) }).optional(),
  imported: z
    .object({ slide: z.number().int().min(1), warnings: z.array(ImportWarning) })
    .optional(),
});
export type Scene = z.infer<typeof Scene>;

// ---------- Project ----------

/** The styles, in the order they are offered. */
export const THEME_STYLES = ['lys', 'mork', 'ren', 'egen'] as const;
export const ThemeStyle = z.enum(THEME_STYLES);
export type ThemeStyle = z.infer<typeof ThemeStyle>;
/** What a new project has until the lecturer says otherwise. */
export const DEFAULT_STYLE: ThemeStyle = 'lys';

/** A colour as it is kept: always six digits and small letters, so the same colour is the same text. */
const HexColor = z.string().regex(/^#[0-9a-f]{6}$/);
/**
 * What the lecturer chooses in a style of their own. All the other colours
 * are worked out from these (src/shared/theme/own.ts), so that text can
 * always be read.
 */
export const OwnStyle = z.object({
  ground: z.enum(['light', 'dark']),
  /** The main colour. */
  main: HexColor,
  /** The colour to highlight with. */
  accent: HexColor,
  /** The typeface of titles and large numbers: without or with serifs. */
  type: z.enum(['sans', 'serif']),
});
export type OwnStyle = z.infer<typeof OwnStyle>;

/**
 * The style of a project. `own` is kept when another style is chosen, so the
 * lecturer can come back to it; 'egen' without it has the values an own style
 * starts with (`OWN_START`).
 */
export const ProjectTheme = z.object({ style: ThemeStyle, own: OwnStyle.optional() });
export type ProjectTheme = z.infer<typeof ProjectTheme>;

/** Who made a picture or video, and on what terms it may be used. */
export const Credit = z.object({
  /** Title of the work. */
  title: z.string().optional(),
  author: z.string().optional(),
  /** Short name of the licence, such as "CC BY-SA 4.0". */
  license: z.string().optional(),
  licenseUrl: z.string().optional(),
  /** The page that describes the work (for Wikimedia Commons, its file page). */
  sourceUrl: z.string().optional(),
  /** The licence demands that author and licence are shown; the credit cannot be removed. */
  required: z.boolean().optional(),
});
export type Credit = z.infer<typeof Credit>;

export const Asset = z.object({
  /**
   * 'camera' is a film of the lecturer's face, taken while a slide was read
   * in: square, without sound, 30 pictures a second. It is shown only as the
   * camera circle, never as a video the owner can put on a slide.
   */
  kind: z.enum(['image', 'video', 'audio', 'camera']),
  /** Path relative to the project folder, always inside media/. */
  file: z.string().regex(/^media\/[A-Za-z0-9._-]+$/),
  mime: z.string(),
  bytes: z.number().int().min(0),
  /** Original file name, for the owner's reference. */
  name: z.string().optional(),
  credit: Credit.optional(),
  /**
   * On a recording: the film that was taken with it (a 'camera' asset), and
   * how many seconds into the recording the film's first picture belongs.
   * Every clip that points into the recording shows the same part of the film.
   */
  camera: z.object({ asset: z.string(), offset: z.number() }).optional(),
});
export type Asset = z.infer<typeof Asset>;

export const Project = z.object({
  format: z.literal(FORMAT_NAME),
  version: z.literal(FORMAT_VERSION),
  meta: z.object({
    title: z.string(),
    course: z.string().optional(),
    author: z.string().optional(),
    /** Language of the player's own buttons and help texts. */
    language: z.enum(['nb', 'en']),
  }),
  /**
   * How the slides look: 'lys' and 'mork' are the neutral styles, light and
   * dark, 'ren' is USN's, and 'egen' is the lecturer's own. Nothing else in
   * the project depends on it. Projects from before format 21 all have USN's.
   */
  theme: ProjectTheme,
  /**
   * The shape of the slides, chosen when the project is made: 'portrait'
   * for upright slides (9:16, a stage of 1080 x 1920). Absent: lying (16:9,
   * 1920 x 1080), as every project before format 19.
   */
  orientation: z.literal('portrait').optional(),
  export: z.object({
    /**
     * Keep the manuscript in the HTML file, so that the file can be edited on
     * another machine too. It is never shown there.
     */
    keepScript: z.boolean(),
  }),
  /** Choices for the video export. Defaults apply when absent. */
  video: z
    .object({
      /** Between slides: a clean cut, or a short fade. */
      transition: z.enum(['cut', 'fade']),
      /** Even out the loudness of the whole video when it is exported. */
      evenLoudness: z.boolean(),
      /** End the video with slides that list the picture credits. */
      credits: z.boolean(),
      /** Lower the music while someone speaks. On when absent. */
      duckMusic: z.boolean().optional(),
    })
    .optional(),
  /**
   * Sound that belongs to the whole lecture: music, which is lowered while
   * someone speaks, and other sound. The voice is not here; it belongs to
   * each slide.
   */
  tracks: z.object({ music: z.array(TrackClip), sound: z.array(TrackClip) }).optional(),
  assets: z.record(z.string(), Asset),
  scenes: z.array(Scene),
});
export type Project = z.infer<typeof Project>;

/** Parses and validates a project read from disk. Throws with a readable message. */
export function parseProject(data: unknown): Project {
  const head = z.object({ format: z.string(), version: z.number() }).safeParse(data);
  if (!head.success || head.data.format !== FORMAT_NAME) {
    throw new Error('Fila er ikke et Lysark-prosjekt.');
  }
  if (head.data.version > FORMAT_VERSION) {
    throw new Error(`Fila er laget med en nyere utgave av Lysark (format ${head.data.version}).`);
  }
  const result = Project.safeParse(migrateProject(data, FORMAT_VERSION));
  if (!result.success) {
    const first = result.error.issues[0];
    const where = first ? first.path.join('.') : '';
    throw new Error(`Prosjektfila er skadet (${where}: ${first?.message ?? 'ukjent feil'}).`);
  }
  return result.data;
}
