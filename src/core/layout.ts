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
  /** hill-climbing steps per start candidate (default grows with the image count) */
  searchSteps?: number;
  /** signature of a layout to avoid if any alternative exists (used by "shuffle") */
  avoid?: string;
  /** target area per image relative to a normal one (1); importance levels, ADR 0020 */
  weights?: readonly number[];
}

export interface Layout {
  cells: Cell[];
  tree: LayoutTree | null;
  cost: number;
}

export const DEFAULT_CANDIDATES = 150;
const SEARCH_STARTS = 6;
const SEARCH_BASE_STEPS = 60;
const SEARCH_STEPS_PER_IMAGE = 12;
/** cells whose shorter side is below this fraction of the short collage edge are penalised */
const MIN_CELL_SIDE = 0.1;
/** images smaller than this share of a fair area (total / n) are penalised */
const MIN_FAIR_SHARE = 0.25;
const SMALLNESS_WEIGHT = 0.8;
/** pull of photos with a non-normal importance level towards their target area */
const SIZE_WEIGHT = 0.5;
/** relative pull back for photos that grew beyond their (larger) target */
const OVERSHOOT_WEIGHT = 0.35;
/** candidates within this cost distance of the best one may be picked for variety */
const VARIETY_TOLERANCE = 0.03;
const VARIETY_POOL = 6;

/** At most this share of an edge may be taken by gaps (see ADR 0011). */
export const MAX_GAP_SHARE = 0.25;

/**
 * Gap actually used for `n` images: with about sqrt(n) images per row/column there are
 * sqrt(n) + 1 gaps per edge, which together may take at most MAX_GAP_SHARE.
 */
export function effectiveGap(gap: number, n: number): number {
  const limit = MAX_GAP_SHARE / (Math.sqrt(Math.max(n, 1)) + 1);
  return Math.max(0, Math.min(gap, limit));
}

/** Natural aspect ratio of a tree if no image were cropped and gaps were zero. */
export function naturalAspect(tree: LayoutTree, aspects: readonly number[]): number {
  if (tree.kind === "leaf") return aspects[tree.index] ?? 1;
  const a = naturalAspect(tree.a, aspects);
  const b = naturalAspect(tree.b, aspects);
  return tree.dir === "row" ? a + b : 1 / (1 / a + 1 / b);
}

/**
 * Natural size of a subtree as a line: width = alpha * height + beta.
 * Leaves have beta = 0; gaps inside the subtree end up in beta. This lets us split a
 * rectangle so that, if the overall aspect fits, no image is cropped even with wide gaps.
 */
interface SizeLine {
  alpha: number;
  beta: number;
}

function sizeLines(
  tree: LayoutTree,
  aspects: readonly number[],
  g: number,
  out: Map<LayoutTree, SizeLine>,
): SizeLine {
  let line: SizeLine;
  if (tree.kind === "leaf") {
    line = { alpha: aspects[tree.index] ?? 1, beta: 0 };
  } else {
    const a = sizeLines(tree.a, aspects, g, out);
    const b = sizeLines(tree.b, aspects, g, out);
    if (tree.dir === "row") {
      line = { alpha: a.alpha + b.alpha, beta: a.beta + b.beta + g };
    } else {
      // height as a function of width: H(w) = w / alpha - beta / alpha, summed plus gap
      const m = 1 / a.alpha + 1 / b.alpha;
      const c = g - a.beta / a.alpha - b.beta / b.alpha;
      line = { alpha: 1 / m, beta: -c / m };
    }
  }
  out.set(tree, line);
  return line;
}

/**
 * Splits `avail` between two children whose ideal sizes are `ia` and `ib`. The
 * difference between ideal and available space is shared in proportion to the ideal
 * sizes, so every image is cropped by about the same factor.
 */
function share(avail: number, ia: number, ib: number, fallbackA: number, fallbackB: number) {
  if (ia > 0 && ib > 0) return (avail * ia) / (ia + ib);
  return (avail * fallbackA) / (fallbackA + fallbackB);
}

/** Places a tree into a box of size (aspect x 1) with uniform gaps; returns normalised cells. */
export function placeTree(
  tree: LayoutTree,
  aspects: readonly number[],
  aspect: number,
  gap: number,
): Cell[] {
  const g = gap * Math.min(aspect, 1);
  const lines = new Map<LayoutTree, SizeLine>();
  sizeLines(tree, aspects, g, lines);
  const cells: Cell[] = new Array<Cell>(aspects.length);
  const inv = 1 / aspect;
  const width = (node: LayoutTree, h: number) => {
    const l = lines.get(node)!;
    return l.alpha * h + l.beta;
  };
  const height = (node: LayoutTree, w: number) => {
    const l = lines.get(node)!;
    return (w - l.beta) / l.alpha;
  };

  const visit = (node: LayoutTree, r: Rect): void => {
    if (node.kind === "leaf") {
      cells[node.index] = { index: node.index, x: r.x * inv, y: r.y, w: r.w * inv, h: r.h };
      return;
    }
    const la = lines.get(node.a)!;
    const lb = lines.get(node.b)!;
    if (node.dir === "row") {
      const avail = Math.max(r.w - g, 0);
      const wa = share(avail, width(node.a, r.h), width(node.b, r.h), la.alpha, lb.alpha);
      visit(node.a, { x: r.x, y: r.y, w: wa, h: r.h });
      visit(node.b, { x: r.x + wa + g, y: r.y, w: avail - wa, h: r.h });
    } else {
      const avail = Math.max(r.h - g, 0);
      const ha = share(avail, height(node.a, r.w), height(node.b, r.w), 1 / la.alpha, 1 / lb.alpha);
      visit(node.a, { x: r.x, y: r.y, w: r.w, h: ha });
      visit(node.b, { x: r.x, y: r.y + ha + g, w: r.w, h: avail - ha });
    }
  };
  visit(tree, { x: g, y: g, w: aspect - 2 * g, h: 1 - 2 * g });

  return cells.filter((c) => c !== undefined);
}

/** Cost of a placed layout; lower is better. Infinity for degenerate layouts. */
export function scoreCells(
  cells: readonly Cell[],
  aspects: readonly number[],
  aspect: number,
  weights?: readonly number[],
): number {
  if (cells.length === 0) return 0;
  const weightOf = (i: number) => weights?.[i] ?? 1;
  const short = Math.min(aspect, 1);
  let areaSum = 0;
  let lossSum = 0;
  let maxLoss = 0;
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
    const side = Math.min(w, h) / short;
    if (side < MIN_CELL_SIDE) thin += (MIN_CELL_SIDE - side) / MIN_CELL_SIDE;
  }
  const meanLoss = lossSum / areaSum;
  // Target area per photo: its share of the total by weight. With all weights 1 this is
  // the fair share, and the score is exactly the one without weights.
  let weightSum = 0;
  for (const c of cells) weightSum += weightOf(c.index);
  let smallness = 0;
  let sizeDeviation = 0;
  let adjusted = 0;
  for (const c of cells) {
    const area = c.w * aspect * c.h;
    const target = (areaSum * weightOf(c.index)) / weightSum;
    smallness = Math.max(smallness, Math.log((MIN_FAIR_SHARE * target) / area));
    const w = weightOf(c.index);
    if (w !== 1) {
      // "small" never pulls a photo up to its target (ADR 0020). "large" and the main
      // photo are pulled up fully, and held back only gently when they grow beyond it,
      // so that the levels stay distinguishable.
      const ratio = Math.log(area / target);
      sizeDeviation += w < 1 ? Math.max(0, ratio) : ratio < 0 ? -ratio : OVERSHOOT_WEIGHT * ratio;
      adjusted++;
    }
  }
  const sizeTerm = adjusted > 0 ? SIZE_WEIGHT * (sizeDeviation / adjusted) : 0;
  return meanLoss + 0.5 * maxLoss + SMALLNESS_WEIGHT * smallness + sizeTerm + thin;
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
  weights?: readonly number[],
): LayoutTree {
  if (lo === hi) return { kind: "leaf", index: lo };
  const n = hi - lo + 1;
  // Wide rectangles are more likely split side by side, tall ones stacked.
  const pRow = (rectAspect * rectAspect) / (rectAspect * rectAspect + 1);
  const dir: SplitDirection = rng() < 0.15 + 0.7 * pRow ? "row" : "col";
  // Prefer balanced splits, but allow everything.
  const splitChances = Array.from({ length: n - 1 }, (_, i) => {
    const left = i + 1;
    return 1 + Math.min(left, n - left);
  });
  const k = lo + pickWeighted(rng, splitChances);
  // expected share of the area: by importance weight (without weights: by count)
  const sum = (from: number, to: number) => {
    let total = 0;
    for (let i = from; i <= to; i++) total += weights?.[i] ?? 1;
    return total;
  };
  const fa = sum(lo, k) / sum(lo, hi);
  const aspectA = dir === "row" ? rectAspect * fa : rectAspect / fa;
  const aspectB = dir === "row" ? rectAspect * (1 - fa) : rectAspect / (1 - fa);
  return {
    kind: "split",
    dir,
    a: randomTree(rng, aspects, lo, k, aspectA, weights),
    b: randomTree(rng, aspects, k + 1, hi, aspectB, weights),
  };
}

/**
 * Operands of a split in canonical form: nested splits in the same direction are
 * flattened, because R(a,R(b,c)) and R(R(a,b),c) show the same arrangement.
 */
function operands(tree: LayoutTree & { kind: "split" }, out: LayoutTree[] = []): LayoutTree[] {
  for (const child of [tree.a, tree.b]) {
    if (child.kind === "split" && child.dir === tree.dir) operands(child, out);
    else out.push(child);
  }
  return out;
}

/** Fast canonical hash (FNV-1a style) used to deduplicate candidates during search. */
function treeHash(tree: LayoutTree): number {
  let h = 2166136261;
  const mix = (v: number) => {
    h = Math.imul(h ^ v, 16777619);
  };
  const visit = (t: LayoutTree): void => {
    if (t.kind === "leaf") {
      mix(t.index + 7);
      return;
    }
    mix(t.dir === "row" ? 1 : 2);
    for (const child of operands(t)) visit(child);
    mix(3);
  };
  visit(tree);
  return h >>> 0;
}

/**
 * Canonical signature, e.g. "R(0,C(1,2),3)". Trees with the same signature show the
 * same arrangement. Used to avoid the current layout when shuffling.
 */
export function treeSignature(tree: LayoutTree): string {
  if (tree.kind === "leaf") return String(tree.index);
  return `${tree.dir === "row" ? "R" : "C"}(${operands(tree).map(treeSignature).join(",")})`;
}

/** Leaf index range [lo, hi] of a subtree (leaves are contiguous in list order). */
function leafRange(tree: LayoutTree): [number, number] {
  let lo = tree;
  while (lo.kind === "split") lo = lo.a;
  let hi = tree;
  while (hi.kind === "split") hi = hi.b;
  return [(lo as { index: number }).index, (hi as { index: number }).index];
}

function internalNodes(tree: LayoutTree, out: LayoutTree[] = []): LayoutTree[] {
  if (tree.kind === "split") {
    out.push(tree);
    internalNodes(tree.a, out);
    internalNodes(tree.b, out);
  }
  return out;
}

function replaceNode(tree: LayoutTree, target: LayoutTree, replacement: LayoutTree): LayoutTree {
  if (tree === target) return replacement;
  if (tree.kind === "leaf") return tree;
  const a = replaceNode(tree.a, target, replacement);
  const b = replaceNode(tree.b, target, replacement);
  return a === tree.a && b === tree.b ? tree : { ...tree, a, b };
}

/** Random local change: flip a split, move a split point or regrow a subtree. */
export function mutateTree(
  rng: Rng,
  tree: LayoutTree,
  aspects: readonly number[],
  weights?: readonly number[],
): LayoutTree {
  const nodes = internalNodes(tree);
  const node = nodes[randInt(rng, 0, nodes.length - 1)];
  if (!node || node.kind === "leaf") return tree;
  const [lo, hi] = leafRange(node);
  const nodeAspect = naturalAspect(node, aspects);
  const r = rng();
  let replacement: LayoutTree;
  if (r < 0.4) {
    replacement = { ...node, dir: node.dir === "row" ? "col" : "row" };
  } else if (r < 0.7) {
    const k = randInt(rng, lo, hi - 1);
    const fa = (k - lo + 1) / (hi - lo + 1);
    const ra = node.dir === "row" ? nodeAspect * fa : nodeAspect / fa;
    const rb = node.dir === "row" ? nodeAspect * (1 - fa) : nodeAspect / (1 - fa);
    replacement = {
      kind: "split",
      dir: node.dir,
      a: randomTree(rng, aspects, lo, k, ra, weights),
      b: randomTree(rng, aspects, k + 1, hi, rb, weights),
    };
  } else {
    replacement = randomTree(rng, aspects, lo, hi, nodeAspect, weights);
  }
  return replaceNode(tree, node, replacement);
}

/**
 * Computes a collage layout for images with the given aspect ratios (width / height).
 * Deterministic for equal inputs and seed. See ADR 0005 and ADR 0011.
 */
export function computeLayout(imageAspects: readonly number[], options: LayoutOptions): Layout {
  const { aspect, gap, seed } = options;
  const n = imageAspects.length;
  if (n === 0) return { cells: [], tree: null, cost: 0 };
  const aspects = imageAspects.map((a) => (Number.isFinite(a) && a > 0 ? a : 1));
  const evaluate = (tree: LayoutTree): Layout => {
    const cells = placeTree(tree, aspects, aspect, gap);
    return { cells, tree, cost: scoreCells(cells, aspects, aspect, options.weights) };
  };

  if (n === 1) return evaluate({ kind: "leaf", index: 0 });

  const rng = createRng(seed);
  // Keyed by a 32-bit hash; a rare collision only means one candidate is skipped.
  const seen = new Map<number, Layout>();
  const consider = (tree: LayoutTree): Layout => {
    const key = treeHash(tree);
    let layout = seen.get(key);
    if (!layout) {
      layout = evaluate(tree);
      seen.set(key, layout);
    }
    return layout;
  };

  // 1. random, aspect-guided candidates
  const count = Math.max(1, options.candidates ?? DEFAULT_CANDIDATES);
  for (let i = 0; i < count; i++)
    consider(randomTree(rng, aspects, 0, n - 1, aspect, options.weights));

  // 2. local search (hill climbing) from the best few candidates
  const starts = [...seen.values()].sort((p, q) => p.cost - q.cost).slice(0, SEARCH_STARTS);
  const steps = options.searchSteps ?? SEARCH_BASE_STEPS + SEARCH_STEPS_PER_IMAGE * n;
  for (const start of starts) {
    let current = start;
    for (let i = 0; i < steps; i++) {
      const next = consider(mutateTree(rng, current.tree!, aspects, options.weights));
      if (next.cost < current.cost) current = next;
    }
  }

  let ranked = [...seen.values()].sort((p, q) => p.cost - q.cost);
  if (options.avoid && ranked.length > 1) {
    const avoid = options.avoid;
    ranked = ranked.filter((l) => treeSignature(l.tree!) !== avoid);
  }
  const best = ranked[0];
  if (!best) throw new Error("no layout candidates");
  const pool = ranked.slice(0, VARIETY_POOL).filter((l) => l.cost <= best.cost + VARIETY_TOLERANCE);
  return pool[randInt(rng, 0, pool.length - 1)] ?? best;
}
