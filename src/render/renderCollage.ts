import { CENTER, coverSourceRect, toPixelRect, type Focus } from "../core/geometry";
import { rotatedSize, rotateRectToSource, type Rotation } from "../core/rotation";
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
  /** visible part per image (same index as `images`); centred if missing */
  focus?: readonly (Focus | undefined)[];
  /** zoom per image (same index as `images`); 1 if missing */
  zoom?: readonly (number | undefined)[];
  /** clockwise rotation per image (same index as `images`); 0 if missing */
  rotation?: readonly (Rotation | undefined)[];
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
  | "stroke"
  | "translate"
  | "rotate"
> & {
  fillStyle: CanvasRenderingContext2D["fillStyle"];
  strokeStyle: CanvasRenderingContext2D["strokeStyle"];
  lineWidth: number;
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

/** Fills the whole canvas with the frame colour. */
export function drawBackground(ctx: RenderContext, width: number, height: number, color: string) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}

/**
 * Draws one image cover-cropped into its cell. `cornerRadius` is relative to the shorter
 * collage edge and is clamped so that small cells become at most a circle/pill.
 */
export function drawCell(
  ctx: RenderContext,
  cell: Cell,
  img: RenderImage,
  width: number,
  height: number,
  cornerRadius: number,
  focus: Focus = CENTER,
  zoom = 1,
  rotation: Rotation = 0,
): void {
  const r = toPixelRect(cell, width, height);
  if (r.w <= 0 || r.h <= 0) return;
  // crop in the rotated photo, then map back to the stored bitmap (ADR 0019)
  const turned = rotatedSize(img.width, img.height, rotation);
  const crop = coverSourceRect(turned.width, turned.height, r.w / r.h, focus, zoom);
  const src = rotateRectToSource(crop, rotation, img.width, img.height);
  ctx.save();
  ctx.imageSmoothingQuality = "high";
  ctx.beginPath();
  roundedRectPath(ctx, r.x, r.y, r.w, r.h, cornerRadius * Math.min(width, height));
  ctx.clip();
  if (rotation === 0) {
    ctx.drawImage(img.source, src.x, src.y, src.w, src.h, r.x, r.y, r.w, r.h);
  } else {
    // draw the stored bitmap turned around the cell centre; for quarter turns the
    // destination is the cell with width and height swapped
    const quarter = rotation % 180 !== 0;
    const dw = quarter ? r.h : r.w;
    const dh = quarter ? r.w : r.h;
    ctx.translate(r.x + r.w / 2, r.y + r.h / 2);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.drawImage(img.source, src.x, src.y, src.w, src.h, -dw / 2, -dh / 2, dw, dh);
  }
  ctx.restore();
}

/** Draws the collage. Used for the preview; export draws cell by cell (ADR 0004, 0010). */
export function renderCollage(ctx: RenderContext, o: RenderOptions): void {
  drawBackground(ctx, o.width, o.height, o.frameColor);
  for (const cell of o.cells) {
    const img = o.images[cell.index];
    if (img)
      drawCell(
        ctx,
        cell,
        img,
        o.width,
        o.height,
        o.cornerRadius,
        o.focus?.[cell.index],
        o.zoom?.[cell.index],
        o.rotation?.[cell.index],
      );
  }
}

/**
 * Marks a cell as selected (keyboard use in the preview; never part of an export).
 * A light and a dark ring keep it visible on any photo and frame colour.
 */
export function drawSelection(
  ctx: RenderContext,
  cell: Cell,
  width: number,
  height: number,
  cornerRadius: number,
  scale = 1,
): void {
  const r = toPixelRect(cell, width, height);
  if (r.w <= 0 || r.h <= 0) return;
  const radius = cornerRadius * Math.min(width, height);
  ctx.save();
  for (const [color, line, inset] of [
    ["#111111", 6 * scale, 3 * scale],
    ["#ffffff", 3 * scale, 3 * scale],
  ] as const) {
    ctx.beginPath();
    roundedRectPath(
      ctx,
      r.x + inset,
      r.y + inset,
      r.w - 2 * inset,
      r.h - 2 * inset,
      Math.max(0, radius - inset),
    );
    ctx.strokeStyle = color;
    ctx.lineWidth = line;
    ctx.stroke();
  }
  ctx.restore();
}
