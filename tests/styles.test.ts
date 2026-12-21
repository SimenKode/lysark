// @vitest-environment happy-dom
// The styles a project can have: neutral light, neutral dark, USN's and one
// of the lecturer's own. What is checked: text can be read on every colour it
// can stand on, also in an own style in the hardest colours there are,
// changing style moves nothing and changes nothing in the project, the
// other styles carry nothing that is USN's, and what stands on a picture
// can still be read on a dark style. The content is neutral ("A", "B").
import { describe, expect, it } from 'vitest';
import { buildHtml, usedFonts, type ExportSources } from '../src/exporter/html';
import { playerCss, playerFrame } from '../src/player/css';
import { READY_ACCENT, READY_MAIN, readColorCode } from '../src/renderer/src/readyColors';
import { newProject, newScene, richText } from '../src/shared/format/factory';
import {
  PALETTE_COLORS,
  SURFACES,
  THEME_STYLES,
  parseProject,
  type Element,
  type OwnStyle,
  type PaletteColor,
  type Project,
  type ProjectTheme,
  type Scene,
  type ThemeStyle,
} from '../src/shared/format/schema';
import { standsOnColor, standsOnPicture } from '../src/shared/layout/pictures';
import { SCENE_STRINGS, renderScene, type RenderContext } from '../src/shared/render/scene';
import { applySceneMoves, sceneMoves } from '../src/shared/render/timeline';
import { NEUTRAL_DARK, NEUTRAL_LIGHT, type ThemeColors } from '../src/shared/theme/colors';
import { CONTRAST_TABLE } from '../src/shared/theme/contrast';
import { OWN_START, difference, ownColors } from '../src/shared/theme/own';
import { PALETTE } from '../src/shared/theme/palette';
import {
  STYLE_NAMES,
  THEME_REN,
  THEME_REN_UPRIGHT,
  defaultTextColor,
  drawnFontSize,
  getTheme,
  markColors,
  themeVars,
  type Theme,
} from '../src/shared/theme/theme';

const NEUTRAL = ['lys', 'mork'] as const;

/** An own style that begins as the program's does, with these choices. */
const own = (choices: Partial<OwnStyle> = {}): ProjectTheme => ({
  style: 'egen',
  own: { ...OWN_START, ...choices },
});
/** Own styles of every kind: light and dark ground, without and with serifs. */
const OWN: Array<[string, ProjectTheme]> = [
  ['own, light', own({ main: '#2c6a3f' })],
  ['own, dark', own({ ground: 'dark', accent: '#ffd83d' })],
  ['own, with serifs', own({ main: '#7c2146', type: 'serif' })],
  ['own, yellow on white', own({ main: '#ffff00', accent: '#00ffff' })],
];
/** Every style that is not USN's. */
const OTHERS: Array<[string, ThemeStyle | ProjectTheme]> = [
  ['lys', 'lys'],
  ['mork', 'mork'],
  ...OWN,
];

function project(theme: ThemeStyle | ProjectTheme, scene?: Scene): Project {
  const made = newProject('A', structuredClone(theme));
  if (scene) made.scenes.push(scene);
  return made;
}

function light(hex: string): number {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
function contrast(a: string, b: string): number {
  const [high, low] = [light(a), light(b)].sort((p, q) => q - p);
  return (high! + 0.05) / (low! + 0.05);
}
const box = (x: number, y: number, w: number, h: number): Element['box'] => ({
  x,
  y,
  w,
  h,
  rotation: 0,
});
const text = (id: string, role: 'title' | 'body' | 'number', at: Element['box']): Element => ({
  id,
  type: 'text',
  role,
  content: richText('A'),
  align: 'left',
  valign: 'top',
  box: at,
});
const picture = (id: string, asset: string, at: Element['box']): Element => ({
  id,
  type: 'image',
  asset,
  alt: 'A',
  box: at,
});

function render(made: Project, scene: Scene): HTMLElement {
  const ctx: RenderContext = {
    doc: document,
    project: made,
    theme: getTheme(made),
    mode: 'play',
    assetUrl: (id) => `asset:${id}`,
    logo: { light: 'logo:light', dark: 'logo:dark' },
    strings: SCENE_STRINGS.nb,
  };
  return renderScene(ctx, scene);
}
const part = (root: HTMLElement, id: string, selector: string): HTMLElement =>
  root.querySelector<HTMLElement>(`[data-el="${id}"] ${selector}`)!;

describe('the styles in the project file', () => {
  it('are light, dark, USN’s and the lecturer’s own, and a new project is light', () => {
    expect(THEME_STYLES).toEqual(['lys', 'mork', 'ren', 'egen']);
    expect(THEME_STYLES.map((style) => STYLE_NAMES[style])).toEqual([
      'Lys',
      'Mørk',
      'USN',
      'Egen stil',
    ]);
    expect(newProject('A').theme.style).toBe('lys');
    expect(newProject('A', 'ren').theme.style).toBe('ren');
    for (const style of THEME_STYLES) {
      const read = parseProject(JSON.parse(JSON.stringify(project(style))));
      expect(read.theme.style).toBe(style);
    }
    const unknown = JSON.parse(JSON.stringify(project('lys'))) as { theme: { style: string } };
    unknown.theme.style = 'annet';
    expect(() => parseProject(unknown)).toThrow('skadet');
  });

  it('a project from before the neutral styles is read with the style it had', () => {
    const old = JSON.parse(JSON.stringify(project('ren', newScene('content', 'A')))) as Project;
    (old as { version: number }).version = 20;
    const read = parseProject(old);
    expect(read.version).toBe(26);
    expect(read.theme).toEqual({ style: 'ren' });
    expect(read.scenes).toEqual(old.scenes);
  });

  it('a project from before the own styles is read as it was', () => {
    for (const style of ['lys', 'mork', 'ren'] as const) {
      const old = JSON.parse(JSON.stringify(project(style, newScene('content', 'A')))) as Project;
      (old as { version: number }).version = 22;
      expect(parseProject(old)).toEqual({ ...old, version: 26 });
    }
  });

  it('an own style is kept with the project, also when another one is chosen', () => {
    const made = project(own({ main: '#2c6a3f', type: 'serif' }));
    const read = (): Project => parseProject(JSON.parse(JSON.stringify(made)));
    expect(read().theme).toEqual(made.theme);
    made.theme.style = 'lys';
    expect(read().theme.own).toEqual({ ...OWN_START, main: '#2c6a3f', type: 'serif' });
    expect(getTheme(read())).toBe(getTheme(project('lys')));
  });

  it('an own style without its values has those it starts with', () => {
    const bare = parseProject(JSON.parse(JSON.stringify(project({ style: 'egen' }))));
    expect(bare.theme).toEqual({ style: 'egen' });
    expect(getTheme(bare)).toBe(getTheme(project(own())));
  });

  it('a file with values that are no style is damaged, and says where', () => {
    const broken: unknown[] = [
      { ...OWN_START, main: 'red' },
      { ...OWN_START, main: '#1F5F8B' },
      { ...OWN_START, accent: '#fff' },
      { ...OWN_START, accent: '#ffffff;} body{display:none' },
      { ...OWN_START, ground: 'mork' },
      { ...OWN_START, type: 'comic' },
      { main: '#1f5f8b' },
      'blå',
      null,
    ];
    for (const values of broken) {
      const file = JSON.parse(JSON.stringify(project('lys'))) as { theme: unknown };
      file.theme = { style: 'egen', own: values };
      expect(() => parseProject(file), JSON.stringify(values)).toThrow(/skadet \(theme\.own/);
    }
  });
});

describe('the manuscript in the HTML file', () => {
  it('is kept in a lecture from before, unless the lecturer had kept it from the students', () => {
    for (const shown of [true, false]) {
      const old = JSON.parse(JSON.stringify(project('lys', newScene('content', 'A')))) as Project;
      (old as { version: number }).version = 21;
      (old as { export: unknown }).export = { showScript: shown };
      const read = parseProject(old);
      expect(read.version).toBe(26);
      expect(read.export).toEqual({ keepScript: shown });
    }
  });
});

describe('USN’s style', () => {
  it('is what it was: one value for each colour, and nothing of its own in the style sheets', () => {
    expect(getTheme(project('ren'))).toBe(THEME_REN);
    expect(getTheme({ ...project('ren'), orientation: 'portrait' })).toBe(THEME_REN_UPRIGHT);
    for (const use of ['area', 'line', 'text'] as const) {
      expect(THEME_REN.colors[use]).toEqual(PALETTE);
    }
    expect(themeVars(THEME_REN)).toEqual({});
    expect(drawnFontSize(THEME_REN, 'title', 80)).toBe(80);
    expect(THEME_REN.onPicture).toBeUndefined();
  });
});

/** Every pair of colours below that cannot be read (or seen), said so that it can be found. */
type Check = (colors: ThemeColors) => string[];
const below = (least: number, a: string, b: string, said: string): string[] => {
  const got = contrast(a, b);
  return got >= least ? [] : [`${said}: ${got.toFixed(3)} < ${least}`];
};
const CHECKS: Record<string, Check> = {
  'every text colour a surface allows can be read on it': (colors) =>
    SURFACES.flatMap((surface) =>
      CONTRAST_TABLE[surface].flatMap(({ color, large }) =>
        below(large ? 3 : 4.5, colors.area[surface], colors.text[color], `${color} on ${surface}`),
      ),
    ),
  'text in a shape can be read on any fill': (colors) =>
    PALETTE_COLORS.flatMap((fill) => {
      const color = defaultTextColor(THEME_REN, fill, 'body', 30);
      return below(4.5, colors.area[fill], colors.text[color], `${color} in ${fill}`);
    }),
  'table heads and buttons can be read': (colors) =>
    (
      [
        ['lilla', 'hvit'],
        ['indigo', 'hvit'],
        ['hvit', 'lilla'],
        ['hvit', 'indigo'],
        ['lysIndigo', 'lilla'],
      ] as Array<[PaletteColor, PaletteColor]>
    ).flatMap(([area, color]) =>
      below(4.5, colors.area[area], colors.text[color], `${color} on ${area}`),
    ),
  'the lines a slide draws by itself can be seen': (colors) =>
    SURFACES.flatMap((surface) => {
      const color = defaultTextColor(THEME_REN, surface, 'body', 36);
      return below(3, colors.area[surface], colors.line[color], `${color} on ${surface}`);
    }),
  'the bars of a new slide can be seen on the front, chapter and closing pages': (colors) =>
    below(3, colors.area.indigo, colors.line.syregronn, 'the line syregronn on indigo'),
  'the answers of a quiz can be read, and their edges seen': (colors) =>
    (
      [
        ['hvit', 'mediumLilla'],
        ['hvit', 'indigo'],
        ['syregronn', 'indigo'],
        ['mediumRosa', 'indigo'],
      ] as Array<[PaletteColor, PaletteColor]>
    ).flatMap(([area, edge]) => [
      ...below(4.5, colors.area[area], colors.text.sort, `sort on ${area}`),
      ...below(3, colors.area[area], colors.line[edge], `the line ${edge} on ${area}`),
    ]),
};
/** On a dark ground a text box can lie on any shape. */
const ON_DARK: Check = (colors) =>
  PALETTE_COLORS.flatMap((area) =>
    PALETTE_COLORS.flatMap((color) => [
      ...(light(colors.text[color]) > light(colors.area[area])
        ? []
        : [`${color} is not lighter than ${area}`]),
      ...below(3, colors.area[area], colors.text[color], `${color} on ${area}`),
    ]),
  );
/** Marked text, on every surface and in every shape. */
const marked = (theme: Theme): string[] =>
  PALETTE_COLORS.flatMap((surface) => {
    const { field, text: color } = markColors(theme, surface);
    return below(4.5, field, color, `marked on ${surface}`);
  });
/** Numbers and labels on a picture, and the player round the slide. */
const around = (theme: Theme): string[] => {
  const { area, text: color } = theme.colors;
  const onPicture = (theme.onPicture ?? theme.colors).area;
  const css = playerCss(theme);
  const of = (rule: string): string =>
    new RegExp(`\\.${rule} \\{[^}]*background: (#[0-9a-f]{6})`).exec(css)![1]!;
  return [
    ...below(4.5, onPicture.oransje, '#000000', 'the number of a mark'),
    ...below(4.5, onPicture.lilla, '#ffffff', 'the "+" of a mark'),
    ...below(3, onPicture.indigo, '#ffffff', 'the line of a label'),
    ...below(4.5, area.lilla, '#ffffff', 'the chosen row of the contents'),
    ...below(4.5, playerFrame(theme), theme.onPicture ? color.sort : area.hvit, 'the bar'),
    ...below(1.5, of('lp-seek-fill'), of('lp-seek-track'), 'how far one has come'),
  ];
};

describe('the colours of the neutral styles', () => {
  const styles: Array<[string, ThemeColors]> = [
    ['light', NEUTRAL_LIGHT],
    ['dark', NEUTRAL_DARK],
  ];

  it.each(styles)('%s: everything can be read and seen', (_name, colors) => {
    for (const [what, check] of Object.entries(CHECKS)) expect(check(colors), what).toEqual([]);
  });

  it('the checks see what cannot be read', () => {
    const wrong = { ...NEUTRAL_LIGHT, area: { ...NEUTRAL_LIGHT.area, lilla: '#ffff00' } };
    expect(CHECKS['table heads and buttons can be read']!(wrong)).toEqual([
      expect.stringContaining('hvit on lilla'),
    ]);
    const dim = { ...NEUTRAL_DARK, area: { ...NEUTRAL_DARK.area, oransje: '#f2b24c' } };
    expect(ON_DARK(dim).length).toBeGreaterThan(5);
  });

  it('marked text can be read', () => {
    for (const style of NEUTRAL) expect(marked(getTheme(project(style)))).toEqual([]);
  });

  it('dark: all text is lighter than every area, so a text box can lie on any shape', () => {
    expect(ON_DARK(NEUTRAL_DARK)).toEqual([]);
  });

  it('no two colours have the same name where they are chosen', () => {
    const styles = [...THEME_STYLES, ...OWN.map(([, theme]) => theme)];
    for (const style of styles) {
      const { colorNames } = getTheme(project(style));
      for (const use of ['area', 'line', 'text'] as const) {
        expect(new Set(Object.values(colorNames[use])).size, `${style} ${use}`).toBe(
          PALETTE_COLORS.length,
        );
      }
    }
  });
});

describe('an own style', () => {
  /** The colours that are hardest to make something readable of. */
  const HARD = [
    '#000000',
    '#ffffff',
    '#ffff00',
    '#ff0000',
    '#00ff00',
    '#0000ff',
    '#00ffff',
    '#ff00ff',
    '#808080',
    '#fffdf0',
    '#ffe4ee',
    '#05050f',
    '#2a0000',
  ];
  const pairs: Array<[string, string]> = HARD.flatMap((main) =>
    HARD.map((accent): [string, string] => [main, accent]),
  );
  // And some that nobody has thought of: the same ones every time.
  let seed = 20261220;
  const any = (): string => {
    seed = (seed * 48271) % 2147483647;
    return `#${(seed % 0x1000000).toString(16).padStart(6, '0')}`;
  };
  for (let i = 0; i < 300; i++) pairs.push([any(), any()]);

  it.each(['light', 'dark'] as const)(
    'on a %s ground can be read and seen whatever colours are chosen',
    (ground) => {
      const wrong: string[] = [];
      for (const [main, accent] of pairs) {
        const theme = getTheme(project(own({ ground, main, accent })));
        const found = [
          ...Object.values(CHECKS).flatMap((check) => check(theme.colors)),
          ...(ground === 'dark' ? ON_DARK(theme.colors) : []),
          ...marked(theme),
          ...around(theme),
        ];
        wrong.push(...found.map((what) => `${main} ${accent}: ${what}`));
      }
      expect(pairs.length).toBe(13 * 13 + 300);
      expect(wrong).toEqual([]);
    },
    60_000,
  );

  it('begins with the colours of the light style', () => {
    const { colors, moved } = ownColors(OWN_START);
    expect(moved).toEqual({});
    for (const use of ['area', 'line', 'text'] as const) {
      for (const name of PALETTE_COLORS) {
        const away = difference(colors[use][name], NEUTRAL_LIGHT[use][name]);
        expect(away, `${use} ${name}`).toBeLessThan(0.04);
      }
    }
  });

  it('uses a colour exactly as it was chosen where that can be read', () => {
    for (const { color, name } of READY_MAIN) {
      for (const ground of ['light', 'dark'] as const) {
        const { colors, moved } = ownColors({ ...OWN_START, ground, main: color });
        expect(colors.area.lilla, name).toBe(color);
        expect(moved.main, name).toBeUndefined();
      }
    }
    for (const { color, name } of READY_ACCENT) {
      const { colors, moved } = ownColors({ ...OWN_START, accent: color });
      expect(colors.area.oransje, name).toBe(color);
      expect(moved.accent, name).toBeUndefined();
    }
    for (const ready of [READY_MAIN, READY_ACCENT]) {
      expect(new Set(ready.flatMap(({ name, color }) => [name, color])).size).toBe(16);
    }
  });

  it('changes a colour only as much as is needed, and says which way and why', () => {
    const light = ownColors({ ...OWN_START, main: '#ffff00', accent: '#000000' });
    expect(light.moved).toEqual({
      main: { to: 'darker', why: 'text', little: false },
      accent: { to: 'lighter', why: 'text', little: false },
    });
    // Just dark enough for the darkest text that is used on it.
    const least = Math.min(
      ...CONTRAST_TABLE.lilla
        .filter(({ large }) => !large)
        .map(({ color }) => contrast(light.colors.area.lilla, light.colors.text[color])),
    );
    expect(least).toBeGreaterThanOrEqual(4.5);
    expect(least).toBeLessThan(4.6);
    expect(ownColors({ ...OWN_START, main: '#ff0000' }).moved.main).toEqual({
      to: 'darker',
      why: 'text',
      little: true,
    });
    // What can be read, but not be seen on the ground of the slide.
    expect(ownColors({ ...OWN_START, accent: '#ffffff' }).moved.accent).toMatchObject({
      to: 'darker',
      why: 'ground',
    });
    const dark = ownColors({ ...OWN_START, ground: 'dark', main: '#000000' });
    expect(dark.moved.main).toMatchObject({ to: 'lighter', why: 'ground' });
  });

  it('marks text in the colour that was chosen, on a dark ground and on every surface too', () => {
    for (const ground of ['light', 'dark'] as const) {
      const theme = getTheme(project(own({ ground, accent: '#ffd83d' })));
      for (const surface of SURFACES) expect(markColors(theme, surface).field).toBe('#ffd83d');
      expect(themeVars(theme)['--ls-box-mark']).toBe('#ffd83d');
    }
    // In a shape of that same colour the field is another one, so that it is seen.
    const theme = getTheme(project(own({ accent: '#ffd83d' })));
    const inside = markColors(theme, 'oransje').field;
    expect(difference(inside, theme.colors.area.oransje)).toBeGreaterThan(0.08);
  });

  it('is the same object for the same values, and few are kept', () => {
    const one = getTheme(project(own({ main: '#2c6a3f' })));
    expect(getTheme(project(own({ main: '#2c6a3f' })))).toBe(one);
    expect(getTheme(project(own({ main: '#2c6a40' })))).not.toBe(one);
    const upright = { ...project(own({ main: '#2c6a3f' })), orientation: 'portrait' as const };
    expect(getTheme(upright)).toBe(getTheme(structuredClone(upright)));
    expect(getTheme(upright).stage).toEqual(THEME_REN_UPRIGHT.stage);
    for (let i = 0; i < 30; i++) getTheme(project(own({ main: `#0000${10 + i}` })));
    expect(getTheme(project(own({ main: '#2c6a3f' })))).not.toBe(one);
    expect(getTheme(project(own({ main: '#2c6a3f' })))).toEqual(one);
  });

  it('reads a colour code the ways one is written', () => {
    expect(readColorCode('#1F5f8b')).toBe('#1f5f8b');
    expect(readColorCode(' 1f5f8b ')).toBe('#1f5f8b');
    expect(readColorCode('#1F5')).toBe('#11ff55');
    expect(readColorCode('1f5')).toBe('#11ff55');
    for (const not of ['', '#', '#12', '#1234', '12345', '#1234567', 'blå', '#12345g', '##123']) {
      expect(readColorCode(not), not).toBeUndefined();
    }
  });
});

describe('a slide in each style', () => {
  const scene = (): Scene => {
    const made = newScene('content', 'A');
    made.elements.push(
      text('e_title', 'title', box(120, 96, 900, 110)),
      text('e_body', 'body', box(120, 240, 900, 200)),
      {
        id: 'e_shape',
        type: 'shape',
        geometry: 'rect',
        fill: 'lilla',
        content: richText('B'),
        box: box(120, 500, 300, 120),
      },
      { id: 'e_line', type: 'shape', geometry: 'line', stroke: 'sort', box: box(500, 500, 300, 1) },
    );
    return made;
  };
  const places = (root: HTMLElement) =>
    Array.from(root.querySelectorAll<HTMLElement>('[data-el]')).map((el) => [
      el.dataset.el,
      el.style.left,
      el.style.top,
      el.style.width,
      el.style.height,
      el.style.zIndex,
    ]);

  it('has everything in the same place, and rendering leaves the project alone', () => {
    const one = scene();
    const before = JSON.stringify(one);
    const usn = places(render(project('ren', one), one));
    for (const [name, style] of OTHERS) {
      expect(places(render(project(style, one), one)), name).toEqual(usn);
    }
    expect(JSON.stringify(one)).toBe(before);
  });

  it.each(OTHERS)('%s: areas, lines and text have the colours of the style', (_name, style) => {
    const one = scene();
    const made = project(style, one);
    const { colors, surfaces, fonts } = getTheme(made);
    const root = render(made, one);
    expect(root.style.background).toBe(colors.area[surfaces.content]);
    expect(part(root, 'e_body', '.ls-text').style.color).toBe(colors.text.sort);
    expect(part(root, 'e_shape', 'rect').getAttribute('fill')).toBe(colors.area.lilla);
    expect(part(root, 'e_shape', '.ls-shape-content').style.color).toBe(colors.text.hvit);
    expect(part(root, 'e_line', 'line').getAttribute('stroke')).toBe(colors.line.sort);
    const font = (id: string): string => part(root, id, '.ls-text').style.fontFamily;
    const serifs = typeof style !== 'string' && style.own?.type === 'serif';
    expect(font('e_title') === font('e_body')).toBe(!serifs);
    expect(fonts).toEqual(
      serifs ? THEME_REN.fonts : { title: THEME_REN.fonts.body, body: THEME_REN.fonts.body },
    );
  });

  it('an own style has its main colour on the slides that begin something', () => {
    const theme = getTheme(project(own({ main: '#2c6a3f' })));
    for (const kind of ['title', 'section', 'closing'] as const) {
      const one = newScene(kind, 'A');
      expect(render(project(own({ main: '#2c6a3f' }), one), one).style.background).toBe('#2c6a3f');
    }
    expect(theme.surfaces.content).toBe('hvit');
  });

  it('draws titles and numbers smaller in the wider font, so they take the same room', () => {
    const one = newScene('content', 'A');
    const title = text('e_title', 'title', box(120, 96, 900, 110));
    if (title.type === 'text') title.fontSize = 100;
    one.elements.push(title, text('e_body', 'body', box(120, 240, 900, 200)));
    const size = (style: ThemeStyle | ProjectTheme, id: string): string =>
      part(render(project(style, one), one), id, '.ls-text').style.fontSize;
    expect(size('ren', 'e_title')).toBe('100px');
    expect(size('lys', 'e_title')).toBe('83px');
    expect(size('mork', 'e_title')).toBe('83px');
    expect(size('lys', 'e_body')).toBe(size('ren', 'e_body'));
    expect(size(own(), 'e_title')).toBe('83px');
    expect(size(own({ type: 'serif' }), 'e_title')).toBe('100px');
  });

  it('marks in the colour of the style at a step', () => {
    const one = scene();
    one.timeline.push({
      id: 't1',
      kind: 'mark',
      actions: [{ target: 'e_body', effect: 'appear', duration: 0.1 }],
    });
    const outline = (style: ThemeStyle | ProjectTheme): string => {
      const root = render(project(style, one), one);
      applySceneMoves(root, sceneMoves(one, 1, Infinity));
      return root.querySelector<HTMLElement>('[data-el="e_body"]')!.style.outline;
    };
    expect(outline('ren')).toContain('255');
    expect(outline('lys')).not.toBe(outline('ren'));
    expect(outline('mork')).toBe(outline('lys'));
    expect(outline(own({ accent: '#63b8ee' }))).toContain('99');
  });
});

describe('what is USN’s', () => {
  const front = (): Scene => {
    const made = newScene('title', 'A');
    made.elements.push(text('e_title', 'title', box(120, 220, 900, 300)));
    return made;
  };

  it('is on the slide in USN’s style, and not in the others', () => {
    const one = front();
    expect(one.showLogo && one.decoration).toBe(true);
    const usn = render(project('ren', one), one);
    expect(usn.querySelector('.ls-logo')).not.toBeNull();
    expect(usn.querySelector('.ls-decoration')).not.toBeNull();
    for (const [, style] of OTHERS) {
      const root = render(project(style, one), one);
      expect(root.querySelector('.ls-logo')).toBeNull();
      expect(root.querySelector('.ls-decoration')).toBeNull();
    }
  });

  it('is not carried by the HTML file in another style', () => {
    const file = (data: string) => ({ mime: 'image/svg+xml', data: Buffer.from(data) });
    const sources: ExportSources = {
      playerJs: '',
      readFont: (face) => Buffer.from(face),
      readAsset: () => new Uint8Array(),
      logo: { light: file('LOGO-LYS'), dark: file('LOGO-MORK') },
      sidecarHref: () => undefined,
    };
    const carries = (html: string): boolean =>
      html.includes(Buffer.from('LOGO-LYS').toString('base64'));
    const usn = buildHtml(project('ren', front()), sources);
    expect(carries(usn.html)).toBe(true);
    expect(usn.html).toContain('#7800f0');
    expect(usn.html).toContain("font-family:'Liberation Serif'");
    for (const [, style] of OTHERS) {
      const made = project(style, front());
      const { html, logoMissing } = buildHtml(made, sources);
      expect(carries(html)).toBe(false);
      // Serifs only where the lecturer has chosen them.
      const serifs = made.theme.own?.type === 'serif';
      expect(html.includes("font-family:'Liberation Serif'")).toBe(serifs);
      expect(html).toContain(playerCss(getTheme(made)));
      // Only what a style can replace mentions USN's colours in the style sheets.
      const css = /<style>([\s\S]*?)<\/style>/.exec(html)![1]!;
      const bare = css.replace(/var\(--[a-z-]+, [^()]*(\([^()]*\))?[^()]*\)/g, '');
      expect(bare).not.toMatch(/#7800f0|#2f0b63|47, 11, 99/);
      expect(usedFonts(made)).toEqual(
        serifs ? ['sans-regular', 'sans-bold', 'serif-regular'] : ['sans-regular', 'sans-bold'],
      );
      // Nothing is missing when the logo is not wanted.
      expect(buildHtml(made, { ...sources, logo: {} }).logoMissing).toBe(false);
      expect(logoMissing).toBe(false);
    }
  });
});

describe('pictures on the dark style', () => {
  const withPictures = (): Project => {
    const one = newScene('content', 'A');
    one.elements.push(
      picture('e_photo', 'a_photo', box(0, 0, 800, 600)),
      text('e_on', 'body', box(50, 50, 400, 100)),
      text('e_half', 'body', box(700, 300, 400, 100)),
      text('e_beside', 'body', box(1000, 50, 400, 100)),
      {
        id: 'e_panel',
        type: 'shape',
        geometry: 'rect',
        fill: 'lysLilla',
        box: box(1000, 400, 800, 400),
      },
      picture('e_drawing', 'a_drawing', box(1100, 450, 300, 300)),
      { ...picture('e_ink', 'a_ink', box(1000, 100, 300, 60)), blend: 'multiply' } as Element,
    );
    const made = project('mork', one);
    made.assets.a_photo = { kind: 'image', file: 'media/a.jpg', mime: 'image/jpeg', bytes: 1 };
    made.assets.a_drawing = { kind: 'image', file: 'media/b.png', mime: 'image/png', bytes: 1 };
    made.assets.a_ink = { kind: 'image', file: 'media/c.png', mime: 'image/png', bytes: 1 };
    return made;
  };

  it('says what stands on a picture and on what colour', () => {
    const { elements } = withPictures().scenes[0]!;
    const at = (id: string): number => elements.findIndex((el) => el.id === id);
    expect(standsOnPicture(elements, at('e_on'))).toBe(true);
    expect(standsOnPicture(elements, at('e_half'))).toBe(false);
    expect(standsOnPicture(elements, at('e_beside'))).toBe(false);
    expect(standsOnPicture(elements, at('e_photo'))).toBe(false);
    expect(standsOnColor(elements, at('e_drawing'), 'hvit')).toBe('lysLilla');
    expect(standsOnColor(elements, at('e_beside'), 'hvit')).toBe('hvit');
  });

  it('what stands on a picture keeps its colours from the light style', () => {
    const made = withPictures();
    const root = render(made, made.scenes[0]!);
    expect(part(root, 'e_on', '.ls-text').style.color).toBe(NEUTRAL_LIGHT.text.sort);
    expect(part(root, 'e_beside', '.ls-text').style.color).toBe(NEUTRAL_DARK.text.sort);
  });

  it('an own style with a dark ground does the same, in its own colours', () => {
    const made = withPictures();
    made.theme = own({ ground: 'dark', main: '#2c6a3f' });
    const root = render(made, made.scenes[0]!);
    const light = getTheme(project(own({ main: '#2c6a3f' }))).colors;
    expect(getTheme(made).onPicture).toEqual(light);
    expect(part(root, 'e_on', '.ls-text').style.color).toBe(light.text.sort);
    expect(part(root, 'e_beside', '.ls-text').style.color).toBe(getTheme(made).colors.text.sort);
    expect(part(root, 'e_drawing', '.ls-image').style.background).toBe(light.area.lysLilla);
    expect(root.querySelector<HTMLElement>('[data-el="e_ink"]')!.style.mixBlendMode).toBe('screen');
  });

  it('a picture that can be seen through gets the light ground it was made for; a photo does not', () => {
    const made = withPictures();
    const root = render(made, made.scenes[0]!);
    expect(part(root, 'e_drawing', '.ls-image').style.background).toBe(NEUTRAL_LIGHT.area.lysLilla);
    expect(part(root, 'e_photo', '.ls-image').style.background).toBe('');
    made.theme.style = 'lys';
    const lightRoot = render(made, made.scenes[0]!);
    expect(part(lightRoot, 'e_drawing', '.ls-image').style.background).toBe('');
  });

  it('ink that darkens a light slide lightens a dark one', () => {
    const made = withPictures();
    const ink = (): CSSStyleDeclaration =>
      render(made, made.scenes[0]!).querySelector<HTMLElement>('[data-el="e_ink"]')!.style;
    expect(ink().mixBlendMode).toBe('screen');
    expect(ink().filter).toContain('invert(1)');
    made.theme.style = 'lys';
    expect(ink().mixBlendMode).toBe('multiply');
    expect(ink().filter).toBe('');
  });
});
