import { expect, test as base, type Page } from "@playwright/test";

export interface Photo {
  w: number;
  h: number;
  color: string;
  /** second colour for the right half (to detect rotation) */
  right?: string;
  /** EXIF orientation to embed (JPEG only) */
  orientation?: number;
  type?: "image/png" | "image/jpeg";
  name?: string;
}

/**
 * Extends the Playwright test so that every test fails on console errors, uncaught
 * exceptions or CSP violations. Tests that provoke errors on purpose call
 * `allowErrors()`.
 */
export const test = base.extend<{ allowErrors: () => void }>({
  allowErrors: async ({ page }, use) => {
    const errors: string[] = [];
    let allowed = false;
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    page.on("pageerror", (e) => errors.push(e.message));
    await use(() => {
      allowed = true;
    });
    if (!allowed) expect(errors, "console errors / CSP violations").toEqual([]);
  },
});
export { expect };

/** Builds the given photos in the browser and returns them as a FileList-able DataTransfer. */
async function buildFiles(page: Page, photos: Photo[], handle: "input" | "drop") {
  await page.evaluate(
    async ({ list, handle }) => {
      const exifFor = (o: number) =>
        new Uint8Array([
          0xff,
          0xe1,
          0x00,
          0x22,
          0x45,
          0x78,
          0x69,
          0x66,
          0,
          0,
          0x4d,
          0x4d,
          0x00,
          0x2a,
          0,
          0,
          0,
          0x08,
          0x00,
          0x01,
          0x01,
          0x12,
          0x00,
          0x03,
          0,
          0,
          0,
          0x01,
          0x00,
          o,
          0,
          0,
          0,
          0,
          0,
          0,
        ]);
      const dt = new DataTransfer();
      for (const [i, p] of list.entries()) {
        const canvas = document.createElement("canvas");
        canvas.width = p.w;
        canvas.height = p.h;
        const ctx = canvas.getContext("2d")!;
        ctx.fillStyle = p.color;
        ctx.fillRect(0, 0, p.w, p.h);
        if (p.right) {
          ctx.fillStyle = p.right;
          ctx.fillRect(p.w / 2, 0, p.w / 2, p.h);
        }
        const type = p.orientation ? "image/jpeg" : (p.type ?? "image/png");
        let blob = await new Promise<Blob>((r) => canvas.toBlob((b) => r(b!), type, 0.95));
        if (p.orientation) {
          const bytes = new Uint8Array(await blob.arrayBuffer());
          // insert behind the JFIF segment (APP0) if there is one; Firefox rejects
          // files with an Exif segment in front of JFIF
          const at =
            bytes[2] === 0xff && bytes[3] === 0xe0 ? 4 + ((bytes[4]! << 8) | bytes[5]!) : 2;
          blob = new Blob([bytes.slice(0, at), exifFor(p.orientation), bytes.slice(at)], { type });
        }
        const ext = type === "image/jpeg" ? "jpg" : "png";
        dt.items.add(new File([blob], p.name ?? `photo-${i + 1}.${ext}`, { type }));
      }
      if (handle === "input") {
        const input = document.querySelector<HTMLInputElement>("#file-input")!;
        input.files = dt.files;
        input.dispatchEvent(new Event("change", { bubbles: true }));
      } else {
        for (const type of ["dragenter", "dragover", "drop"])
          document.body.dispatchEvent(
            new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true }),
          );
      }
    },
    { list: photos, handle },
  );
}

/**
 * Waits until the preview has really been drawn with `count` photos. Visibility alone is
 * not enough: the preview is drawn in an animation frame, and some environments (e.g.
 * headless WebKit) deliver those rarely.
 */
export async function expectPreviewDrawn(page: Page, count: number) {
  await expect
    .poll(async () => {
      const layout = (await page.locator("#preview").getAttribute("data-layout")) ?? "";
      return layout.match(/\d+/g)?.length ?? 0;
    })
    .toBe(count);
  await expect(page.locator("#preview")).toBeVisible();
}

/** Adds photos via the file input and waits until they are shown and drawn. */
export async function addPhotos(page: Page, photos: Photo[]) {
  const before = await page.locator("#thumbs li").count();
  await buildFiles(page, photos, "input");
  await expect(page.locator("#thumbs li")).toHaveCount(before + photos.length);
  await expectPreviewDrawn(page, before + photos.length);
}

export const dropPhotos = (page: Page, photos: Photo[]) => buildFiles(page, photos, "drop");
export const choosePhotos = (page: Page, photos: Photo[]) => buildFiles(page, photos, "input");

/** Reads one pixel of the preview canvas as [r, g, b]. */
export function pixel(page: Page, x: number, y: number) {
  return page.evaluate(
    ([px, py]) => {
      const c = document.querySelector<HTMLCanvasElement>("#preview")!;
      const d = c.getContext("2d")!.getImageData(px!, py!, 1, 1).data;
      return [d[0]!, d[1]!, d[2]!];
    },
    [x, y],
  );
}

export const previewSize = (page: Page) =>
  page.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>("#preview")!;
    return { width: c.width, height: c.height };
  });

export const frameColor = (page: Page) => page.locator("#preview").getAttribute("data-frame-color");

export const thumbTitles = (page: Page) =>
  page.locator("#thumbs li").evaluateAll((lis) => lis.map((li) => li.getAttribute("title")));

export const PHOTOS: Photo[] = [
  { w: 600, h: 400, color: "#d24b2a" },
  { w: 400, h: 600, color: "#2a7fd2" },
  { w: 500, h: 500, color: "#2ad27f" },
  { w: 600, h: 400, color: "#d2c22a" },
  { w: 400, h: 600, color: "#7f2ad2" },
];

/** Colour close enough (JPEG/scaling tolerance). */
export function near(rgb: number[], hex: string, tolerance = 40) {
  const target = [0, 2, 4].map((o) => parseInt(hex.slice(1 + o, 3 + o), 16));
  return rgb.every((v, i) => Math.abs(v - target[i]!) <= tolerance);
}

/** Size of a downloaded PNG or JPEG. */
export function imageSize(buf: Buffer): { width: number; height: number } {
  if (buf.readUInt32BE(0) === 0x89504e47)
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  let i = 2;
  while (i < buf.length) {
    const marker = buf[i + 1]!;
    const len = buf.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xc2)
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    i += 2 + len;
  }
  throw new Error("unknown image format");
}

/** Waits until the page stopped scrolling (e.g. after a smooth scrollIntoView). */
export async function scrollSettled(page: Page): Promise<number> {
  let last = -1;
  await expect
    .poll(
      async () => {
        const y = await page.evaluate(() => window.scrollY);
        const stable = y === last;
        last = y;
        return stable;
      },
      { intervals: [150] },
    )
    .toBe(true);
  return last;
}

/**
 * Waits until no preview redraw is pending, so positions read from `data-cells` match
 * what is drawn (the preview is drawn in an animation frame, which headless browsers may
 * deliver late).
 */
export async function previewIdle(page: Page) {
  await expect(page.locator("#preview")).not.toHaveAttribute("data-pending", "true");
}
