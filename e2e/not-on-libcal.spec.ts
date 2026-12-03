import { expect, test, type Page } from "@playwright/test";

// Keep browser tests off OpenStreetMap's tile servers; the map works without its tiles.
test.beforeEach(({ page }) => page.route("https://tile.openstreetmap.org/**", (route) => route.abort()));

// Fake data: Gutman's rooms aren't on LibCal. Room 133 (gutman-1) is booked on HGSE's own site, by HGSE students only;
// Room 226 is walk-in; the Reading Room (gutman-3, 12 seats) is reserved by asking staff. Gutman is open at noon daily.
const gutmanRow = (page: Page) =>
  page.getByRole("list", { name: "Libraries" }).getByRole("link", { name: /Gutman Library/ });
const roomBlocks = (page: Page) => page.getByRole("list", { name: "Rooms" }).getByRole("listitem");
const roomNames = (page: Page) => roomBlocks(page).getByRole("heading", { level: 2 });

test("home says how many of a library's rooms not on LibCal fit the group, and how they're had", async ({ page }) => {
  await page.goto("/?from=12:00");
  await expect(gutmanRow(page)).toContainText("3 rooms, walk-in or book elsewhere · ");

  await page.goto("/?from=12:00&size=8");
  await expect(gutmanRow(page)).toContainText("1 room, book elsewhere · ");
});

test("each room not on LibCal says how it is had, and who may book it, in place of its free times", async ({ page }) => {
  await page.goto("/library/gutman?from=12:00");

  await expect(page.getByRole("status")).toHaveText("3 rooms");
  await expect(roomNames(page)).toHaveText(["Reading Room", "Room 133", "Room 226"]);
  await expect(roomBlocks(page)).toContainText([
    "Ask library staff to reserve",
    "Book on reservations.gse.harvard.edu",
    "Walk in · first come, first served",
  ]);
  await expect(roomBlocks(page).filter({ hasText: "HGSE students" })).toHaveText(/Room 133/);
  await expect(roomBlocks(page).getByRole("img")).toHaveCount(0); // no day strips
  await expect(roomBlocks(page).getByText(/^(Closed|Fully booked)$/)).toHaveCount(0);
});

test("a room booked elsewhere links there from its panel, which says what to know; one reserved by staff has no link", async ({
  page,
}) => {
  await page.goto("/library/gutman?room=gutman-1");
  const panel = page.getByRole("dialog", { name: "Room 133" });

  await expect(panel).toContainText("Book on reservations.gse.harvard.edu");
  await expect(panel).toContainText("HGSE students");
  await expect(panel.getByRole("list", { name: "What you need to know" }).getByRole("listitem")).toHaveText([
    "Reservations available for HGSE Students only",
    "Reservable for up to 4 hrs/day for group study",
  ]);
  await expect(panel.getByRole("heading", { name: "Free times" })).toHaveCount(0);
  const book = panel.getByRole("link", { name: "Book a room (opens reservations.gse.harvard.edu in a new tab)" });
  await expect(book).toHaveAttribute("href", "https://reservations.gse.harvard.edu/");
  await expect(book).toHaveAttribute("target", "_blank");

  await page.goto("/library/gutman?room=gutman-3");
  const readingRoom = page.getByRole("dialog", { name: "Reading Room" });
  await expect(readingRoom).toContainText("Ask library staff to reserve");
  await expect(readingRoom.getByRole("list", { name: "What you need to know" })).toBeVisible();
  await expect(readingRoom.getByRole("link")).toHaveCount(0);
});

test("the free and minimum free time filters leave them out, and the group size goes by seats", async ({ page }) => {
  await page.goto("/library/gutman?from=12:00&free=1");
  await expect(page.getByText("No rooms match these filters")).toBeVisible();

  await page.goto("/library/gutman?from=12:00&minFree=30");
  await expect(page.getByText("No rooms match these filters")).toBeVisible();

  await page.goto("/library/gutman?from=12:00&size=8");
  await expect(roomNames(page)).toHaveText(["Reading Room"]);
});
