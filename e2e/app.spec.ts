import {
  addPhotos,
  expect,
  frameColor,
  PHOTOS,
  pixel,
  previewSize,
  test,
  thumbTitles,
} from "./helpers";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("shows the empty state and switches language persistently", async ({ page }) => {
  await expect(page.locator("#stage-empty")).toHaveText("Hier erscheint deine Collage.");
  await expect(page.locator("#download")).toBeDisabled();
  await page.locator("#lang-toggle").click();
  await expect(page.locator("#stage-empty")).toHaveText("Your collage will appear here.");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await page.reload();
  await expect(page.locator("#download")).toHaveText("Download");
});

test("builds a collage from chosen photos", async ({ page }) => {
  await addPhotos(page, PHOTOS);
  await expect(page.locator("#image-count")).toHaveText("5 Fotos");
  await expect(page.locator("#preview")).toBeVisible();
  await expect(page.locator("#download")).toBeEnabled();
  expect(await pixel(page, 1, 1)).toEqual([255, 255, 255]);

  const colours = await page.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>("#preview")!;
    const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
    const seen = new Set<string>();
    for (let i = 0; i < d.length; i += 4 * 7) seen.add(`${d[i]},${d[i + 1]},${d[i + 2]}`);
    return [...seen];
  });
  for (const { color } of PHOTOS) {
    const rgb = [1, 3, 5].map((o) => parseInt(color.slice(o, o + 2), 16)).join(",");
    expect(colours).toContain(rgb);
  }
});

test("changes format, corners and frame colour", async ({ page }) => {
  await addPhotos(page, PHOTOS);

  await page.getByRole("radio", { name: "Hochformat" }).check();
  await expect
    .poll(async () => {
      const { width, height } = await previewSize(page);
      return Math.round((width / height) * 100) / 100;
    })
    .toBe(0.8);

  await page.getByRole("radio", { name: "Schwarz" }).check();
  await expect(page.locator("#preview")).toHaveAttribute("data-frame-color", "#111111");
  await expect.poll(() => pixel(page, 1, 1)).toEqual([17, 17, 17]);

  // just inside the first cell's top-left corner: frame colour when rounded, photo when sharp
  const { width, height } = await previewSize(page);
  const p = Math.round(0.02 * Math.min(width, height)) + 1;
  expect(await pixel(page, p, p)).toEqual([17, 17, 17]);
  await page.getByRole("radio", { name: "Spitz" }).check();
  await expect.poll(() => pixel(page, p, p)).not.toEqual([17, 17, 17]);

  await page.getByRole("radio", { name: "Dunkel abgestimmt" }).check();
  await expect.poll(() => frameColor(page)).not.toBe("#111111");
  const frame = await frameColor(page);
  expect(frame).toMatch(/^#[0-9a-f]{6}$/);
  expect(frame).not.toBe("#111111");
  await expect(page.locator("#palette-swatches .swatch")).not.toHaveCount(0);
});

test("frame colour swatches can be operated with the keyboard", async ({ page }) => {
  await addPhotos(page, PHOTOS);
  await page.getByRole("radio", { name: "Weiß" }).focus();
  await expect(page.locator("#preview")).toHaveAttribute("data-frame-color", "#ffffff");
  const seen = new Set<string | null>(["#ffffff"]);
  for (let i = 0; i < 4; i++) {
    const before = await frameColor(page);
    await page.keyboard.press("ArrowRight");
    // focus must stay on a frame radio (it used to fall back to <body>)
    await expect
      .poll(() => page.evaluate(() => (document.activeElement as HTMLInputElement | null)?.name))
      .toBe("frame");
    // the preview updates on the next animation frame
    await expect.poll(() => frameColor(page)).not.toBe(before);
    seen.add(await frameColor(page));
  }
  expect(seen.size).toBe(5);
});

test("a palette colour stays selected when photos are removed", async ({ page }) => {
  await addPhotos(page, [
    { w: 300, h: 300, color: "#ff0000" },
    { w: 300, h: 300, color: "#00aa00" },
    { w: 300, h: 300, color: "#0000ff" },
    { w: 300, h: 300, color: "#ffff00" },
  ]);
  const last = page.locator("#palette-swatches input").last();
  await last.check();
  const value = await last.getAttribute("value"); // "palette:#rrggbb"
  const chosen = value!.slice("palette:".length);
  await expect(page.locator("#preview")).toHaveAttribute("data-frame-color", chosen);
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Foto 1 entfernen" }).click();
  await expect(page.locator("#thumbs li")).toHaveCount(1);
  await expect(page.locator("#preview")).toHaveAttribute("data-frame-color", chosen);
  // some frame option is still shown as selected
  expect(await page.locator('input[name="frame"]:checked').count()).toBe(1);
});

test("custom colour: label opens the picker, hex field sets the colour", async ({ page }) => {
  await addPhotos(page, PHOTOS);
  // Clicking the label activates the colour well (which opens the system picker).
  const clicked = page.evaluate(
    () =>
      new Promise<boolean>((resolve) => {
        const well = document.querySelector("#custom-color")!;
        well.addEventListener("click", (e) => {
          e.preventDefault(); // keep the native dialog closed in the test
          resolve(true);
        });
      }),
  );
  await page.locator("#custom-label").click();
  expect(await clicked).toBe(true);
  await expect(page.locator("#custom-radio")).toBeChecked();

  await page.locator("#custom-hex").fill("#12ab34");
  await expect(page.locator("#preview")).toHaveAttribute("data-frame-color", "#12ab34");
  await expect(page.locator("#custom-color")).toHaveValue("#12ab34");
  await page.locator("#custom-hex").fill("#12ab3");
  await expect(page.locator("#custom-hex")).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#preview")).toHaveAttribute("data-frame-color", "#12ab34");
});

test("form controls always reflect the state, even after a reload", async ({ page }) => {
  // Firefox restores form values on reload; the app must not show stale choices.
  await page.getByRole("radio", { name: "Hochformat" }).check();
  await page.locator("#export-size").selectOption("4096");
  await page.locator("#export-type").selectOption("png");
  await page.reload();
  await expect(page.getByRole("radio", { name: "Quadratisch" })).toBeChecked();
  await expect(page.getByRole("radio", { name: "Hochformat" })).not.toBeChecked();
  await expect(page.locator("#export-size")).toHaveValue("2048");
  await expect(page.locator("#export-type")).toHaveValue("jpeg");
});

test("reorders with arrows, removes and keeps keyboard focus, shuffles", async ({ page }) => {
  await addPhotos(page, PHOTOS);
  await expect.poll(() => thumbTitles(page)).toEqual(PHOTOS.map((_, i) => `photo-${i + 1}.png`));

  await page.getByRole("button", { name: "Foto 1 nach hinten" }).click();
  await expect
    .poll(() => thumbTitles(page))
    .toEqual(["photo-2.png", "photo-1.png", "photo-3.png", "photo-4.png", "photo-5.png"]);

  await page.getByRole("button", { name: "Foto 3 entfernen" }).click();
  await expect(page.locator("#thumbs li")).toHaveCount(4);
  await expect(page.getByRole("button", { name: "Foto 3 entfernen" })).toBeFocused();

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

test("reorders photos by drag and drop", async ({ page, isMobile }) => {
  test.skip(isMobile, "HTML5 drag and drop is a desktop feature; phones use the arrows");
  await addPhotos(page, PHOTOS);
  await page.evaluate(() => {
    const items = document.querySelectorAll("#thumbs li");
    const dt = new DataTransfer();
    const fire = (el: Element, type: string) =>
      el.dispatchEvent(new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true }));
    fire(items[0]!, "dragstart");
    fire(items[3]!, "dragover");
    fire(items[3]!, "drop");
    fire(items[0]!, "dragend");
  });
  await expect
    .poll(() => thumbTitles(page))
    .toEqual(["photo-2.png", "photo-3.png", "photo-4.png", "photo-1.png", "photo-5.png"]);
});

test("changing the frame width keeps the arrangement", async ({ page }) => {
  await addPhotos(page, PHOTOS);
  const layout = await page.locator("#preview").getAttribute("data-layout");
  expect(layout).toMatch(/^[RC]\(/);
  for (const value of ["0", "4", "6"]) {
    await page.locator("#gap").fill(value);
    await expect(page.locator("#gap-output")).toHaveText(`${value} %`);
    await expect(page.locator("#preview")).toHaveAttribute("data-layout", layout!);
  }
});
