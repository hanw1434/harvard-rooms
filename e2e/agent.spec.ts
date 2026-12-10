import { readFile } from "node:fs/promises";
import { expect, test, type Locator, type Page } from "@playwright/test";

test.use({ permissions: ["clipboard-read", "clipboard-write"] });
// Keep browser tests off OpenStreetMap's tile servers and claude.ai.
test.beforeEach(({ page }) =>
  Promise.all([
    page.route("https://tile.openstreetmap.org/**", (route) => route.abort()),
    page.route("https://claude.ai/**", (route) => route.abort()),
  ]),
);

const DETAILS = { "First name": "Ada", "Last name": "Lovelace", Email: "ada@college.harvard.edu" };

/** The setup form; the page left behind by a link stays in the DOM, hidden, so look only in the form. */
const setupForm = (page: Page) => page.locator("form").filter({ has: page.getByRole("button", { name: "Copy instructions" }) });

async function fillDetails(form: Locator) {
  for (const [label, value] of Object.entries(DETAILS)) await form.getByLabel(label).fill(value);
}

test("the header's Booking agent link sets up a chatbot with your details and favourites, and the page keeps nothing", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Booking agent" }).click();
  await expect(page).toHaveTitle("Set up a booking agent · Study Rooms");
  const form = setupForm(page);
  await fillDetails(form);
  await form.getByLabel("Lamont Library").check();
  await form.getByLabel("Gutman Library").check(); // any library, LibCal's or not

  await form.getByRole("button", { name: "Copy instructions" }).click();
  await expect(form.getByRole("status")).toHaveText("Copied. Paste them into your chatbot.");
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain("- First Name: Ada\n- Last Name: Lovelace\n- Email: ada@college.harvard.edu\n");
  expect(copied).toContain("- Favourite libraries: Gutman Library; Lamont Library.");
  expect(copied).toContain(`Fetch ${new URL(page.url()).origin}/api/rooms.`);
  expect(copied).toContain("ask me for them"); // Cabot's status and school, not given

  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
  expect(stored).not.toContain("Lovelace");
  expect(stored).not.toContain("ada@");
});

test("a status brings up the fields Cabot's form asks with it, and they go in its order", async ({ page }) => {
  await page.goto("/agent");
  const form = setupForm(page);
  await fillDetails(form);
  await expect(form.getByLabel("School/Affiliation")).toHaveCount(0);
  await form.getByLabel("Status").selectOption("Undergraduate Student");
  await expect(form.getByLabel("Department")).toHaveCount(0);
  await form.getByLabel("Concentration/Program").fill("Physics");
  await form.getByLabel("Year of Graduation").fill("2030");

  await form.getByRole("button", { name: "Copy instructions" }).click();
  await expect(form.getByLabel("School/Affiliation")).toBeFocused(); // still missing
  await form.getByLabel("School/Affiliation").selectOption("Faculty of Arts and Sciences");
  await form.getByRole("button", { name: "Copy instructions" }).click();
  await expect(form.getByRole("status")).toHaveText("Copied. Paste them into your chatbot.");
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain(
    "- Status: Undergraduate Student\n- Concentration/Program: Physics\n- Year of Graduation: 2030\n" +
      "- School/Affiliation: Faculty of Arts and Sciences\n",
  );
  expect(copied).not.toContain("ask me for them");
});

test("the form says what's missing before it gives instructions", async ({ page }) => {
  await page.goto("/agent");
  const form = setupForm(page);
  await form.getByRole("button", { name: "Copy instructions" }).click();
  await expect(form.getByRole("status")).toHaveText("");
  await expect(form.getByLabel("First name")).toBeFocused(); // the first field that's missing
});

test("the instructions download as a file, and open in Claude", async ({ page }) => {
  await page.goto("/agent");
  const form = setupForm(page);
  await fillDetails(form);

  const [download] = await Promise.all([page.waitForEvent("download"), form.getByRole("button", { name: "Download" }).click()]);
  expect(download.suggestedFilename()).toBe("study-rooms-agent.md");
  expect(await readFile((await download.path())!, "utf8")).toContain("- Email: ada@college.harvard.edu");

  const [claude] = await Promise.all([page.waitForEvent("popup"), form.getByRole("button", { name: /Open in Claude/ }).click()]);
  const url = new URL(claude.url());
  expect(url.origin + url.pathname).toBe("https://claude.ai/new");
  expect(url.searchParams.get("q")).toContain("# Harvard Library study room assistant");
});

/** The agents' feed, as far as these tests read it. */
type Feed = {
  today: string;
  now: string;
  date: string;
  dates: { date: string; url: string }[];
  libraries: { name: string; page: string; rooms: { book?: string; free?: string[]; access?: string }[] }[];
};

test("the feed gives an agent every library's rooms for today, and links each date that can be booked", async ({ request }) => {
  const feed = async (path: string): Promise<Feed> => (await request.get(path)).json();
  const named = (day: Feed, name: string) => day.libraries.find((library) => library.name === name)!;
  const today = await feed("/api/rooms");
  expect(today.date).toBe(today.today);
  expect(today.dates[0].date).toBe(today.today);

  const lamont = named(today, "Lamont Library");
  expect(lamont.page).toMatch(/\/library\/lamont\?date=/);
  for (const room of lamont.rooms) {
    expect(room.book).toMatch(/^https:\/\/libcal\./);
    for (const run of room.free!) expect(run.slice(0, 5) >= today.now).toBe(true); // only the rest of today
  }
  const gutman = named(today, "Gutman Library");
  expect(gutman.rooms[0].access).toBeTruthy(); // had some other way: no free times
  expect(gutman.rooms[0].free).toBeUndefined();

  const { pathname, search } = new URL(today.dates[1].url);
  const tomorrow = await feed(pathname + search);
  expect(tomorrow.date).toBe(today.dates[1].date);
  expect(named(tomorrow, "Lamont Library").rooms.some((room) => room.free!.length)).toBe(true);

  expect((await request.get("/api/rooms?date=1999-01-01")).status()).toBe(400);
});
