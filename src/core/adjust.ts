import { CENTER, type Focus } from "./geometry";
import type { Rotation } from "./rotation";

/**
 * Per-photo adjustments (ADR 0018): fixed aspect ratio, zoom and the focus point that
 * chooses the visible part.
 */

/** Fixed aspect ratios a photo can be shown in (width : height); null = its own. */
export const ASPECT_PRESETS = {
  original: null,
  "1:1": [1, 1],
  "4:5": [4, 5],
  "2:3": [2, 3],
  "9:16": [9, 16],
  "5:4": [5, 4],
  "3:2": [3, 2],
  "16:9": [16, 9],
} as const satisfies Record<string, readonly [number, number] | null>;

export type AspectId = keyof typeof ASPECT_PRESETS;
export const ASPECT_IDS = Object.keys(ASPECT_PRESETS) as AspectId[];

export const MIN_ZOOM = 1;
/** Beyond 3x typical phone photos get visibly soft even in the export. */
export const MAX_ZOOM = 3;

export interface Adjustment {
  aspect: AspectId;
  zoom: number;
  /** focus in the rotated photo */
  focus: Focus;
  /** clockwise quarter turns, e.g. to fix a photo saved the wrong way round (ADR 0019) */
  rotation: Rotation;
}

export const DEFAULT_ADJUSTMENT: Adjustment = {
  aspect: "original",
  zoom: 1,
  focus: CENTER,
  rotation: 0,
};

/** Aspect ratio the layout uses for a photo of (w, h) with the given preset. */
export function layoutAspect(w: number, h: number, aspect: AspectId): number {
  const preset = ASPECT_PRESETS[aspect];
  return preset ? preset[0] / preset[1] : w / h;
}

export function parseAspectId(value: string): AspectId | null {
  return Object.hasOwn(ASPECT_PRESETS, value) ? (value as AspectId) : null;
}

export function clampZoom(zoom: number): number {
  return Number.isFinite(zoom) ? Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom)) : MIN_ZOOM;
}

export function isDefault(a: Adjustment): boolean {
  return (
    a.aspect === "original" &&
    a.zoom === 1 &&
    a.rotation === 0 &&
    a.focus.x === CENTER.x &&
    a.focus.y === CENTER.y
  );
}
