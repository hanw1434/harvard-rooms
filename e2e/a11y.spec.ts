import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { addDays } from "../lib/time";

// Keep browser tests off OpenStreetMap's tile servers; the map works without its tiles.
test.beforeEach(({ page }) => page.route("https://tile.openstreetmap.org/**", (route) => route.abort()));

// Each page, and what shows once its data has streamed in.
const pages: { name: string; path: string; ready: (page: Page) => Promise<void> }[] = [
  {
    name: "home page",
    path: "/",
    ready: (page) => expect(page.getByRole("region", { name: "Map of libraries" }).getByTitle(/Library$/)).toHaveCount(9),
  },
  {
    name: "library page",
    path: "/library/lamont",
    ready: (page) => expect(page.getByRole("list", { name: "Rooms" })).toBeVisible(),
  },
  {
    name: "room panel",
    path: "/library/lamont?room=lamont-2",
    ready: (page) => expect(page.getByRole("dialog")).toBeVisible(),
  },
  {
    name: "library page whose rooms aren't on LibCal",
    path: "/library/gutman",
    ready: (page) => expect(page.getByRole("list", { name: "Rooms" })).toBeVisible(),
  },
  {
    name: "room panel for a room booked elsewhere",
    path: "/library/gutman?room=gutman-1",
    ready: (page) => expect(page.getByRole("dialog")).toBeVisible(),
  },
  {
    name: "library page with no rooms matching",
    path: "/library/lamont?type=Seminar+room&floor=Floor+1", // Lamont's only seminar room is on Floor 2
    ready: (page) => expect(page.getByText("No rooms match these filters")).toBeVisible(),
  },
  {
    name: "agent page",
    path: "/agent",
    ready: (page) => expect(page.getByRole("button", { name: "Copy instructions" })).toBeVisible(),
  },
  {
    name: "room panel's agent form",
    // Tomorrow, when the room has free time to book (today's may be over).
    path: `/library/lamont?room=lamont-1&date=${addDays(new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" }), 1)}`,
    ready: async (page) => {
      await page.getByRole("dialog").getByText("Book with an agent", { exact: true }).click();
      await expect(page.getByRole("dialog").getByRole("button", { name: "Copy instructions" })).toBeVisible();
    },
  },
  {
    name: "page for a library that doesn't exist",
    path: "/library/nowhere",
    ready: (page) => expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible(),
  },
];

for (const theme of ["light", "dark"] as const) {
  for (const { name, path, ready } of pages) {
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
