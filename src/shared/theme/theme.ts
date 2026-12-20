// The theme: everything about how content looks. Content never stores
// fonts, sizes or surface colours; it asks the theme.
import { orientationOf, stageFor, type Orientation, type Stage } from '../format/constants';
import {
  type OwnStyle,
  type PaletteColor,
  type Project,
  type Scene,
  type SceneKind,
  type Surface,
  type TextRole,
  type ThemeStyle,
} from '../format/schema';
import {
  NEUTRAL_DARK,
  NEUTRAL_DARK_NAMES,
  NEUTRAL_LIGHT,
  NEUTRAL_LIGHT_NAMES,
  USN_COLORS,
  USN_NAMES,
  type ColorNames,
  type ThemeColors,
} from './colors';
import { allowedTextColors, isLargeText } from './contrast';
import { OWN_NAMES, OWN_START, contrast, difference, ownColors } from './own';
import { isDarkSurface, rgbTriple } from './palette';

export interface RoleStyle {
  font: 'title' | 'body';
  /** Stage pixels. */
  size: number;
  weight: 400 | 700;
  lineHeight: number;
}

export interface Theme {
  id: ThemeStyle;
  /** What each colour name looks like, by what it is used for. */
  colors: ThemeColors;
  /**
   * On a dark style: the colours of what stands on a picture or a video.
   * Pictures do not change with the style, so neither does what is read on them.
   */
  onPicture?: ThemeColors;
  /** In the lecturer's own style: the colour to highlight with, as the lecturer chose it. */
  highlight?: string;
  /** What the colours are called in the interface. */
  colorNames: ColorNames;
  /** USN's logo and brand shapes are shown where a slide asks for them. */
  brand: boolean;
  /** The shape this theme is laid out for. */
  orientation: Orientation;
  /** The stage of that shape, in stage pixels. */
  stage: Stage;
  fonts: { title: string; body: string };
  /**
   * How large the title font is drawn, of the size a title says. Sizes are
   * given for the font of USN's style; a wider font is drawn smaller, so a
   * title takes the room it took there and breaks in the same places.
   */
  titleFit: number;
  /** The brand's 8 column grid. */
  grid: {
    columns: number;
    marginX: number;
    marginTop: number;
    /** Leaves room for the logo below the content. */
    marginBottom: number;
    gutter: number;
  };
  roles: Record<TextRole, RoleStyle>;
  /** The title role is larger on title, section and closing scenes. */
  titleSceneScale: number;
  /** Font size factor per list level. */
  levelScale: number[];
  surfaces: Record<SceneKind, Surface>;
  logo: { height: number; marginX: number; marginBottom: number };
  shape: { strokeWidth: number; cornerRadius: number };
  /** Where the pair of brand shapes sits on title and section scenes. */
  decoration: { x: number; y: number; w: number; h: number };
  /**
   * How many columns things take from the left margin: the title and
   * subtitle of a title or section scene, a new text box, a new table.
   */
  span: { front: number; text: number; table: number };
  /** Where the title and subtitle of a title or section scene stand (y and height). */
  front: { title: { y: number; h: number }; subtitle: { y: number; h: number } };
}

// The title font is never bold (brand manual): weight comes from size.
export const THEME_REN: Theme = {
  id: 'ren',
  colors: USN_COLORS,
  colorNames: USN_NAMES,
  brand: true,
  orientation: 'landscape',
  stage: stageFor('landscape'),
  fonts: {
    title: "'Liberation Serif', 'Times New Roman', Times, serif",
    body: "'Liberation Sans', Arial, Helvetica, sans-serif",
  },
  titleFit: 1,
  grid: { columns: 8, marginX: 120, marginTop: 96, marginBottom: 150, gutter: 24 },
  roles: {
    title: { font: 'title', size: 80, weight: 400, lineHeight: 1.1 },
    subtitle: { font: 'body', size: 44, weight: 400, lineHeight: 1.25 },
    heading: { font: 'body', size: 40, weight: 700, lineHeight: 1.25 },
    body: { font: 'body', size: 36, weight: 400, lineHeight: 1.35 },
    caption: { font: 'body', size: 24, weight: 400, lineHeight: 1.35 },
    number: { font: 'title', size: 160, weight: 400, lineHeight: 1 },
  },
  titleSceneScale: 1.5,
  levelScale: [1, 0.9, 0.82, 0.76, 0.72],
  surfaces: { title: 'lilla', section: 'lilla', content: 'lysBeige', closing: 'lilla' },
  logo: { height: 56, marginX: 120, marginBottom: 44 },
  shape: { strokeWidth: 6, cornerRadius: 28 },
  // The left edge is the start of the sixth column, so text in the five left
  // columns never touches the shapes.
  decoration: { x: 1185, y: 185, w: 680, h: 680 },
  span: { front: 5, text: 5, table: 6 },
  front: { title: { y: 220, h: 360 }, subtitle: { y: 620, h: 220 } },
};

/**
 * The same theme laid out for an upright slide (1080 x 1920): the same
 * colours, typefaces, sizes, shapes and margins. The width holds four
 * columns instead of eight. On title and section slides the brand shapes
 * stand in the lower half, at the right margin, above the logo, so the
 * title has the upper half to itself.
 */
export const THEME_REN_UPRIGHT: Theme = {
  ...THEME_REN,
  orientation: 'portrait',
  stage: stageFor('portrait'),
  grid: { ...THEME_REN.grid, columns: 4 },
  decoration: { x: 280, y: 1010, w: 680, h: 680 },
  span: { front: 4, text: 4, table: 4 },
  front: { title: { y: 300, h: 460 }, subtitle: { y: 800, h: 180 } },
};

/**
 * A neutral style: USN's style without what is USN's. It has its own
 * colours, one typeface for everything, and neither logo nor brand shapes.
 * Where things stand, and how large, is the same, so a project can change
 * style at any time without anything on the slides being moved.
 */
function neutral(
  base: Theme,
  style: Pick<Theme, 'id' | 'colors' | 'colorNames'> & Partial<Pick<Theme, 'onPicture'>>,
): Theme {
  return {
    ...base,
    ...style,
    brand: false,
    fonts: { title: base.fonts.body, body: base.fonts.body },
    // Bold Liberation Sans is up to a fifth wider than Liberation Serif.
    titleFit: 0.83,
    roles: {
      ...base.roles,
      title: { ...base.roles.title, weight: 700 },
      number: { ...base.roles.number, weight: 700 },
    },
    surfaces: { title: 'indigo', section: 'indigo', content: 'hvit', closing: 'indigo' },
  };
}

/** What the styles are called in the interface. */
export const STYLE_NAMES: Record<ThemeStyle, string> = {
  lys: 'Lys',
  mork: 'Mørk',
  ren: 'USN',
  egen: 'Egen stil',
};

const LIGHT_STYLE = {
  id: 'lys',
  colors: NEUTRAL_LIGHT,
  colorNames: NEUTRAL_LIGHT_NAMES,
} as const;
const DARK_STYLE = {
  id: 'mork',
  colors: NEUTRAL_DARK,
  colorNames: NEUTRAL_DARK_NAMES,
  onPicture: NEUTRAL_LIGHT,
} as const;

const THEMES: Record<Exclude<ThemeStyle, 'egen'>, Record<Orientation, Theme>> = {
  ren: { landscape: THEME_REN, portrait: THEME_REN_UPRIGHT },
  lys: {
    landscape: neutral(THEME_REN, LIGHT_STYLE),
    portrait: neutral(THEME_REN_UPRIGHT, LIGHT_STYLE),
  },
  mork: {
    landscape: neutral(THEME_REN, DARK_STYLE),
    portrait: neutral(THEME_REN_UPRIGHT, DARK_STYLE),
  },
};

/**
 * The lecturer's own style: a neutral style in the lecturer's colours. The
 * slides that begin something have the main colour as their ground. With
 * serifs, titles and large numbers are drawn as USN's are, and the rest in
 * Liberation Sans: there is no bold Liberation Serif in the program, and what
 * is bold in a text must be seen to be.
 */
function ownLook(base: Theme, own: OwnStyle, colors: Pick<Theme, 'colors' | 'onPicture'>): Theme {
  const look: Theme = {
    ...neutral(base, { id: 'egen', colorNames: OWN_NAMES[own.ground], ...colors }),
    highlight: own.accent,
    surfaces: { title: 'lilla', section: 'lilla', content: 'hvit', closing: 'lilla' },
  };
  return own.type === 'sans'
    ? look
    : { ...look, fonts: base.fonts, titleFit: base.titleFit, roles: base.roles };
}

/**
 * The own styles that were used last, by their values: the same values give
 * the same object, which is what those who ask go by to know that nothing has
 * changed. A colour that is dragged makes many, so only a few are kept.
 */
const ownThemes = new Map<string, Record<Orientation, Theme>>();
const OWN_KEPT = 12;

function ownTheme(own: OwnStyle): Record<Orientation, Theme> {
  const key = [own.ground, own.main, own.accent, own.type].join(' ');
  let themes = ownThemes.get(key);
  if (!themes) {
    const light = ownColors({ ...own, ground: 'light' }).colors;
    const colors =
      own.ground === 'dark'
        ? { colors: ownColors(own).colors, onPicture: light }
        : { colors: light };
    themes = {
      landscape: ownLook(THEME_REN, own, colors),
      portrait: ownLook(THEME_REN_UPRIGHT, own, colors),
    };
  }
  // Last in the row is used last.
  ownThemes.delete(key);
  ownThemes.set(key, themes);
  if (ownThemes.size > OWN_KEPT) ownThemes.delete(ownThemes.keys().next().value!);
  return themes;
}

/** The theme of a project: its style, laid out for the shape of its slides. */
export function getTheme(project: Pick<Project, 'theme' | 'orientation'>): Theme {
  const { style, own } = project.theme;
  const themes = style === 'egen' ? ownTheme(own ?? OWN_START) : THEMES[style];
  return themes[orientationOf(project)];
}

/**
 * The style for what is drawn with style sheets (marks on pictures, and the
 * "Lær mer" box). The style sheets hold the values of USN's style, so that
 * style sets nothing.
 */
export function themeVars(theme: Theme): Record<string, string> {
  if (theme.id === 'ren') return {};
  const { area, line, text } = theme.colors;
  // Marks stand on pictures.
  const onPicture = (theme.onPicture ?? theme.colors).area;
  const mark = markColors(theme, 'hvit');
  return {
    '--ls-point': onPicture.oransje,
    '--ls-edge': onPicture.indigo,
    '--ls-accent': onPicture.lilla,
    '--ls-box': area.hvit,
    '--ls-box-text': text.sort,
    '--ls-box-rule': line.sort,
    '--ls-box-accent': text.lilla,
    '--ls-box-fill': area.lilla,
    '--ls-box-mark': mark.field,
    ...(theme.highlight ? { '--ls-box-mark-text': mark.text } : {}),
    '--ls-box-shadow': theme.onPicture
      ? 'rgba(0, 0, 0, 0.6)'
      : `rgba(${rgbTriple(area.indigo)}, 0.34)`,
    '--ls-box-plate': theme.onPicture ? onPicture.hvit : 'transparent',
    '--ls-title-font': theme.fonts.title,
    '--ls-title-weight': String(theme.roles.title.weight),
    '--ls-title-fit': String(theme.titleFit),
  };
}

/** Gives an element the values of `themeVars`. */
export function setThemeVars(el: HTMLElement, theme: Theme): void {
  for (const [name, value] of Object.entries(themeVars(theme))) el.style.setProperty(name, value);
}

export function sceneSurface(theme: Theme, scene: Pick<Scene, 'kind' | 'background'>): Surface {
  return scene.background ?? theme.surfaces[scene.kind];
}

/** Font size a text role gets in a given kind of scene, before overrides. */
export function roleFontSize(theme: Theme, role: TextRole, kind: SceneKind): number {
  const base = theme.roles[role].size;
  return role === 'title' && kind !== 'content' ? Math.round(base * theme.titleSceneScale) : base;
}

/** The size text is drawn in, when the size it has been given is `size`. */
export function drawnFontSize(theme: Theme, role: TextRole, size: number): number {
  if (theme.titleFit === 1 || theme.roles[role].font !== 'title') return size;
  return Number((size * theme.titleFit).toFixed(2));
}

const TITLE_PREFERENCE: PaletteColor[] = ['lilla', 'hvit', 'indigo', 'sort'];
const BODY_PREFERENCE: PaletteColor[] = ['sort', 'hvit', 'indigo'];

/**
 * Default text colour for a role on a background, always one the brand's
 * contrast table allows for that size.
 */
export function defaultTextColor(
  theme: Theme,
  background: PaletteColor,
  role: TextRole,
  fontSize: number,
): PaletteColor {
  const large = isLargeText(fontSize, theme.roles[role].weight === 700);
  const allowed = allowedTextColors(background, large);
  const preference = role === 'title' || role === 'number' ? TITLE_PREFERENCE : BODY_PREFERENCE;
  return preference.find((c) => allowed.includes(c)) ?? allowed[0]!;
}

/**
 * The colours of marked text on a surface: the field, and the text on it. In
 * a style of the lecturer's own the field is the colour to highlight with
 * itself, dark ground or light: the text on it is dark or white, whichever
 * can be read. Where such a field would not be seen (in a shape of that same
 * colour) it is the weaker one.
 */
export function markColors(
  theme: Pick<Theme, 'colors' | 'highlight'>,
  surface: PaletteColor,
): { field: string; text: string } {
  const { area, text } = theme.colors;
  const { highlight } = theme;
  if (highlight) {
    const seen = difference(highlight, area[surface]);
    if (seen < 0.08 && difference(area.mediumSyregronn, area[surface]) > seen) {
      return { field: area.mediumSyregronn, text: text.sort };
    }
    const readable = [NEUTRAL_LIGHT.text.sort, '#ffffff', '#000000'];
    return { field: highlight, text: readable.find((c) => contrast(highlight, c) >= 4.5)! };
  }
  return surface === 'lilla' || surface === 'indigo' || surface === 'sort'
    ? { field: area.syregronn, text: text.indigo }
    : { field: area.mediumSyregronn, text: text.sort };
}

/** Left and right edge of each of the grid's columns, in stage pixels. */
export function columnEdges(theme: Theme): { starts: number[]; ends: number[] } {
  const { columns, marginX, gutter } = theme.grid;
  const width = (theme.stage.width - 2 * marginX - (columns - 1) * gutter) / columns;
  const starts: number[] = [];
  const ends: number[] = [];
  for (let i = 0; i < columns; i++) {
    const start = marginX + i * (width + gutter);
    starts.push(start);
    ends.push(start + width);
  }
  return { starts, ends };
}

/** The width between the left and right margins, in stage pixels. */
export function roomWidth(theme: Theme): number {
  return theme.stage.width - 2 * theme.grid.marginX;
}

/** The right edge of the first `count` columns. */
export function spanEnd(theme: Theme, count: number): number {
  const { ends } = columnEdges(theme);
  return ends[Math.min(count, ends.length) - 1]!;
}

/** Where the brand shapes sit on a lying slide. Code that works on a project uses its theme's `decoration`. */
export const DECORATION_BOX = THEME_REN.decoration;

/** True when a box and the decoration area overlap. */
export function overlapsDecoration(
  box: { x: number; y: number; w: number; h: number },
  /** The theme of the project (lying when not given). */
  theme: Theme = THEME_REN,
): boolean {
  const d = theme.decoration;
  return box.x < d.x + d.w && box.x + box.w > d.x && box.y < d.y + d.h && box.y + box.h > d.y;
}

/**
 * Width of USN's primary logo per unit of height, in Norwegian and in
 * English (from the viewBox of the files in the logo package).
 */
export const LOGO_ASPECT: Record<Project['meta']['language'], number> = {
  nb: 828.91 / 191,
  en: 1093.89 / 191,
};

/**
 * The area the logo takes on a scene, with the clear space the brand
 * manual asks for around it (half the height of the N in the symbol).
 */
export function logoArea(
  theme: Theme,
  language: Project['meta']['language'],
): { x: number; y: number; w: number; h: number } {
  const { height, marginX, marginBottom } = theme.logo;
  const clear = height / 2;
  return {
    x: marginX - clear,
    y: theme.stage.height - marginBottom - height - clear,
    w: height * LOGO_ASPECT[language] + 2 * clear,
    h: height + 2 * clear,
  };
}

export function logoVariant(surface: Surface): 'light' | 'dark' {
  return isDarkSurface(surface) ? 'dark' : 'light';
}
