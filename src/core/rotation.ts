import type { Focus, Rect } from "./geometry";

/**
 * Turning a photo in quarter turns (ADR 0019). All other geometry (layout, focus, zoom,
 * cover crop) works on the *rotated* photo; only drawing maps back to the stored bitmap.
 */

/** Clockwise rotation in degrees. */
export type Rotation = 0 | 90 | 180 | 270;

/** Next rotation after a quarter turn: +1 clockwise, -1 counter-clockwise. */
export function turn(rotation: Rotation, direction: 1 | -1): Rotation {
  return ((((rotation + direction * 90) % 360) + 360) % 360) as Rotation;
}

/** Size of a w×h photo after the rotation. */
export function rotatedSize(w: number, h: number, rotation: Rotation) {
  return rotation % 180 === 0 ? { width: w, height: h } : { width: h, height: w };
}

/**
 * Maps a rectangle given in the rotated photo back to the stored photo of size (w, h).
 * Clockwise by 90°, rotated point (u, v) comes from stored point (v, h − u).
 */
export function rotateRectToSource(r: Rect, rotation: Rotation, w: number, h: number): Rect {
  switch (rotation) {
    case 0:
      return { ...r };
    case 90:
      return { x: r.y, y: h - r.x - r.w, w: r.h, h: r.w };
    case 180:
      return { x: w - r.x - r.w, y: h - r.y - r.h, w: r.w, h: r.h };
    case 270:
      return { x: w - r.y - r.h, y: r.x, w: r.h, h: r.w };
  }
}

/** The same photo point, expressed in the photo after one more quarter turn. */
export function rotateFocus(f: Focus, direction: 1 | -1): Focus {
  return direction === 1 ? { x: 1 - f.y, y: f.x } : { x: f.y, y: 1 - f.x };
}
