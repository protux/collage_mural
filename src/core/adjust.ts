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

/**
 * Importance levels (ADR 0020): target area relative to a normal photo. The layout aims
 * for these shares; they are a goal, not an exact size.
 */
export const SIZE_PRESETS = { small: 0.5, normal: 1, large: 2, highlight: 3.5 } as const;
export type SizeId = keyof typeof SIZE_PRESETS;
export const SIZE_IDS = Object.keys(SIZE_PRESETS) as SizeId[];

export const sizeWeight = (size: SizeId): number => SIZE_PRESETS[size];

export function parseSizeId(value: string): SizeId | null {
  return Object.hasOwn(SIZE_PRESETS, value) ? (value as SizeId) : null;
}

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
  /** importance level: how much room the photo gets (ADR 0020) */
  size: SizeId;
}

export const DEFAULT_ADJUSTMENT: Adjustment = {
  aspect: "original",
  zoom: 1,
  focus: CENTER,
  rotation: 0,
  size: "normal",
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
    a.size === "normal" &&
    a.focus.x === CENTER.x &&
    a.focus.y === CENTER.y
  );
}

/**
 * Sets the importance level of photo `id`. There is only one main photo: choosing a new
 * one turns a previous main photo into a normal one. Other adjustments stay.
 */
export function withSize(
  adjustments: Readonly<Record<string, Adjustment>>,
  id: string,
  size: SizeId,
): Record<string, Adjustment> {
  const next: Record<string, Adjustment> = {};
  for (const [key, a] of Object.entries(adjustments))
    next[key] =
      size === "highlight" && key !== id && a.size === "highlight" ? { ...a, size: "normal" } : a;
  next[id] = { ...(adjustments[id] ?? DEFAULT_ADJUSTMENT), size };
  return next;
}
