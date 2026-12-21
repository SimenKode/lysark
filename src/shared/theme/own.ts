// The lecturer's own style: all the colours of a style, worked out from two.
//
// How well one colour can be read on another depends only on how light each
// of them is (WCAG's relative luminance). A colour worked out here has its hue
// and strength from the lecturer's colour, and is as light as the colour of
// the same name in the neutral style it is made after. So whatever can be
// read in the neutral style can be read here too, whichever colours the
// lecturer chooses.
//
// The lecturer's two colours are themselves used exactly as they are, as long
// as everything that stands on them can be read; otherwise they are made
// lighter or darker, as little as is needed.
//
// This file is part of every HTML file: it is small, uses no library, and
// takes only types from the format.
import type { OwnStyle, PaletteColor, Surface } from '../format/schema';
import {
  NEUTRAL_DARK,
  NEUTRAL_DARK_NAMES,
  NEUTRAL_LIGHT,
  NEUTRAL_LIGHT_NAMES,
  type ColorNames,
  type ColorSet,
  type ThemeColors,
} from './colors';
import { CONTRAST_TABLE, allowedTextColors } from './contrast';

/** What an own style starts with: the colours of the neutral light style. */
export const OWN_START: OwnStyle = {
  ground: 'light',
  main: NEUTRAL_LIGHT.area.lilla,
  accent: NEUTRAL_LIGHT.area.oransje,
  type: 'sans',
};

/** How one of the lecturer's colours had to be changed where it fills an area. */
export interface Moved {
  to: 'lighter' | 'darker';
  /** So that text on it can be read, or so that it can be seen on the ground of the slide. */
  why: 'text' | 'ground';
  /** So little that it is still the same colour to look at. */
  little: boolean;
}

export interface OwnColors {
  colors: ThemeColors;
  moved: { main?: Moved; accent?: Moved };
}

// ---------- Colours as numbers ----------

type Triple = [number, number, number];

const linear = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const coded = (v: number): number => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

/** Red, green and blue from 0 to 255. */
const bytes = (hex: string): Triple =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Triple;
const rgbOf = (hex: string): Triple => bytes(hex).map((v) => linear(v / 255)) as Triple;
const lightOf = ([r, g, b]: Triple): number => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** How light a colour is, from 0 (black) to 1 (white). */
const luminance = (hex: string): number => lightOf(rgbOf(hex));

/** WCAG's contrast between two colours, from 1 to 21. */
export function contrast(a: string, b: string): number {
  const p = luminance(a) + 0.05;
  const q = luminance(b) + 0.05;
  return Math.max(p, q) / Math.min(p, q);
}

/** The colour in OKLab (Björn Ottosson's, in the public domain), where equal distances look equal. */
function oklab(hex: string): Triple {
  const [r, g, b] = rgbOf(hex);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** Back from OKLab, to linear red, green and blue. They can be outside 0 to 1. */
function fromOklab(light: number, a: number, b: number): Triple {
  const l = (light + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (light - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (light - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

/** How different two colours are to look at: 0 is the same, and 1 is black and white. */
export function difference(a: string, b: string): number {
  const p = oklab(a);
  const q = oklab(b);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

/** The largest number in [0, 1] that `fits`, when everything below one that fits does too. */
function largest(fits: (value: number) => boolean, rounds: number): number {
  if (fits(1)) return 1;
  let low = 0;
  let high = 1;
  for (let i = 0; i < rounds; i++) {
    const middle = (low + high) / 2;
    if (fits(middle)) low = middle;
    else high = middle;
  }
  return low;
}

/** The colour of this hue (the direction of `a` and `b`, with the strength it wants) that is this light. */
function tone(a: number, b: number, light: number): Triple {
  const at = (level: number): Triple => {
    // As strong as it wants to be, or as strong as a screen can show.
    const strength = largest(
      (k) => fromOklab(level, a * k, b * k).every((v) => v > -1e-6 && v < 1 + 1e-6),
      14,
    );
    return fromOklab(level, a * strength, b * strength);
  };
  return at(largest((level) => lightOf(at(level)) <= light, 24));
}

// ---------- What must be readable ----------

/** The colours a slide can have as its ground (the same as SURFACES in the format). */
const SURFACE: Record<Surface, true> = {
  hvit: true,
  lysBeige: true,
  mediumBeige: true,
  beige: true,
  lysLilla: true,
  lysIndigo: true,
  lilla: true,
  mediumLilla: true,
  indigo: true,
  mediumIndigo: true,
};
const NAMES = Object.keys(CONTRAST_TABLE) as PaletteColor[];

/** `color`, used as text or line, must have at least this contrast to the area. */
interface Pair {
  area: PaletteColor;
  use: 'text' | 'line';
  color: PaletteColor;
  least: number;
}

/** Every pair a slide can be drawn with. The neutral styles keep all of them (tests/styles.test.ts). */
function pairsOf(pattern: ThemeColors, dark: boolean): Pair[] {
  const pairs: Pair[] = [];
  for (const area of NAMES) {
    const text = (color: PaletteColor, least: number): void => {
      pairs.push({ area, use: 'text', color, least });
    };
    // What is written in a shape by itself: the same choice as `defaultTextColor`.
    const plain: PaletteColor = allowedTextColors(area, false).includes('sort') ? 'sort' : 'hvit';
    text(plain, 4.5);
    if (area in SURFACE) {
      pairs.push({ area, use: 'line', color: plain, least: 3 });
      for (const { color, large } of CONTRAST_TABLE[area]) text(color, large ? 3 : 4.5);
    }
    // On a dark style a text box can lie on any shape.
    if (dark) for (const color of NAMES) text(color, 3);
  }
  // Lines and curves in the lecturer's colours are seen on the ground of the slide.
  for (const color of ['lilla', 'oransje'] as const) {
    const least = Math.min(3, contrast(pattern.line[color], pattern.area.hvit));
    pairs.push({ area: 'hvit', use: 'line', color, least });
  }
  // The bars of the layouts for a new slide, on the front, chapter and closing pages.
  pairs.push({ area: 'indigo', use: 'line', color: 'syregronn', least: 3 });
  // The edges of the answers of a quiz: as they are, and marked, right and wrong.
  pairs.push({ area: 'hvit', use: 'line', color: 'mediumLilla', least: 3 });
  for (const area of ['hvit', 'syregronn', 'mediumRosa'] as const) {
    pairs.push({ area, use: 'line', color: 'indigo', least: 3 });
  }
  return pairs;
}

/** How light a colour can be: from `low` to `high`. */
interface Limits {
  low: number;
  high: number;
}

/** The limits a colour gets from everything it meets, as that is now. */
function limitsOf(
  use: keyof ThemeColors,
  name: PaletteColor,
  pairs: Pair[],
  pattern: ThemeColors,
  now: ThemeColors,
): Limits {
  const limits: Limits = { low: 0, high: 1 };
  for (const pair of pairs) {
    const mine = use === 'area' ? pair.area : pair.use === use ? pair.color : undefined;
    if (mine !== name) continue;
    const [otherUse, other] =
      use === 'area' ? ([pair.use, pair.color] as const) : (['area', pair.area] as const);
    const light = luminance(now[otherUse][other]) + 0.05;
    // A hair more than is asked for, so that counting another way gives the same answer.
    const least = pair.least + 1e-6;
    // The same one is the lighter as in the neutral style.
    if (luminance(pattern[use][name]) > luminance(pattern[otherUse][other])) {
      limits.low = Math.max(limits.low, light * least - 0.05);
    } else {
      limits.high = Math.min(limits.high, light / least - 0.05);
    }
  }
  return limits;
}

/**
 * What keeps an area in one of the lecturer's colours from going out of sight
 * on the ground of the slide. On white a strong colour is seen however light
 * it is (yellow); near black only a lighter one is.
 */
function seenOn(ground: string, dark: boolean, color: string): Limits {
  const light = luminance(ground) + 0.05;
  if (dark) return { low: light * 1.4 - 0.05, high: 1 };
  return { low: 0, high: hueOf(color).strength >= 0.1 ? 1 : light / 1.2 - 0.05 };
}

/** The colour on the screen that is nearest, and within the limits. */
function settle(color: Triple, { low, high }: Limits): string {
  const exact = color.map((v) => coded(Math.min(1, Math.max(0, v))) * 255) as Triple;
  const base = exact.map(Math.round) as Triple;
  let best = base;
  let distance = Infinity;
  for (let i = 0; i < 125; i++) {
    const at = [(i % 5) - 2, (Math.floor(i / 5) % 5) - 2, Math.floor(i / 25) - 2].map(
      (step, k) => base[k]! + step,
    ) as Triple;
    if (at.some((v) => v < 0 || v > 255)) continue;
    const light = lightOf(at.map((v) => linear(v / 255)) as Triple);
    if (light < low || light > high) continue;
    const away = Math.hypot(at[0] - exact[0], at[1] - exact[1], at[2] - exact[2]);
    if (away < distance) {
      distance = away;
      best = at;
    }
  }
  return `#${best.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

// ---------- The colours ----------

/** The names that get their colour from each of the lecturer's two. The rest are the pattern's. */
const FROM: Partial<Record<PaletteColor, 'main' | 'accent'>> = {
  lilla: 'main',
  mediumLilla: 'main',
  lysLilla: 'main',
  indigo: 'main',
  mediumIndigo: 'main',
  lysIndigo: 'main',
  oransje: 'accent',
  mediumSyregronn: 'accent',
};
/** The names that are the lecturer's two colours themselves. */
const ITSELF: Partial<Record<PaletteColor, true>> = { lilla: true, oransje: true };
/** The names that are greys with a touch of the main colour, also when that is a strong one. */
const GREYISH: Partial<Record<PaletteColor, true>> = { mediumIndigo: true, lysIndigo: true };

/** What gives a colour its hue and its strength. A grey has neither. */
function hueOf(hex: string): { a: number; b: number; strength: number } {
  const [, a, b] = oklab(hex);
  const strength = Math.hypot(a, b);
  return strength < 0.002 ? { a: 0, b: 0, strength: 0 } : { a, b, strength };
}

/** The colours of an own style, and how the lecturer's two had to be changed, if they were. */
export function ownColors(own: OwnStyle): OwnColors {
  const dark = own.ground === 'dark';
  const pattern = dark ? NEUTRAL_DARK : NEUTRAL_LIGHT;
  const pairs = pairsOf(pattern, dark);
  const colors: ThemeColors = {
    area: { ...pattern.area },
    line: { ...pattern.line },
    text: { ...pattern.text },
  };
  const moved: OwnColors['moved'] = {};
  // The areas first, held up against the text of the neutral style; then the
  // text and the lines, held up against the areas as they became.
  for (const use of ['area', 'text', 'line'] as const) {
    for (const name of NAMES) {
      const from = FROM[name];
      if (!from) continue;
      const chosen = own[from];
      const text = limitsOf(use, name, pairs, pattern, colors);
      const { a, b, strength } = hueOf(chosen);
      if (!ITSELF[name]) {
        // As much weaker or stronger than the lecturer's colour as the neutral
        // style's is than the colour it starts with.
        const start = hueOf(OWN_START[from]).strength;
        const most = GREYISH[name] && strength > 0 ? Math.min(1, (1.5 * start) / strength) : 1;
        const part = (hueOf(pattern[use][name]).strength / start) * most;
        const color = tone(a * part, b * part, luminance(pattern[use][name]));
        colors[use][name] = settle(color, text);
        continue;
      }
      const seen: Limits =
        use === 'area' ? seenOn(pattern.area.hvit, dark, chosen) : { low: 0, high: 1 };
      const low = Math.max(text.low, seen.low);
      const high = Math.min(text.high, seen.high);
      const light = luminance(chosen);
      if (light >= low && light <= high) {
        colors[use][name] = chosen;
        continue;
      }
      const became = settle(tone(a, b, light < low ? low : high), { low, high });
      colors[use][name] = became;
      if (use === 'area') {
        moved[from] = {
          to: light < low ? 'lighter' : 'darker',
          why: light < text.low || light > text.high ? 'text' : 'ground',
          little: difference(chosen, became) < 0.12,
        };
      }
    }
  }
  return { colors, moved };
}

/** What the colours are called: from which of the two they come, and for the rest what they look like. */
function ownNames(names: ColorNames, dark: boolean): ColorNames {
  const said: Partial<ColorSet> = {
    lilla: 'Hovedfarge',
    mediumLilla: 'Hovedfarge, lysere',
    lysLilla: 'Hovedfarge, svak',
    indigo: 'Hovedfarge, dyp',
    mediumIndigo: 'Hovedfarge, gråaktig',
    lysIndigo: 'Hovedfarge, svært svak',
    oransje: 'Framheving',
    mediumSyregronn: 'Framheving, svak',
  };
  // On a dark ground the deep colour is light where it is a line or text.
  const bright = dark ? { ...said, indigo: 'Hovedfarge, lys' } : said;
  return {
    area: { ...names.area, ...said },
    line: { ...names.line, ...bright },
    text: { ...names.text, ...bright },
  };
}

export const OWN_NAMES: Record<OwnStyle['ground'], ColorNames> = {
  light: ownNames(NEUTRAL_LIGHT_NAMES, false),
  dark: ownNames(NEUTRAL_DARK_NAMES, true),
};
