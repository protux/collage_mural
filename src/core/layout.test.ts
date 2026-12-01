import { describe, expect, it } from "vitest";
import {
  computeLayout,
  effectiveGap,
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
 * Grow every cell by half a gap on each side. For a hole-free layout with uniform
 * gaps these grown cells must not overlap and must tile the canvas minus half a gap
 * of border exactly. (Edges need not line up: T-junctions are fine.)
 */
function expectNoWastedSpace(cells: Cell[], aspect: number, gap: number) {
  const gx = (gap * Math.min(aspect, 1)) / aspect;
  const gy = gap * Math.min(aspect, 1);
  const grown = cells.map((c) => ({
    ...c,
    x: c.x - gx / 2,
    y: c.y - gy / 2,
    w: c.w + gx,
    h: c.h + gy,
  }));
  const area = grown.reduce((s, c) => s + c.w * c.h, 0);
  expect(area).toBeCloseTo((1 - gx) * (1 - gy), 9);
  for (let i = 0; i < grown.length; i++)
    for (let j = i + 1; j < grown.length; j++) expect(overlaps(grown[i]!, grown[j]!)).toBe(false);
}

/** Area covered by cells plus gaps must equal the full canvas for guillotine layouts. */
function coveredArea(cells: Cell[]): number {
  return cells.reduce((s, c) => s + c.w * c.h, 0);
}

describe("effectiveGap", () => {
  it("keeps the gap for few images and caps it for many", () => {
    expect(effectiveGap(0.06, 4)).toBe(0.06);
    expect(effectiveGap(0.06, 9)).toBe(0.06);
    expect(effectiveGap(0.06, 40)).toBeCloseTo(0.25 / (Math.sqrt(40) + 1), 12);
    expect(effectiveGap(0.02, 40)).toBe(0.02);
  });

  it("never lets gaps take more than a quarter of an edge in a grid", () => {
    for (let n = 1; n <= 60; n++) {
      const g = effectiveGap(0.06, n);
      expect((Math.sqrt(n) + 1) * g).toBeLessThanOrEqual(0.25 + 1e-12);
    }
  });

  it("handles degenerate input", () => {
    expect(effectiveGap(-1, 5)).toBe(0);
    expect(effectiveGap(0.05, 0)).toBe(0.05);
  });
});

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

  it("avoids the same arrangement even if it comes from a differently nested tree", () => {
    // R(0,R(1,2)) and R(R(0,1),2) both put three photos side by side
    const a: LayoutTree = {
      kind: "split",
      dir: "row",
      a: { kind: "leaf", index: 0 },
      b: {
        kind: "split",
        dir: "row",
        a: { kind: "leaf", index: 1 },
        b: { kind: "leaf", index: 2 },
      },
    };
    const b: LayoutTree = {
      kind: "split",
      dir: "row",
      a: {
        kind: "split",
        dir: "row",
        a: { kind: "leaf", index: 0 },
        b: { kind: "leaf", index: 1 },
      },
      b: { kind: "leaf", index: 2 },
    };
    expect(treeSignature(a)).toBe(treeSignature(b));
    for (let seed = 0; seed < 20; seed++) {
      const first = computeLayout([1, 1, 1], { aspect: 3, gap: 0.02, seed });
      const next = computeLayout([1, 1, 1], {
        aspect: 3,
        gap: 0.02,
        seed: seed + 100,
        avoid: treeSignature(first.tree!),
      });
      expect(next.cells).not.toEqual(first.cells);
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

  it("satisfies layout invariants across the whole UI range (property test)", () => {
    // UI range: up to MAX_IMAGES photos, frame width 0..6 %
    const rng = createRng(2026);
    for (let run = 0; run < 200; run++) {
      const n = 1 + Math.floor(rng() * 40);
      const aspects = Array.from({ length: n }, () => 0.3 + rng() * 3);
      const aspect = [1, 0.8, 1.5][run % 3]!;
      const gap = rng() * 0.06;
      // Invariants hold for any tree, so a short search is enough here.
      const { cells } = computeLayout(aspects, {
        aspect,
        gap,
        seed: run,
        candidates: 30,
        searchSteps: 10,
      });
      expectValidLayout(cells, n, aspect, gap);
      expectNoWastedSpace(cells, aspect, gap);
    }
  }, 30_000);

  describe("quality for up to 40 photos (property test, ADR 0011)", () => {
    const REALISTIC = [0.5625, 0.667, 0.75, 1, 1.333, 1.5, 1.778];
    const cases = [
      // name, aspect generator, min kept fraction, min area relative to a fair share
      [
        "realistic photos",
        (r: () => number) => REALISTIC[Math.floor(r() * REALISTIC.length)]!,
        0.55,
        0.08,
      ],
      ["extreme aspect ratios", (r: () => number) => 0.3 + r() * 3, 0.3, 0.03],
    ] as const;
    for (const [name, gen, minKept, minArea] of cases) {
      it(`${name}: no slivers, limited crop`, () => {
        const rng = createRng(77);
        for (let run = 0; run < 24; run++) {
          const n = 2 + Math.floor(rng() * 39);
          const aspects = Array.from({ length: n }, () => gen(rng));
          const aspect = [1, 0.8, 1.5][run % 3]!;
          const gap = effectiveGap([0.02, 0.06][run % 2]!, n);
          const { cells } = computeLayout(aspects, { aspect, gap, seed: run });
          for (const c of cells) {
            const w = c.w * aspect;
            const a = aspects[c.index]!;
            const kept = Math.min(a / (w / c.h), w / c.h / a);
            const label = `n=${n} run=${run} cell=${c.index}`;
            expect(kept, label).toBeGreaterThan(minKept);
            expect(c.w * c.h * n, label).toBeGreaterThan(minArea);
            // never thinner than 2 % of the short edge (about 20 px at 1080 px)
            expect(Math.min(w, c.h) / Math.min(aspect, 1), label).toBeGreaterThan(0.02);
          }
        }
      }, 30_000);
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

describe("scoreCells with importance weights", () => {
  it("is exactly the old score when every photo is normal (property test)", () => {
    const rng = createRng(31);
    for (let run = 0; run < 200; run++) {
      const n = 1 + Math.floor(rng() * 15);
      const aspects = Array.from({ length: n }, () => 0.3 + rng() * 3);
      const aspect = [1, 0.8, 1.5][run % 3]!;
      const { cells } = computeLayout(aspects, {
        aspect,
        gap: 0.02,
        seed: run,
        candidates: 20,
        searchSteps: 5,
      });
      expect(scoreCells(cells, aspects, aspect, Array(n).fill(1))).toBe(
        scoreCells(cells, aspects, aspect),
      );
    }
  });

  it("prefers giving a large photo about twice the area", () => {
    // two equal photos side by side vs. 2:1 split; aspects match the cells, so no crop
    const even = [
      { index: 0, x: 0, y: 0, w: 0.5, h: 1 },
      { index: 1, x: 0.5, y: 0, w: 0.5, h: 1 },
    ];
    const twoToOne = [
      { index: 0, x: 0, y: 0, w: 2 / 3, h: 1 },
      { index: 1, x: 2 / 3, y: 0, w: 1 / 3, h: 1 },
    ];
    const large = [2, 1];
    expect(scoreCells(twoToOne, [2 / 3, 1 / 3], 1, large)).toBeLessThan(
      scoreCells(even, [0.5, 0.5], 1, large),
    );
    // without weights the even split wins (it is not penalised for size at all)
    expect(scoreCells(even, [0.5, 0.5], 1)).toBeLessThanOrEqual(
      scoreCells(twoToOne, [2 / 3, 1 / 3], 1),
    );
  });
});

describe("importance levels only push in their own direction", () => {
  // photo 0 at a quarter of the area (1:3 split) vs. half (1:1), no crop in either
  const quarter = [
    { index: 0, x: 0, y: 0, w: 0.25, h: 1 },
    { index: 1, x: 0.25, y: 0, w: 0.75, h: 1 },
  ];
  const half = [
    { index: 0, x: 0, y: 0, w: 0.5, h: 1 },
    { index: 1, x: 0.5, y: 0, w: 0.5, h: 1 },
  ];

  it("a small photo is never pulled up to its target", () => {
    const small = [0.5, 1];
    // already smaller than its target: no size penalty compared to having no weights
    expect(scoreCells(quarter, [0.25, 0.75], 1, small)).toBe(scoreCells(quarter, [0.25, 0.75], 1));
    // too large for "small": penalised
    expect(scoreCells(half, [0.5, 0.5], 1, small)).toBeGreaterThan(scoreCells(half, [0.5, 0.5], 1));
  });

  it("a large photo is pulled up fully but held back only gently above its target", () => {
    const large = [1, 2];
    const base = (cells: Cell[], aspects: number[]) => scoreCells(cells, aspects, 1);
    // photo 1 with three times the area of photo 0: a little more than its target
    const over = scoreCells(quarter, [0.25, 0.75], 1, large) - base(quarter, [0.25, 0.75]);
    const under = scoreCells(half, [0.5, 0.5], 1, large) - base(half, [0.5, 0.5]);
    expect(over).toBeGreaterThan(0);
    expect(over).toBeLessThan(under / 2);
    // equal areas are too small for "large": penalised
    expect(scoreCells(half, [0.5, 0.5], 1, large)).toBeGreaterThan(scoreCells(half, [0.5, 0.5], 1));
  });
});

describe("computeLayout with importance weights", () => {
  /** Area of photo `i` relative to the mean area of the other photos. */
  const relativeArea = (cells: Cell[], i: number) => {
    const area = (c: Cell) => c.w * c.h;
    const others = cells.filter((c) => c.index !== i);
    return area(cells[i]!) / (others.reduce((s, c) => s + area(c), 0) / others.length);
  };
  const REALISTIC = [0.667, 0.75, 1, 1.333, 1.5];

  it("gives a main photo clearly more room (statistical property test, ADR 0020)", () => {
    const rng = createRng(55);
    const ratios: number[] = [];
    for (let run = 0; run < 60; run++) {
      const n = 4 + Math.floor(rng() * 13);
      const aspects = Array.from(
        { length: n },
        () => REALISTIC[Math.floor(rng() * REALISTIC.length)]!,
      );
      const main = Math.floor(rng() * n);
      const weights = aspects.map((_, i) => (i === main ? 3.5 : 1));
      const aspect = [1, 0.8, 1.5][run % 3]!;
      const { cells } = computeLayout(aspects, { aspect, gap: 0.02, seed: run, weights });
      expectValidLayout(cells, n, aspect, 0.02);
      ratios.push(relativeArea(cells, main));
    }
    ratios.sort((a, b) => a - b);
    const median = ratios[Math.floor(ratios.length / 2)]!;
    expect(median).toBeGreaterThan(2.2);
    // nearly always at least noticeably larger than the others
    expect(ratios.filter((r) => r > 1.4).length / ratios.length).toBeGreaterThan(0.9);
  }, 30_000);

  it("gives a small photo less room", () => {
    const rng = createRng(56);
    const ratios: number[] = [];
    for (let run = 0; run < 40; run++) {
      const n = 4 + Math.floor(rng() * 9);
      const aspects = Array.from(
        { length: n },
        () => REALISTIC[Math.floor(rng() * REALISTIC.length)]!,
      );
      const small = Math.floor(rng() * n);
      const weights = aspects.map((_, i) => (i === small ? 0.5 : 1));
      const { cells } = computeLayout(aspects, { aspect: 1, gap: 0.02, seed: run, weights });
      ratios.push(relativeArea(cells, small));
    }
    ratios.sort((a, b) => a - b);
    expect(ratios[Math.floor(ratios.length / 2)]!).toBeLessThan(0.85);
  }, 30_000);

  it("keeps crop low for the other photos when one is the main photo", () => {
    const aspects = [1.5, 1.5, 0.667, 0.667, 1, 1.333];
    const weights = [3.5, 1, 1, 1, 1, 1];
    const { cells } = computeLayout(aspects, { aspect: 1, gap: 0.02, seed: 1, weights });
    for (const c of cells) {
      const cellAspect = c.w / c.h;
      const a = aspects[c.index]!;
      expect(Math.min(a / cellAspect, cellAspect / a)).toBeGreaterThan(0.6);
    }
  });
});

describe("scoreCells", () => {
  it("is infinite for degenerate cells", () => {
    expect(scoreCells([{ index: 0, x: 0, y: 0, w: 0, h: 1 }], [1], 1)).toBe(Infinity);
  });

  it("penalises a photo far below its fair share of the area", () => {
    const even = [
      { index: 0, x: 0, y: 0, w: 0.5, h: 1 },
      { index: 1, x: 0.5, y: 0, w: 0.5, h: 1 },
    ];
    const tiny = [
      { index: 0, x: 0, y: 0, w: 0.95, h: 1 },
      { index: 1, x: 0.95, y: 0, w: 0.05, h: 1 },
    ];
    // aspects chosen so that neither layout crops: only size differs
    expect(scoreCells(tiny, [0.95, 0.05], 1)).toBeGreaterThan(
      scoreCells(even, [0.5, 0.5], 1) + 0.5,
    );
  });

  it("penalises crop", () => {
    const perfect = scoreCells([{ index: 0, x: 0, y: 0, w: 1, h: 1 }], [1], 1);
    const cropped = scoreCells([{ index: 0, x: 0, y: 0, w: 1, h: 1 }], [2], 1);
    expect(cropped).toBeGreaterThan(perfect);
  });
});
