import { describe, expect, it } from "vitest";
import {
  computeLayout,
  naturalAspect,
  placeTree,
  randomTree,
  scoreCells,
  treeSignature,
  type Cell,
  type LayoutTree,
} from "./layout";
import { createRng } from "./random";

const EPS = 1e-9;

function overlaps(p: Cell, q: Cell): boolean {
  return (
    p.x < q.x + q.w - EPS && q.x < p.x + p.w - EPS && p.y < q.y + q.h - EPS && q.y < p.y + p.h - EPS
  );
}

/** Checks the core invariants of any layout. */
function expectValidLayout(cells: Cell[], n: number, aspect: number, gap: number) {
  expect(cells).toHaveLength(n);
  expect(cells.map((c) => c.index)).toEqual(Array.from({ length: n }, (_, i) => i));
  const gx = (gap * Math.min(aspect, 1)) / aspect; // gap in normalised x units
  const gy = gap * Math.min(aspect, 1);
  for (const c of cells) {
    expect(c.w).toBeGreaterThan(0);
    expect(c.h).toBeGreaterThan(0);
    expect(c.x).toBeGreaterThanOrEqual(gx - EPS);
    expect(c.y).toBeGreaterThanOrEqual(gy - EPS);
    expect(c.x + c.w).toBeLessThanOrEqual(1 - gx + EPS);
    expect(c.y + c.h).toBeLessThanOrEqual(1 - gy + EPS);
  }
  for (let i = 0; i < cells.length; i++)
    for (let j = i + 1; j < cells.length; j++) expect(overlaps(cells[i]!, cells[j]!)).toBe(false);
}

/**
 * Every cell edge either lies on the inner border or faces another cell exactly one gap
 * away. Together with "no overlaps" this means there are no holes in the collage.
 */
function expectNoWastedSpace(cells: Cell[], aspect: number, gap: number) {
  const gx = (gap * Math.min(aspect, 1)) / aspect;
  const gy = gap * Math.min(aspect, 1);
  const near = (p: number, q: number) => Math.abs(p - q) < 1e-7;
  const vOverlap = (p: Cell, q: Cell) => p.y < q.y + q.h - 1e-7 && q.y < p.y + p.h - 1e-7;
  const hOverlap = (p: Cell, q: Cell) => p.x < q.x + q.w - 1e-7 && q.x < p.x + p.w - 1e-7;
  for (const c of cells) {
    const others = cells.filter((d) => d !== c);
    const right =
      near(c.x + c.w, 1 - gx) || others.some((d) => vOverlap(c, d) && near(d.x, c.x + c.w + gx));
    const left = near(c.x, gx) || others.some((d) => vOverlap(c, d) && near(d.x + d.w + gx, c.x));
    const bottom =
      near(c.y + c.h, 1 - gy) || others.some((d) => hOverlap(c, d) && near(d.y, c.y + c.h + gy));
    const top = near(c.y, gy) || others.some((d) => hOverlap(c, d) && near(d.y + d.h + gy, c.y));
    expect({ index: c.index, right, left, bottom, top }).toEqual({
      index: c.index,
      right: true,
      left: true,
      bottom: true,
      top: true,
    });
  }
}

/** Area covered by cells plus gaps must equal the full canvas for guillotine layouts. */
function coveredArea(cells: Cell[]): number {
  return cells.reduce((s, c) => s + c.w * c.h, 0);
}

describe("naturalAspect", () => {
  const leaf = (index: number): LayoutTree => ({ kind: "leaf", index });
  it("adds aspects side by side and harmonically when stacked", () => {
    expect(naturalAspect({ kind: "split", dir: "row", a: leaf(0), b: leaf(1) }, [1, 2])).toBe(3);
    expect(naturalAspect({ kind: "split", dir: "col", a: leaf(0), b: leaf(1) }, [1, 1])).toBe(0.5);
  });
});

describe("placeTree", () => {
  it("places two equal squares side by side in a 2:1 canvas without gap and without crop", () => {
    const tree: LayoutTree = {
      kind: "split",
      dir: "row",
      a: { kind: "leaf", index: 0 },
      b: { kind: "leaf", index: 1 },
    };
    const cells = placeTree(tree, [1, 1], 2, 0);
    expect(cells[0]).toMatchObject({ x: 0, y: 0, w: 0.5, h: 1 });
    expect(cells[1]).toMatchObject({ x: 0.5, y: 0, w: 0.5, h: 1 });
    expect(scoreCells(cells, [1, 1], 2)).toBeCloseTo(0, 9);
  });

  it("leaves a uniform gap between cells and at the border", () => {
    const tree: LayoutTree = {
      kind: "split",
      dir: "col",
      a: { kind: "leaf", index: 0 },
      b: { kind: "leaf", index: 1 },
    };
    const gap = 0.05;
    const [top, bottom] = placeTree(tree, [2, 2], 1, gap);
    expect(top!.y).toBeCloseTo(gap);
    expect(bottom!.y - (top!.y + top!.h)).toBeCloseTo(gap);
    expect(1 - (bottom!.y + bottom!.h)).toBeCloseTo(gap);
    expect(top!.x).toBeCloseTo(gap);
  });
});

describe("computeLayout", () => {
  it("returns no cells for no images", () => {
    expect(computeLayout([], { aspect: 1, gap: 0.02, seed: 1 }).cells).toEqual([]);
  });

  it("fills the canvas minus border with a single image", () => {
    const { cells } = computeLayout([1.5], { aspect: 1, gap: 0.1, seed: 1 });
    expect(cells).toEqual([{ index: 0, x: 0.1, y: 0.1, w: 0.8, h: 0.8 }]);
  });

  it("is deterministic for equal seeds", () => {
    const aspects = [1.5, 0.66, 1, 1.33, 0.75];
    const a = computeLayout(aspects, { aspect: 0.8, gap: 0.02, seed: 99 });
    const b = computeLayout(aspects, { aspect: 0.8, gap: 0.02, seed: 99 });
    expect(a).toEqual(b);
  });

  it("produces different layouts for different seeds", () => {
    const aspects = [1.5, 0.66, 1, 1.33, 0.75, 1.5];
    const signatures = new Set(
      Array.from({ length: 10 }, (_, seed) => {
        const l = computeLayout(aspects, { aspect: 1, gap: 0.02, seed });
        return treeSignature(l.tree!);
      }),
    );
    expect(signatures.size).toBeGreaterThan(1);
  });

  it("avoids a given layout when alternatives exist (for 'shuffle')", () => {
    const aspects = [1, 1, 1, 1];
    for (let seed = 0; seed < 30; seed++) {
      const first = computeLayout(aspects, { aspect: 1, gap: 0.02, seed });
      const avoid = treeSignature(first.tree!);
      const next = computeLayout(aspects, { aspect: 1, gap: 0.02, seed: seed + 1, avoid });
      expect(treeSignature(next.tree!)).not.toBe(avoid);
    }
  });

  it("returns the only possible layout even if it should be avoided", () => {
    const first = computeLayout([1], { aspect: 1, gap: 0, seed: 1 });
    const again = computeLayout([1], {
      aspect: 1,
      gap: 0,
      seed: 2,
      avoid: treeSignature(first.tree!),
    });
    expect(again.cells).toHaveLength(1);
  });

  it("finds the perfect layout for four squares in a square", () => {
    const { cells, cost } = computeLayout([1, 1, 1, 1], { aspect: 1, gap: 0, seed: 1 });
    expect(cost).toBeCloseTo(0, 6);
    for (const c of cells) {
      expect(c.w).toBeCloseTo(0.5);
      expect(c.h).toBeCloseTo(0.5);
    }
  });

  it("keeps crop low for typical photo mixes", () => {
    const mixes = [
      [1.5, 1.5, 0.667, 0.667],
      [1.333, 0.75, 1.333, 0.75, 1, 1.5],
      [1.5, 1.5, 1.5, 0.667, 0.667, 0.667, 1, 1],
    ];
    for (const aspects of mixes) {
      for (const aspect of [1, 0.8, 1.5]) {
        const { cells } = computeLayout(aspects, { aspect, gap: 0.02, seed: 1 });
        const meanKept =
          cells.reduce((s, c) => {
            const cellAspect = (c.w * aspect) / c.h;
            const a = aspects[c.index]!;
            return s + Math.min(a / cellAspect, cellAspect / a);
          }, 0) / cells.length;
        expect(meanKept).toBeGreaterThan(0.8);
      }
    }
  });

  it("satisfies layout invariants for many random inputs (property test)", () => {
    const rng = createRng(2026);
    for (let run = 0; run < 200; run++) {
      const n = 1 + Math.floor(rng() * 20);
      const aspects = Array.from({ length: n }, () => 0.4 + rng() * 2);
      const aspect = [1, 0.8, 1.5][run % 3]!;
      const gap = rng() * 0.04;
      const { cells } = computeLayout(aspects, { aspect, gap, seed: run, candidates: 80 });
      expectValidLayout(cells, n, aspect, gap);
      expectNoWastedSpace(cells, aspect, gap);
    }
  });

  it("fills the canvas completely when gap is zero (property test)", () => {
    const rng = createRng(7);
    for (let run = 0; run < 100; run++) {
      const n = 1 + Math.floor(rng() * 15);
      const aspects = Array.from({ length: n }, () => 0.5 + rng() * 1.5);
      const { cells } = computeLayout(aspects, { aspect: 1.5, gap: 0, seed: run, candidates: 50 });
      expectValidLayout(cells, n, 1.5, 0);
      expect(coveredArea(cells)).toBeCloseTo(1, 9);
    }
  });

  it("replaces invalid aspects with 1", () => {
    const { cells } = computeLayout([Number.NaN, 0, -1], { aspect: 1, gap: 0, seed: 1 });
    expectValidLayout(cells, 3, 1, 0);
  });

  it("handles many images quickly", () => {
    const aspects = Array.from({ length: 40 }, (_, i) => (i % 3 === 0 ? 0.75 : 1.5));
    const t0 = performance.now();
    const { cells } = computeLayout(aspects, { aspect: 1, gap: 0.01, seed: 1 });
    expect(performance.now() - t0).toBeLessThan(1000);
    expectValidLayout(cells, 40, 1, 0.01);
  });
});

describe("randomTree", () => {
  it("contains every index exactly once, in list order", () => {
    const rng = createRng(11);
    for (let run = 0; run < 50; run++) {
      const n = 1 + (run % 12);
      const tree = randomTree(rng, Array(n).fill(1), 0, n - 1, 1);
      const leaves: number[] = [];
      const walk = (t: LayoutTree): void => {
        if (t.kind === "leaf") leaves.push(t.index);
        else {
          walk(t.a);
          walk(t.b);
        }
      };
      walk(tree);
      expect(leaves).toEqual(Array.from({ length: n }, (_, i) => i));
    }
  });
});

describe("scoreCells", () => {
  it("is infinite for degenerate cells", () => {
    expect(scoreCells([{ index: 0, x: 0, y: 0, w: 0, h: 1 }], [1], 1)).toBe(Infinity);
  });

  it("penalises crop", () => {
    const perfect = scoreCells([{ index: 0, x: 0, y: 0, w: 1, h: 1 }], [1], 1);
    const cropped = scoreCells([{ index: 0, x: 0, y: 0, w: 1, h: 1 }], [2], 1);
    expect(cropped).toBeGreaterThan(perfect);
  });
});
