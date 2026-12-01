import { coverSourceRect, toPixelRect } from "../core/geometry";
import type { Cell } from "../core/layout";

export interface RenderImage {
  source: CanvasImageSource;
  width: number;
  height: number;
}

export interface RenderOptions {
  width: number;
  height: number;
  cells: readonly Cell[];
  images: readonly RenderImage[];
  /** CSS colour of frame and gaps */
  frameColor: string;
  /** corner radius as fraction of the shorter collage edge; 0 = sharp corners */
  cornerRadius: number;
}

/** Corner radius used for "rounded" corners, relative to the shorter edge. */
export const ROUNDED_RADIUS = 0.025;

/** The subset of CanvasRenderingContext2D the renderer needs (eases testing). */
export type RenderContext = Pick<
  CanvasRenderingContext2D,
  | "save"
  | "restore"
  | "fillRect"
  | "beginPath"
  | "clip"
  | "drawImage"
  | "moveTo"
  | "arcTo"
  | "closePath"
  | "rect"
> & {
  fillStyle: CanvasRenderingContext2D["fillStyle"];
  imageSmoothingQuality: ImageSmoothingQuality;
};

function roundedRectPath(
  ctx: RenderContext,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  if (rr === 0) {
    ctx.rect(x, y, w, h);
    return;
  }
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/** Draws the collage. Used for both preview and export (ADR 0004). */
export function renderCollage(ctx: RenderContext, o: RenderOptions): void {
  ctx.save();
  ctx.fillStyle = o.frameColor;
  ctx.fillRect(0, 0, o.width, o.height);
  ctx.imageSmoothingQuality = "high";
  const radius = o.cornerRadius * Math.min(o.width, o.height);

  for (const cell of o.cells) {
    const img = o.images[cell.index];
    if (!img) continue;
    const r = toPixelRect(cell, o.width, o.height);
    if (r.w <= 0 || r.h <= 0) continue;
    const src = coverSourceRect(img.width, img.height, r.w / r.h);
    ctx.save();
    ctx.beginPath();
    roundedRectPath(ctx, r.x, r.y, r.w, r.h, radius);
    ctx.clip();
    ctx.drawImage(img.source, src.x, src.y, src.w, src.h, r.x, r.y, r.w, r.h);
    ctx.restore();
  }
  ctx.restore();
}
