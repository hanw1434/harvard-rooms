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

/**
 * Opens the page and waits until React runs it, so its timers are set before the clock is moved: until the label is
 * hydrated, then a few more turns for React to run its effects.
 */
async function open(page: Page, path: string) {
  await page.goto(path);
  await page.waitForFunction(() =>
    Object.keys(document.querySelector("time") ?? {}).some((key) => key.startsWith("__reactFiber")),
  );
  for (let turn = 0; turn < 3; turn++)
    await page.evaluate(
      () =>
        new Promise((done) => {
          const channel = new MessageChannel(); // what React schedules work with; page.clock doesn't fake it
          channel.port1.onmessage = done;
          channel.port2.postMessage(null);
        }),
    );
}

/** Hides or shows the page as switching tabs does; showing it also focuses the window. */
const setVisibility = (page: Page, state: "hidden" | "visible") =>
  page.evaluate((state) => {
    Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
    Object.defineProperty(document, "hidden", { value: state === "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    if (state === "visible") window.dispatchEvent(new Event("focus"));
  }, state);

/** Focuses the window, as on coming back from another app with the page's tab still showing. */
const focusWindow = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event("focus")));

test.beforeEach(async ({ page }) => {
  await page.route("https://tile.openstreetmap.org/**", (route) => route.abort());
  await page.clock.install();
});

test("a visible page refreshes itself once a minute, and no more often", async ({ page }) => {
  const refreshes = countRefreshes(page, "/library/lamont");
  await open(page, "/library/lamont");
  await expect(updated(page)).toHaveText("Updated just now");
  const firstFetch = await updated(page).getAttribute("datetime");

  // runFor fires every timer due on the way, so a timer faster than a minute would show.
  await page.clock.runFor(50_000);
  expect(refreshes.count).toBe(0);
  await page.clock.runFor(10_000);
  await expect.poll(() => refreshes.count).toBe(1);
  // The page re-renders with newly fetched data.
  await expect(updated(page)).not.toHaveAttribute("datetime", firstFetch!);
  await expect(updated(page)).toHaveText("Updated just now");
  const secondFetch = await updated(page).getAttribute("datetime");

  await page.clock.runFor(50_000);
  expect(refreshes.count).toBe(1);
  await page.clock.runFor(10_000);
  await expect(updated(page)).not.toHaveAttribute("datetime", secondFetch!);
  expect(refreshes.count).toBe(2);
});

test("a hidden page isn't refreshed but its label keeps counting; coming back refreshes it once, then every minute", async ({
  page,
}) => {
  const refreshes = countRefreshes(page, "/");
  await open(page, "/");
  await expect(updated(page)).toHaveText("Updated just now");

  await setVisibility(page, "hidden");
  await setVisibility(page, "visible"); // back within 10 s of the last refresh: nothing to do
  await setVisibility(page, "hidden");
  await page.clock.fastForward("05:01");
  await expect(updated(page)).toHaveText("Updated 5 min ago");
  expect(refreshes.count).toBe(0);

  await setVisibility(page, "visible");
  await expect(updated(page)).toHaveText("Updated just now");
  expect(refreshes.count).toBe(1);

  await page.clock.fastForward(60_000);
  await expect.poll(() => refreshes.count).toBe(2);
});

test("focusing the window refreshes a page whose last refresh is over 10 s old", async ({ page }) => {
  const refreshes = countRefreshes(page, "/library/lamont");
  await open(page, "/library/lamont");
  await expect(updated(page)).toHaveText("Updated just now");
  const firstFetch = await updated(page).getAttribute("datetime");

  await focusWindow(page); // just loaded: nothing to do
  await page.clock.fastForward(20_000);
  await focusWindow(page);

  await expect(updated(page)).not.toHaveAttribute("datetime", firstFetch!);
  expect(refreshes.count).toBe(1);
});

test("an offline page doesn't try to refresh, so it isn't swapped for the browser's offline page", async ({
  page,
  context,
}) => {
  const refreshes = countRefreshes(page, "/library/lamont");
  await open(page, "/library/lamont");
  await expect(updated(page)).toHaveText("Updated just now");

  await context.setOffline(true);
  await page.clock.fastForward(61_000); // a second over, as fake data is fetched a moment after the page's time
  await expect(updated(page)).toHaveText("Updated 1 min ago");
  expect(refreshes.count).toBe(0);

  await context.setOffline(false);
  await page.clock.fastForward(60_000);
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
  await open(page, "/library/lamont");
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
  await open(page, "/library/lamont?size=2&sort=name&floor=Floor+1");
  await expect(roomNames).toHaveText(["B-30", "B-31"]);

  await refreshAfterAMinute(page);

  await expect(page).toHaveURL("/library/lamont?size=2&sort=name&floor=Floor+1");
  await expect(roomNames).toHaveText(["B-30", "B-31"]);
  await expect(toolbar.getByLabel("Sort by")).toHaveValue("name");
  await expect(toolbar.getByLabel("Floor")).toHaveValue("Floor 1");
  await expect(page.getByRole("form", { name: "Filters" }).getByLabel("Group size")).toHaveValue("2");
});

test("a refresh keeps a room's panel open when the room stops matching the filters, still showing its availability", async ({
  page,
}) => {
  const status = page.getByRole("status");
  await open(page, "/library/lamont");
  await expect(status).toHaveText("5 rooms");
  await page.getByRole("list", { name: "Rooms" }).getByRole("listitem").filter({ hasText: "B-30" }).click();
  const panel = page.getByRole("dialog", { name: "B-30" });
  await expect(panel).toBeVisible();
  const book = panel.getByRole("link", { name: /^Book a room/ });
  await book.focus();

  // As when B-30 is booked under "Free now": fake data doesn't change, so this refresh asks for a filter it fails.
  await page.route(
    (url) => url.pathname === "/library/lamont",
    (route, request) =>
      request.headers().rsc ? route.continue({ url: `${request.url()}&type=Seminar+room` }) : route.continue(),
  );
  await refreshAfterAMinute(page);

  await expect(status).toHaveText("1 of 5 rooms");
  await expect(panel).toBeVisible();
  await expect(book).toBeFocused();
  await expect(panel.getByText(/^(Free (now|at )|Next available|No openings soon)/)).toBeVisible();
});
