import { describe, expect, it } from "vitest";
import { drawCell, renderCollage, type RenderContext } from "./renderCollage";

function mockContext() {
  const calls: { name: string; args: unknown[] }[] = [];
  const record =
    (name: string) =>
    (...args: unknown[]) => {
      calls.push({ name, args });
    };
  const ctx: RenderContext = {
    save: record("save"),
    restore: record("restore"),
    fillRect: record("fillRect"),
    beginPath: record("beginPath"),
    clip: record("clip"),
    drawImage: record("drawImage") as RenderContext["drawImage"],
    moveTo: record("moveTo"),
    arcTo: record("arcTo"),
    closePath: record("closePath"),
    rect: record("rect"),
    fillStyle: "",
    imageSmoothingQuality: "low",
  };
  return { ctx, calls, named: (n: string) => calls.filter((c) => c.name === n) };
}

const source = {} as CanvasImageSource;

describe("renderCollage", () => {
  const base = {
    width: 1000,
    height: 500,
    cells: [
      { index: 0, x: 0.1, y: 0.1, w: 0.4, h: 0.8 },
      { index: 1, x: 0.5, y: 0.1, w: 0.4, h: 0.8 },
    ],
    images: [
      { source, width: 400, height: 400 },
      { source, width: 800, height: 400 },
    ],
    frameColor: "#123456",
  };

  it("fills the background with the frame colour", () => {
    const { ctx, named } = mockContext();
    renderCollage(ctx, { ...base, cornerRadius: 0 });
    expect(ctx.fillStyle).toBe("#123456");
    expect(named("fillRect")[0]!.args).toEqual([0, 0, 1000, 500]);
  });

  it("draws each image cover-cropped into its pixel cell", () => {
    const { ctx, named } = mockContext();
    renderCollage(ctx, { ...base, cornerRadius: 0 });
    const draws = named("drawImage");
    expect(draws).toHaveLength(2);
    // cell 0: 400x400 px, square image -> full image
    expect(draws[0]!.args).toEqual([source, 0, 0, 400, 400, 100, 50, 400, 400]);
    // cell 1: 400x400 px, 2:1 image -> centre square
    expect(draws[1]!.args).toEqual([source, 200, 0, 400, 400, 500, 50, 400, 400]);
  });

  it("uses plain rectangles for sharp corners and arcs for rounded corners", () => {
    const sharp = mockContext();
    renderCollage(sharp.ctx, { ...base, cornerRadius: 0 });
    expect(sharp.named("rect")).toHaveLength(2);
    expect(sharp.named("arcTo")).toHaveLength(0);

    const round = mockContext();
    renderCollage(round.ctx, { ...base, cornerRadius: 0.02 });
    expect(round.named("rect")).toHaveLength(0);
    expect(round.named("arcTo")).toHaveLength(8);
    expect(round.named("arcTo")[0]!.args[4]).toBe(10); // 2% of 500 px
  });

  it("clamps the corner radius to half of a small cell", () => {
    const { ctx, named } = mockContext();
    renderCollage(ctx, {
      ...base,
      cells: [{ index: 0, x: 0.1, y: 0.1, w: 0.01, h: 0.8 }], // 10 px wide
      cornerRadius: 0.5, // would be 250 px
    });
    for (const call of named("arcTo")) expect(call.args[4]).toBe(5);
  });

  it("skips cells that round to zero pixels", () => {
    const { ctx, named } = mockContext();
    renderCollage(ctx, {
      ...base,
      cells: [{ index: 0, x: 0.5, y: 0.5, w: 0.0001, h: 0.5 }],
      cornerRadius: 0,
    });
    expect(named("drawImage")).toHaveLength(0);
  });

  it("drawCell draws a single cell like renderCollage does", () => {
    const a = mockContext();
    renderCollage(a.ctx, { ...base, cells: [base.cells[1]!], cornerRadius: 0.02 });
    const b = mockContext();
    drawCell(b.ctx, base.cells[1]!, base.images[1]!, 1000, 500, 0.02);
    expect(b.named("drawImage")[0]!.args).toEqual(a.named("drawImage")[0]!.args);
    expect(b.named("arcTo").map((c) => c.args)).toEqual(a.named("arcTo").map((c) => c.args));
  });

  it("balances save/restore and skips missing images", () => {
    const { ctx, named } = mockContext();
    renderCollage(ctx, { ...base, images: [base.images[0]!], cornerRadius: 0 });
    expect(named("drawImage")).toHaveLength(1);
    expect(named("save").length).toBe(named("restore").length);
  });
});
