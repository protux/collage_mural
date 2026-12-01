import {
  addPhotos,
  choosePhotos,
  dropPhotos,
  expect,
  near,
  pixel,
  previewSize,
  test,
  type Photo,
} from "./helpers";

const tiny = (n: number): Photo[] =>
  Array.from({ length: n }, (_, i) => ({
    w: 24,
    h: 16 + (i % 3) * 8,
    color: `hsl(${(i * 37) % 360} 60% 50%)`,
  }));

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("accepts at most 40 photos, also with several quick imports", async ({ page }) => {
  // Two imports at the same time must not exceed the limit together. The first one is
  // slower (larger photos), so the second one, which hits the limit, finishes first.
  const large = (n: number): Photo[] =>
    Array.from({ length: n }, (_, i) => ({ w: 1600, h: 1200, color: `hsl(${i * 11} 50% 50%)` }));
  await Promise.all([choosePhotos(page, large(30)), choosePhotos(page, tiny(30))]);
  await expect(page.locator("#thumbs li")).toHaveCount(40, { timeout: 20_000 });
  // final state, after every import finished: the limit hint must still be there
  await expect(page.locator("#import-status")).not.toContainText("werden geladen");
  await expect(page.locator("#import-status")).toHaveText(
    "Maximal 40 Fotos. Weitere wurden ignoriert.",
  );

  // the frame width is limited for many photos, and the UI says so
  await page.locator("#gap").fill("6");
  await expect(page.locator("#gap-output")).toContainText("begrenzt bei 40 Fotos");
});

test("reports unreadable files, keeps the good ones and translates the message", async ({
  page,
}) => {
  await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 50;
    canvas.getContext("2d")!.fillRect(0, 0, 50, 50);
    const good = await new Promise<Blob>((r) => canvas.toBlob((b) => r(b!), "image/png"));
    const dt = new DataTransfer();
    dt.items.add(new File(["not an image"], "broken.png", { type: "image/png" }));
    dt.items.add(new File([good], "good.png", { type: "image/png" }));
    dt.items.add(new File(["text"], "notes.txt", { type: "text/plain" })); // silently ignored
    const input = document.querySelector<HTMLInputElement>("#file-input")!;
    input.files = dt.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await expect(page.locator("#import-status")).toHaveText(
    "Einige Dateien konnten nicht gelesen werden: broken.png",
  );
  await expect(page.locator("#import-status")).toHaveClass(/error/);
  await expect(page.locator("#thumbs li")).toHaveCount(1);
  await page.locator("#lang-toggle").click();
  await expect(page.locator("#import-status")).toHaveText(
    "Some files could not be read: broken.png",
  );
});

test("works when localStorage is blocked", async ({ page, allowErrors }) => {
  allowErrors(); // the blocked storage logs a security error in some browsers
  await page.addInitScript(() => {
    const fail = () => {
      throw new DOMException("blocked", "SecurityError");
    };
    Storage.prototype.getItem = fail;
    Storage.prototype.setItem = fail;
  });
  await page.goto("/");
  await expect(page.locator("#stage-empty")).toBeVisible();
  await page.locator("#lang-toggle").click();
  await expect(page.locator("#stage-empty")).toHaveText("Your collage will appear here.");
});

test("accepts photos dropped anywhere on the page", async ({ page, isMobile }) => {
  test.skip(isMobile, "phones have no drag and drop of files");
  await dropPhotos(page, tiny(3));
  await expect(page.locator("#thumbs li")).toHaveCount(3);
  await expect(page.locator("#drop-overlay")).not.toHaveClass(/is-visible/);
});

test("a dropped link cannot navigate away", async ({ page }) => {
  const prevented = await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.setData("text/uri-list", "https://example.com/");
    const over = new DragEvent("dragover", { dataTransfer: dt, bubbles: true, cancelable: true });
    const drop = new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true });
    document.body.dispatchEvent(over);
    document.body.dispatchEvent(drop);
    return over.defaultPrevented && drop.defaultPrevented;
  });
  expect(prevented).toBe(true);
});

test("warns before leaving the page only when photos would be lost", async ({ page }) => {
  const leaveIsBlocked = () =>
    page.evaluate(() => {
      const e = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(e);
      return e.defaultPrevented;
    });
  expect(await leaveIsBlocked()).toBe(false);
  await addPhotos(page, tiny(2));
  expect(await leaveIsBlocked()).toBe(true);
});

test("applies the EXIF orientation of photos", async ({ page }) => {
  // 200x100 JPEG, left red / right blue, tagged "rotate 90° clockwise":
  // shown correctly it is 100x200 with red on top and blue at the bottom.
  await addPhotos(page, [{ w: 200, h: 100, color: "#ff0000", right: "#0000ff", orientation: 6 }]);
  await page.getByRole("radio", { name: "Spitz" }).check();
  await page.locator("#gap").fill("0");
  const { width, height } = await previewSize(page);
  await expect.poll(async () => near(await pixel(page, width / 2, 5), "#ff0000")).toBe(true);
  expect(near(await pixel(page, width / 2, height - 5), "#0000ff")).toBe(true);
});

test("handles photos larger than the preview limit", async ({ page }) => {
  await addPhotos(page, [
    { w: 5000, h: 1250, color: "#336699" },
    { w: 1200, h: 4800, color: "#996633" },
  ]);
  await expect(page.locator("#preview")).toBeVisible();
  await expect(page.locator("#import-status")).toHaveText("");
});

test("imports photos in browsers that do not know imageOrientation", async ({ page }) => {
  // Simulate an older browser: unknown dictionary values throw a TypeError.
  await page.addInitScript(() => {
    const original = window.createImageBitmap.bind(window);
    window.createImageBitmap = ((source: ImageBitmapSource, ...rest: unknown[]) => {
      const options = rest.find((r) => typeof r === "object" && r !== null) as
        ImageBitmapOptions | undefined;
      if (options?.imageOrientation === "from-image")
        return Promise.reject(new TypeError("unknown imageOrientation"));
      return (original as (...a: unknown[]) => Promise<ImageBitmap>)(source, ...rest);
    }) as typeof window.createImageBitmap;
  });
  await page.goto("/");
  await addPhotos(page, tiny(3));
  await expect(page.locator("#import-status")).toHaveText("");
  await expect(page.locator("#preview")).toBeVisible();
});
