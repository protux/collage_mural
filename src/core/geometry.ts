export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Point of a photo (0..1 in both axes) that should be in the centre of its cell. Stored
 * per photo instead of a pixel offset, so the chosen subject stays visible when the
 * layout, format or frame width changes (ADR 0017).
 */
export interface Focus {
  x: number;
  y: number;
}

export const CENTER: Focus = { x: 0.5, y: 0.5 };

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

/**
 * Source rectangle of an image of size (imgW, imgH) that covers a target with the
 * given aspect ratio (CSS `object-fit: cover`). The window is centred on `focus` as far
 * as the image allows.
 */
export function coverSourceRect(
  imgW: number,
  imgH: number,
  targetAspect: number,
  focus: Focus = CENTER,
): Rect {
  const imgAspect = imgW / imgH;
  const w = imgAspect > targetAspect ? imgH * targetAspect : imgW;
  const h = imgAspect > targetAspect ? imgH : imgW / targetAspect;
  return {
    x: clamp(focus.x * imgW - w / 2, 0, imgW - w),
    y: clamp(focus.y * imgH - h / 2, 0, imgH - h),
    w,
    h,
  };
}

/** The focus that is actually reachable for a cell of the given aspect (clamped). */
export function effectiveFocus(
  imgW: number,
  imgH: number,
  targetAspect: number,
  focus: Focus,
): Focus {
  const r = coverSourceRect(imgW, imgH, targetAspect, focus);
  return { x: (r.x + r.w / 2) / imgW, y: (r.y + r.h / 2) / imgH };
}

/**
 * New focus after dragging the photo by (dx, dy) pixels inside a cell of (cellW, cellH)
 * pixels. The photo follows the pointer. The result is clamped to what is reachable, so
 * dragging back reacts immediately.
 */
export function panFocus(
  focus: Focus,
  dx: number,
  dy: number,
  imgW: number,
  imgH: number,
  cellW: number,
  cellH: number,
): Focus {
  const aspect = cellW / cellH;
  const start = effectiveFocus(imgW, imgH, aspect, focus);
  const window = coverSourceRect(imgW, imgH, aspect, start);
  const photoPxPerCellPx = window.w / cellW;
  return effectiveFocus(imgW, imgH, aspect, {
    x: start.x - (dx * photoPxPerCellPx) / imgW,
    y: start.y - (dy * photoPxPerCellPx) / imgH,
  });
}

/** Fraction of the image that stays visible when shown with `cover` in a cell (0..1]. */
export function keptFraction(imageAspect: number, cellAspect: number): number {
  if (!(imageAspect > 0) || !(cellAspect > 0)) return 0;
  return Math.min(imageAspect / cellAspect, cellAspect / imageAspect);
}

/** Rounds a relative rect to whole pixels so that adjacent cells share edges exactly. */
export function toPixelRect(r: Rect, width: number, height: number): Rect {
  const x0 = Math.round(r.x * width);
  const y0 = Math.round(r.y * height);
  const x1 = Math.round((r.x + r.w) * width);
  const y1 = Math.round((r.y + r.h) * height);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
