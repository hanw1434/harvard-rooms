import { expect, test } from "@playwright/test";

test.beforeEach(({ page }) => page.route("https://tile.openstreetmap.org/**", (route) => route.abort()));

test("filtering to openings keeps map numbers in sync and offers a way back from no results", async ({ page }) => {
  await page.goto("/?from=12:00");
  const list = page.getByRole("list", { name: "Libraries" });
  const pin = page.getByTitle("Lamont Library");
  const number = await pin.innerText();
  await page.getByLabel("Free only").check();
  await expect(list.getByText("Gutman Library")).toBeHidden();
  await expect(page.getByTitle("Gutman Library")).toHaveCount(0);
  await expect(page.locator(".map-pin")).toHaveCount(await list.getByRole("link").count());
  await page.getByLabel("Free only").uncheck();
  await expect(pin).toHaveText(number);
  await page.getByLabel("From").fill("03:00");
  await expect(page).toHaveURL(/from=03%3A00/);
  await page.getByLabel("Free only").check();
  await page.getByRole("button", { name: "Show all libraries" }).click();
  await expect(list.getByRole("link")).toHaveCount(9);
  await page.getByRole("button", { name: "Use earliest time" }).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByLabel("From")).toHaveValue("");
});

test("the map can refit after manual zoom", async ({ page }) => {
  await page.goto("/");
  const map = page.getByRole("region", { name: "Map of libraries" });
  await expect(page.locator(".map-pin")).toHaveCount(9);
  const position = () => page.getByTitle("Lamont Library").boundingBox();
  const start = await position();
  await map.getByRole("button", { name: "Zoom in" }).click();
  await expect.poll(position).not.toEqual(start);
  await map.getByRole("button", { name: "Fit all libraries" }).click();
  await expect.poll(position).toEqual(start);
});

test("a library with no fitting rooms preserves the group on the way back", async ({ page }) => {
  await page.goto("/library/cabot-science?size=8");
  await expect(page.getByText("No rooms listed for this group size")).toBeVisible();
  await page.getByRole("link", { name: "Try another library" }).click();
  await expect(page).toHaveURL("/?size=8");
});

test("wrong time increments get feedback and do not change results", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("From").fill("12:13");
  await expect(page.getByText("Choose a time on the quarter hour.")).toBeVisible();
  await expect(page).toHaveURL("/");
  await page.getByLabel("From").fill("12:15");
  await expect(page.getByText("Choose a time on the quarter hour.")).toBeHidden();
  await expect(page).toHaveURL("/?from=12%3A15");
});

test("a browser without clipboard support offers a download", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", { value: undefined }));
  await page.goto("/agent");
  await page.getByLabel("First name").fill("Test");
  await page.getByLabel("Last name").fill("Student");
  await page.getByLabel("Email").fill("student@example.org");
  await page.getByRole("button", { name: "Copy instructions" }).click();
  await expect(page.getByRole("status")).toContainText("Use Download");
});

test("room links pin the day and share search criteria without unrelated parameters", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (text: string) => {
          document.body.dataset.copied = text;
        },
      },
    });
  });
  await page.goto("/library/lamont?sort=name&room=lamont-2&from=12:00&size=2&extra=private");
  const today = await page.getByLabel("Date").inputValue();
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
  const url = new URL((await page.locator("body").getAttribute("data-copied"))!);
  expect(url.pathname).toBe("/library/lamont");
  expect(Object.fromEntries(url.searchParams)).toEqual({ room: "lamont-2", date: today, size: "2", from: "12:00" });
  await page.goto(url.href);
  await expect(page.getByRole("dialog", { name: "B-31" })).toBeVisible();
});

test("links for walk-in rooms can be selected manually when clipboard access fails", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", { value: undefined }));
  await page.goto("/library/gutman?room=gutman-2");
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(page.getByLabel("Copy this room link")).toHaveValue(/library\/gutman\?date=.+&room=gutman-2/);
});
