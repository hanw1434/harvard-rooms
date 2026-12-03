import { expect, test, type Page } from "@playwright/test";
import { addDays } from "../lib/time";

const roomBlocks = (page: Page) => page.getByRole("list", { name: "Rooms" }).getByRole("listitem");

test("a library page shows each room as a block: name, floor, seats, when it is free, and its day", async ({ page }) => {
  // Open every day, so every block has a strip; tomorrow, as today's strip is only the rest of the day, empty after closing.
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  const tomorrow = addDays(today, 1);
  await page.goto(`/library/lamont?date=${tomorrow}`);

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Lamont Library");
  await expect(page.getByText("11 Quincy Street, Cambridge, MA 02138")).toBeVisible();
  await expect(page.getByRole("link", { name: "← All libraries" })).toHaveAttribute("href", `/?date=${tomorrow}`);
  await expect(roomBlocks(page)).toHaveCount(5);
  for (const block of await roomBlocks(page).all()) {
    await expect(block.getByRole("heading", { level: 2 })).toBeVisible();
    await expect(block).toContainText(/Floor \d · \d+ seats?/);
    await expect(block).toContainText(/Free (now|at )|Next available \S+|No openings soon/);
    await expect(block.getByRole("img")).toHaveAccessibleName(/^(Free \d.+|Fully booked)$/);
  }
});

test("an unknown library is not found", async ({ page }) => {
  await page.goto("/library/nowhere");

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Page not found");
  await expect(page.getByRole("link", { name: "See all libraries" })).toHaveAttribute("href", "/");
  await expect(page).toHaveTitle("Not found · Study Rooms");
});

test("a library page is titled with the library's name, so moving to it is announced", async ({ page }) => {
  await page.goto("/library/lamont");

  await expect(page).toHaveTitle("Lamont Library · Study Rooms");
});
