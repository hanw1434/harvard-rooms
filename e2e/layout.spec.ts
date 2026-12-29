import { expect, test, type Locator, type Page } from "@playwright/test";

// Keep browser tests off OpenStreetMap's tile servers; the map works without its tiles.
test.beforeEach(({ page }) => page.route("https://tile.openstreetmap.org/**", (route) => route.abort()));

const sizes = [
  { name: "phone", width: 375, height: 812, perRow: 1, mapBesideList: false, panelFullScreen: true },
  { name: "tablet", width: 768, height: 1024, perRow: 2, mapBesideList: true, panelFullScreen: false },
  { name: "landscape tablet", width: 1024, height: 768, perRow: 3, mapBesideList: true, panelFullScreen: false },
  { name: "desktop", width: 1440, height: 900, perRow: 4, mapBesideList: true, panelFullScreen: false },
];

const box = async (locator: Locator) => (await locator.boundingBox())!;

/** Fails if the page scrolls sideways, then saves a screenshot of the screen to the test's output folder for review. */
async function fitsWidthScreenshot(page: Page, file: string) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, `${file} scrolls sideways`).toBe(0);
  await page.screenshot({ path: test.info().outputPath(`${file.replaceAll(" ", "-")}.png`) });
}

for (const { name, width, height, perRow, mapBesideList, panelFullScreen } of sizes) {
  test.describe(`on a ${name} (${width}×${height})`, () => {
    test.use({ viewport: { width, height } });

    test(`home has the map ${mapBesideList ? "right of" : "above"} the list`, async ({ page }) => {
      await page.goto("/");
      const mapRegion = page.getByRole("region", { name: "Map of libraries" });
      if (!mapBesideList) {
        await expect(page.getByRole("list", { name: "Libraries" }).getByRole("link").first()).toBeInViewport();
        await expect(mapRegion).toBeHidden();
        await page.getByRole("button", { name: "Map", exact: true }).click();
      }
      await expect(mapRegion.getByTitle(/Library$/)).toHaveCount(9);

      const map = await box(mapRegion);
      const list = await box(page.getByRole("list", { name: "Libraries" }));
      if (mapBesideList) expect(list.x + list.width).toBeLessThanOrEqual(map.x);
      else {
        expect(map.height).toBeCloseTo(height * 0.4, -1); // the top ~40% of the screen
        expect(list.y).toBeGreaterThanOrEqual(map.y + map.height);
      }
      await fitsWidthScreenshot(page, `home ${name}`);
    });

    test(`a library page has ${perRow} ${perRow === 1 ? "block" : "blocks"} per row`, async ({ page }) => {
      await page.goto("/library/lamont");
      const blocks = page.getByRole("list", { name: "Rooms" }).getByRole("listitem");
      await expect(blocks).toHaveCount(5); // the rooms stream in after the page shell

      const tops = await blocks.evaluateAll((items) => items.map((item) => item.getBoundingClientRect().top));
      expect(tops.filter((top) => top === tops[0])).toHaveLength(perRow);
      await fitsWidthScreenshot(page, `library ${name}`);
    });

    test(`the room panel is ${panelFullScreen ? "full-screen" : "a full-height side panel on the right"}`, async ({
      page,
    }) => {
      await page.goto("/library/lamont?room=lamont-2");
      const panel = page.getByRole("dialog");
      await expect(panel).toBeVisible();

      const { x, y, width: panelWidth, height: panelHeight } = await box(panel);
      expect({ y, right: x + panelWidth, height: panelHeight }).toEqual({ y: 0, right: width, height });
      if (panelFullScreen) expect(panelWidth).toBe(width);
      else expect(panelWidth).toBeCloseTo(420, -1);
      await fitsWidthScreenshot(page, `panel ${name}`);
    });
  });
}
