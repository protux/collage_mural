import { describe, expect, it } from "vitest";
import { drawCell, drawSelection, renderCollage, type RenderContext } from "./renderCollage";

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
    stroke: record("stroke"),
    translate: record("translate"),
    rotate: record("rotate"),
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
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

  it("uses the focus to choose the visible part of a photo", () => {
    const { ctx, named } = mockContext();
    // image 1 is 800x400 in a 400x400 px cell: window 400x400, may move 0..400
    renderCollage(ctx, { ...base, cornerRadius: 0, focus: [undefined, { x: 0, y: 0.5 }] });
    expect(named("drawImage")[0]!.args.slice(1, 5)).toEqual([0, 0, 400, 400]); // image 0: centred
    expect(named("drawImage")[1]!.args.slice(1, 5)).toEqual([0, 0, 400, 400]); // image 1: left edge
  });

  it("uses the zoom to show a smaller part of a photo", () => {
    const { ctx, named } = mockContext();
    // image 0 is 400x400 in a 400x400 px cell; zoom 2 shows the middle 200x200
    renderCollage(ctx, { ...base, cornerRadius: 0, zoom: [2] });
    expect(named("drawImage")[0]!.args.slice(1, 5)).toEqual([100, 100, 200, 200]);
    expect(named("drawImage")[1]!.args.slice(1, 5)).toEqual([200, 0, 400, 400]); // zoom 1
  });

  it("draws a rotated photo turned around the cell centre", () => {
    const { ctx, named } = mockContext();
    // image 1 (800x400) turned clockwise is 400x800; in the 400x400 px cell (500,50) the
    // centred crop is the middle square of the turned photo = the middle of the original
    renderCollage(ctx, { ...base, cornerRadius: 0, rotation: [undefined, 90] });
    expect(named("rotate")).toHaveLength(1);
    expect(named("rotate")[0]!.args[0]).toBeCloseTo(Math.PI / 2);
    expect(named("translate")[0]!.args).toEqual([700, 250]);
    expect(named("drawImage")[1]!.args).toEqual([source, 200, 0, 400, 400, -200, -200, 400, 400]);
    // unrotated photos are drawn as before, without transforms
    expect(named("drawImage")[0]!.args).toEqual([source, 0, 0, 400, 400, 100, 50, 400, 400]);
    expect(named("save").length).toBe(named("restore").length);
  });

  it("swaps the destination size of a quarter-turned photo in a non-square cell", () => {
    const { ctx, named } = mockContext();
    // cell 400x200 px, image 400x400 turned by 270°: destination drawn as 200 wide, 400 high
    renderCollage(ctx, {
      ...base,
      cells: [{ index: 0, x: 0.1, y: 0.1, w: 0.4, h: 0.4 }],
      rotation: [270],
      cornerRadius: 0,
    });
    const args = named("drawImage")[0]!.args as number[];
    expect(args.slice(5)).toEqual([-100, -200, 200, 400]);
  });

  it("drawSelection draws two rings inside the cell", () => {
    const { ctx, named } = mockContext();
    drawSelection(ctx, base.cells[0]!, 1000, 500, 0);
    expect(named("stroke")).toHaveLength(2);
    expect(named("save").length).toBe(named("restore").length);
    const [x, y, w, h] = named("rect")[0]!.args as number[];
    expect(x).toBeGreaterThan(100); // inset into the cell (100,50,400,400)
    expect(x! + w!).toBeLessThan(500);
    expect(y).toBeGreaterThan(50);
    expect(y! + h!).toBeLessThan(450);
  });

  it("balances save/restore and skips missing images", () => {
    const { ctx, named } = mockContext();
    renderCollage(ctx, { ...base, images: [base.images[0]!], cornerRadius: 0 });
    expect(named("drawImage")).toHaveLength(1);
    expect(named("save").length).toBe(named("restore").length);
  });
});
