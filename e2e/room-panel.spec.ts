import { expect, test, type Page } from "@playwright/test";
import { addDays } from "../lib/time";

const firstBlock = (page: Page) => page.getByRole("list", { name: "Rooms" }).getByRole("listitem").first();

test("clicking a room's block opens its panel, with a Book a room link to LibCal in a new tab", async ({ page }) => {
  // Tomorrow, as today's free times are only the rest of the day, none after closing.
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  await page.goto(`/library/lamont?date=${addDays(today, 1)}`);
  const name = await firstBlock(page).getByRole("heading", { level: 2 }).innerText();

  await firstBlock(page).click();

  const panel = page.getByRole("dialog", { name });
  await expect(panel).toBeVisible();
  await expect(panel.getByRole("img", { name })).toBeVisible();
  await expect(panel).toContainText(/Floor \d · \d+ seats? · \w/);
  await expect(panel.getByRole("list", { name: "Amenities" }).getByRole("listitem")).not.toHaveCount(0);
  await expect(panel.getByText(/^Noise: (Silent|Quiet|Conversational)$/)).toBeVisible();
  await expect(panel.getByRole("list", { name: "Free times" }).or(panel.getByText("Fully booked"))).toBeVisible();
  const book = panel.getByRole("link", { name: "Book a room (opens LibCal in a new tab)" });
  await expect(book).toHaveAttribute("href", "https://libcal.library.harvard.edu/reserve");
  await expect(book).toHaveAttribute("target", "_blank");
  await expect(page).toHaveURL(/[?&]room=lamont-\d/);
});

test("by keyboard: Enter opens a room, Esc closes it, and focus returns to its block; other URL params are kept", async ({
  page,
}) => {
  await page.goto("/library/lamont?keep=1");
  const link = firstBlock(page).getByRole("link");

  await link.focus();
  await page.keyboard.press("Enter");
  const panel = page.getByRole("dialog");
  await expect(panel).toBeVisible();
  await expect(panel.getByRole("button", { name: "Close" })).toBeFocused(); // focus moved into the panel
  await expect(page).toHaveURL(/\?keep=1&room=lamont-\d$/);

  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(page).toHaveURL("/library/lamont?keep=1");
  await expect(link).toBeFocused();
});

test("the close button and the backdrop close the panel", async ({ page }) => {
  await page.goto("/library/lamont?room=lamont-2");
  const panel = page.getByRole("dialog");
  const name = await panel.getByRole("heading", { level: 2 }).innerText();
  const link = page.getByRole("list", { name: "Rooms" }).getByRole("link", { name, exact: true });

  await panel.getByRole("button", { name: "Close" }).click();
  await expect(panel).toBeHidden();
  await expect(page).toHaveURL("/library/lamont");
  await expect(link).toBeFocused();

  await link.click();
  await expect(panel).toBeVisible();
  const { x, y } = (await panel.getByRole("heading", { level: 2 }).boundingBox())!;
  await page.mouse.move(x + 5, y + 5); // a drag from the panel out over the backdrop, as when selecting text
  await page.mouse.down();
  await page.mouse.move(10, 10);
  await page.mouse.up();
  await expect(panel).toBeVisible();

  await page.mouse.click(10, 10); // on the backdrop, left of the panel
  await expect(panel).toBeHidden();
  await expect(page).toHaveURL("/library/lamont");
});

test("closing a room opened from the page leaves no extra history entry; Back then leaves the library", async ({ page }) => {
  // Keep browser tests off OpenStreetMap's tile servers; the map works without its tiles.
  await page.route("https://tile.openstreetmap.org/**", (route) => route.abort());
  await page.goto("/");
  await page.goto("/library/lamont");
  await firstBlock(page).click();
  const panel = page.getByRole("dialog");
  await expect(panel).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(page).toHaveURL("/library/lamont");

  await page.goBack();
  await expect(page).toHaveURL("/");
});

test("closing a room linked directly stays on the page and keeps the other params", async ({ page }) => {
  await page.goto("/library/lamont?room=lamont-2&size=2");
  const panel = page.getByRole("dialog");
  await expect(panel).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(page).toHaveURL("/library/lamont?size=2");
  await expect(page.getByRole("list", { name: "Rooms" })).toBeVisible();
});

test("Back closes a room opened from the page", async ({ page }) => {
  await page.goto("/library/lamont?size=2");
  await firstBlock(page).click();
  const panel = page.getByRole("dialog");
  await expect(panel).toBeVisible();

  await page.goBack();
  await expect(panel).toBeHidden();
  await expect(page).toHaveURL("/library/lamont?size=2");
});

test("an unknown room shows no panel", async ({ page }) => {
  await page.goto("/library/lamont?room=nowhere");

  await expect(page.getByRole("list", { name: "Rooms" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
