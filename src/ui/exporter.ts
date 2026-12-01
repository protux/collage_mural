import { toPixelRect, type Focus } from "../core/geometry";
import { exportDecodeSize } from "../core/imports";
import type { Cell } from "../core/layout";
import { MIME_TYPES, sizeForLongEdge, type ExportType, type FormatId } from "../core/formats";
import { rotatedSize, type Rotation } from "../core/rotation";
import { drawBackground, drawCell } from "../render/renderCollage";
import { decodeForExport, releaseCanvas } from "./imageImport";
import type { ImageItem } from "./state";

export const JPEG_QUALITY = 0.92;

export interface ExportJob {
  cells: readonly Cell[];
  images: readonly ImageItem[];
  frameColor: string;
  cornerRadius: number;
  /** visible part per image index, as in the preview */
  focus: readonly (Focus | undefined)[];
  /** zoom per image index, as in the preview */
  zoom: readonly (number | undefined)[];
  /** clockwise rotation per image index, as in the preview */
  rotation: readonly (Rotation | undefined)[];
  format: FormatId;
  longEdge: number;
  type: ExportType;
}

/**
 * Renders the collage at export size. Each photo is decoded from its original file at
 * just the size its cell needs, one after another, so memory stays low (ADR 0010).
 * If a file cannot be read any more, the preview bitmap is used instead.
 */
export async function renderToBlob(job: ExportJob): Promise<Blob> {
  const { width, height } = sizeForLongEdge(job.format, job.longEdge);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  try {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D canvas not available");
    drawBackground(ctx, width, height, job.frameColor);
    for (const cell of job.cells) {
      const item = job.images[cell.index];
      if (!item) continue;
      const px = toPixelRect(cell, width, height);
      if (px.w <= 0 || px.h <= 0) continue;
      const zoom = job.zoom[cell.index] ?? 1;
      const rotation = job.rotation[cell.index] ?? 0;
      // size needed in the rotated photo, decoded from the stored (unrotated) original
      const turned = rotatedSize(item.width, item.height, rotation);
      const need = exportDecodeSize(turned.width, turned.height, px.w, px.h, zoom);
      const size = rotatedSize(need.width, need.height, rotation);
      let bitmap: ImageBitmap | null = null;
      try {
        bitmap = await decodeForExport(item, size.width, size.height);
      } catch (err) {
        console.warn(`falling back to preview for ${item.name}`, err);
      }
      const source = bitmap ?? item.preview;
      drawCell(
        ctx,
        cell,
        { source, width: source.width, height: source.height },
        width,
        height,
        job.cornerRadius,
        job.focus[cell.index],
        zoom,
        rotation,
      );
      bitmap?.close();
    }
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error("toBlob returned null"))),
        MIME_TYPES[job.type],
        JPEG_QUALITY,
      ),
    );
  } finally {
    releaseCanvas(canvas);
  }
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Whether the Web Share API can share image files on this device. */
export function canShareFiles(): boolean {
  if (typeof navigator.canShare !== "function" || typeof navigator.share !== "function")
    return false;
  try {
    const probe = new File([new Uint8Array([0])], "probe.png", { type: "image/png" });
    return navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

/** Whether PNG images can be written to the clipboard (desktop fallback for sharing). */
export function canCopyImage(): boolean {
  if (typeof ClipboardItem === "undefined" || typeof navigator.clipboard?.write !== "function")
    return false;
  return typeof ClipboardItem.supports === "function" ? ClipboardItem.supports("image/png") : true;
}

/**
 * Writes a PNG to the clipboard. The blob is passed as a promise so that the call
 * happens synchronously inside the click handler (Safari requires that); browsers that
 * do not accept promises get the resolved blob.
 */
export async function copyImage(png: Promise<Blob>): Promise<void> {
  try {
    await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
  } catch (err) {
    if (!(err instanceof TypeError)) throw err;
    await navigator.clipboard.write([new ClipboardItem({ "image/png": await png })]);
  }
}

export type ShareOutcome = "shared" | "cancelled" | "needs-gesture";

/** Opens the system share sheet. */
export async function shareBlob(
  blob: Blob,
  filename: string,
  title: string,
): Promise<ShareOutcome> {
  const file = new File([blob], filename, { type: blob.type });
  try {
    await navigator.share({ files: [file], title });
    return "shared";
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") return "cancelled";
    // The user activation expired while rendering; a second tap will work.
    if (err instanceof DOMException && err.name === "NotAllowedError") return "needs-gesture";
    throw err;
  }
}
