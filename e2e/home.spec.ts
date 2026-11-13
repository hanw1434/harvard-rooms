import { expect, test, type Locator, type Page } from "@playwright/test";

// Keep browser tests off OpenStreetMap's tile servers; the map works without its tiles.
test.beforeEach(({ page }) => page.route("https://tile.openstreetmap.org/**", (route) => route.abort()));

const libraryList = (page: Page) => page.getByRole("list", { name: "Libraries" });
const map = (page: Page) => page.getByRole("region", { name: "Map of libraries" });
/** A pin's drawn width, which grows when it is highlighted. */
const pinWidth = async (pin: Locator) => (await pin.locator("span").boundingBox())!.width;

test("home lists the libraries next to a map of them", async ({ page }) => {
  await page.goto("/");

  const rows = libraryList(page).getByRole("link");
  await expect(rows).toHaveCount(8);
  await expect(rows.filter({ hasText: "Cabot Science Library" })).toHaveText(/rooms? free now · |Closed/);
  await expect(rows.filter({ hasText: "Closed" }).first()).toBeVisible(); // the fake data always has one closed

  await expect(map(page).getByTitle(/Library$/)).toHaveCount(8); // a pin per library, named on hover
  await expect(map(page)).toContainText("© OpenStreetMap contributors");
});

test("clicking a library in the list opens its page, where a room can be opened to book it", async ({ page }) => {
  await page.goto("/");

  await libraryList(page).getByRole("link", { name: /Lamont Library/ }).click();

  await expect(page).toHaveURL("/library/lamont");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Lamont Library");

  await page.getByRole("list", { name: "Rooms" }).getByRole("listitem").first().click();
  await expect(page.getByRole("dialog").getByRole("link", { name: /^Book a room/ })).toHaveAttribute(
    "href",
    "https://libcal.library.harvard.edu/reserve",
  );
});

test("focusing a library highlights its pin, and Enter opens it", async ({ page }) => {
  await page.goto("/");
  const pin = map(page).getByTitle("Tozzer Library");
  const normalWidth = await pinWidth(pin);

  await libraryList(page).getByRole("link", { name: /Tozzer Library/ }).focus();
  await expect.poll(() => pinWidth(pin)).toBeGreaterThan(normalWidth);

  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/library/tozzer");
});

test("hovering a library highlights its pin, and clicking a pin opens its library", async ({ page }) => {
  await page.goto("/");
  const pin = map(page).getByTitle("Houghton Library");
  const normalWidth = await pinWidth(pin);

  await libraryList(page).getByRole("link", { name: /Houghton Library/ }).hover();
  await expect.poll(() => pinWidth(pin)).toBeGreaterThan(normalWidth);

  await pin.click();
  await expect(page).toHaveURL("/library/houghton");
});

test("on a phone the map takes the top of the screen and the list follows", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");

  const mapBox = (await map(page).boundingBox())!;
  const listBox = (await libraryList(page).boundingBox())!;
  expect(mapBox.height).toBeCloseTo(812 * 0.4, -1);
  expect(listBox.y).toBeGreaterThan(mapBox.y + mapBox.height);
});
