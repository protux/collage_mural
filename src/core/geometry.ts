export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Source rectangle of an image of size (imgW, imgH) that covers a target with the
 * given aspect ratio (CSS `object-fit: cover`, centered).
 */
export function coverSourceRect(imgW: number, imgH: number, targetAspect: number): Rect {
  const imgAspect = imgW / imgH;
  if (imgAspect > targetAspect) {
    const w = imgH * targetAspect;
    return { x: (imgW - w) / 2, y: 0, w, h: imgH };
  }
  const h = imgW / targetAspect;
  return { x: 0, y: (imgH - h) / 2, w: imgW, h };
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
