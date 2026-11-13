import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeRooms } from "./fake-source";
import { feedPlaces, libraryFeedLoader } from "./library-feed";
import { createAvailabilityService, newYorkNow } from "./service";

// Real responses recorded on Friday 13 November 2026 (the week of Sunday 8 November):
// - https://library.harvard.edu/api/v1/rooms?_format=json
// - https://library.harvard.edu/api/v1/library/rooms?_format=json
// - https://libcal.library.harvard.edu/widget/hours/grid?iid=4167&format=json&weeks=5&systemTime=0
const recorded = {
  rooms: fixture("library-feed-rooms.json"),
  libraries: fixture("library-feed-libraries.json"),
  hours: fixture("libcal-hours-grid.json"),
};

function fixture(name: string) {
  return readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
}

afterEach(() => {
  vi.restoreAllMocks();
});

const PATHS: Record<string, keyof typeof recorded> = {
  "/api/v1/rooms": "rooms",
  "/api/v1/library/rooms": "libraries",
  "/widget/hours/grid": "hours",
};

/** A fetch that answers the feed's URLs with the recorded responses, or with the body or error status given. */
function feedFetch(answers: Partial<Record<keyof typeof recorded, string | number>> = {}): typeof fetch {
  return async (input) => {
    const key = PATHS[new URL(String(input)).pathname];
    const answer = answers[key] ?? recorded[key];
    return typeof answer === "number" ? new Response("Server error", { status: answer }) : new Response(answer);
  };
}

/** The service on live places from the feed (fetched with the given fetch) and fake rooms. */
function serviceWith(fetchFn: typeof fetch) {
  return createAvailabilityService({ ...feedPlaces(libraryFeedLoader(fetchFn)), ...fakeRooms });
}

/** Lists libraries as seen at a moment in time (written with its Boston offset). */
async function listAt(fetchFn: typeof fetch, instant: string) {
  return serviceWith(fetchFn).listLibraries({ ...newYorkNow(new Date(instant)), size: 1 });
}

describe("library feed: which libraries", () => {
  it("lists the libraries with a room booked on Harvard Library's LibCal, with their slugs, places and addresses", async () => {
    const { libraries } = await listAt(feedFetch(), "2026-11-13T14:37:00-05:00");

    // Lamont (no booking links), Gutman (its own system), HKS (EMS) and the rest book no room on LibCal.
    expect(libraries.map(({ slug, name, lat, lng, address }) => ({ slug, name, lat, lng, address }))).toEqual([
      {
        slug: "cabot-science-library",
        name: "Cabot Science Library",
        lat: 42.376237,
        lng: -71.11624,
        address: "1 Oxford Street, Cambridge, MA 02138",
      },
      {
        slug: "harvard-yenching-library",
        name: "Harvard-Yenching Library",
        lat: 42.377627,
        lng: -71.113861,
        address: "2 Divinity Avenue, Cambridge, MA 02138",
      },
      {
        slug: "loeb-music-library",
        name: "Loeb Music Library",
        lat: 42.376894,
        lng: -71.116936,
        address: "3 Oxford Street, Cambridge, MA 02138",
      },
      {
        slug: "tozzer-library",
        name: "Tozzer Library",
        lat: 42.378505,
        lng: -71.114781,
        address: "21 Divinity Avenue, Cambridge, MA 02138",
      },
      {
        slug: "widener-library",
        name: "Widener Library",
        lat: 42.373431,
        lng: -71.116519,
        address: "1 Harvard Yard, Cambridge, MA 02138",
      },
    ]);
  });

  it("leaves out a library whose rooms are booked on another LibCal site, as Countway's are", async () => {
    const libraries = JSON.parse(recorded.libraries);
    const rooms = JSON.parse(recorded.rooms);
    libraries.push({ ...libraries.find((l: { id: string }) => l.id === "131"), id: "9001", name: "Countway Library" });
    rooms.results.items.push({
      ...rooms.results.items[0],
      library: "9001",
      booking_link: "https://libcal.countway.harvard.edu/reserve/study-rooms",
    });

    const list = await listAt(
      feedFetch({ libraries: JSON.stringify(libraries), rooms: JSON.stringify(rooms) }),
      "2026-11-13T14:37:00-05:00",
    );

    expect(list.libraries.map((library) => library.name)).not.toContain("Countway Library");
    expect(list.libraries).toHaveLength(5);
  });
});

describe("library feed: when a fetch fails", () => {
  const failures = {
    "the libraries answer with an error": { libraries: 503 },
    "LibCal's hours answer with an error": { hours: 500 },
    "the rooms aren't JSON": { rooms: "<!DOCTYPE html><title>Maintenance</title>" },
    "the libraries have an unexpected shape": { libraries: '{"message":"Not found"}' },
    "a time can't be read": { libraries: recorded.libraries.replaceAll('"from":"9am"', '"from":"nine"') },
    "no library books rooms on LibCal": { rooms: '{"results":{"items":[],"totalCount":0}}' },
  };

  it.each(Object.entries(failures))("keeps the last good copy when %s", async (_, answers) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    let fetchNow = feedFetch();
    const service = serviceWith((input, init) => fetchNow(input, init));
    const query = { ...newYorkNow(new Date("2026-11-13T14:37:00-05:00")), size: 1 };
    const good = await service.listLibraries(query);

    fetchNow = feedFetch(answers);
    const later = await service.listLibraries(query);

    expect(later.libraries).toEqual(good.libraries);
    expect(later.libraries).toHaveLength(5);
  });

  it("ignores LibCal hours it can't read for locations that aren't listed", async () => {
    const grid = JSON.parse(recorded.hours);
    grid.locations.find((l: { lid: number }) => l.lid === 8209).weeks[0].Monday.times = { status: "open", hours: [] };

    const { libraries } = await listAt(feedFetch({ hours: JSON.stringify(grid) }), "2026-11-13T14:37:00-05:00");

    expect(libraries).toHaveLength(5); // 8209 is the Arnold Arboretum's library, which books no rooms
  });

  it("fails when no fetch has worked yet, so the page can say so", async () => {
    await expect(listAt(feedFetch({ libraries: 503 }), "2026-11-13T14:37:00-05:00")).rejects.toThrow(/503/);
    await expect(listAt(feedFetch({ rooms: "<html>" }), "2026-11-13T14:37:00-05:00")).rejects.toThrow();
  });
});

describe("library feed: hours", () => {
  const hours = (slug: string, date: string) => feedPlaces(libraryFeedLoader(feedFetch())).hours(slug, date);

  it("takes this week's hours from the feed and later weeks' from LibCal, in 24-hour time", async () => {
    expect(await hours("tozzer-library", "2026-11-13")).toEqual({ open: "09:00", close: "17:00" }); // "9am - 5pm"
    expect(await hours("widener-library", "2026-11-14")).toEqual({ open: "09:00", close: "17:00" });
    expect(await hours("tozzer-library", "2026-11-16")).toEqual({ open: "09:00", close: "17:00" }); // next week
    expect(await hours("loeb-music-library", "2026-12-12")).toEqual({ open: "12:00", close: "17:00" }); // in 5 weeks
  });

  it("reads open from midnight, closing at midnight and open 24 hours", async () => {
    expect(await hours("cabot-science-library", "2026-11-13")).toEqual({ open: "00:00", close: "22:00" }); // "12am - 10pm"
    expect(await hours("cabot-science-library", "2026-11-08")).toEqual({ open: "10:00", close: "24:00" }); // "10am - 12am"
    expect(await hours("cabot-science-library", "2026-11-16")).toEqual({ open: "00:00", close: "24:00" }); // "24hours"
  });

  it("reads closed days as closed all day", async () => {
    expect(await hours("tozzer-library", "2026-11-14")).toBeNull(); // Saturday
    expect(await hours("harvard-yenching-library", "2026-11-11")).toBeNull(); // Veterans Day
    expect(await hours("cabot-science-library", "2026-11-26")).toBeNull(); // Thanksgiving, from LibCal
    expect(await hours("cabot-science-library", "2027-01-04")).toBeNull(); // beyond LibCal's 5 weeks
  });

  it("gives the home page today's hours, and when a closed library next opens past the feed's week", async () => {
    // Friday 6 PM: Tozzer has closed and is closed Saturday and Sunday; Cabot and Widener are still open.
    const { libraries } = await listAt(feedFetch(), "2026-11-13T18:00:00-05:00");

    expect(libraries).toMatchObject([
      { name: "Cabot Science Library", open: true, hours: "12 AM – 10 PM" },
      { name: "Harvard-Yenching Library", open: false, hours: "Closed · opens tomorrow 12 PM" },
      { name: "Loeb Music Library", open: false, hours: "Closed · opens tomorrow 12 PM" },
      { name: "Tozzer Library", open: false, hours: "Closed · opens Monday 9 AM" },
      { name: "Widener Library", open: true, hours: "9 AM – 7 PM" },
    ]);
  });
});
