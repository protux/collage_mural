import { describe, expect, it } from "vitest";
import { exportFilename, FORMATS, formatAspect, sizeForLongEdge, type FormatId } from "./formats";

describe("formats", () => {
  it("has square, portrait and landscape", () => {
    expect(formatAspect("square")).toBe(1);
    expect(formatAspect("portrait")).toBeLessThan(1);
    expect(formatAspect("landscape")).toBeGreaterThan(1);
  });

  it.each(Object.keys(FORMATS) as FormatId[])("sizes %s to the long edge", (id) => {
    for (const edge of [1080, 2048, 4096]) {
      const { width, height } = sizeForLongEdge(id, edge);
      expect(Math.max(width, height)).toBe(edge);
      expect(width / height).toBeCloseTo(formatAspect(id), 2);
    }
  });

  it("produces the expected pixel sizes", () => {
    expect(sizeForLongEdge("portrait", 1080)).toEqual({ width: 864, height: 1080 });
    expect(sizeForLongEdge("landscape", 2048)).toEqual({ width: 2048, height: 1365 });
  });
});

describe("exportFilename", () => {
  it("builds a timestamped name with the right extension", () => {
    const d = new Date(2026, 11, 1, 9, 5);
    expect(exportFilename("jpeg", d)).toBe("collage-2026-12-01-0905.jpg");
    expect(exportFilename("png", d)).toBe("collage-2026-12-01-0905.png");
  });
});
