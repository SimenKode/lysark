// The colours of each style. Content names its colours ("lilla", "hvit");
// a style says what each name looks like, so a project can change style
// without any of its content changing.
//
// A name can look different by what it is used for:
//   area: what is filled (the slide itself, a shape, the head of a table),
//   line: what is drawn (the edge of a shape, an arrow, a curve),
//   text: what is written.
// On a light style the three are almost the same. On the dark style they
// are not: every area is dark and all text is light, whatever names the
// content uses, so text can be read on any area, also a text box that lies
// on top of a shape.
import type { PaletteColor } from '../format/schema';
import { COLOR_NAMES, PALETTE } from './palette';

export type ColorSet = Record<PaletteColor, string>;

export interface ThemeColors {
  area: ColorSet;
  line: ColorSet;
  text: ColorSet;
}

/** What the colours are called in the interface, by what they are used for. */
export type ColorNames = Record<keyof ThemeColors, ColorSet>;

/** USN's palette: one value for each name, whatever it is used for. */
export const USN_COLORS: ThemeColors = { area: PALETTE, line: PALETTE, text: PALETTE };
export const USN_NAMES: ColorNames = { area: COLOR_NAMES, line: COLOR_NAMES, text: COLOR_NAMES };

const LIGHT: ColorSet = {
  lilla: '#1f5f8b',
  mediumLilla: '#5489b4',
  lysLilla: '#c9dceb',
  indigo: '#14263a',
  mediumIndigo: '#8fa6bb',
  lysIndigo: '#e4ebf1',
  oransje: '#f2b24c',
  beige: '#e9e2d3',
  mediumBeige: '#f1ece1',
  lysBeige: '#f7f8fa',
  rosa: '#cb7a72',
  mediumRosa: '#f0d9d6',
  syregronn: '#8cc7a2',
  mediumSyregronn: '#fbe3b5',
  sort: '#111a24',
  hvit: '#ffffff',
};

/** Neutral, light: blue and grey on white, with amber to mark with. */
export const NEUTRAL_LIGHT: ThemeColors = {
  area: LIGHT,
  line: { ...LIGHT, oransje: '#dd9126', syregronn: '#5fa67c' },
  text: {
    ...LIGHT,
    mediumLilla: '#4f84ae',
    oransje: '#cc7a1a',
    beige: '#eee8db',
    mediumRosa: '#f7e8e6',
    syregronn: '#d8eee0',
    mediumSyregronn: '#fdebca',
  },
};

/** Neutral, dark: the same colours, turned for a dark room. */
export const NEUTRAL_DARK: ThemeColors = {
  area: {
    lilla: '#256795',
    mediumLilla: '#3d6f94',
    lysLilla: '#1f4159',
    indigo: '#17405f',
    mediumIndigo: '#4d667e',
    lysIndigo: '#243443',
    oransje: '#a35600',
    beige: '#39352b',
    mediumBeige: '#2a2823',
    lysBeige: '#18212b',
    rosa: '#a1514a',
    mediumRosa: '#4a2f2e',
    syregronn: '#34714e',
    mediumSyregronn: '#5d4a14',
    sort: '#3a4957',
    hvit: '#10171f',
  },
  line: {
    lilla: '#4d94c6',
    mediumLilla: '#6f9fc4',
    lysLilla: '#5f88a6',
    indigo: '#b4cde2',
    mediumIndigo: '#7f99b1',
    lysIndigo: '#5a7085',
    oransje: '#e0a03c',
    beige: '#8d8471',
    mediumBeige: '#7b7565',
    lysBeige: '#6b7683',
    rosa: '#d58b83',
    mediumRosa: '#8f6b68',
    syregronn: '#6bb488',
    mediumSyregronn: '#b3943f',
    sort: '#dfe7ef',
    hvit: '#ffffff',
  },
  text: {
    lilla: '#96caed',
    mediumLilla: '#a9c9e2',
    lysLilla: '#d3e5f3',
    indigo: '#dae7f3',
    mediumIndigo: '#b9cbdc',
    lysIndigo: '#e4ecf4',
    oransje: '#f5bd60',
    beige: '#f3eadb',
    mediumBeige: '#f6efe3',
    lysBeige: '#f7f8fa',
    rosa: '#f0b3ac',
    mediumRosa: '#f9e6e3',
    syregronn: '#d3efdd',
    mediumSyregronn: '#fbe9c3',
    sort: '#edf2f7',
    hvit: '#ffffff',
  },
};

const LIGHT_NAMES: ColorSet = {
  lilla: 'Blå',
  mediumLilla: 'Mellomblå',
  lysLilla: 'Lys blå',
  indigo: 'Mørk blå',
  mediumIndigo: 'Gråblå',
  lysIndigo: 'Lys gråblå',
  oransje: 'Ravgul',
  beige: 'Sand',
  mediumBeige: 'Lys sand',
  lysBeige: 'Lys grå',
  rosa: 'Rød',
  mediumRosa: 'Lys rød',
  syregronn: 'Grønn',
  mediumSyregronn: 'Lys gul',
  sort: 'Sort',
  hvit: 'Hvit',
};

export const NEUTRAL_LIGHT_NAMES: ColorNames = {
  area: LIGHT_NAMES,
  line: LIGHT_NAMES,
  text: { ...LIGHT_NAMES, syregronn: 'Lys grønn' },
};

/** On the dark style the light areas are dark, and the dark text is light: the names say what is seen. */
const DARK_TINTS: ColorSet = {
  ...LIGHT_NAMES,
  lilla: 'Blå',
  mediumLilla: 'Mellomblå',
  lysLilla: 'Gråblå',
  indigo: 'Lys blå',
  mediumIndigo: 'Blågrå',
  lysIndigo: 'Grå',
  beige: 'Sand',
  mediumBeige: 'Mørk sand',
  lysBeige: 'Mørk grå',
  mediumRosa: 'Mørk rød',
  mediumSyregronn: 'Mørk gul',
  sort: 'Lys grå',
};

export const NEUTRAL_DARK_NAMES: ColorNames = {
  area: {
    lilla: 'Blå',
    mediumLilla: 'Mellomblå',
    lysLilla: 'Dyp blågrå',
    indigo: 'Dyp blå',
    mediumIndigo: 'Gråblå',
    lysIndigo: 'Mørk gråblå',
    oransje: 'Ravgul',
    beige: 'Sand',
    mediumBeige: 'Mørk sand',
    lysBeige: 'Mørk grå',
    rosa: 'Rød',
    mediumRosa: 'Mørk rød',
    syregronn: 'Grønn',
    mediumSyregronn: 'Mørk gul',
    sort: 'Grå',
    hvit: 'Nesten sort',
  },
  line: DARK_TINTS,
  text: {
    ...LIGHT_NAMES,
    lysLilla: 'Svært lys blå',
    mediumLilla: 'Lys mellomblå',
    indigo: 'Lys blå',
    lysIndigo: 'Svært lys gråblå',
    sort: 'Lys grå',
    lysBeige: 'Nesten hvit',
  },
};
