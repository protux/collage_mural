import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { addPhotos, expect, near, pixel, previewIdle, previewSize, test } from "./helpers";

/**
 * One 400x200 photo, left half red, right half blue, filling a square collage without
 * frame. Upright (rotated clockwise) it shows red on top and blue at the bottom.
 */
async function setup(page: Page) {
  await page.goto("/");
  await addPhotos(page, [{ w: 400, h: 200, color: "#ff0000", right: "#0000ff" }]);
  await page.getByRole("radio", { name: "Spitz" }).check();
  await page.locator("#gap").fill("0");
  await expect(page.locator("#gap-output")).toHaveText("0 %");
  const box = (await page.locator("#preview").boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator("#photo-panel")).toBeVisible();
}

/** Colours near the top, bottom, left and right edge of the preview. */
async function edges(page: Page) {
  const { width: w, height: h } = await previewSize(page);
  const at = (x: number, y: number) => pixel(page, Math.round(x), Math.round(y));
  const name = (rgb: number[]) =>
    near(rgb, "#ff0000") ? "red" : near(rgb, "#0000ff") ? "blue" : "?";
  // 10 % inside: the selection ring runs along the very edge of the selected photo
  return {
    top: name(await at(w / 2, h * 0.1)),
    bottom: name(await at(w / 2, h * 0.9)),
    left: name(await at(w * 0.1, h / 2)),
    right: name(await at(w * 0.9, h / 2)),
  };
}

test("rotate buttons turn the photo in quarter turns", async ({ page }) => {
  await setup(page);
  await expect.poll(() => edges(page)).toMatchObject({ left: "red", right: "blue" });

  await page.getByRole("button", { name: "Nach rechts drehen" }).click();
  await expect.poll(() => edges(page)).toMatchObject({ top: "red", bottom: "blue" });

  await page.getByRole("button", { name: "Nach rechts drehen" }).click();
  await expect.poll(() => edges(page)).toMatchObject({ left: "blue", right: "red" });

  await page.getByRole("button", { name: "Nach links drehen" }).click();
  await page.getByRole("button", { name: "Nach links drehen" }).click();
  await page.getByRole("button", { name: "Nach links drehen" }).click();
  await expect.poll(() => edges(page)).toMatchObject({ top: "blue", bottom: "red" });
});

test("the keyboard rotates with R and Shift+R", async ({ page }) => {
  await setup(page);
  await page.locator("#preview").focus();
  await page.keyboard.press("r");
  await expect.poll(() => edges(page)).toMatchObject({ top: "red", bottom: "blue" });
  await page.keyboard.press("Shift+R");
  await expect.poll(() => edges(page)).toMatchObject({ left: "red", right: "blue" });
});

test("a turned photo gets an upright cell and its thumbnail turns along", async ({ page }) => {
  await page.goto("/");
  await addPhotos(page, [
    { w: 600, h: 400, color: "#d24b2a" },
    { w: 600, h: 400, color: "#2a7fd2" },
    { w: 600, h: 400, color: "#2ad27f" },
  ]);
  const cellAspect = async () => {
    const box = (await page.locator("#preview").boundingBox())!;
    const [[, , w, h]] = JSON.parse((await page.locator("#preview").getAttribute("data-cells"))!);
    return (w * box.width) / (h * box.height);
  };
  expect(await cellAspect()).toBeGreaterThan(1);
  await previewIdle(page);
  const box = (await page.locator("#preview").boundingBox())!;
  const [[x, y, w, h]] = JSON.parse((await page.locator("#preview").getAttribute("data-cells"))!);
  await page.mouse.click(box.x + (x + w / 2) * box.width, box.y + (y + h / 2) * box.height);
  await page.getByRole("button", { name: "Nach rechts drehen" }).click();
  await expect.poll(cellAspect).toBeLessThan(1);
  await expect(page.locator("#thumbs li").first().locator("img")).toHaveCSS(
    "transform",
    "matrix(0, 1, -1, 0, 0, 0)", // rotate(90deg)
  );
});

test("dragging after a turn follows the turned photo; the chosen part turns along", async ({
  page,
}) => {
  await setup(page);
  // show the left (red) part of the landscape photo
  const box = (await page.locator("#preview").boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + box.width * 0.6, cy, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => edges(page)).toMatchObject({ left: "red", right: "red" });

  // turned clockwise, that red part is now at the top and stays in view
  await page.getByRole("button", { name: "Nach rechts drehen" }).click();
  await expect.poll(() => edges(page)).toMatchObject({ top: "red", bottom: "red" });

  // dragging up now moves along the turned photo and brings the blue bottom part in
  // (measure again: clicking the button may have scrolled the page). Two strokes inside
  // the window: the photo can travel one cell height here, more than one stroke covers.
  const now = (await page.locator("#preview").boundingBox())!;
  const nx = now.x + now.width / 2;
  for (let i = 0; i < 2; i++) {
    await page.mouse.move(nx, now.y + now.height * 0.9);
    await page.mouse.down();
    await page.mouse.move(nx, now.y + now.height * 0.1, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(400); // two strokes, not a double click
  }
  await expect.poll(() => edges(page)).toMatchObject({ top: "blue", bottom: "blue" });
});

test("the export contains the rotation", async ({ page }) => {
  await setup(page);
  await page.getByRole("button", { name: "Nach rechts drehen" }).click();
  await expect.poll(() => edges(page)).toMatchObject({ top: "red", bottom: "blue" });
  await page.locator("#export-size").selectOption("1080");
  await page.locator("#export-type").selectOption("png");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.locator("#download").click(),
  ]);
  const colours = await page.evaluate(
    async (b64) => {
      const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
      const c = document.createElement("canvas");
      c.width = bitmap.width;
      c.height = bitmap.height;
      const ctx = c.getContext("2d")!;
      ctx.drawImage(bitmap, 0, 0);
      const at = (x: number, y: number) => [...ctx.getImageData(x, y, 1, 1).data.slice(0, 3)];
      return { top: at(c.width / 2, 10), bottom: at(c.width / 2, c.height - 10) };
    },
    readFileSync(await download.path()).toString("base64"),
  );
  expect(near(colours.top, "#ff0000")).toBe(true);
  expect(near(colours.bottom, "#0000ff")).toBe(true);
});
