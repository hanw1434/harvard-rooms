import { readFile } from "node:fs/promises";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { addDays } from "../lib/time";

test.use({ permissions: ["clipboard-read", "clipboard-write"] });
// Keep browser tests off OpenStreetMap's tile servers and claude.ai.
test.beforeEach(({ page }) =>
  Promise.all([
    page.route("https://tile.openstreetmap.org/**", (route) => route.abort()),
    page.route("https://claude.ai/**", (route) => route.abort()),
  ]),
);

// Tomorrow, as today's free times are only the rest of the day, none late at night.
const tomorrow = () => addDays(new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" }), 1);
const DETAILS = { "First name": "Ada", "Last name": "Lovelace", Email: "ada@college.harvard.edu" };

/** Opens the first Lamont room with free time tomorrow, and its agent form. */
async function openAgentForm(page: Page) {
  await page.goto(`/library/lamont?date=${tomorrow()}&size=2`);
  await page.getByRole("list", { name: "Rooms" }).getByRole("listitem").filter({ hasText: "Free at" }).first().click();
  const panel = page.getByRole("dialog");
  await panel.getByText("Book with an agent", { exact: true }).click();
  return panel;
}

async function fillDetails(form: Page | Locator) {
  for (const [label, value] of Object.entries(DETAILS)) await form.getByLabel(label).fill(value);
}

test("a room's panel turns your details into instructions an agent can book the room with, and keeps nothing", async ({
  page,
}) => {
  const panel = await openAgentForm(page);
  const room = await panel.getByRole("heading", { level: 2 }).innerText();
  await expect(panel.getByLabel("From")).toHaveValue(/^\d\d:[0-5][05]$/); // the room's next free time
  await fillDetails(panel);

  await panel.getByRole("button", { name: "Copy instructions" }).click();
  await expect(panel.getByRole("status")).toHaveText("Copied. Paste them into your agent.");
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain(`- Room: ${room}, Lamont Library`);
  expect(copied).toContain("- Group: 2 people");
  expect(copied).toContain("- First name: Ada\n- Last name: Lovelace\n- Email: ada@college.harvard.edu");
  expect(copied).toContain("1. Open the room's page on LibCal: https://");
  expect(copied).toContain("stop and let me sign in myself");

  // Nothing typed is kept by the page.
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
  expect(stored).not.toContain("Lovelace");
  expect(stored).not.toContain("ada@");
});

test("the instructions download as a file, and open in Claude", async ({ page }) => {
  const panel = await openAgentForm(page);
  await fillDetails(panel);

  const [download] = await Promise.all([page.waitForEvent("download"), panel.getByRole("button", { name: "Download" }).click()]);
  expect(download.suggestedFilename()).toBe("study-room-booking.md");
  expect(await readFile((await download.path())!, "utf8")).toContain("- Email: ada@college.harvard.edu");

  const [claude] = await Promise.all([page.waitForEvent("popup"), panel.getByRole("button", { name: /Open in Claude/ }).click()]);
  const url = new URL(claude.url());
  expect(url.origin + url.pathname).toBe("https://claude.ai/new");
  expect(url.searchParams.get("q")).toContain("# Book a Harvard Library study room for me");
});

test("the form says what's missing, and won't take an end before the start", async ({ page }) => {
  const panel = await openAgentForm(page);

  await panel.getByRole("button", { name: "Copy instructions" }).click();
  await expect(panel.getByRole("status")).toHaveText("");
  await expect(panel.getByLabel("First name")).toBeFocused(); // the first field that's missing

  await fillDetails(panel);
  await panel.getByLabel("From").fill("15:00");
  await panel.getByLabel("To").fill("14:00");
  await panel.getByRole("button", { name: "Copy instructions" }).click();
  await expect(panel.getByRole("status")).toHaveText("");
  expect(await panel.getByLabel("To").evaluate((field: HTMLInputElement) => field.validationMessage)).toBe(
    "Choose an end after the start.",
  );
});

test("for Cabot, the form also asks what Cabot's LibCal form does: a status, its two follow-ups, and a school", async ({
  page,
}) => {
  await page.goto("/agent");
  const form = page.locator("form").filter({ has: page.getByRole("button", { name: "Copy instructions" }) });
  await form.getByLabel("Library").selectOption({ label: "Lamont Library" });
  await expect(form.getByLabel("Status")).toHaveCount(0); // Lamont's form asks only for a name and email

  await form.getByLabel("Library").selectOption({ label: "Cabot Science Library" });
  await form.getByLabel("From").fill("14:00");
  await form.getByLabel("To", { exact: true }).fill("15:00");
  await fillDetails(form);
  await form.getByLabel("Status").selectOption("Staff");
  await expect(form.getByLabel("Department")).toBeVisible();
  await form.getByLabel("Status").selectOption("Undergraduate Student");
  await expect(form.getByLabel("Department")).toHaveCount(0);
  await form.getByLabel("Concentration/Program").fill("Physics");
  await form.getByLabel("Year of Graduation").fill("2030");

  await form.getByRole("button", { name: "Copy instructions" }).click();
  await expect(form.getByLabel("School/Affiliation")).toBeFocused(); // still missing
  await form.getByLabel("School/Affiliation").selectOption("Faculty of Arts and Sciences");
  await form.getByRole("button", { name: "Copy instructions" }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain(
    "- Status: Undergraduate Student\n- Concentration/Program: Physics\n- Year of Graduation: 2030\n" +
      "- School/Affiliation: Faculty of Arts and Sciences",
  );
});

test("the agent page, from the header, sends the agent to a library's free rooms on LibCal libraries only", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Book with an agent" }).click();
  await expect(page).toHaveTitle("Book with an agent · Study Rooms");

  // The page left behind stays in the DOM, hidden, with its own Date, Group size, From and To: look only in the form.
  const form = page.locator("form").filter({ has: page.getByRole("button", { name: "Copy instructions" }) });
  const library = form.getByLabel("Library");
  await expect(library.getByRole("option", { name: "Lamont Library" })).toHaveCount(1);
  await expect(library.getByRole("option", { name: "Gutman Library" })).toHaveCount(0); // its rooms aren't on LibCal
  await library.selectOption({ label: "Lamont Library" });
  await form.getByLabel("Date").fill(tomorrow());
  await form.getByLabel("Group size").selectOption("4");
  await form.getByLabel("From").fill("14:00");
  await form.getByLabel("To", { exact: true }).fill("15:30"); // "to" is in a library's name too
  await fillDetails(form);

  await form.getByRole("button", { name: "Copy instructions" }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain("- Library: Lamont Library (you pick the room)");
  expect(copied).toContain(`/library/lamont?date=${tomorrow()}&from=14%3A00&size=4`);
  expect(copied).toContain("from 2 PM through 3:15 PM");
});
