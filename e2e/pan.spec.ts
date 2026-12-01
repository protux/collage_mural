import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import {
  addPhotos,
  expect,
  imageSize,
  near,
  pixel,
  previewSize,
  scrollSettled,
  test,
} from "./helpers";

/**
 * One 400x200 photo, left half red, right half blue, filling a square collage without
 * frame. Centred, the preview shows the middle of the photo: red on the left, blue on
 * the right.
 */
async function setup(page: Page) {
  await page.goto("/");
  await addPhotos(page, [{ w: 400, h: 200, color: "#ff0000", right: "#0000ff" }]);
  await page.getByRole("radio", { name: "Spitz" }).check();
  await page.locator("#gap").fill("0");
  await expect(page.locator("#gap-output")).toHaveText("0 %");
}

/** Colour near the right edge of the preview, vertically centred. */
async function rightEdge(page: Page) {
  const { width, height } = await previewSize(page);
  return pixel(page, Math.round(width * 0.9), Math.round(height / 2));
}

async function expectRightEdge(page: Page, hex: string) {
  await expect.poll(async () => near(await rightEdge(page), hex)).toBe(true);
}

async function dragPreview(page: Page, fraction: number) {
  const box = (await page.locator("#preview").boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + box.width * fraction, y, { steps: 8 });
  await page.mouse.up();
}

test("dragging a photo moves its visible part; double-click resets it", async ({ page }) => {
  await setup(page);
  await expectRightEdge(page, "#0000ff");
  await dragPreview(page, 0.6); // photo follows the pointer to the right: its left part shows
  await expectRightEdge(page, "#ff0000");

  const box = (await page.locator("#preview").boundingBox())!;
  await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
  await expectRightEdge(page, "#0000ff");
});

test("the chosen part is kept in the export", async ({ page }) => {
  await setup(page);
  await dragPreview(page, 0.6);
  await expectRightEdge(page, "#ff0000");
  await page.locator("#export-size").selectOption("1080");
  await page.locator("#export-type").selectOption("png");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.locator("#download").click(),
  ]);
  const png = readFileSync(await download.path());
  expect(imageSize(png)).toEqual({ width: 1080, height: 1080 });
  const rgb = await page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
    const c = document.createElement("canvas");
    c.width = bitmap.width;
    c.height = bitmap.height;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(bitmap, 0, 0);
    const d = ctx.getImageData(Math.round(c.width * 0.9), c.height / 2, 1, 1).data;
    return [d[0]!, d[1]!, d[2]!];
  }, png.toString("base64"));
  expect(near(rgb, "#ff0000")).toBe(true);
});

test("the visible part can be moved with the keyboard", async ({ page }) => {
  await setup(page);
  await page.locator("#preview").focus();
  await expect(page.locator("#preview")).toHaveAttribute("data-selected", "0");
  // selecting scrolls the photo panel into view once (phones); the keys themselves must not
  await expect(page.locator("#photo-panel")).toBeInViewport({ ratio: 0.5 });
  const scrollBefore = await scrollSettled(page);
  for (let i = 0; i < 5; i++) await page.keyboard.press("Shift+ArrowRight");
  await expectRightEdge(page, "#ff0000");
  // arrow keys must not scroll the page while the preview has focus
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);
  await page.keyboard.press("0"); // resets the visible part
  await expectRightEdge(page, "#0000ff");
  await page.keyboard.press("Escape"); // ends the selection
  await expect(page.locator("#preview")).toHaveAttribute("data-selected", "");
});

test("Enter switches the selected photo, Escape ends the selection", async ({ page }) => {
  await page.goto("/");
  await addPhotos(page, [
    { w: 400, h: 200, color: "#ff0000", right: "#0000ff" },
    { w: 200, h: 400, color: "#00ff00" },
    { w: 300, h: 300, color: "#ffff00" },
  ]);
  const preview = page.locator("#preview");
  await preview.focus();
  await expect(preview).toHaveAttribute("data-selected", "0");
  await page.keyboard.press("Enter");
  await expect(preview).toHaveAttribute("data-selected", "1");
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.press("Shift+Enter");
  await expect(preview).toHaveAttribute("data-selected", "2"); // wraps around
  await expect(page.locator("#photo-title")).toHaveText("Foto 3");
  await page.keyboard.press("Escape");
  await expect(preview).toHaveAttribute("data-selected", "");
  await expect(page.locator("#photo-panel")).toBeHidden();
  // any arrow key starts again with the first photo
  await page.keyboard.press("ArrowRight");
  await expect(preview).toHaveAttribute("data-selected", "0");
});

test("the chosen part survives a new arrangement and removed photos are forgotten", async ({
  page,
}) => {
  await setup(page);
  await dragPreview(page, 0.6);
  await expectRightEdge(page, "#ff0000");
  // changing the frame width keeps the crop
  await page.locator("#gap").fill("0.25");
  await page.locator("#gap").fill("0");
  await expectRightEdge(page, "#ff0000");
  // removing the photo and adding it again starts centred
  await page.getByRole("button", { name: "Foto 1 entfernen" }).click();
  await addPhotos(page, [{ w: 400, h: 200, color: "#ff0000", right: "#0000ff" }]);
  await expectRightEdge(page, "#0000ff");
});

test("touch: dragging with a finger moves the photo, not the page", async ({
  page,
  browserName,
  isMobile,
}) => {
  test.skip(
    !isMobile || browserName !== "chromium",
    "real touch events need the Chromium DevTools protocol",
  );
  await setup(page);
  const box = (await page.locator("#preview").boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", px: number, py: number) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [{ x: px, y: py }],
    });
  // a first tap selects the photo (the panel may scroll into view once)
  await touch("touchStart", x, y);
  await touch("touchEnd", 0, 0);
  await expect(page.locator("#preview")).toHaveAttribute("data-selected", "0");
  await expect(page.locator("#photo-panel")).toBeInViewport({ ratio: 0.5 });
  const scrollBefore = await scrollSettled(page);
  const after = (await page.locator("#preview").boundingBox())!;
  const ax = after.x + after.width / 2;
  const ay = after.y + after.height / 2;
  await page.waitForTimeout(400); // not a double tap
  await touch("touchStart", ax, ay);
  for (let i = 1; i <= 8; i++)
    await touch("touchMove", ax + (after.width * 0.6 * i) / 8, ay - (60 * i) / 8);
  await touch("touchEnd", 0, 0);
  await expectRightEdge(page, "#ff0000");
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);
});

test("touch pointer drags move the photo in every browser (incl. iPhone/WebKit)", async ({
  page,
}) => {
  // WebKit cannot receive real touch drags from Playwright, but the app works on pointer
  // events, which is exactly what touch input produces. This also checks that the canvas
  // disables the browser's own touch gestures (scrolling, zooming) on it.
  await setup(page);
  await expect(page.locator("#preview")).toHaveCSS("touch-action", "none");
  const box = (await page.locator("#preview").boundingBox())!;
  await page.evaluate(
    ({ x, y, dx }) => {
      const canvas = document.querySelector("#preview")!;
      const fire = (type: string, cx: number) =>
        canvas.dispatchEvent(
          new PointerEvent(type, {
            pointerId: 42,
            pointerType: "touch",
            isPrimary: true,
            button: type === "pointermove" ? -1 : 0,
            clientX: cx,
            clientY: y,
            bubbles: true,
            cancelable: true,
          }),
        );
      fire("pointerdown", x);
      for (let i = 1; i <= 8; i++) fire("pointermove", x + (dx * i) / 8);
      fire("pointerup", x + dx);
    },
    { x: box.x + box.width / 2, y: box.y + box.height / 2, dx: box.width * 0.6 },
  );
  await expectRightEdge(page, "#ff0000");

  // double tap resets
  await page.evaluate(
    ({ x, y }) => {
      const canvas = document.querySelector("#preview")!;
      for (const type of ["pointerdown", "pointerup", "pointerdown", "pointerup"])
        canvas.dispatchEvent(
          new PointerEvent(type, {
            pointerId: 43,
            pointerType: "touch",
            isPrimary: true,
            button: 0,
            clientX: x,
            clientY: y,
            bubbles: true,
          }),
        );
    },
    { x: box.x + box.width / 2, y: box.y + box.height / 2 },
  );
  await expectRightEdge(page, "#0000ff");
});
