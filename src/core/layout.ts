import { keptFraction, type Rect } from "./geometry";
import { createRng, pickWeighted, randInt, type Rng } from "./random";

/**
 * Guillotine layout engine, see ADR 0005.
 *
 * Coordinates: The layout is computed in a box of width `aspect` and height 1. The
 * resulting cells are normalised to 0..1 in both axes, so the renderer can scale them
 * to any pixel size.
 */

export type SplitDirection = "row" | "col";

export type LayoutTree =
  | { kind: "leaf"; index: number }
  | { kind: "split"; dir: SplitDirection; a: LayoutTree; b: LayoutTree };

export interface Cell extends Rect {
  /** index into the input image list */
  index: number;
}

export interface LayoutOptions {
  /** width / height of the collage */
  aspect: number;
  /** gap between images and outer border, as fraction of the shorter collage edge */
  gap: number;
  seed: number;
  /** number of random candidate trees to evaluate */
  candidates?: number;
  /** signature of a layout to avoid if any alternative exists (used by "shuffle") */
  avoid?: string;
}

export interface Layout {
  cells: Cell[];
  tree: LayoutTree | null;
  cost: number;
}

export const DEFAULT_CANDIDATES = 600;
/** cells whose shorter side is below this fraction of the short collage edge are penalised */
const MIN_CELL_SIDE = 0.1;
/** area ratio between the largest and the smallest image that is still fine */
const MAX_AREA_RATIO = 4;
/** candidates within this cost distance of the best one may be picked for variety */
const VARIETY_TOLERANCE = 0.03;
const VARIETY_POOL = 6;

/** Natural aspect ratio of a tree if no image were cropped and gaps were zero. */
export function naturalAspect(tree: LayoutTree, aspects: readonly number[]): number {
  if (tree.kind === "leaf") return aspects[tree.index] ?? 1;
  const a = naturalAspect(tree.a, aspects);
  const b = naturalAspect(tree.b, aspects);
  return tree.dir === "row" ? a + b : 1 / (1 / a + 1 / b);
}

/** Places a tree into a box of size (aspect x 1) with uniform gaps; returns normalised cells. */
export function placeTree(
  tree: LayoutTree,
  aspects: readonly number[],
  aspect: number,
  gap: number,
): Cell[] {
  const g = gap * Math.min(aspect, 1);
  const cells: Cell[] = [];
  const inner: Rect = { x: g, y: g, w: aspect - 2 * g, h: 1 - 2 * g };

  const visit = (node: LayoutTree, r: Rect): void => {
    if (node.kind === "leaf") {
      cells.push({ index: node.index, ...r });
      return;
    }
    const na = naturalAspect(node.a, aspects);
    const nb = naturalAspect(node.b, aspects);
    if (node.dir === "row") {
      const avail = Math.max(r.w - g, 0);
      const wa = (avail * na) / (na + nb);
      visit(node.a, { x: r.x, y: r.y, w: wa, h: r.h });
      visit(node.b, { x: r.x + wa + g, y: r.y, w: avail - wa, h: r.h });
    } else {
      const avail = Math.max(r.h - g, 0);
      const ha = (avail * (1 / na)) / (1 / na + 1 / nb);
      visit(node.a, { x: r.x, y: r.y, w: r.w, h: ha });
      visit(node.b, { x: r.x, y: r.y + ha + g, w: r.w, h: avail - ha });
    }
  };
  visit(tree, inner);

  return cells
    .sort((p, q) => p.index - q.index)
    .map((c) => ({ index: c.index, x: c.x / aspect, y: c.y, w: c.w / aspect, h: c.h }));
}

/** Cost of a placed layout; lower is better. Infinity for degenerate layouts. */
export function scoreCells(
  cells: readonly Cell[],
  aspects: readonly number[],
  aspect: number,
): number {
  if (cells.length === 0) return 0;
  const short = Math.min(aspect, 1);
  let areaSum = 0;
  let lossSum = 0;
  let maxLoss = 0;
  let minArea = Infinity;
  let maxArea = 0;
  let thin = 0;
  for (const c of cells) {
    const w = c.w * aspect;
    const h = c.h;
    if (!(w > 0) || !(h > 0)) return Infinity;
    const area = w * h;
    const loss = 1 - keptFraction(aspects[c.index] ?? 1, w / h);
    areaSum += area;
    lossSum += loss * area;
    maxLoss = Math.max(maxLoss, loss);
    minArea = Math.min(minArea, area);
    maxArea = Math.max(maxArea, area);
    const side = Math.min(w, h) / short;
    if (side < MIN_CELL_SIDE) thin += (MIN_CELL_SIDE - side) / MIN_CELL_SIDE;
  }
  const meanLoss = lossSum / areaSum;
  const imbalance = Math.max(0, Math.log(maxArea / minArea) - Math.log(MAX_AREA_RATIO));
  return meanLoss + 0.5 * maxLoss + 0.15 * imbalance + thin;
}

/**
 * Random tree over the images lo..hi (in list order), guided by the aspect ratio of
 * the rectangle it is supposed to fill.
 */
export function randomTree(
  rng: Rng,
  aspects: readonly number[],
  lo: number,
  hi: number,
  rectAspect: number,
): LayoutTree {
  if (lo === hi) return { kind: "leaf", index: lo };
  const n = hi - lo + 1;
  // Wide rectangles are more likely split side by side, tall ones stacked.
  const pRow = (rectAspect * rectAspect) / (rectAspect * rectAspect + 1);
  const dir: SplitDirection = rng() < 0.15 + 0.7 * pRow ? "row" : "col";
  // Prefer balanced splits, but allow everything.
  const weights = Array.from({ length: n - 1 }, (_, i) => {
    const left = i + 1;
    return 1 + Math.min(left, n - left);
  });
  const k = lo + pickWeighted(rng, weights);
  const fa = (k - lo + 1) / n;
  const aspectA = dir === "row" ? rectAspect * fa : rectAspect / fa;
  const aspectB = dir === "row" ? rectAspect * (1 - fa) : rectAspect / (1 - fa);
  return {
    kind: "split",
    dir,
    a: randomTree(rng, aspects, lo, k, aspectA),
    b: randomTree(rng, aspects, k + 1, hi, aspectB),
  };
}

/** Compact structural signature to deduplicate trees. */
export function treeSignature(tree: LayoutTree): string {
  return tree.kind === "leaf"
    ? String(tree.index)
    : `${tree.dir === "row" ? "R" : "C"}(${treeSignature(tree.a)},${treeSignature(tree.b)})`;
}

/**
 * Computes a collage layout for images with the given aspect ratios (width / height).
 * Deterministic for equal inputs and seed.
 */
export function computeLayout(imageAspects: readonly number[], options: LayoutOptions): Layout {
  const { aspect, gap, seed } = options;
  const n = imageAspects.length;
  if (n === 0) return { cells: [], tree: null, cost: 0 };
  const aspects = imageAspects.map((a) => (Number.isFinite(a) && a > 0 ? a : 1));

  if (n === 1) {
    const tree: LayoutTree = { kind: "leaf", index: 0 };
    const cells = placeTree(tree, aspects, aspect, gap);
    return { cells, tree, cost: scoreCells(cells, aspects, aspect) };
  }

  const rng = createRng(seed);
  const count = Math.max(1, options.candidates ?? DEFAULT_CANDIDATES);
  const seen = new Map<string, Layout>();
  for (let i = 0; i < count; i++) {
    const tree = randomTree(rng, aspects, 0, n - 1, aspect);
    const sig = treeSignature(tree);
    if (seen.has(sig)) continue;
    const cells = placeTree(tree, aspects, aspect, gap);
    seen.set(sig, { cells, tree, cost: scoreCells(cells, aspects, aspect) });
  }

  if (options.avoid && seen.size > 1) seen.delete(options.avoid);
  const ranked = [...seen.values()].sort((p, q) => p.cost - q.cost);
  const best = ranked[0];
  if (!best) throw new Error("no layout candidates");
  const pool = ranked.slice(0, VARIETY_POOL).filter((l) => l.cost <= best.cost + VARIETY_TOLERANCE);
  return pool[randInt(rng, 0, pool.length - 1)] ?? best;
}
