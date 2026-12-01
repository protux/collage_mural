import { expect, test, type Page } from "@playwright/test";

/** Creates solid-colour test photos in the browser and feeds them to the file input. */
async function addPhotos(page: Page, photos: { w: number; h: number; color: string }[]) {
  await page.evaluate(async (list) => {
    const dt = new DataTransfer();
    for (const [i, p] of list.entries()) {
      const canvas = document.createElement("canvas");
      canvas.width = p.w;
      canvas.height = p.h;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = p.color;
      ctx.fillRect(0, 0, p.w, p.h);
      const blob = await new Promise<Blob>((r) => canvas.toBlob((b) => r(b!), "image/png"));
      dt.items.add(new File([blob], `photo-${i + 1}.png`, { type: "image/png" }));
    }
    const input = document.querySelector<HTMLInputElement>("#file-input")!;
    input.files = dt.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }, photos);
}

/** Reads one pixel of the preview canvas as [r, g, b]. */
function pixel(page: Page, x: number, y: number) {
  return page.evaluate(
    ([px, py]) => {
      const c = document.querySelector<HTMLCanvasElement>("#preview")!;
      const d = c.getContext("2d")!.getImageData(px!, py!, 1, 1).data;
      return [d[0], d[1], d[2]];
    },
    [x, y],
  );
}

const PHOTOS = [
  { w: 600, h: 400, color: "#d24b2a" },
  { w: 400, h: 600, color: "#2a7fd2" },
  { w: 500, h: 500, color: "#2ad27f" },
  { w: 600, h: 400, color: "#d2c22a" },
  { w: 400, h: 600, color: "#7f2ad2" },
];

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("shows the empty state and switches language", async ({ page }) => {
  await expect(page.locator("#stage-empty")).toHaveText("Hier erscheint deine Collage.");
  await expect(page.locator("#download")).toBeDisabled();
  await page.locator("#lang-toggle").click();
  await expect(page.locator("#stage-empty")).toHaveText("Your collage will appear here.");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await page.reload();
  await expect(page.locator("#download")).toHaveText("Download");
});

test("builds a collage from dropped photos", async ({ page }) => {
  await addPhotos(page, PHOTOS);
  await expect(page.locator("#thumbs li")).toHaveCount(5);
  await expect(page.locator("#image-count")).toHaveText("5 Fotos");
  await expect(page.locator("#preview")).toBeVisible();
  await expect(page.locator("#download")).toBeEnabled();

  // Frame colour defaults to white: the corner pixel is the frame.
  expect(await pixel(page, 1, 1)).toEqual([255, 255, 255]);

  // Every photo colour appears somewhere in the preview.
  const colours = await page.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>("#preview")!;
    const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
    const seen = new Set<string>();
    for (let i = 0; i < d.length; i += 4 * 7) seen.add(`${d[i]},${d[i + 1]},${d[i + 2]}`);
    return [...seen];
  });
  for (const hex of ["d24b2a", "2a7fd2", "2ad27f", "d2c22a", "7f2ad2"]) {
    const rgb = [0, 2, 4].map((o) => parseInt(hex.slice(o, o + 2), 16)).join(",");
    expect(colours).toContain(rgb);
  }
});

test("changes format, corners and frame colour", async ({ page }) => {
  await addPhotos(page, PHOTOS);
  await expect(page.locator("#preview")).toBeVisible();

  await page.getByRole("radio", { name: "Hochformat" }).check();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const c = document.querySelector<HTMLCanvasElement>("#preview")!;
        return Math.round((c.width / c.height) * 100) / 100;
      }),
    )
    .toBe(0.8);

  await page.getByRole("radio", { name: "Schwarz" }).check();
  await expect(page.locator("#preview")).toHaveAttribute("data-frame-color", "#111111");
  expect(await pixel(page, 1, 1)).toEqual([17, 17, 17]);

  // Sharp vs. rounded corners: just inside the first cell's top-left corner.
  const gapPx = await page.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>("#preview")!;
    return Math.round(0.02 * Math.min(c.width, c.height));
  });
  expect(await pixel(page, gapPx + 1, gapPx + 1)).toEqual([17, 17, 17]);
  await page.getByRole("radio", { name: "Spitz" }).check();
  await expect.poll(() => pixel(page, gapPx + 1, gapPx + 1)).not.toEqual([17, 17, 17]);

  // A matching colour derived from the photos
  await page.getByRole("radio", { name: "Dunkel abgestimmt" }).check();
  const frame = await page.locator("#preview").getAttribute("data-frame-color");
  expect(frame).toMatch(/^#[0-9a-f]{6}$/);
  expect(frame).not.toBe("#111111");
  await expect(page.locator("#palette-swatches .swatch")).not.toHaveCount(0);
});

test("reorders, removes and shuffles photos", async ({ page }) => {
  await addPhotos(page, PHOTOS);
  const titles = () =>
    page.locator("#thumbs li").evaluateAll((lis) => lis.map((li) => li.getAttribute("title")));
  await expect
    .poll(titles)
    .toEqual(["photo-1.png", "photo-2.png", "photo-3.png", "photo-4.png", "photo-5.png"]);

  await page.getByRole("button", { name: "Foto 1 nach hinten" }).click();
  await expect
    .poll(titles)
    .toEqual(["photo-2.png", "photo-1.png", "photo-3.png", "photo-4.png", "photo-5.png"]);

  await page.getByRole("button", { name: "Foto 3 entfernen" }).click();
  await expect(page.locator("#thumbs li")).toHaveCount(4);

  // Every shuffle must produce a visibly different layout.
  const snapshot = () => page.locator("#preview").evaluate((c: HTMLCanvasElement) => c.toDataURL());
  for (let i = 0; i < 5; i++) {
    const before = await snapshot();
    await page.getByRole("button", { name: "Neu anordnen" }).click();
    await expect.poll(snapshot).not.toBe(before);
  }

  await page.getByRole("button", { name: "Alle entfernen" }).click();
  await expect(page.locator("#thumbs li")).toHaveCount(0);
  await expect(page.locator("#stage-empty")).toBeVisible();
});

test("exports PNG and JPEG in the chosen size", async ({ page }) => {
  await addPhotos(page, PHOTOS);
  await page.getByRole("radio", { name: "Querformat" }).check();
  await page.locator("#export-size").selectOption("1080");
  await page.locator("#export-type").selectOption("png");

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.locator("#download").click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^collage-\d{4}-\d{2}-\d{2}-\d{4}\.png$/);
  const path = await download.path();
  const { readFileSync } = await import("node:fs");
  const png = readFileSync(path);
  // PNG IHDR: width and height at byte 16 and 20
  expect(png.readUInt32BE(16)).toBe(1080);
  expect(png.readUInt32BE(20)).toBe(720);

  await page.locator("#export-type").selectOption("jpeg");
  const [jpg] = await Promise.all([
    page.waitForEvent("download"),
    page.locator("#download").click(),
  ]);
  expect(jpg.suggestedFilename()).toMatch(/\.jpg$/);
});

test("rejects non-image files gracefully", async ({ page }) => {
  await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.items.add(new File(["not an image"], "broken.png", { type: "image/png" }));
    const input = document.querySelector<HTMLInputElement>("#file-input")!;
    input.files = dt.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await expect(page.locator("#import-status")).toContainText("broken.png");
  await expect(page.locator("#thumbs li")).toHaveCount(0);
});
