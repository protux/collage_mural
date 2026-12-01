import type { ImageItem } from "./state";

export const MAX_IMAGES = 40;
/** longest edge kept in memory (ADR 0004) */
export const MAX_EDGE = 4096;
const SAMPLE_EDGE = 64;
const THUMB_EDGE = 200;

let nextId = 1;

function canvas2d(width: number, height: number, willReadFrequently = false) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently });
  if (!ctx) throw new Error("2D canvas not available");
  return { canvas, ctx };
}

async function decode(file: File): Promise<ImageBitmap> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const longest = Math.max(bitmap.width, bitmap.height);
  if (longest <= MAX_EDGE) return bitmap;
  const scale = MAX_EDGE / longest;
  const resizeWidth = Math.round(bitmap.width * scale);
  const resizeHeight = Math.round(bitmap.height * scale);
  try {
    const scaled = await createImageBitmap(bitmap, {
      resizeWidth,
      resizeHeight,
      resizeQuality: "high",
    });
    bitmap.close();
    return scaled;
  } catch {
    // Older browsers without resize options: scale via canvas.
    const { canvas, ctx } = canvas2d(resizeWidth, resizeHeight);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, resizeWidth, resizeHeight);
    bitmap.close();
    return createImageBitmap(canvas);
  }
}

function makeThumb(bitmap: ImageBitmap): Promise<string> {
  const { canvas, ctx } = canvas2d(THUMB_EDGE, THUMB_EDGE);
  const side = Math.min(bitmap.width, bitmap.height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(
    bitmap,
    (bitmap.width - side) / 2,
    (bitmap.height - side) / 2,
    side,
    side,
    0,
    0,
    THUMB_EDGE,
    THUMB_EDGE,
  );
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(URL.createObjectURL(blob)) : reject(new Error("thumbnail failed"))),
      "image/jpeg",
      0.8,
    ),
  );
}

function makeSample(bitmap: ImageBitmap): Uint8ClampedArray {
  const scale = SAMPLE_EDGE / Math.max(bitmap.width, bitmap.height);
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const { ctx } = canvas2d(w, h, true);
  ctx.drawImage(bitmap, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h).data;
}

/** Decodes a file into an ImageItem. Rejects for files the browser cannot decode. */
export async function loadImage(file: File): Promise<ImageItem> {
  const bitmap = await decode(file);
  return {
    id: `img-${nextId++}`,
    name: file.name,
    bitmap,
    width: bitmap.width,
    height: bitmap.height,
    thumbUrl: await makeThumb(bitmap),
    sample: makeSample(bitmap),
  };
}

export function releaseImage(item: ImageItem): void {
  item.bitmap.close();
  URL.revokeObjectURL(item.thumbUrl);
}

/** Keeps only files that look like images (some platforms send an empty type). */
export function filterImageFiles(files: Iterable<File>): File[] {
  return [...files].filter(
    (f) =>
      f.type.startsWith("image/") ||
      (f.type === "" && /\.(jpe?g|png|webp|gif|avif|heic|heif|bmp)$/i.test(f.name)),
  );
}
