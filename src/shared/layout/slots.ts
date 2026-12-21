// A place for a picture (`type: 'slot'`), as layouts and templates have:
// the picture that is chosen takes its place. Types only from the format.
import type { ImageElement, SlotElement } from '../format/schema';

/**
 * The picture that takes a place: fitted whole inside the place's box and
 * centred in it, never cut. It keeps the place's id, so steps that brought
 * the place in bring the picture in, and lines fastened to the place stay
 * fastened; and it keeps its name, group and "Lær mer" content.
 */
export function pictureInSlot(
  slot: SlotElement,
  asset: string,
  size: { w: number; h: number },
): ImageElement {
  const k = Math.min(slot.box.w / size.w, slot.box.h / size.h);
  const w = Math.max(8, Math.round(size.w * k));
  const h = Math.max(8, Math.round(size.h * k));
  return {
    id: slot.id,
    type: 'image',
    asset,
    alt: '',
    box: {
      x: Math.round(slot.box.x + (slot.box.w - w) / 2),
      y: Math.round(slot.box.y + (slot.box.h - h) / 2),
      w,
      h,
      rotation: slot.box.rotation,
    },
    ...(slot.name !== undefined ? { name: slot.name } : {}),
    ...(slot.group !== undefined ? { group: slot.group } : {}),
    ...(slot.more !== undefined ? { more: slot.more } : {}),
  };
}
