import { expect, test, type Page } from "@playwright/test";

const roomBlocks = (page: Page) => page.getByRole("list", { name: "Rooms" }).getByRole("listitem");

test("a library page shows each room as a block: name, floor, seats, when it is free, and its day", async ({ page }) => {
  await page.goto("/library/lamont"); // open every day, so every block has a strip

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Lamont Library");
  await expect(page.getByText("11 Quincy Street, Cambridge, MA 02138")).toBeVisible();
  await expect(page.getByRole("link", { name: "← All libraries" })).toHaveAttribute("href", "/");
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

  await expect(page.getByText("This page could not be found.")).toBeVisible();
});
