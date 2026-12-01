import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { addPhotos, expect, near, previewIdle, test } from "./helpers";

/** Builds the white photo with a centred 60x60 green square and adds it. */
async function addSquarePhoto(page: Page) {
  await page.evaluate(async () => {
    const c = document.createElement("canvas");
    c.width = 600;
    c.height = 400;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, 600, 400);
    ctx.fillStyle = "#00c000";
    ctx.fillRect(270, 170, 60, 60);
    const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), "image/png"));
    const dt = new DataTransfer();
    dt.items.add(new File([blob], "square.png", { type: "image/png" }));
    const input = document.querySelector<HTMLInputElement>("#file-input")!;
    input.files = dt.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await expect(page.locator("#thumbs li")).toHaveCount(1);
  await expect.poll(() => page.locator("#preview").getAttribute("data-layout")).toBeTruthy();
}

/**
 * Width of the green square along the preview's horizontal centre line, as a share of the
 * canvas width (the preview itself shrinks while the photo panel is open on desktops).
 */
function greenWidth(page: Page) {
  return page.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>("#preview")!;
    const d = c.getContext("2d")!.getImageData(0, Math.round(c.height / 2), c.width, 1).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4)
      if (d[i + 1]! > 150 && d[i]! < 100 && d[i + 2]! < 100) n++;
    return n / c.width;
  });
}

/** Cell of photo `index` in canvas pixels, from the data-cells test hook. */
async function cellBox(page: Page, index: number) {
  await previewIdle(page);
  const box = (await page.locator("#preview").boundingBox())!;
  const cells = JSON.parse(
    (await page.locator("#preview").getAttribute("data-cells"))!,
  ) as number[][];
  const [x, y, w, h] = cells[index]!;
  return {
    clientX: box.x + (x! + w! / 2) * box.width,
    clientY: box.y + (y! + h! / 2) * box.height,
    aspect: (w! * box.width) / (h! * box.height),
  };
}

async function clickPhoto(page: Page, index: number) {
  const c = await cellBox(page, index);
  await page.mouse.click(c.clientX, c.clientY);
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("clicking a photo opens its panel; clicking the frame or ✕ closes it", async ({ page }) => {
  await addPhotos(page, [
    { w: 600, h: 400, color: "#d24b2a" },
    { w: 400, h: 600, color: "#2a7fd2" },
  ]);
  await expect(page.locator("#photo-panel")).toBeHidden();
  await clickPhoto(page, 1);
  await expect(page.locator("#photo-panel")).toBeVisible();
  await expect(page.locator("#photo-title")).toHaveText("Foto 2");
  await expect(page.locator("#preview")).toHaveAttribute("data-selected", "1");
  await expect(page.getByRole("radio", { name: "Original" })).toBeChecked();

  // the frame (top-left corner) is no photo: the selection ends
  const box = (await page.locator("#preview").boundingBox())!;
  await page.mouse.click(box.x + 2, box.y + 2);
  await expect(page.locator("#photo-panel")).toBeHidden();

  await clickPhoto(page, 0);
  await page.getByRole("button", { name: "Bearbeiten beenden" }).click();
  await expect(page.locator("#photo-panel")).toBeHidden();
  await expect(page.locator("#preview")).toHaveAttribute("data-selected", "");
});

test("a fixed format changes the photo's cell, also for a landscape photo shown upright", async ({
  page,
}) => {
  await addPhotos(page, [
    { w: 600, h: 400, color: "#d24b2a" },
    { w: 600, h: 400, color: "#2a7fd2" },
    { w: 600, h: 400, color: "#2ad27f" },
  ]);
  expect((await cellBox(page, 0)).aspect).toBeGreaterThan(1);
  await clickPhoto(page, 0);
  await page.getByRole("radio", { name: "9:16" }).check();
  // the layout now treats the landscape photo as 9:16
  await expect.poll(async () => (await cellBox(page, 0)).aspect).toBeLessThan(0.75);
  await expect(page.locator("#thumbs li").first().locator(".thumb-badge")).toHaveText("9:16");

  await page.getByRole("radio", { name: "Original" }).check();
  await expect.poll(async () => (await cellBox(page, 0)).aspect).toBeGreaterThan(1);
  await expect(page.locator(".thumb-badge")).toHaveCount(0);
});

test("zoom via the slider, keyboard and double-click reset", async ({ page }) => {
  await addSquarePhoto(page);
  await page.getByRole("radio", { name: "Spitz" }).check();
  const base = await greenWidth(page);
  expect(base).toBeGreaterThan(0.05);

  await clickPhoto(page, 0);
  await page.locator("#photo-zoom").fill("3");
  await expect(page.locator("#photo-zoom-output")).toHaveText("3×");
  await expect.poll(() => greenWidth(page)).toBeGreaterThan(base * 2.7);

  // keyboard: minus zooms out, 0 resets
  await page.locator("#preview").focus();
  await page.keyboard.press("-");
  await expect.poll(() => greenWidth(page)).toBeLessThan(base * 2.7);
  await page.keyboard.press("+");
  await page.keyboard.press("+");
  await expect(page.locator("#photo-zoom-output")).toHaveText("3×"); // clamped at the maximum
  await page.keyboard.press("0");
  await expect.poll(() => greenWidth(page)).toBeLessThan(base * 1.2);

  // double-click resets zoom too
  await page.locator("#photo-zoom").fill("2");
  await expect.poll(() => greenWidth(page)).toBeGreaterThan(base * 1.8);
  const c = await cellBox(page, 0);
  await page.mouse.dblclick(c.clientX, c.clientY);
  await expect.poll(() => greenWidth(page)).toBeLessThan(base * 1.2);
  await expect(page.locator("#photo-reset")).toBeDisabled();
});

test("Ctrl + mouse wheel zooms, a plain wheel does not", async ({ page, isMobile }) => {
  test.skip(isMobile, "phones have no mouse wheel (pinch is tested separately)");
  await addSquarePhoto(page);
  const base = await greenWidth(page);
  const c = await cellBox(page, 0);
  await page.mouse.move(c.clientX, c.clientY);
  await page.mouse.wheel(0, -100);
  await page.waitForTimeout(200);
  expect(await greenWidth(page)).toBeLessThan(base * 1.2);
  await page.keyboard.down("Control");
  for (let i = 0; i < 4; i++) await page.mouse.wheel(0, -100);
  await page.keyboard.up("Control");
  await expect.poll(() => greenWidth(page)).toBeGreaterThan(base * 1.8);
  await expect(page.locator("#photo-panel")).toBeVisible();
});

test("two-finger pinch zooms (touch pointer events, every browser incl. iPhone)", async ({
  page,
}) => {
  await addSquarePhoto(page);
  const base = await greenWidth(page);
  const c = await cellBox(page, 0);
  await page.evaluate(
    ({ x, y }) => {
      const canvas = document.querySelector("#preview")!;
      const fire = (type: string, id: number, cx: number) =>
        canvas.dispatchEvent(
          new PointerEvent(type, {
            pointerId: id,
            pointerType: "touch",
            isPrimary: id === 1,
            button: type === "pointermove" ? -1 : 0,
            clientX: cx,
            clientY: y,
            bubbles: true,
            cancelable: true,
          }),
        );
      fire("pointerdown", 1, x - 10);
      fire("pointerdown", 2, x + 10);
      for (let i = 1; i <= 10; i++) {
        fire("pointermove", 1, x - 10 - i * 5);
        fire("pointermove", 2, x + 10 + i * 5);
      }
      fire("pointerup", 1, x - 60);
      fire("pointerup", 2, x + 60);
    },
    { x: c.clientX, y: c.clientY },
  );
  // fingers 20 px -> 120 px apart: 6x, clamped to the maximum of 3x
  await expect(page.locator("#photo-zoom-output")).toHaveText("3×");
  await expect.poll(() => greenWidth(page)).toBeGreaterThan(base * 2.7);
});

test("real two-finger touch pinch (Android)", async ({ page, browserName, isMobile }) => {
  test.skip(
    !isMobile || browserName !== "chromium",
    "real touch needs the Chromium DevTools protocol",
  );
  await addSquarePhoto(page);
  const base = await greenWidth(page);
  const c = await cellBox(page, 0);
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", spread: number) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints:
        type === "touchEnd"
          ? []
          : [
              { x: c.clientX - spread, y: c.clientY, id: 1 },
              { x: c.clientX + spread, y: c.clientY, id: 2 },
            ],
    });
  await touch("touchStart", 15);
  for (let i = 1; i <= 8; i++) await touch("touchMove", 15 + i * 4);
  await touch("touchEnd", 0);
  await expect.poll(() => greenWidth(page)).toBeGreaterThan(base * 1.8);
});

test("format and zoom are kept in the export", async ({ page }) => {
  await addSquarePhoto(page);
  await page.getByRole("radio", { name: "Spitz" }).check();
  await page.locator("#gap").fill("0");
  await clickPhoto(page, 0);
  await page.locator("#photo-zoom").fill("3");
  await expect(page.locator("#photo-zoom-output")).toHaveText("3×");
  await page.locator("#export-size").selectOption("1080");
  await page.locator("#export-type").selectOption("png");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.locator("#download").click(),
  ]);
  const ratio = await page.evaluate(
    async (b64) => {
      const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
      const c = document.createElement("canvas");
      c.width = bitmap.width;
      c.height = bitmap.height;
      const ctx = c.getContext("2d")!;
      ctx.drawImage(bitmap, 0, 0);
      const d = ctx.getImageData(0, c.height / 2, c.width, 1).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4)
        if (d[i + 1]! > 150 && d[i]! < 100 && d[i + 2]! < 100) n++;
      return n / c.width;
    },
    readFileSync(await download.path()).toString("base64"),
  );
  // the 60 px square of a 600x400 photo in a square cell: 60/400 of the width at zoom 1,
  // three times that at zoom 3
  expect(ratio).toBeGreaterThan(0.4);
  expect(ratio).toBeLessThan(0.5);
});

test("adjustments survive a new arrangement and are forgotten with the photo", async ({ page }) => {
  // three photos, so that an arrangement with an upright first cell exists
  await addPhotos(page, [
    { w: 600, h: 400, color: "#d24b2a" },
    { w: 600, h: 400, color: "#2a7fd2" },
    { w: 600, h: 400, color: "#2ad27f" },
  ]);
  await clickPhoto(page, 0);
  await page.getByRole("radio", { name: "2:3" }).check();
  await expect.poll(async () => (await cellBox(page, 0)).aspect).toBeLessThan(0.9);
  await page.getByRole("button", { name: "Neu anordnen" }).click();
  await expect.poll(async () => (await cellBox(page, 0)).aspect).toBeLessThan(0.9);

  await page.getByRole("button", { name: "Foto 1 entfernen" }).click();
  await expect(page.locator("#photo-panel")).toBeHidden(); // the selected photo is gone
  await addPhotos(page, [{ w: 600, h: 400, color: "#d24b2a" }]);
  await expect(page.locator(".thumb-badge")).toHaveCount(0);
});

test("near(): sanity check for the colour helper", () => {
  expect(near([0, 200, 0], "#00c000")).toBe(true);
});
