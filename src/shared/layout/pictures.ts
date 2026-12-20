// What an element stands on: a picture, a filled shape, or the slide itself.
// The dark style needs to know. Pictures do not change with the style, so
// what stands on one keeps its colours from the light style; and a picture
// that can be seen through is given what it stood on there.
// Takes only types from the format, like ./rows.ts, so the exported HTML
// file does not grow by the format's checking code.
import type { Element, PaletteColor, Surface } from '../format/schema';

type Box = Element['box'];

/** True when at least half of `box` lies on `under`. */
function liesOn(box: Box, under: Box): boolean {
  const w = Math.max(1, box.w);
  const h = Math.max(1, box.h);
  const wide = Math.min(box.x + w, under.x + under.w) - Math.max(box.x, under.x);
  const tall = Math.min(box.y + h, under.y + under.h) - Math.max(box.y, under.y);
  return wide > 0 && tall > 0 && wide * tall >= (w * h) / 2;
}

/** True when the element at `index` (back to front) stands on a picture or a video. */
export function standsOnPicture(elements: readonly Element[], index: number): boolean {
  const { box } = elements[index]!;
  for (let i = 0; i < index; i++) {
    const under = elements[i]!;
    if ((under.type === 'image' && !under.blend) || under.type === 'video') {
      if (liesOn(box, under.box)) return true;
    }
  }
  return false;
}

/** The colour the element at `index` stands on: the topmost filled shape under it, or the slide. */
export function standsOnColor(
  elements: readonly Element[],
  index: number,
  surface: Surface,
): PaletteColor {
  const { box } = elements[index]!;
  for (let i = index - 1; i >= 0; i--) {
    const under = elements[i]!;
    if (under.type === 'shape' && under.fill && liesOn(box, under.box)) return under.fill;
  }
  return surface;
}
