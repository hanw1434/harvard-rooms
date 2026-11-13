import { expect, test } from "@playwright/test";

// Keep browser tests off OpenStreetMap's tile servers; the map works without its tiles.
test.beforeEach(({ page }) => page.route("https://tile.openstreetmap.org/**", (route) => route.abort()));

const libraryList = (page: import("@playwright/test").Page) => page.getByRole("list", { name: "Libraries" });

test("home lists the libraries next to a map of them", async ({ page }) => {
  await page.goto("/");

  const rows = libraryList(page).getByRole("link");
  await expect(rows).toHaveCount(8);
  await expect(rows.filter({ hasText: "Cabot Science Library" })).toHaveText(/rooms? free now · |Closed/);
  await expect(rows.filter({ hasText: "Closed" }).first()).toBeVisible(); // the fake data always has one closed

  const map = page.getByRole("region", { name: "Map of libraries" });
  await expect(map.locator(".map-pin")).toHaveCount(8);
  await expect(map).toContainText("© OpenStreetMap contributors");
});

test("clicking a library in the list opens its page", async ({ page }) => {
  await page.goto("/");

  await libraryList(page).getByRole("link", { name: /Lamont Library/ }).click();

  await expect(page).toHaveURL("/library/lamont");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Lamont Library");
});

test("focusing a library highlights its pin, and Enter opens it", async ({ page }) => {
  await page.goto("/");
  const pin = page.getByTitle("Tozzer Library");
  await expect(pin).not.toHaveClass(/is-active/);

  await libraryList(page).getByRole("link", { name: /Tozzer Library/ }).focus();
  await expect(pin).toHaveClass(/is-active/);

  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/library/tozzer");
});

test("hovering a library highlights its pin, and clicking a pin opens its library", async ({ page }) => {
  await page.goto("/");
  const pin = page.getByTitle("Houghton Library");

  await libraryList(page).getByRole("link", { name: /Houghton Library/ }).hover();
  await expect(pin).toHaveClass(/is-active/);

  await pin.click();
  await expect(page).toHaveURL("/library/houghton");
});

test("on a phone the map takes the top of the screen and the list follows", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");

  const map = (await page.getByRole("region", { name: "Map of libraries" }).boundingBox())!;
  const list = (await libraryList(page).boundingBox())!;
  expect(map.height).toBeCloseTo(812 * 0.4, -1);
  expect(list.y).toBeGreaterThan(map.y + map.height);
});

test("an unknown library is not found", async ({ page }) => {
  await page.goto("/library/nowhere");

  await expect(page.getByText("This page could not be found.")).toBeVisible();
});
