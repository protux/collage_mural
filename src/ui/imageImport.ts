import type { ImageItem } from "./state";

/** Photos decoded at the same time; keeps peak memory low on phones (ADR 0010). */
export const DECODE_CONCURRENCY = 2;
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

/** Releases the pixel memory of a canvas right away (Safari keeps it otherwise). */
export function releaseCanvas(canvas: HTMLCanvasElement): void {
  canvas.width = 0;
  canvas.height = 0;
}

/**
 * Decodes a file with EXIF orientation applied. Browsers that do not know the
 * `imageOrientation: "from-image"` value throw a TypeError; they get a second try
 * without options (they usually apply the orientation by default anyway).
 */
export async function decodeOriented(file: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch (err) {
    if (err instanceof TypeError) return createImageBitmap(file);
    throw err;
  }
}

/** Returns a resized copy and closes the input bitmap. */
async function resize(bitmap: ImageBitmap, width: number, height: number): Promise<ImageBitmap> {
  if (bitmap.width === width && bitmap.height === height) return bitmap;
  try {
    return await createImageBitmap(bitmap, {
      resizeWidth: width,
      resizeHeight: height,
      resizeQuality: "high",
    });
  } catch {
    // Older browsers without resize options: scale via canvas.
    const { canvas, ctx } = canvas2d(width, height);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, width, height);
    const scaled = await createImageBitmap(canvas);
    releaseCanvas(canvas);
    return scaled;
  } finally {
    bitmap.close();
  }
}

function fitLongEdge(width: number, height: number, edge: number) {
  const scale = Math.min(1, edge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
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
      (blob) => {
        releaseCanvas(canvas);
        if (blob) resolve(URL.createObjectURL(blob));
        else reject(new Error("thumbnail failed"));
      },
      "image/jpeg",
      0.8,
    ),
  );
}

function makeSample(bitmap: ImageBitmap): Uint8ClampedArray {
  const { width, height } = fitLongEdge(bitmap.width, bitmap.height, SAMPLE_EDGE);
  const { canvas, ctx } = canvas2d(width, height, true);
  ctx.drawImage(bitmap, 0, 0, width, height);
  const data = ctx.getImageData(0, 0, width, height).data;
  releaseCanvas(canvas);
  return data;
}

/**
 * Decodes a file into an ImageItem whose preview bitmap has at most `previewEdge` px on
 * its long side. Rejects for files the browser cannot decode; never leaks bitmaps.
 */
export async function loadImage(file: File, previewEdge: number): Promise<ImageItem> {
  const full = await decodeOriented(file);
  const { width, height } = full;
  let preview: ImageBitmap | null = null;
  let thumbUrl: string | null = null;
  try {
    const size = fitLongEdge(width, height, previewEdge);
    preview = await resize(full, size.width, size.height); // closes `full`
    thumbUrl = await makeThumb(preview);
    const sample = makeSample(preview);
    return {
      id: `img-${nextId++}`,
      name: file.name,
      file,
      width,
      height,
      preview,
      thumbUrl,
      sample,
    };
  } catch (err) {
    if (preview) preview.close();
    else full.close();
    if (thumbUrl) URL.revokeObjectURL(thumbUrl);
    throw err;
  }
}

/** Loads files with limited concurrency; results keep the input order. */
export async function loadImages(
  files: readonly File[],
  previewEdge: number,
  concurrency = DECODE_CONCURRENCY,
): Promise<PromiseSettledResult<ImageItem>[]> {
  const results = new Array<PromiseSettledResult<ImageItem>>(files.length);
  let next = 0;
  const worker = async () => {
    while (next < files.length) {
      const i = next++;
      try {
        results[i] = { status: "fulfilled", value: await loadImage(files[i]!, previewEdge) };
      } catch (reason) {
        results[i] = { status: "rejected", reason };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, files.length) }, worker));
  return results;
}

/** Decodes the original file again at the given size, for export. */
export async function decodeForExport(item: ImageItem, width: number, height: number) {
  return resize(await decodeOriented(item.file), width, height);
}

export function releaseImage(item: ImageItem): void {
  item.preview.close();
  URL.revokeObjectURL(item.thumbUrl);
}
