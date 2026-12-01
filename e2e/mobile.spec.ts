import { addPhotos, expect, PHOTOS, test } from "./helpers";

test.describe("phone layout", () => {
  test.skip(({ isMobile }) => !isMobile, "phone only");

  test("shows the photo picker first and keeps the preview visible while scrolling", async ({
    page,
  }) => {
    await page.goto("/");
    // first thing on screen is the way to add photos
    await expect(page.locator("#dropzone")).toBeInViewport();
    await addPhotos(page, PHOTOS);

    await page.getByRole("radio", { name: "Schwarz" }).scrollIntoViewIfNeeded();
    await page.getByRole("radio", { name: "Schwarz" }).check();
    await expect(page.locator("#preview")).toBeInViewport();
    await expect(page.locator("#preview")).toHaveAttribute("data-frame-color", "#111111");
  });

  test("has no horizontal scrolling and large enough touch targets", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto("/");
    await addPhotos(page, PHOTOS);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);

    const small = await page.evaluate(() =>
      [
        ...document.querySelectorAll<HTMLElement>(
          "button, select, .swatch, input[type=color], .segmented span",
        ),
      ]
        .filter((el) => el.offsetParent !== null)
        .map((el) => {
          const r = el.getBoundingClientRect();
          return {
            el: el.id || el.className || el.tagName,
            w: Math.round(r.width),
            h: Math.round(r.height),
          };
        })
        .filter((r) => r.w < 32 || r.h < 32),
    );
    expect(small).toEqual([]);
  });
});
