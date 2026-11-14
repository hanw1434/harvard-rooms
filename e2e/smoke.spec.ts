import { expect, test, type Page } from "@playwright/test";

// With the app's bundles blocked, only the inline pre-paint script can set the theme,
// so passing these assertions means the right theme is there before first paint (no flash).
const blockAppScripts = (page: Page) => page.route("**/_next/static/**/*.js", (route) => route.abort());

test("header shows the app name, footer says unofficial and credits the maker", async ({ page }) => {
  await page.goto("/");

  await expect(page).toHaveTitle("Study Rooms");
  await expect(page.getByRole("banner")).toContainText("Study Rooms");
  await expect(page.getByRole("banner")).toContainText("Harvard Library study rooms · unofficial");
  const footer = page.getByRole("contentinfo");
  await expect(footer).toContainText("Not affiliated with Harvard");
  await expect(footer).toContainText("Made by Han Wu");
  await expect(footer.getByRole("link", { name: "Han Wu" })).toHaveAttribute("href", "https://hanw1434.github.io/");
});

test("theme follows the device setting before the app loads", async ({ page }) => {
  await blockAppScripts(page);

  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
});

test("toggle switches the theme and it is remembered across a reload", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");

  await page.getByRole("button", { name: "Switch to dark theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  await blockAppScripts(page);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});

test("blocked browser storage does not break the page", async ({ page }) => {
  const errors: Error[] = [];
  page.on("pageerror", (error) => errors.push(error));
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("The operation is insecure.", "SecurityError");
      },
    });
  });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  await page.getByRole("button", { name: "Switch to light theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  expect(errors).toEqual([]);
});

test("fits a phone screen without horizontal scroll", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });

  for (const path of ["/", "/library/lamont", "/library/gutman"]) {
    await page.goto(path);
    await expect(page.getByRole("form", { name: "Filters" })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, path).toBe(0);
  }
});
