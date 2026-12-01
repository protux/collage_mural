import { MIME_TYPES, sizeForLongEdge, type ExportType, type FormatId } from "../core/formats";
import { renderCollage, type RenderOptions } from "../render/renderCollage";

export const JPEG_QUALITY = 0.92;

/** Renders the collage at export size into an image blob. */
export function renderToBlob(
  options: Omit<RenderOptions, "width" | "height">,
  format: FormatId,
  longEdge: number,
  type: ExportType,
): Promise<Blob> {
  const { width, height } = sizeForLongEdge(format, longEdge);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.reject(new Error("2D canvas not available"));
  renderCollage(ctx, { ...options, width, height });
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("toBlob returned null"))),
      MIME_TYPES[type],
      JPEG_QUALITY,
    ),
  );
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
  if (typeof navigator.canShare !== "function") return false;
  try {
    const probe = new File([new Uint8Array([0])], "probe.png", { type: "image/png" });
    return navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

export async function shareBlob(blob: Blob, filename: string, title: string): Promise<void> {
  const file = new File([blob], filename, { type: blob.type });
  try {
    await navigator.share({ files: [file], title });
  } catch (err) {
    // The user closing the share sheet is not an error.
    if (err instanceof DOMException && err.name === "AbortError") return;
    throw err;
  }
}
