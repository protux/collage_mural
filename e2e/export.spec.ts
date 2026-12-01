import { readFileSync } from "node:fs";
import { addPhotos, expect, imageSize, PHOTOS, test } from "./helpers";

test("exports PNG and JPEG in the chosen size", async ({ page }) => {
  await page.goto("/");
  await addPhotos(page, PHOTOS);
  await page.getByRole("radio", { name: "Querformat" }).check();
  await page.locator("#export-size").selectOption("1080");
  await page.locator("#export-type").selectOption("png");

  const [png] = await Promise.all([
    page.waitForEvent("download"),
    page.locator("#download").click(),
  ]);
  expect(png.suggestedFilename()).toMatch(/^collage-\d{4}-\d{2}-\d{2}-\d{4}\.png$/);
  expect(imageSize(readFileSync(await png.path()))).toEqual({ width: 1080, height: 720 });

  await page.getByRole("radio", { name: "Hochformat" }).check();
  await page.locator("#export-type").selectOption("jpeg");
  const [jpg] = await Promise.all([
    page.waitForEvent("download"),
    page.locator("#download").click(),
  ]);
  expect(jpg.suggestedFilename()).toMatch(/\.jpg$/);
  expect(imageSize(readFileSync(await jpg.path()))).toEqual({ width: 864, height: 1080 });
  await expect(page.locator("#export-status")).toHaveText("");
});

test("shows an error when the export cannot be encoded", async ({ page, allowErrors }) => {
  allowErrors();
  await page.goto("/");
  await addPhotos(page, PHOTOS);
  await page.evaluate(() => {
    HTMLCanvasElement.prototype.toBlob = function (cb: BlobCallback) {
      cb(null); // what browsers do when a canvas is too large
    };
  });
  await page.locator("#download").click();
  await expect(page.locator("#export-status")).toHaveText(
    "Export fehlgeschlagen. Versuche eine kleinere Größe.",
  );
  await expect(page.locator("#download")).toBeEnabled();
});

test.describe("sharing via the system share sheet", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      const calls: { name: string; type: string; size: number }[] = [];
      let failNext: string | null = null;
      Object.assign(window, {
        __shareCalls: calls,
        __failNextShare: (name: string) => (failNext = name),
      });
      Object.defineProperty(navigator, "canShare", { value: () => true, configurable: true });
      Object.defineProperty(navigator, "share", {
        configurable: true,
        value: async (data: { files: File[] }) => {
          if (failNext) {
            const name = failNext;
            failNext = null;
            throw new DOMException("mock", name);
          }
          for (const f of data.files) calls.push({ name: f.name, type: f.type, size: f.size });
        },
      });
    });
    await page.goto("/");
    await addPhotos(page, PHOTOS);
  });

  const calls = (page: import("@playwright/test").Page) =>
    page.evaluate(() => (window as unknown as { __shareCalls: unknown[] }).__shareCalls);

  test("shares the collage as a file", async ({ page }) => {
    await expect(page.getByRole("button", { name: "Teilen" })).toBeVisible();
    await page.getByRole("button", { name: "Teilen" }).click();
    await expect.poll(() => calls(page)).toHaveLength(1);
    const [call] = (await calls(page)) as { name: string; type: string; size: number }[];
    expect(call!.type).toBe("image/jpeg");
    expect(call!.name).toMatch(/\.jpg$/);
    expect(call!.size).toBeGreaterThan(1000);
    await expect(page.locator("#export-status")).toHaveText("");
  });

  test("asks for a second tap when the browser rejects the delayed share", async ({ page }) => {
    await page.evaluate(() =>
      (window as unknown as { __failNextShare: (n: string) => void }).__failNextShare(
        "NotAllowedError",
      ),
    );
    await page.getByRole("button", { name: "Teilen" }).click();
    await expect(page.locator("#export-status")).toHaveText(
      "Die Collage ist bereit. Tippe noch einmal auf „Teilen“.",
    );
    await page.getByRole("button", { name: "Teilen" }).click();
    await expect.poll(() => calls(page)).toHaveLength(1);
    await expect(page.locator("#export-status")).toHaveText("");
  });

  test("treats a closed share sheet as no error", async ({ page }) => {
    await page.evaluate(() =>
      (window as unknown as { __failNextShare: (n: string) => void }).__failNextShare("AbortError"),
    );
    await page.getByRole("button", { name: "Teilen" }).click();
    await expect(page.locator("#download")).toBeEnabled();
    await expect(page.locator("#export-status")).toHaveText("");
  });
});

test("without a share sheet, copies the collage as PNG to the clipboard", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "canShare", { value: undefined, configurable: true });
    const written: string[] = [];
    Object.assign(window, { __clipboard: written });
    if (typeof ClipboardItem === "undefined") return; // browser without image clipboard
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        write: async (items: ClipboardItem[]) => {
          for (const item of items)
            for (const type of item.types) {
              const blob = await item.getType(type);
              written.push(`${type}:${blob.size > 1000}`);
            }
        },
      },
    });
  });
  await page.goto("/");
  await addPhotos(page, PHOTOS);
  const hasClipboard = await page.evaluate(() => typeof ClipboardItem !== "undefined");
  const button = page.locator("#share");
  if (!hasClipboard) {
    await expect(button).toBeHidden();
    return;
  }
  await expect(button).toHaveText("Bild kopieren");
  await button.click();
  await expect(page.locator("#export-status")).toContainText("Collage als PNG kopiert");
  expect(
    await page.evaluate(() => (window as unknown as { __clipboard: string[] }).__clipboard),
  ).toEqual(["image/png:true"]);
});
