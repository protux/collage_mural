import { describe, expect, it } from "vitest";
import { exportDecodeSize, filterImageFiles, planImport, previewEdge } from "./imports";

const file = (name: string, type: string) => ({ name, type });

describe("filterImageFiles", () => {
  it("keeps image types and known extensions without type", () => {
    const files = [
      file("a.jpg", "image/jpeg"),
      file("b.txt", "text/plain"),
      file("c.HEIC", ""),
      file("d", ""),
      file("e.webp", "image/webp"),
      file("f.pdf", "application/pdf"),
    ];
    expect(filterImageFiles(files).map((f) => f.name)).toEqual(["a.jpg", "c.HEIC", "e.webp"]);
  });
});

describe("planImport", () => {
  it("accepts everything below the limit", () => {
    expect(planImport({ existing: 3, pending: 0, offered: 5, max: 40 })).toEqual({
      accept: 5,
      rejected: 0,
    });
  });

  it("counts imports that are still loading (parallel drops)", () => {
    expect(planImport({ existing: 10, pending: 25, offered: 10, max: 40 })).toEqual({
      accept: 5,
      rejected: 5,
    });
  });

  it("accepts nothing when full and never goes negative", () => {
    expect(planImport({ existing: 40, pending: 0, offered: 3, max: 40 })).toEqual({
      accept: 0,
      rejected: 3,
    });
    expect(planImport({ existing: 45, pending: 5, offered: 1, max: 40 })).toEqual({
      accept: 0,
      rejected: 1,
    });
  });
});

describe("previewEdge", () => {
  it("keeps few photos sharp and shrinks many photos to fit the memory budget", () => {
    expect(previewEdge(1)).toBe(2048);
    expect(previewEdge(40)).toBeLessThan(1400);
    expect(previewEdge(40)).toBeGreaterThanOrEqual(1024);
    expect(previewEdge(1000)).toBe(1024);
  });

  it("is monotonically non-increasing and stays within budget", () => {
    let last = Infinity;
    for (let n = 1; n <= 40; n++) {
      const e = previewEdge(n);
      expect(e).toBeLessThanOrEqual(last);
      last = e;
      // 4:3 photo at that long edge, RGBA
      const bytes = n * e * ((e * 3) / 4) * 4;
      expect(bytes).toBeLessThanOrEqual(Math.max(200e6, n * 1024 * 768 * 4));
    }
  });
});

describe("exportDecodeSize", () => {
  it("decodes just large enough to cover the cell", () => {
    // 4000x3000 photo into a 1000x1000 cell: height is the limiting side
    expect(exportDecodeSize(4000, 3000, 1000, 1000)).toEqual({ width: 1334, height: 1000 });
  });

  it("never upscales beyond the original", () => {
    expect(exportDecodeSize(800, 600, 2000, 2000)).toEqual({ width: 800, height: 600 });
  });

  it("decodes more pixels for a zoomed-in photo, still never upscaling", () => {
    // 4000x3000 into a 1000x1000 cell: 1334x1000 at zoom 1, twice that at zoom 2
    expect(exportDecodeSize(4000, 3000, 1000, 1000, 2)).toEqual({ width: 2667, height: 2000 });
    expect(exportDecodeSize(4000, 3000, 1000, 1000, 3)).toEqual({ width: 4000, height: 3000 });
  });

  it("covers the cell in both dimensions", () => {
    for (const [w, h, cw, ch] of [
      [4032, 3024, 517, 1203],
      [3024, 4032, 2048, 300],
      [6000, 1000, 333, 777],
    ] as const) {
      const s = exportDecodeSize(w, h, cw, ch);
      expect(s.width).toBeGreaterThanOrEqual(Math.min(cw, w));
      expect(s.height).toBeGreaterThanOrEqual(Math.min(ch, h));
      expect(s.width / s.height).toBeCloseTo(w / h, 2);
    }
  });
});
