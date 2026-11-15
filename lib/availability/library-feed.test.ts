import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeRooms } from "./fake-source";
import { feedPlaces, libraryFeedLoader, withFeedDetails } from "./library-feed";
import { createAvailabilityService, newYorkNow } from "./service";

// Real responses recorded on Friday 13 November 2026 (the week of Sunday 8 November):
// - https://library.harvard.edu/api/v1/library/rooms?_format=json
// - https://libcal.library.harvard.edu/widget/hours/grid?iid=4167&format=json&weeks=5&systemTime=0
// - library-feed-rooms.json: https://library.harvard.edu/api/v1/rooms?_format=json (matched to LibCal's rooms in
//   libcal.test.ts)
const recorded = {
  libraries: fixture("library-feed-libraries.json"),
  hours: fixture("libcal-hours-grid.json"),
  rooms: fixture("library-feed-rooms.json"),
};

function fixture(name: string) {
  return readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
}

afterEach(() => {
  vi.restoreAllMocks();
});

const PATHS: Record<string, keyof typeof recorded> = {
  "/api/v1/library/rooms": "libraries",
  "/widget/hours/grid": "hours",
  "/api/v1/rooms": "rooms",
};

/** A fetch that answers the feed's URLs with the recorded responses, or with the body or error status given. */
function feedFetch(answers: Partial<Record<keyof typeof recorded, string | number>> = {}): typeof fetch {
  return async (input) => {
    const key = PATHS[new URL(String(input)).pathname];
    const answer = answers[key] ?? recorded[key];
    return typeof answer === "number" ? new Response("Server error", { status: answer }) : new Response(answer);
  };
}

/** A stand-in for LibCal's say on which libraries have rooms (the real one is tested in libcal.test.ts). */
const onLibCal = async (slug: string) =>
  ["cabot-science-library", "harvard-yenching-library", "loeb-music-library", "tozzer-library", "widener-library"].includes(
    slug,
  );

/**
 * The service on live places from the feed (fetched with the given fetch), for those five and the libraries with rooms
 * in the feed, and fake rooms.
 */
function serviceWith(fetchFn: typeof fetch) {
  return createAvailabilityService({ ...feedPlaces(libraryFeedLoader(fetchFn), onLibCal), ...fakeRooms });
}

/** Lists libraries as seen at a moment in time (written with its Boston offset). */
async function listAt(fetchFn: typeof fetch, instant: string) {
  return serviceWith(fetchFn).listLibraries({ ...newYorkNow(new Date(instant)), size: 1 });
}

describe("library feed: which libraries", () => {
  it("lists the feed's libraries that LibCal says have rooms, or else have rooms in the feed, with their places", async () => {
    const { libraries } = await listAt(feedFetch(), "2026-11-13T14:37:00-05:00");

    // Divinity, Ernst Mayr, Gutman, HKS and Lamont have group or independent study rooms in the feed; Baker, Botany,
    // Fine Arts and Fung have none, and LibCal doesn't say they have rooms.
    expect(libraries.map(({ slug, name, lat, lng, address }) => ({ slug, name, lat, lng, address }))).toEqual([
      {
        slug: "cabot-science-library",
        name: "Cabot Science Library",
        lat: 42.376237,
        lng: -71.11624,
        address: "1 Oxford Street, Cambridge, MA 02138",
      },
      {
        slug: "ernst-mayr-library",
        name: "Ernst Mayr Library",
        lat: 42.378859,
        lng: -71.115751,
        address: "26 Oxford Street, Cambridge, MA 02138",
      },
      {
        slug: "gutman-library",
        name: "Gutman Library",
        lat: 42.374891,
        lng: -71.121747,
        address: "6 Appian Way, Cambridge, MA 02138",
      },
      {
        slug: "harvard-divinity-school-library",
        name: "Harvard Divinity School Library",
        lat: 42.379677,
        lng: -71.113074,
        address: "45 Francis Avenue, Cambridge, MA 02138",
      },
      {
        slug: "harvard-yenching-library",
        name: "Harvard-Yenching Library",
        lat: 42.377627,
        lng: -71.113861,
        address: "2 Divinity Avenue, Cambridge, MA 02138",
      },
      {
        slug: "hks-library-and-research-services",
        name: "HKS Library and Research Services",
        lat: 42.370971,
        lng: -71.121952,
        address: "79 JFK Street, Cambridge, MA 02138",
      },
      {
        slug: "lamont-library",
        name: "Lamont Library",
        lat: 42.372767,
        lng: -71.115481,
        address: "1 Harvard Yard, Cambridge, MA 02138",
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
});

describe("library feed: when a fetch fails", () => {
  const failures = {
    "the libraries answer with an error": { libraries: 503 },
    "LibCal's hours answer with an error": { hours: 500 },
    "the libraries aren't JSON": { libraries: "<!DOCTYPE html><title>Maintenance</title>" },
    "the libraries have an unexpected shape": { libraries: '{"message":"Not found"}' },
    "a time can't be read": { libraries: recorded.libraries.replaceAll('"from":"9am"', '"from":"nine"') },
    "the feed lists no libraries": { libraries: "[]" },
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
    expect(later.libraries).toHaveLength(10);
  });

  it("ignores LibCal hours it can't read for locations that aren't listed", async () => {
    const grid = JSON.parse(recorded.hours);
    grid.locations.find((l: { lid: number }) => l.lid === 8209).weeks[0].Monday.times = { status: "open", hours: [] };

    const { libraries } = await listAt(feedFetch({ hours: JSON.stringify(grid) }), "2026-11-13T14:37:00-05:00");

    expect(libraries).toHaveLength(10); // 8209 is the Arnold Arboretum's library, which books no rooms
  });

  it("fails when no fetch has worked yet, so the page can say so", async () => {
    await expect(listAt(feedFetch({ libraries: 503 }), "2026-11-13T14:37:00-05:00")).rejects.toThrow(/503/);
    await expect(listAt(feedFetch({ hours: "<html>" }), "2026-11-13T14:37:00-05:00")).rejects.toThrow();
  });
});

describe("library feed: rooms not on LibCal", () => {
  type Space = { name: string; seats: string | null; booking_link: string | null };

  /** Gutman's rooms from the feed's recorded rooms, with HGSE Group Study Room (133), booked elsewhere, edited. */
  async function gutmanRooms(edit: (room133: Space) => void) {
    const feed = JSON.parse(recorded.rooms);
    edit(feed.results.items.find((space: Space) => space.name === "HGSE Group Study Room (133)"));
    const load = libraryFeedLoader(feedFetch({ rooms: JSON.stringify(feed) }));
    return (await withFeedDetails(fakeRooms, load, onLibCal).rooms("gutman-library", "2026-11-13"))!.rooms;
  }
  const room133 = <T extends { name: string }>(rooms: T[]) =>
    rooms.find((room) => room.name === "HGSE Group Study Room (133)");

  it("keeps a booking link that is an absolute http(s) address", async () => {
    expect(room133(await gutmanRooms(() => {}))).toMatchObject({
      access: "book-elsewhere",
      bookingUrl: "https://reservations.gse.harvard.edu/",
    });
  });

  it.each(["reservations.gse.harvard.edu", "javascript:alert(1)", "/reservations"])(
    "reads a reservable room whose booking link is %j as reserved through staff, with no link",
    async (link) => {
      const room = room133(await gutmanRooms((space) => (space.booking_link = link)));

      expect(room).toMatchObject({ access: "ask-staff" });
      expect(room!.bookingUrl).toBeUndefined();
    },
  );

  it.each([null, "6-8", "0", "4.5"])("leaves out a room whose seats are %j, keeping the rest", async (seats) => {
    const rooms = await gutmanRooms((space) => (space.seats = seats));

    expect(room133(rooms)).toBeUndefined();
    expect(rooms.map((room) => room.capacity)).toEqual([6, 6, 6]);
  });
});

describe("library feed: hours", () => {
  const hours = (slug: string, date: string) => feedPlaces(libraryFeedLoader(feedFetch()), onLibCal).hours(slug, date);

  it("takes this week's hours from the feed and later weeks' from LibCal, in 24-hour time", async () => {
    expect(await hours("tozzer-library", "2026-11-13")).toEqual({ open: "09:00", close: "17:00" }); // "9am - 5pm"
    expect(await hours("widener-library", "2026-11-14")).toEqual({ open: "09:00", close: "17:00" });
    expect(await hours("tozzer-library", "2026-11-16")).toEqual({ open: "09:00", close: "17:00" }); // next week
    expect(await hours("loeb-music-library", "2026-12-12")).toEqual({ open: "12:00", close: "17:00" }); // in 5 weeks
  });

  it("takes the hours of libraries not on LibCal the same way", async () => {
    // This week's from the feed.
    expect(await hours("lamont-library", "2026-11-13")).toEqual({ open: "00:00", close: "22:00" }); // "12am - 10pm"
    expect(await hours("gutman-library", "2026-11-13")).toEqual({ open: "09:00", close: "17:00" });
    expect(await hours("hks-library-and-research-services", "2026-11-14")).toEqual({ open: "07:00", close: "23:00" });
    expect(await hours("ernst-mayr-library", "2026-11-14")).toBeNull(); // Saturday
    // Later weeks' from LibCal's hours grid.
    expect(await hours("lamont-library", "2026-11-21")).toEqual({ open: "11:00", close: "22:00" });
    expect(await hours("lamont-library", "2026-11-26")).toBeNull(); // Thanksgiving
    expect(await hours("gutman-library", "2026-11-15")).toEqual({ open: "13:00", close: "21:00" }); // "2nd Floor Library Services"
    expect(await hours("hks-library-and-research-services", "2026-11-21")).toEqual({ open: "07:00", close: "15:00" });
    expect(await hours("ernst-mayr-library", "2026-12-07")).toEqual({ open: "09:00", close: "17:00" }); // in 4 weeks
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
    // Friday 6 PM: Tozzer and Ernst Mayr have closed and are closed Saturday and Sunday, and Gutman is closed Saturday;
    // Cabot, HKS, Lamont and Widener are still open.
    const { libraries } = await listAt(feedFetch(), "2026-11-13T18:00:00-05:00");

    expect(libraries).toMatchObject([
      { name: "Cabot Science Library", open: true, hours: "12 AM – 10 PM" },
      { name: "Ernst Mayr Library", open: false, hours: "Closed · opens Monday 9 AM" },
      { name: "Gutman Library", open: false, hours: "Closed · opens Sunday 1 PM" }, // from LibCal's hours
      { name: "Harvard Divinity School Library", open: false, hours: "Closed · opens tomorrow 12 PM" },
      { name: "Harvard-Yenching Library", open: false, hours: "Closed · opens tomorrow 12 PM" },
      { name: "HKS Library and Research Services", open: true, hours: "7 AM – 11 PM" },
      { name: "Lamont Library", open: true, hours: "12 AM – 10 PM" },
      { name: "Loeb Music Library", open: false, hours: "Closed · opens tomorrow 12 PM" },
      { name: "Tozzer Library", open: false, hours: "Closed · opens Monday 9 AM" },
      { name: "Widener Library", open: true, hours: "9 AM – 7 PM" },
    ]);
  });
});
