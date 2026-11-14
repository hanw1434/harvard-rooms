import { expect, test, type Page } from "@playwright/test";

// Pages refresh themselves from the server every minute while visible. page.clock fast-forwards the browser's time;
// the server's clock is real, so in fake mode every refresh brings data fetched just now.

/** The "Updated N min ago" label, a <time> carrying the fetch time. */
const updated = (page: Page) => page.getByText(/^Updated /);

/** Counts refreshes of the page at `path`: requests for its server-rendered contents that aren't prefetches. */
function countRefreshes(page: Page, path: string) {
  const refreshes = { count: 0 };
  page.on("request", (request) => {
    const headers = request.headers();
    if (headers.rsc && !headers["next-router-prefetch"] && new URL(request.url()).pathname === path) refreshes.count++;
  });
  return refreshes;
}

/** Hides or shows the page as switching tabs does. */
const setVisibility = (page: Page, state: "hidden" | "visible") =>
  page.evaluate((state) => {
    Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
    Object.defineProperty(document, "hidden", { value: state === "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    if (state === "visible") window.dispatchEvent(new Event("focus")); // the window regains focus too
  }, state);

test.beforeEach(async ({ page }) => {
  await page.route("https://tile.openstreetmap.org/**", (route) => route.abort());
  await page.clock.install();
});

test("a visible page refreshes itself once a minute, and no more often", async ({ page }) => {
  const refreshes = countRefreshes(page, "/library/lamont");
  await page.goto("/library/lamont");
  await expect(updated(page)).toHaveText("Updated just now");
  const firstFetch = await updated(page).getAttribute("datetime");

  await page.clock.fastForward(50_000);
  expect(refreshes.count).toBe(0);

  await page.clock.fastForward(10_000);
  await expect.poll(() => refreshes.count).toBe(1);
  // The page re-renders with newly fetched data.
  await expect(updated(page)).not.toHaveAttribute("datetime", firstFetch!);
  await expect(updated(page)).toHaveText("Updated just now");

  await page.clock.fastForward(50_000);
  expect(refreshes.count).toBe(1);
  await page.clock.fastForward(10_000);
  await expect.poll(() => refreshes.count).toBe(2);
});

test("a hidden page isn't refreshed but its label keeps counting; coming back refreshes it once", async ({ page }) => {
  const refreshes = countRefreshes(page, "/");
  await page.goto("/");
  await expect(updated(page)).toHaveText("Updated just now");

  await setVisibility(page, "hidden");
  await page.clock.fastForward("05:00");
  await expect(updated(page)).toHaveText("Updated 5 min ago");
  expect(refreshes.count).toBe(0);

  await setVisibility(page, "visible");
  await expect(updated(page)).toHaveText("Updated just now");
  expect(refreshes.count).toBe(1);
});

/** Lets a minute pass, and waits for the refresh it brings. */
async function refreshAfterAMinute(page: Page) {
  const before = await updated(page).getAttribute("datetime");
  await page.clock.fastForward(60_000);
  await expect(updated(page)).not.toHaveAttribute("datetime", before!);
}

test("a refresh keeps an open room's panel open with focus where it was, and closing it adds no history entry", async ({
  page,
}) => {
  await page.goto("/");
  await page.goto("/library/lamont");
  await page.getByRole("list", { name: "Rooms" }).getByRole("listitem").first().click();
  const panel = page.getByRole("dialog");
  await expect(panel).toBeVisible();
  const url = page.url();
  const book = panel.getByRole("link", { name: /^Book a room/ });
  await book.focus();

  await refreshAfterAMinute(page);

  await expect(panel).toBeVisible();
  await expect(book).toBeFocused();
  expect(page.url()).toBe(url);

  await page.keyboard.press("Escape");
  await expect(page).toHaveURL("/library/lamont");
  await page.goBack();
  await expect(page).toHaveURL("/");
});

test("a refresh keeps the sort and filters", async ({ page }) => {
  const toolbar = page.getByRole("form", { name: "Sort and filter rooms" });
  const roomNames = page.getByRole("list", { name: "Rooms" }).getByRole("heading", { level: 2 });
  await page.goto("/library/lamont?size=2&sort=name&floor=Floor+1");
  await expect(roomNames).toHaveText(["B-30", "B-31"]);

  await refreshAfterAMinute(page);

  await expect(page).toHaveURL("/library/lamont?size=2&sort=name&floor=Floor+1");
  await expect(roomNames).toHaveText(["B-30", "B-31"]);
  await expect(toolbar.getByLabel("Sort by")).toHaveValue("name");
  await expect(toolbar.getByLabel("Floor")).toHaveValue("Floor 1");
  await expect(page.getByRole("form", { name: "Filters" }).getByLabel("Group size")).toHaveValue("2");
});
