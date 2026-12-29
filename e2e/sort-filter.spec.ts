import { expect, test, type Page } from "@playwright/test";

const toolbar = (page: Page) => page.getByRole("form", { name: "Sort and filter rooms" });
const roomBlocks = (page: Page) => page.getByRole("list", { name: "Rooms" }).getByRole("listitem");
const roomNames = (page: Page) => roomBlocks(page).getByRole("heading", { level: 2 });
const count = (page: Page) => page.getByRole("status");
/** The free-now filter, "Free at 8 PM" when it isn't a quarter hour (the next slot is shown then). */
const FREE_NOW = /^Free (now|at .+)$/;

// Lamont's fake rooms: B-30 (6 seats, Floor 1), B-31 (6, Floor 1), B-32 (4, Floor 2) and Room 340 (2, Floor 3) are
// group study rooms, Room 330 (8, Floor 2) is a seminar room.

test("changing the sort reorders the blocks and keeps the page's other parameters", async ({ page }) => {
  await page.goto("/library/lamont?size=2");
  await expect(count(page)).toHaveText("5 rooms");

  await toolbar(page).getByLabel("Sort by").selectOption("Most seats");
  await expect(page).toHaveURL("/library/lamont?size=2&sort=capacity");
  await expect(roomNames(page)).toHaveText(["Room 330", "B-30", "B-31", "B-32", "Room 340"]);

  await toolbar(page).getByLabel("Sort by").selectOption("A–Z");
  await expect(page).toHaveURL("/library/lamont?size=2&sort=name");
  await expect(roomNames(page)).toHaveText(["B-30", "B-31", "B-32", "Room 330", "Room 340"]);
});

test("a type filter shows how many rooms match", async ({ page }) => {
  await page.goto("/library/lamont");

  await toolbar(page).getByLabel("Type").selectOption("Seminar room");

  await expect(page).toHaveURL("/library/lamont?type=Seminar+room");
  await expect(count(page)).toHaveText("1 of 5 rooms");
  await expect(roomNames(page)).toHaveText(["Room 330"]);
});

test("filters that match nothing say so, and Clear filters brings the rooms back, keeping the sort and group size", async ({
  page,
}) => {
  await page.goto("/library/lamont?size=2&sort=name");

  await toolbar(page).getByLabel("Type").selectOption("Seminar room");
  await expect(count(page)).toHaveText("1 of 5 rooms");
  await toolbar(page).getByLabel("Floor").selectOption("Floor 1");

  await expect(count(page)).toHaveText("0 of 5 rooms");
  await expect(page.getByText("No rooms match these filters")).toBeVisible();
  await expect(page.getByRole("list", { name: "Rooms" })).toHaveCount(0);

  await page.getByRole("link", { name: "Clear filters" }).click();
  await expect(page).toHaveURL("/library/lamont?size=2&sort=name");
  await expect(count(page)).toHaveText("5 rooms");
  await expect(roomNames(page)).toHaveText(["B-30", "B-31", "B-32", "Room 330", "Room 340"]);
  await expect(toolbar(page).getByLabel("Type")).toHaveValue("");
  await expect(toolbar(page).getByLabel("Floor")).toHaveValue("");
});

test("free-now and minimum free time filters keep only rooms that pass", async ({ page }) => {
  await page.goto("/library/lamont");
  await expect(count(page)).toHaveText("5 rooms"); // the rooms stream in after the page loads
  const all = await roomBlocks(page).count();

  await toolbar(page).getByLabel(FREE_NOW).check();
  await expect(page).toHaveURL("/library/lamont?free=1");
  for (const block of await roomBlocks(page).all()) await expect(block).toContainText(/Free (now|at )/);

  await toolbar(page).getByLabel("Free for at least").selectOption("2 h");
  await expect(page).toHaveURL("/library/lamont?free=1&minFree=120");
  await expect(count(page)).toHaveText(new RegExp(`^\\d of ${all} rooms$`));

  await toolbar(page).getByLabel(FREE_NOW).uncheck();
  await toolbar(page).getByLabel("Free for at least").selectOption("Any");
  await expect(page).toHaveURL("/library/lamont");
  await expect(count(page)).toHaveText(`${all} rooms`);
});

test("the free-now filter names a chosen time", async ({ page }) => {
  await page.goto("/library/lamont");
  const today = await page.getByRole("form", { name: "Filters" }).getByLabel("Date").getAttribute("min");
  const tomorrow = new Date(`${today}T00:00:00Z`);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const day = tomorrow.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });

  await page.goto(`/library/lamont?date=${tomorrow.toISOString().slice(0, 10)}&from=12:00`);

  await expect(toolbar(page).getByLabel(`Free at ${day} 12 PM`)).toBeVisible();
});

test("a link to a room opens its panel even when the toolbar's filters hide its block", async ({ page }) => {
  await page.goto("/library/lamont?room=lamont-4&type=Group+study"); // Room 330 is a seminar room

  await expect(count(page)).toHaveText("4 of 5 rooms");
  await expect(roomNames(page)).not.toContainText(["Room 330"]);
  await expect(page.getByRole("dialog", { name: "Room 330" })).toBeVisible();
});

test("quick changes in the filter bar and then the toolbar both apply, even while the page is still catching up", async ({
  page,
}) => {
  await page.goto("/library/lamont?other=kept");
  // Slow the page's data down, as a slow source would.
  await page.route("**/library/lamont?*", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await route.continue();
  });

  await page.getByRole("form", { name: "Filters" }).getByLabel("Group size").selectOption("4");
  await toolbar(page).getByLabel("Sort by").selectOption("A–Z");

  await expect.poll(() => new URL(page.url()).search, { timeout: 10_000 }).toMatch(/sort=name/);
  const search = new URL(page.url()).searchParams;
  expect([search.get("other"), search.get("size"), search.get("sort")]).toEqual(["kept", "4", "name"]);
  await expect(roomNames(page)).toHaveText(["B-30", "B-31", "B-32", "Room 330"]); // Room 340 seats 2
});

test("a type or floor select is shown only when there is a choice", async ({ page }) => {
  await page.goto("/library/lamont?size=8"); // only Room 330 seats 8

  await expect(roomBlocks(page)).toHaveCount(1);
  await expect(toolbar(page).getByLabel("Sort by")).toBeVisible();
  await expect(toolbar(page).getByLabel("Type")).toHaveCount(0);
  await expect(toolbar(page).getByLabel("Floor")).toHaveCount(0);
});

test("invalid sort and filters are ignored", async ({ page }) => {
  const errors: Error[] = [];
  page.on("pageerror", (error) => errors.push(error));

  await page.goto("/library/lamont?sort=price&free=yes&minFree=45&type=Pool&floor=Roof");

  await expect(count(page)).toHaveText("5 rooms");
  await expect(toolbar(page).getByLabel("Sort by")).toHaveValue("soonest");
  await expect(toolbar(page).getByLabel(FREE_NOW)).not.toBeChecked();
  await expect(toolbar(page).getByLabel("Free for at least")).toHaveValue("");
  await expect(toolbar(page).getByLabel("Type")).toHaveValue("");
  expect(errors).toEqual([]);
});

test("the toolbar has visible labels, keeps focus while it applies, and fits a 320px phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/library/lamont");

  const more = toolbar(page).getByRole("button", { name: "Filters" });
  await expect(more).toHaveAttribute("aria-expanded", "false");
  await more.click();
  await expect(more).toHaveAttribute("aria-expanded", "true");
  for (const label of ["Sort by", FREE_NOW, "Free for at least", "Type", "Floor"]) {
    await expect(toolbar(page).getByText(label, { exact: true })).toBeVisible();
  }
  const sort = toolbar(page).getByLabel("Sort by");
  await sort.focus();
  await sort.selectOption("A–Z");
  await expect(page).toHaveURL("/library/lamont?sort=name");
  await expect(sort).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
