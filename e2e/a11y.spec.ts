import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Keep browser tests off OpenStreetMap's tile servers; the map works without its tiles.
test.beforeEach(({ page }) => page.route("https://tile.openstreetmap.org/**", (route) => route.abort()));

// Each page, and what shows once its data has streamed in.
const pages: [name: string, path: string, ready: (page: Page) => Promise<void>][] = [
  ["home page", "/", (page) => expect(page.locator(".map-pin")).toHaveCount(8)],
  ["library page", "/library/lamont", (page) => expect(page.getByRole("list", { name: "Rooms" })).toBeVisible()],
  ["room panel", "/library/lamont?room=lamont-2", (page) => expect(page.getByRole("dialog")).toBeVisible()],
  [
    "library page with no rooms matching", // Lamont's only seminar room is on Floor 2
    "/library/lamont?type=Seminar+room&floor=Floor+1",
    (page) => expect(page.getByText("No rooms match these filters")).toBeVisible(),
  ],
];

for (const theme of ["light", "dark"] as const) {
  for (const [name, path, ready] of pages) {
    test(`the ${name} passes WCAG 2.1 A and AA checks in the ${theme} theme`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme });
      await page.goto(path);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await ready(page);

      const { violations } = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      expect(violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target.join(" ")) }))).toEqual([]);
    });
  }
}
