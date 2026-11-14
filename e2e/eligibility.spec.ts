import { expect, test, type Page } from "@playwright/test";

const roomBlocks = (page: Page) => page.getByRole("list", { name: "Rooms" }).getByRole("listitem");
const toolbar = (page: Page) => page.getByRole("form", { name: "Sort and filter rooms" });

// Fake data: Andover-Harvard's Seminar Room is for Divinity School affiliates. Cabot's Media Studio (cabot-science-5,
// its only media studio and only room on Floor 3) is booked by request, in LibCal's own words for Cabot's real ones.

test("a room only one school's affiliates may book is tagged on its block and in its panel", async ({ page }) => {
  await page.goto("/library/andover-harvard");
  const block = roomBlocks(page).filter({ hasText: "Seminar Room" });

  await expect(block).toContainText("Divinity affiliates");
  await expect(roomBlocks(page).filter({ hasText: "Divinity affiliates" })).toHaveCount(1);

  await block.click();
  await expect(page.getByRole("dialog", { name: "Seminar Room" })).toContainText("Divinity affiliates");
});

test("a room that can't be booked online has no block, no panel, and no type or floor to choose", async ({ page }) => {
  await page.goto("/library/cabot-science?room=cabot-science-5");

  await expect(page.getByRole("status")).toHaveText("4 rooms");
  await expect(roomBlocks(page).filter({ hasText: "Media Studio" })).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(toolbar(page).getByLabel("Type").getByRole("option")).toHaveText(["All types", "Carrel", "Group study"]);
  await expect(toolbar(page).getByLabel("Floor").getByRole("option")).toHaveText(["All floors", "Floor 1", "Floor 2"]);
});

test("a room that can't be booked online has no panel even with filters that would show it", async ({ page }) => {
  // The panel looks rooms up past the filters (#34), but never at rooms hidden for eligibility.
  await page.goto("/library/cabot-science?room=cabot-science-5&free=1&minFree=30");

  await expect(page.getByRole("status")).toHaveText(/ of 4 rooms$/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
