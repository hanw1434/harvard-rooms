import { expect, test, type Page } from "@playwright/test";
import { addDays } from "../lib/time";

// Keep browser tests off OpenStreetMap's tile servers; the map works without its tiles.
test.beforeEach(({ page }) => page.route("https://tile.openstreetmap.org/**", (route) => route.abort()));

const filters = (page: Page) => page.getByRole("form", { name: "Filters" });
const libraryRows = (page: Page) => page.getByRole("list", { name: "Libraries" }).getByRole("link");
const roomBlocks = (page: Page) => page.getByRole("list", { name: "Rooms" }).getByRole("listitem");

/** The day after the date picker's first date (today in Boston). */
async function tomorrow(page: Page) {
  const today = await filters(page).getByLabel("Date").getAttribute("min");
  const day = new Date(`${today}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + 1);
  return day.toISOString().slice(0, 10);
}

test("a group size set on home carries to a library, which shows only rooms that fit", async ({ page }) => {
  await page.goto("/");

  await filters(page).getByLabel("Group size").selectOption("8");
  await expect(page).toHaveURL("/?size=8");
  await libraryRows(page).filter({ hasText: "Lamont Library" }).click();

  await expect(page).toHaveURL("/library/lamont?size=8");
  await expect(filters(page).getByLabel("Group size")).toHaveValue("8");
  await expect(roomBlocks(page)).toHaveCount(1); // Room 330 is Lamont's only room for 8
  await expect(roomBlocks(page)).toContainText("8 seats");
  await expect(page.getByRole("link", { name: "← All libraries" })).toHaveAttribute("href", "/?size=8");

  await page.reload();
  await expect(filters(page).getByLabel("Group size")).toHaveValue("8");
  await expect(roomBlocks(page)).toHaveCount(1);
});

test("a map pin opens its library with the filters", async ({ page }) => {
  await page.goto("/?size=4");

  await page.getByRole("region", { name: "Map of libraries" }).getByTitle("Tozzer Library").click();

  await expect(page).toHaveURL("/library/tozzer?size=4");
});

test("home counts only rooms that fit the group", async ({ page }) => {
  await page.goto("/?size=8");

  await expect(libraryRows(page)).toHaveCount(9);
  // None of these seats 8 (Cabot's 3-seat studio is hidden anyway).
  for (const name of ["Cabot Science Library", "Fine Arts Library", "Loeb Music Library", "Tozzer Library"])
    await expect(libraryRows(page).filter({ hasText: name })).toContainText(/0 rooms free (now|at )|Closed/);
});

test("a chosen date and time is named instead of now", async ({ page }) => {
  await page.goto("/");
  const date = await tomorrow(page);
  const day = new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });

  await page.goto(`/?date=${date}&from=12:00`);
  // Lamont is open at noon every day.
  await expect(libraryRows(page).filter({ hasText: "Lamont Library" })).toContainText(`free at ${day} 12 PM`);

  await page.goto(`/library/lamont?date=${date}&from=12:00`);
  await expect(filters(page).getByLabel("Date")).toHaveValue(date);
  await expect(filters(page).getByLabel("From")).toHaveValue("12:00");
  for (const block of await roomBlocks(page).all()) {
    await expect(block).toContainText(new RegExp(`Free at ${day} 12 PM|Next available|No openings soon`));
  }
});

test("with no time chosen, each library shows the earliest a room is free, and From is blank", async ({ page }) => {
  await page.goto("/");
  const date = await tomorrow(page);
  const day = new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });

  await page.goto(`/?date=${date}`);
  await expect(filters(page).getByLabel("From")).toHaveValue("");
  // Counted at its first free slot that day, not at this time of day.
  const lamont = libraryRows(page).filter({ hasText: "Lamont Library" });
  await expect(lamont).toContainText(new RegExp(`[1-9]\\d* rooms? free at ${day} \\d`));

  await lamont.click();
  await expect(filters(page).getByLabel("From")).toHaveValue("");
  await expect(roomBlocks(page).first()).toContainText(`Free at ${day} `);
});

test("the arrows by the date go a day back or ahead, within the dates that can be chosen", async ({ page }) => {
  await page.goto("/library/lamont?size=2");
  const date = filters(page).getByLabel("Date");
  const [first, last] = [await date.getAttribute("min"), await date.getAttribute("max")];
  const previous = filters(page).getByRole("button", { name: "Previous day" });
  const next = filters(page).getByRole("button", { name: "Next day" });
  await expect(previous).toBeDisabled();

  await next.click();
  await next.click(); // a quick second click goes a day further, not to the same day again
  await expect(page).toHaveURL(`/library/lamont?size=2&date=${addDays(first!, 2)}`);
  await expect(date).toHaveValue(addDays(first!, 2));

  await previous.click();
  await expect(page).toHaveURL(`/library/lamont?size=2&date=${addDays(first!, 1)}`);

  await page.goto(`/?date=${last}`);
  await expect(filters(page).getByRole("button", { name: "Next day" })).toBeDisabled();
  await expect(filters(page).getByRole("button", { name: "Previous day" })).toBeEnabled();

  // From a date typed past the last one, which isn't applied, the arrow goes to the last date, not to another unbookable one.
  await filters(page).getByLabel("Date").fill(addDays(last!, 10));
  await filters(page).getByRole("button", { name: "Previous day" }).click();
  await expect(page).toHaveURL(`/?date=${last}`);
  await expect(filters(page).getByLabel("Date")).toHaveValue(last!);
});

test("a From time off the quarter hour isn't applied, and doesn't stop the next one from applying", async ({ page }) => {
  await page.goto("/library/lamont");
  const from = filters(page).getByLabel("From");

  await from.fill("13:10");
  await from.fill("15:00");

  await expect(page).toHaveURL("/library/lamont?from=15%3A00");
});

test("changing a filter keeps the page's other parameters", async ({ page }) => {
  await page.goto("/library/lamont?other=kept");

  await filters(page).getByLabel("Group size").selectOption("2");
  await expect(page).toHaveURL("/library/lamont?other=kept&size=2");

  const date = await tomorrow(page);
  await filters(page).getByLabel("Date").fill(date);
  await expect(page).toHaveURL(`/library/lamont?other=kept&size=2&date=${date}`);

  await filters(page).getByLabel("From").fill("13:00");
  await expect(page).toHaveURL(`/library/lamont?other=kept&size=2&date=${date}&from=13%3A00`);
});

test("the open room stays in the URL while filters change", async ({ page }) => {
  await page.goto("/library/lamont?room=lamont-5&size=4"); // Room 340 seats 2, so it is left out

  await expect(page.getByRole("dialog")).toBeHidden();
  await filters(page).getByLabel("Group size").selectOption("2");

  await expect(page).toHaveURL("/library/lamont?room=lamont-5&size=2");
  await expect(page.getByRole("dialog", { name: "Room 340" })).toBeVisible();
});

test("a room's panel names the chosen time", async ({ page }) => {
  await page.goto("/");
  const date = await tomorrow(page);
  const day = new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });

  await page.goto(`/library/lamont?date=${date}&from=12:00&room=lamont-4`);

  const panel = page.getByRole("dialog", { name: "Room 330" });
  await expect(panel).toContainText(new RegExp(`Free at ${day} 12 PM|Next available|No openings soon`));
  await expect(panel).not.toContainText("Free now");
});

test("quick changes in a row all apply, even while the page is still catching up", async ({ page }) => {
  await page.goto("/library/lamont?other=kept");
  // Slow the page's data down, as a slow source would.
  await page.route("**/library/lamont?*", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await route.continue();
  });

  await filters(page).getByLabel("Group size").selectOption("4");
  await filters(page).getByLabel("From").fill("13:00");

  await expect.poll(() => new URL(page.url()).search, { timeout: 10_000 }).toMatch(/size=4/);
  const search = new URL(page.url()).searchParams;
  expect([search.get("other"), search.get("size"), search.get("from")]).toEqual(["kept", "4", "13:00"]);
  await expect(filters(page).getByLabel("Group size")).toHaveValue("4");
  await expect(filters(page).getByLabel("From")).toHaveValue("13:00");
});

test("invalid filters fall back to today, the earliest free time and a group of one", async ({ page }) => {
  const errors: Error[] = [];
  page.on("pageerror", (error) => errors.push(error));

  await page.goto("/library/lamont?date=2020-01-01&from=99:99&size=abc");

  await expect(roomBlocks(page)).toHaveCount(5);
  const today = await filters(page).getByLabel("Date").getAttribute("min");
  await expect(filters(page).getByLabel("Date")).toHaveValue(today!);
  await expect(filters(page).getByLabel("From")).toHaveValue("");
  await expect(filters(page).getByLabel("Group size")).toHaveValue("1");
  await expect(page.getByRole("link", { name: "← All libraries" })).toHaveAttribute("href", "/");

  await page.goto("/?size=0&date=tomorrow");
  await expect(libraryRows(page)).toHaveCount(9);
  await expect(libraryRows(page).first()).toHaveAttribute("href", /^\/library\/[a-z-]+$/);
  expect(errors).toEqual([]);
});

test("the filters have visible labels and keep focus while they apply", async ({ page }) => {
  await page.goto("/");

  for (const label of ["Date", "From", "Group size"]) await expect(filters(page).getByText(label)).toBeVisible();
  const size = filters(page).getByLabel("Group size");
  await expect(size.getByRole("option")).toHaveText(["1", "2", "3", "4", "5", "6", "7", "8+"]);
  await size.focus();
  await size.selectOption("2");
  await expect(page).toHaveURL("/?size=2");
  await expect(libraryRows(page).first()).toHaveAttribute("href", /\?size=2$/);
  await expect(size).toBeFocused();
});
