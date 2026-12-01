/**
 * Pure helpers for importing photos and sizing decoded images (ADR 0010).
 */

/** Most photos a collage can hold. */
export const MAX_IMAGES = 40;

const IMAGE_EXTENSIONS = /\.(jpe?g|png|webp|gif|avif|heic|heif|bmp)$/i;

/** Keeps only files that look like images (some platforms send an empty MIME type). */
export function filterImageFiles<F extends { name: string; type: string }>(
  files: Iterable<F>,
): F[] {
  return [...files].filter(
    (f) => f.type.startsWith("image/") || (f.type === "" && IMAGE_EXTENSIONS.test(f.name)),
  );
}

/**
 * How many offered photos fit, counting photos that are still being decoded so that
 * several quick drops cannot exceed the limit together.
 */
export function planImport(o: { existing: number; pending: number; offered: number; max: number }) {
  const free = Math.max(0, o.max - o.existing - o.pending);
  const accept = Math.min(free, o.offered);
  return { accept, rejected: o.offered - accept };
}

/** Memory budget for all preview bitmaps together, in pixels (4 bytes each). */
const PREVIEW_BUDGET_PX = 48_000_000;
const PREVIEW_MAX_EDGE = 2048;
const PREVIEW_MIN_EDGE = 1024;

/**
 * Long edge of the in-memory preview bitmap when the collage holds `count` photos.
 * Export does not use these bitmaps but decodes the original files again.
 */
export function previewEdge(count: number): number {
  const perImage = PREVIEW_BUDGET_PX / Math.max(1, count);
  // long edge of a 4:3 image with `perImage` pixels
  const edge = Math.sqrt((perImage * 4) / 3);
  return Math.round(Math.min(PREVIEW_MAX_EDGE, Math.max(PREVIEW_MIN_EDGE, edge)));
}

/**
 * Size to decode an image of (w, h) at, so that it covers a cell of (cellW, cellH)
 * pixels without upscaling beyond the original.
 */
export function exportDecodeSize(w: number, h: number, cellW: number, cellH: number, zoom = 1) {
  // a zoomed-in photo shows a smaller part, which needs proportionally more pixels
  const scale = Math.min(1, Math.max(cellW / w, cellH / h) * Math.max(1, zoom));
  return { width: Math.max(1, Math.ceil(w * scale)), height: Math.max(1, Math.ceil(h * scale)) };
}
