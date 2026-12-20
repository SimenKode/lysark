// @vitest-environment happy-dom
// The three styles a project can have: USN's, neutral light and neutral
// dark. What is checked: text can be read on every colour it can stand on,
// changing style moves nothing and changes nothing in the project, the
// neutral styles carry nothing that is USN's, and what stands on a picture
// can still be read on the dark style. The content is neutral ("A", "B").
import { describe, expect, it } from 'vitest';
import { buildHtml, usedFonts, type ExportSources } from '../src/exporter/html';
import { playerCss } from '../src/player/css';
import { newProject, newScene, richText } from '../src/shared/format/factory';
import {
  PALETTE_COLORS,
  SURFACES,
  THEME_STYLES,
  parseProject,
  type Element,
  type PaletteColor,
  type Project,
  type Scene,
  type ThemeStyle,
} from '../src/shared/format/schema';
import { standsOnColor, standsOnPicture } from '../src/shared/layout/pictures';
import { SCENE_STRINGS, renderScene, type RenderContext } from '../src/shared/render/scene';
import { applySceneMoves, sceneMoves } from '../src/shared/render/timeline';
import { NEUTRAL_DARK, NEUTRAL_LIGHT, type ThemeColors } from '../src/shared/theme/colors';
import { CONTRAST_TABLE } from '../src/shared/theme/contrast';
import { PALETTE } from '../src/shared/theme/palette';
import {
  THEME_REN,
  THEME_REN_UPRIGHT,
  defaultTextColor,
  drawnFontSize,
  getTheme,
  markColors,
  themeVars,
} from '../src/shared/theme/theme';

const NEUTRAL = ['lys', 'mork'] as const;

function project(style: ThemeStyle, scene?: Scene): Project {
  const made = newProject('A');
  made.theme.style = style;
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
  it('are neutral light, neutral dark and USN’s, and a new project is neutral and light', () => {
    expect(THEME_STYLES).toEqual(['lys', 'mork', 'ren']);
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
    expect(read.version).toBe(22);
    expect(read.theme).toEqual({ style: 'ren' });
    expect(read.scenes).toEqual(old.scenes);
  });
});

describe('the manuscript in the HTML file', () => {
  it('is kept in a lecture from before, unless the lecturer had kept it from the students', () => {
    for (const shown of [true, false]) {
      const old = JSON.parse(JSON.stringify(project('lys', newScene('content', 'A')))) as Project;
      (old as { version: number }).version = 21;
      (old as { export: unknown }).export = { showScript: shown };
      const read = parseProject(old);
      expect(read.version).toBe(22);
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

describe('the colours of the neutral styles', () => {
  const styles: Array<[string, ThemeColors]> = [
    ['light', NEUTRAL_LIGHT],
    ['dark', NEUTRAL_DARK],
  ];

  it.each(styles)('%s: every text colour a surface allows can be read on it', (_name, colors) => {
    for (const surface of SURFACES) {
      for (const { color, large } of CONTRAST_TABLE[surface]) {
        const got = contrast(colors.area[surface], colors.text[color]);
        expect(got, `${color} on ${surface}`).toBeGreaterThanOrEqual(large ? 3 : 4.5);
      }
    }
  });

  it.each(styles)('%s: text in a shape can be read on any fill', (_name, colors) => {
    for (const fill of PALETTE_COLORS) {
      const own = defaultTextColor(THEME_REN, fill, 'body', 30);
      const got = contrast(colors.area[fill], colors.text[own]);
      expect(got, `${own} in ${fill}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(styles)('%s: marked text, table heads and buttons can be read', (_name, colors) => {
    const pairs: Array<[PaletteColor, PaletteColor]> = [
      ['lilla', 'hvit'],
      ['indigo', 'hvit'],
      ['hvit', 'lilla'],
      ['hvit', 'indigo'],
    ];
    for (const surface of PALETTE_COLORS) {
      const mark = markColors(surface);
      pairs.push([mark.field, mark.text]);
    }
    for (const [area, own] of pairs) {
      expect(
        contrast(colors.area[area], colors.text[own]),
        `${own} on ${area}`,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(styles)('%s: the lines a slide draws by itself can be seen', (_name, colors) => {
    for (const surface of SURFACES) {
      const own = defaultTextColor(THEME_REN, surface, 'body', 36);
      const got = contrast(colors.area[surface], colors.line[own]);
      expect(got, `${own} on ${surface}`).toBeGreaterThanOrEqual(3);
    }
  });

  it('dark: all text is lighter than every area, so a text box can lie on any shape', () => {
    for (const area of PALETTE_COLORS) {
      for (const own of PALETTE_COLORS) {
        const got = contrast(NEUTRAL_DARK.area[area], NEUTRAL_DARK.text[own]);
        expect(light(NEUTRAL_DARK.text[own])).toBeGreaterThan(light(NEUTRAL_DARK.area[area]));
        expect(got, `${own} on ${area}`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('no two colours have the same name where they are chosen', () => {
    for (const style of THEME_STYLES) {
      const { colorNames } = getTheme(project(style));
      for (const use of ['area', 'line', 'text'] as const) {
        expect(new Set(Object.values(colorNames[use])).size, `${style} ${use}`).toBe(
          PALETTE_COLORS.length,
        );
      }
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
    for (const style of NEUTRAL) expect(places(render(project(style, one), one))).toEqual(usn);
    expect(JSON.stringify(one)).toBe(before);
  });

  it.each(NEUTRAL)('%s: areas, lines and text have the colours of the style', (style) => {
    const one = scene();
    const made = project(style, one);
    const { colors, surfaces, fonts } = getTheme(made);
    const root = render(made, one);
    expect(root.style.background).toBe(colors.area[surfaces.content]);
    expect(part(root, 'e_body', '.ls-text').style.color).toBe(colors.text.sort);
    expect(part(root, 'e_shape', 'rect').getAttribute('fill')).toBe(colors.area.lilla);
    expect(part(root, 'e_shape', '.ls-shape-content').style.color).toBe(colors.text.hvit);
    expect(part(root, 'e_line', 'line').getAttribute('stroke')).toBe(colors.line.sort);
    expect(part(root, 'e_title', '.ls-text').style.fontFamily).toBe(
      part(root, 'e_body', '.ls-text').style.fontFamily,
    );
    expect(fonts.title).toBe(fonts.body);
  });

  it('draws titles and numbers smaller in the wider font, so they take the same room', () => {
    const one = newScene('content', 'A');
    const title = text('e_title', 'title', box(120, 96, 900, 110));
    if (title.type === 'text') title.fontSize = 100;
    one.elements.push(title, text('e_body', 'body', box(120, 240, 900, 200)));
    const size = (style: ThemeStyle, id: string): string =>
      part(render(project(style, one), one), id, '.ls-text').style.fontSize;
    expect(size('ren', 'e_title')).toBe('100px');
    expect(size('lys', 'e_title')).toBe('83px');
    expect(size('mork', 'e_title')).toBe('83px');
    expect(size('lys', 'e_body')).toBe(size('ren', 'e_body'));
  });

  it('marks in the colour of the style at a step', () => {
    const one = scene();
    one.timeline.push({
      id: 't1',
      kind: 'mark',
      actions: [{ target: 'e_body', effect: 'appear', duration: 0.1 }],
    });
    const outline = (style: ThemeStyle): string => {
      const root = render(project(style, one), one);
      applySceneMoves(root, sceneMoves(one, 1, Infinity));
      return root.querySelector<HTMLElement>('[data-el="e_body"]')!.style.outline;
    };
    expect(outline('ren')).toContain('255');
    expect(outline('lys')).not.toBe(outline('ren'));
    expect(outline('mork')).toBe(outline('lys'));
  });
});

describe('what is USN’s', () => {
  const front = (): Scene => {
    const made = newScene('title', 'A');
    made.elements.push(text('e_title', 'title', box(120, 220, 900, 300)));
    return made;
  };

  it('is on the slide in USN’s style, and not in the neutral ones', () => {
    const one = front();
    expect(one.showLogo && one.decoration).toBe(true);
    const usn = render(project('ren', one), one);
    expect(usn.querySelector('.ls-logo')).not.toBeNull();
    expect(usn.querySelector('.ls-decoration')).not.toBeNull();
    for (const style of NEUTRAL) {
      const root = render(project(style, one), one);
      expect(root.querySelector('.ls-logo')).toBeNull();
      expect(root.querySelector('.ls-decoration')).toBeNull();
    }
  });

  it('is not carried by the HTML file in a neutral style', () => {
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
    for (const style of NEUTRAL) {
      const made = project(style, front());
      const { html, logoMissing } = buildHtml(made, sources);
      expect(carries(html)).toBe(false);
      expect(html).not.toContain("font-family:'Liberation Serif'");
      expect(html).toContain(playerCss(getTheme(made)));
      // Only what a style can replace mentions USN's colours in the style sheets.
      const css = /<style>([\s\S]*?)<\/style>/.exec(html)![1]!;
      const bare = css.replace(/var\(--[a-z-]+, [^()]*(\([^()]*\))?[^()]*\)/g, '');
      expect(bare).not.toMatch(/#7800f0|#2f0b63|47, 11, 99/);
      expect(usedFonts(made)).toEqual(['sans-regular', 'sans-bold']);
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
