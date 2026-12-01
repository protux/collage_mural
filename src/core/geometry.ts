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
 * as the image allows. A zoom above 1 shrinks the window accordingly.
 */
export function coverSourceRect(
  imgW: number,
  imgH: number,
  targetAspect: number,
  focus: Focus = CENTER,
  zoom = 1,
): Rect {
  const imgAspect = imgW / imgH;
  // zoom > 1 shows a smaller window of the photo (ADR 0018)
  const z = Math.max(1, zoom);
  const w = (imgAspect > targetAspect ? imgH * targetAspect : imgW) / z;
  const h = (imgAspect > targetAspect ? imgH : imgW / targetAspect) / z;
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
  zoom = 1,
): Focus {
  const r = coverSourceRect(imgW, imgH, targetAspect, focus, zoom);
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
  zoom = 1,
): Focus {
  const aspect = cellW / cellH;
  const start = effectiveFocus(imgW, imgH, aspect, focus, zoom);
  const window = coverSourceRect(imgW, imgH, aspect, start, zoom);
  const photoPxPerCellPx = window.w / cellW;
  return effectiveFocus(
    imgW,
    imgH,
    aspect,
    { x: start.x - (dx * photoPxPerCellPx) / imgW, y: start.y - (dy * photoPxPerCellPx) / imgH },
    zoom,
  );
}

/**
 * New focus after changing the zoom from `from` to `to`, keeping the photo point under
 * the anchor (ax, ay: 0..1 inside the cell, e.g. the mouse pointer or the middle between
 * two fingers) in place, as far as the photo borders allow.
 */
export function zoomAt(
  focus: Focus,
  from: number,
  to: number,
  ax: number,
  ay: number,
  imgW: number,
  imgH: number,
  cellAspect: number,
): Focus {
  const before = coverSourceRect(imgW, imgH, cellAspect, focus, from);
  const px = before.x + ax * before.w;
  const py = before.y + ay * before.h;
  const w = (before.w * Math.max(1, from)) / Math.max(1, to);
  const h = (before.h * Math.max(1, from)) / Math.max(1, to);
  return effectiveFocus(
    imgW,
    imgH,
    cellAspect,
    { x: (px - ax * w + w / 2) / imgW, y: (py - ay * h + h / 2) / imgH },
    to,
  );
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
