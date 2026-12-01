export type FormatId = "square" | "portrait" | "landscape";

export interface Format {
  id: FormatId;
  /** width : height */
  ratio: readonly [number, number];
}

/** Collage formats, see ADR 0004. */
export const FORMATS: Record<FormatId, Format> = {
  square: { id: "square", ratio: [1, 1] },
  portrait: { id: "portrait", ratio: [4, 5] },
  landscape: { id: "landscape", ratio: [3, 2] },
};

export const EXPORT_LONG_EDGES = [1080, 2048, 4096] as const;
export type ExportLongEdge = (typeof EXPORT_LONG_EDGES)[number];

/** width / height of a format */
export function formatAspect(id: FormatId): number {
  const [w, h] = FORMATS[id].ratio;
  return w / h;
}

/** Pixel size of a format so that its longer edge equals `longEdge`. */
export function sizeForLongEdge(id: FormatId, longEdge: number): { width: number; height: number } {
  const aspect = formatAspect(id);
  return aspect >= 1
    ? { width: longEdge, height: Math.round(longEdge / aspect) }
    : { width: Math.round(longEdge * aspect), height: longEdge };
}

export type ExportType = "png" | "jpeg";

export const MIME_TYPES: Record<ExportType, string> = { png: "image/png", jpeg: "image/jpeg" };

/** File name like `collage-2026-12-01-1042.jpg` (local time). */
export function exportFilename(type: ExportType, date: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  const stamp = `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}`;
  return `collage-${stamp}.${type === "jpeg" ? "jpg" : "png"}`;
}
