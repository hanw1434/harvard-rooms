import { expect, test, type Locator, type Page } from "@playwright/test";

// Keep browser tests off OpenStreetMap's tile servers; the map works without its tiles.
test.beforeEach(({ page }) => page.route("https://tile.openstreetmap.org/**", (route) => route.abort()));

const libraryList = (page: Page) => page.getByRole("list", { name: "Libraries" });
const map = (page: Page) => page.getByRole("region", { name: "Map of libraries" });
/** A pin's drawn width, which grows when it is highlighted. */
const pinWidth = async (pin: Locator) => (await pin.locator("span").boundingBox())!.width;
/** How many pins lie wholly inside the map's box. */
const pinsInsideMap = (page: Page) =>
  page.locator(".map-pin").evaluateAll((pins) => {
    const box = document.querySelector(".leaflet-container")!.getBoundingClientRect();
    return pins.filter((pin) => {
      const r = pin.getBoundingClientRect();
      return r.left >= box.left && r.right <= box.right && r.top >= box.top && r.bottom <= box.bottom;
    }).length;
  });
/** The horizontal distance between the outermost pins, which doubles with each zoom level. */
const pinSpread = (page: Page) =>
  page.locator(".map-pin").evaluateAll((pins) => {
    const xs = pins.map((pin) => pin.getBoundingClientRect().left);
    return Math.max(...xs) - Math.min(...xs);
  });

test("home lists the libraries next to a map of them", async ({ page }) => {
  await page.goto("/");

  const rows = libraryList(page).getByRole("link");
  await expect(rows).toHaveCount(8);
  await expect(rows.filter({ hasText: "Cabot Science Library" })).toHaveText(/rooms? free now · |Closed/);
  await expect(rows.filter({ hasText: "Closed" }).first()).toBeVisible(); // the fake data always has one closed

  await expect(map(page).getByTitle(/Library$/)).toHaveCount(8); // a pin per library, named on hover
  await expect(map(page)).toContainText("© OpenStreetMap contributors");
});

test("the whole flow: open a library from the list, sort its rooms, open one, and book it on LibCal", async ({ page }) => {
  await page.goto("/");

  await libraryList(page).getByRole("link", { name: /Lamont Library/ }).click();

  await expect(page).toHaveURL("/library/lamont");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Lamont Library");

  const rooms = page.getByRole("list", { name: "Rooms" }).getByRole("listitem");
  await page.getByRole("form", { name: "Sort and filter rooms" }).getByLabel("Sort by").selectOption("A–Z");
  await expect(page).toHaveURL("/library/lamont?sort=name");
  await expect(rooms.getByRole("heading", { level: 2 })).toHaveText(["B-30", "B-31", "B-32", "Room 330", "Room 340"]);

  await rooms.first().click();
  await expect(page.getByRole("dialog", { name: "B-30" }).getByRole("link", { name: /^Book a room/ })).toHaveAttribute(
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

test("a map that loads with no size (a background tab) fits every pin once it gets one", async ({ page }) => {
  await page.addInitScript(() => {
    const hideMap = new CSSStyleSheet();
    hideMap.replaceSync('section[aria-label="Map of libraries"] { display: none }');
    document.adoptedStyleSheets = [hideMap];
  });
  await page.goto("/");
  await expect(page.locator(".map-pin")).toHaveCount(8); // the map is built while hidden

  await page.evaluate(() => (document.adoptedStyleSheets = []));

  await expect.poll(() => pinsInsideMap(page)).toBe(8);
});

test("once the user zooms, resizing the window keeps their zoom", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".map-pin")).toHaveCount(8);
  await expect.poll(() => pinsInsideMap(page)).toBe(8);
  const fittedSpread = await pinSpread(page);

  await map(page).getByRole("button", { name: "Zoom in" }).click();
  await expect.poll(async () => (await pinSpread(page)) / fittedSpread).toBeCloseTo(2, 1);

  await page.setViewportSize({ width: 1000, height: 720 });
  // Two frames: the map has seen its new size by the second one.
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  expect((await pinSpread(page)) / fittedSpread).toBeCloseTo(2, 1);
});

test("changing a filter keeps the user's zoom, and pins open libraries with the new filter", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".map-pin")).toHaveCount(8);
  await expect.poll(() => pinsInsideMap(page)).toBe(8);
  const fittedSpread = await pinSpread(page);

  await map(page).getByRole("button", { name: "Zoom in" }).click();
  await expect.poll(async () => (await pinSpread(page)) / fittedSpread).toBeCloseTo(2, 1);

  await page.getByRole("form", { name: "Filters" }).getByLabel("Group size").selectOption("8");
  // The rows link with the new filter once the page has its new libraries; two frames later the map has them too.
  await expect(libraryList(page).getByRole("link", { name: /Tozzer Library/ })).toHaveAttribute(
    "href",
    "/library/tozzer?size=8",
  );
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  expect((await pinSpread(page)) / fittedSpread).toBeCloseTo(2, 1);

  await map(page).getByRole("button", { name: "Zoom out" }).click(); // back to a view with every pin
  await expect.poll(() => pinsInsideMap(page)).toBe(8);
  await map(page).getByTitle("Tozzer Library").click();
  await expect(page).toHaveURL("/library/tozzer?size=8");
});

test("the page refreshing itself keeps the user's zoom", async ({ page }) => {
  await page.clock.install();
  await page.goto("/");
  await expect(page.locator(".map-pin")).toHaveCount(8);
  await expect.poll(() => pinsInsideMap(page)).toBe(8);
  const fittedSpread = await pinSpread(page);
  await map(page).getByRole("button", { name: "Zoom in" }).click();
  await expect.poll(async () => (await pinSpread(page)) / fittedSpread).toBeCloseTo(2, 1);
  const updated = page.getByText(/^Updated /);
  const fetched = await updated.getAttribute("datetime");

  await page.clock.fastForward(60_000); // a minute on: the page refreshes itself
  await expect(updated).not.toHaveAttribute("datetime", fetched!);

  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  expect((await pinSpread(page)) / fittedSpread).toBeCloseTo(2, 1);
});
