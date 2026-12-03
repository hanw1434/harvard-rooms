import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { siteConfig } from "../site-config";
import { slotRuns } from "../time";
import { hasLibCalRooms, libcalClient, libcalRooms } from "./libcal";
import { feedPlaces, libraryFeedLoader, withFeedDetails } from "./library-feed";
import { withLastGood } from "./safeguard";
import { createAvailabilityService, newYorkNow, type Slot } from "./service";

// Real responses from Harvard Library's LibCal, recorded on Friday 13 November 2026 between 3:15 and 3:50 PM with no
// Referer. To re-record, ask for what libcal.ts asks for:
// - libcal-locations.html: https://libcal.library.harvard.edu/r/accessible
// - libcal-rooms-<location>.html: https://libcal.library.harvard.edu/r/search?m=s&lid=<lid>&gid=0&capacity=0
// - libcal-booking-window.html: https://libcal.library.harvard.edu/r/search?m=t&lid=2521&gid=0&capacity=0&date=<today
//   plus 28 days>&start=10:00&end=11:00
// - libcal-availability-<location>-<date>.html:
//   https://libcal.library.harvard.edu/r/accessible/availability?lid=<lid>&zone=0&gid=0&capacity=0&space=0&date=<date>
// Three were recorded at equivalent addresses LibCal serves the same page for: the locations with
// "?lid=2521&gid=4256", Cabot's rooms at "/r/search/cabotlibrary?…&search=", the window with date=2026-12-10.
// Recorded later that day, between 8:20 and 8:28 PM (8 requests, at least 11 s apart): the Divinity, Yenching and
// Loeb rooms pages, and these rooms' pages:
// - libcal-space-<room>.html: https://libcal.library.harvard.edu/space/<room id>
// The library feed's fixtures are listed in library-feed.test.ts.
const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");

const CABOT = 2521;
const DIVINITY = 3541;
const YENCHING = 14562;
const TOZZER = 17347;
const LOEB = 22888;
const FINE_ARTS = 14422;

const recorded = {
  feedLibraries: fixture("library-feed-libraries.json"),
  feedHours: fixture("libcal-hours-grid.json"),
  feedRooms: fixture("library-feed-rooms.json"),
  locations: fixture("libcal-locations.html"),
  window: fixture("libcal-booking-window.html"),
  rooms: {
    [CABOT]: fixture("libcal-rooms-cabot.html"),
    [DIVINITY]: fixture("libcal-rooms-divinity.html"),
    [YENCHING]: fixture("libcal-rooms-yenching.html"),
    [TOZZER]: fixture("libcal-rooms-tozzer.html"),
    [LOEB]: fixture("libcal-rooms-loeb.html"),
    [FINE_ARTS]: fixture("libcal-rooms-fine-arts.html"), // only seats, so no rooms
  } as Record<number, string>,
  /** Rooms' own pages, by room id. */
  spaces: {
    16682: fixture("libcal-space-cabot-media-studio-a.html"),
    16683: fixture("libcal-space-cabot-media-studio-b.html"),
    23002: fixture("libcal-space-divinity-g57.html"),
    133892: fixture("libcal-space-yenching-multimedia-202.html"),
  } as Record<string, string>,
  availability: {
    [`${CABOT} 2026-11-13`]: fixture("libcal-availability-cabot-2026-11-13.html"), // at 3:48 PM
    [`${TOZZER} 2026-11-14`]: fixture("libcal-availability-tozzer-2026-11-14.html"), // Saturday: closed
    [`${TOZZER} 2026-11-16`]: fixture("libcal-availability-tozzer-2026-11-16.html"),
  } as Record<string, string>,
};

/** A request as the fetch below sees it. */
type Request = { url: URL; headers: Headers };

/**
 * A fetch that answers the library feed's and LibCal's URLs with the recorded responses. `answer` can give another
 * body, or an error status, for a request. Locations without a recorded rooms page get Tozzer's as a stand-in, rooms
 * without a recorded page get Divinity's G57's, and dates without recorded availability get the closed day's page,
 * which lists no free times.
 */
function liveFetch(answer: (request: Request) => string | number | undefined = () => undefined): typeof fetch {
  return async (input, init) => {
    const request = { url: new URL(String(input)), headers: new Headers(init?.headers) };
    const body = answer(request) ?? recordedAnswer(request);
    return typeof body === "number" ? new Response("Server error", { status: body }) : new Response(body);
  };
}

function recordedAnswer({ url }: Request): string {
  const lid = Number(url.searchParams.get("lid"));
  const space = /^\/space\/(\d+)$/.exec(url.pathname)?.[1];
  if (space) return recorded.spaces[space] ?? recorded.spaces[23002]; // Divinity's G57
  switch (url.pathname) {
    case "/api/v1/library/rooms":
      return recorded.feedLibraries;
    case "/widget/hours/grid":
      return recorded.feedHours;
    case "/api/v1/rooms":
      return recorded.feedRooms;
    case "/r/accessible":
      return recorded.locations;
    case "/r/search":
      if (url.searchParams.get("m") === "t") return recorded.window;
      return recorded.rooms[lid] ?? recorded.rooms[TOZZER];
    case "/r/accessible/availability":
      return (
        recorded.availability[`${lid} ${url.searchParams.get("date")}`] ??
        recorded.availability[`${TOZZER} 2026-11-14`]
      );
  }
  throw new Error(`Unexpected request: ${url}`);
}

/**
 * The service on live places from the library feed and live rooms from LibCal, with details from the feed's rooms,
 * all fetched with the given fetch, and LibCal's last good availability kept as in index.ts.
 * (index.ts also guards each site, which safeguard.test.ts covers.)
 */
function serviceWith(fetchFn: typeof fetch) {
  const sites = siteConfig.libcalSites.map((site) => withLastGood(libcalClient(site, fetchFn)));
  const feed = libraryFeedLoader(fetchFn);
  const onLibCal = hasLibCalRooms(sites);
  return createAvailabilityService({
    ...feedPlaces(feed, onLibCal),
    ...withFeedDetails(libcalRooms(sites), feed, onLibCal),
  });
}

/** One library's rooms as seen at a moment in time (written with its Boston offset). */
async function roomsAt(slug: string, instant: string, fetchFn = liveFetch()) {
  return (await serviceWith(fetchFn).listRooms(slug, { ...newYorkNow(new Date(instant)), size: 1 }))!;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("LibCal rooms", () => {
  it("lists a library's rooms with their capacity, category and booking page for the date", async () => {
    const { rooms } = await roomsAt("tozzer-library", "2026-11-16T09:00:00-05:00");

    // HUNAP Carrels, also at Tozzer, is booked by the seat, so it isn't a room.
    expect(rooms).toMatchObject([
      {
        id: "153722",
        name: "Study Room A - Tozzer",
        capacity: 6, // the feed says 4 seats, but LibCal's capacity is what a booking allows
        type: "Study Rooms",
        bookingUrl: "https://libcal.library.harvard.edu/r/accessible/availability?lid=17347&zone=0&gid=0&capacity=0&space=153722&date=2026-11-16",
      },
      {
        id: "153723",
        name: "Study Room B - Tozzer",
        capacity: 6,
        type: "Study Rooms",
        bookingUrl: "https://libcal.library.harvard.edu/r/accessible/availability?lid=17347&zone=0&gid=0&capacity=0&space=153723&date=2026-11-16",
      },
      {
        id: "166340",
        name: "Tozzer Library Seminar Room",
        capacity: 8,
        type: "Tozzer Library Seminar Room",
        bookingUrl: "https://libcal.library.harvard.edu/r/accessible/availability?lid=17347&zone=0&gid=0&capacity=0&space=166340&date=2026-11-16",
      },
    ]);
  });

  it("keeps LibCal's thumbnails, and has no floors, noise or amenities, when the feed's rooms are down", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const feedRoomsDown = liveFetch(({ url }) => (url.pathname === "/api/v1/rooms" ? 503 : undefined));
    const { rooms } = await roomsAt("cabot-science-library", "2026-11-13T16:05:00-05:00", feedRoomsDown);
    const photo = (name: string) => rooms.find((room) => room.name === name)?.photoUrl;

    expect(rooms).toHaveLength(17); // and the two Media Studios, which are hidden
    expect(rooms.filter((room) => room.floor || room.noise || room.amenities)).toEqual([]); // LibCal has none
    expect(photo("Chat Booth A (Room #LL00.10)")).toBe(
      "https://libapps.s3.amazonaws.com/customers/61/images/cabot-ll00.30-chatc-01_0.jpg", // given as "//libapps…"
    );
    expect(photo("Video Conference Room (Room #L107)")).toBe(
      "https://libapps.s3.amazonaws.com/customers/61/images/videoconference.jpg",
    );
    expect(photo("Group Study Room (Room #L202)")).toBeUndefined(); // LibCal's stand-in picture
  });
});

describe("LibCal eligibility", () => {
  const LIBRARIES = [
    "cabot-science-library",
    "harvard-divinity-school-library",
    "harvard-yenching-library",
    "loeb-music-library",
    "tozzer-library",
  ];

  // Six rooms cut short have no recorded page of their own (Chat Booth C, the Ice Cube, the Video Conference Room and
  // Tozzer's three), so they read G57's stand-in here; eligibility.test.ts has real text like theirs.
  it("hides Cabot's Media Studios, which LibCal books only by a request staff approve, and shows the rest untagged", async () => {
    const lists = await Promise.all(LIBRARIES.map((slug) => roomsAt(slug, "2026-11-13T16:05:00-05:00")));

    expect(lists.map(({ rooms }) => rooms.length)).toEqual([17, 3, 3, 3, 3]);
    expect(lists[0].rooms.map((room) => room.name)).not.toContainEqual(expect.stringMatching(/Media Studio/));
    expect(new Set(lists.flatMap(({ rooms }) => rooms.map((room) => room.eligibility)))).toEqual(new Set([null]));
  });

  it("reads each room's description from the rooms list, or from the room's own page when the list cuts it short", async () => {
    const description = async (slug: string, name: string) =>
      (await roomsAt(slug, "2026-11-13T16:05:00-05:00")).rooms.find((room) => room.name === name)?.description;

    expect(await description("harvard-divinity-school-library", "Group Study Space - G57")).toBe(
      "Whiteboard\nOutlets\nFood is not allowed in the group study rooms.\nCovered drinks are allowed.",
    );
    // The list ends "… Genesis, Mega..."
    expect(await description("harvard-yenching-library", "Multimedia Room 202")).toMatch(
      /Game Boy, and GBA\. Please stop by the Circulation Desk on your way upstairs for the room key\./,
    );
    expect(await description("loeb-music-library", "Listening Room 1")).toBeUndefined();
  });

  it("asks for a room's own page only when the rooms list cuts its description short", async () => {
    const asked: Request[] = [];
    await libcalClient(siteConfig.libcalSites[0], liveFetch((request) => void asked.push(request))).rooms(CABOT);

    // Chat Booth C, Ice Cube, the two Media Studios and the Video Conference Room, of Cabot's 19 rooms.
    expect(asked.map(({ url }) => url.pathname)).toEqual([
      "/r/search",
      "/space/16715",
      "/space/16712",
      "/space/16682",
      "/space/16683",
      "/space/16680",
    ]);
  });
});

/** Slots as a strip: the first slot's start, then "." for each free slot and "x" for each other, e.g. "09:00 ...x". */
const strip = (slots: Slot[]) =>
  slots.length ? `${slots[0].start} ${slots.map((slot) => (slot.free ? "." : "x")).join("")}` : "";

/** The free runs in a room's slots: ["18:00–20:30", "21:30–22:00"]. */
const freeRuns = (slots: Slot[]) =>
  slotRuns(slots)
    .filter((run) => run.free)
    .map((run) => `${run.start}–${run.end}`);

describe("LibCal availability", () => {
  it("reads the 15-minute slots LibCal lists as free; the rest of the open hours are booked or unavailable", async () => {
    const { rooms } = await roomsAt("tozzer-library", "2026-11-16T09:00:00-05:00");

    // Monday 9 AM – 5 PM, all free but the last 15 minutes, too short for the rooms' 30-minute minimum.
    expect(rooms.map((room) => strip(room.slots))).toEqual([
      "09:00 ...............................x",
      "09:00 ...............................x",
      "09:00 ...............................x",
    ]);
    expect(rooms.map((room) => room.nextAvailable)).toEqual(Array(3).fill({ date: "2026-11-16", time: "09:00" }));
  });

  it("reads a busy day, with times already past as not free, and counts the rooms free now", async () => {
    // Recorded at 3:48 PM; at 4:05 PM four rooms are free.
    const { library, rooms } = await roomsAt("cabot-science-library", "2026-11-13T16:05:00-05:00");

    expect(library.freeNow).toBe(4);
    expect(rooms.filter((room) => room.freeNow).map((room) => room.name)).toEqual([
      "Chat Booth A (Room #LL00.10)",
      "Group Study Room (Room #L202)",
      "Group Study Room (Room #LL09)",
      "Group Study Room (Room #LL10)",
    ]);
    const iceCube = rooms.find((room) => room.name === "Ice Cube (Room #103)")!;
    expect(iceCube.slots[0]).toEqual({ start: "00:00", free: false }); // Cabot opened at midnight
    expect(freeRuns(iceCube.slots)).toEqual(["18:00–20:30", "21:30–22:00"]);
    expect(iceCube.nextAvailable).toEqual({ date: "2026-11-13", time: "18:00" });
  });

  it("has no slots on a day the library is closed, and looks ahead to when it opens", async () => {
    const { rooms } = await roomsAt("tozzer-library", "2026-11-14T10:00:00-05:00"); // Saturday

    expect(rooms.map((room) => room.slots)).toEqual([[], [], []]);
    // Tozzer is closed Sunday too; Monday's availability is the recorded one.
    expect(rooms.map((room) => room.nextAvailable)).toEqual(Array(3).fill({ date: "2026-11-16", time: "09:00" }));
  });

  it("asks LibCal's public availability page for the location and date, with no Referer", async () => {
    const asked: Request[] = [];
    await roomsAt("tozzer-library", "2026-11-16T09:00:00-05:00", liveFetch((request) => void asked.push(request)));

    const availability = asked.filter(({ url }) => url.pathname === "/r/accessible/availability");
    expect(availability.map(({ url }) => url.search)).toEqual([
      "?lid=17347&zone=0&gid=0&capacity=0&space=0&date=2026-11-16",
    ]);
    const libcal = asked.filter(({ url }) => url.hostname === "libcal.library.harvard.edu");
    expect(new Set(libcal.map(({ headers }) => [...headers.keys()].join()))).toEqual(new Set(["user-agent"]));
    expect(new Set(libcal.map(({ headers }) => headers.get("User-Agent")))).toEqual(
      new Set(["StudyRooms/0.1 (unofficial)"]),
    );
  });

  it("splits a free slot longer than 15 minutes into 15-minute steps", async () => {
    const checkbox = (start: string, end: string) =>
      `<input type="checkbox" class="booking-checkbox" data-eid="153722" data-start="${start}" data-end="${end}">`;
    const page = `<form id="s-lc-eq-filters-form"></form>
      ${checkbox("2026-11-16 09:00:00", "2026-11-16 10:00:00")}
      ${checkbox("2026-11-16 11:00:00", "2026-11-16 11:15:00")}`;

    const { rooms } = await roomsAt(
      "tozzer-library",
      "2026-11-16T09:00:00-05:00",
      liveFetch(({ url }) => (url.pathname === "/r/accessible/availability" ? page : undefined)),
    );

    expect(freeRuns(rooms.find((room) => room.id === "153722")!.slots)).toEqual(["09:00–10:00", "11:00–11:15"]);
  });
});

/** Libraries as seen at a moment in time (written with its Boston offset). */
async function librariesAt(instant: string, fetchFn = liveFetch()) {
  return serviceWith(fetchFn).listLibraries({ ...newYorkNow(new Date(instant)), size: 1 });
}

describe("LibCal libraries", () => {
  it("lists each LibCal location with rooms, and each other library with rooms in the feed, at the feed's place", async () => {
    const { libraries, missingLibraries, stale } = await librariesAt("2026-11-13T16:05:00-05:00");

    expect({ missingLibraries, stale }).toEqual({ missingLibraries: false, stale: false });
    // Fine Arts books only seats on LibCal, and its spaces in the feed are an open space and a carrel. Widener's old
    // LibCal location (14253) is no longer on LibCal's location menu, and Widener, Botany, Baker and Fung have no
    // group or independent study rooms in the feed. Lamont, Gutman, HKS and Ernst Mayr have, and were never LibCal
    // locations.
    expect(libraries.map(({ slug, name, address }) => ({ slug, name, address }))).toEqual([
      { slug: "cabot-science-library", name: "Cabot Science Library", address: "1 Oxford Street, Cambridge, MA 02138" },
      { slug: "ernst-mayr-library", name: "Ernst Mayr Library", address: "26 Oxford Street, Cambridge, MA 02138" },
      { slug: "gutman-library", name: "Gutman Library", address: "6 Appian Way, Cambridge, MA 02138" },
      {
        slug: "harvard-divinity-school-library",
        name: "Harvard Divinity School Library",
        address: "45 Francis Avenue, Cambridge, MA 02138",
      },
      {
        slug: "harvard-yenching-library",
        name: "Harvard-Yenching Library",
        address: "2 Divinity Avenue, Cambridge, MA 02138",
      },
      {
        slug: "hks-library-and-research-services",
        name: "HKS Library and Research Services",
        address: "79 JFK Street, Cambridge, MA 02138",
      },
      { slug: "lamont-library", name: "Lamont Library", address: "1 Harvard Yard, Cambridge, MA 02138" },
      { slug: "loeb-music-library", name: "Loeb Music Library", address: "3 Oxford Street, Cambridge, MA 02138" },
      { slug: "tozzer-library", name: "Tozzer Library", address: "21 Divinity Avenue, Cambridge, MA 02138" },
    ]);
  });

  it("leaves out a LibCal location the library feed doesn't list, without asking for its rooms", async () => {
    const asked: Request[] = [];
    const { libraries } = await librariesAt(
      "2026-11-13T16:05:00-05:00",
      liveFetch((request) => void asked.push(request)),
    );

    // The Archives and Special Collections Reading Room (lid 16568) is in Houghton Library, which the feed lacks.
    expect(libraries.map((library) => library.name)).not.toContain("Archives and Special Collections Reading Room");
    expect(asked.filter(({ url }) => url.searchParams.get("lid") === "16568")).toEqual([]);
  });
});

describe("LibCal booking window", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("offers dates up to the last one LibCal takes bookings for", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-13T15:37:00-05:00") });
    const asked: Request[] = [];
    const service = serviceWith(liveFetch((request) => void asked.push(request)));

    // "No bookings are possible after Friday, November 27, 2026."
    expect(await service.bookableDates("2026-11-13")).toEqual({ first: "2026-11-13", last: "2026-11-27" });
    // Asked of the first location, Cabot, for a date four weeks on.
    expect(asked.filter(({ url }) => url.searchParams.get("m") === "t").map(({ url }) => url.search)).toEqual([
      "?m=t&lid=2521&gid=0&capacity=0&date=2026-12-11&start=10:00&end=11:00",
    ]);
  });

  it("offers today only when LibCal's window can't be read", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const service = serviceWith(liveFetch(({ url }) => (url.searchParams.get("m") === "t" ? 503 : undefined)));

    expect(await service.bookableDates("2026-11-13")).toEqual({ first: "2026-11-13", last: "2026-11-13" });
    expect(error).toHaveBeenCalledOnce();
  });
});

describe("LibCal failures", () => {
  /** Answers Tozzer's availability page with the body or status given. */
  const tozzerAvailability =
    (body: string | number) =>
    ({ url }: Request) =>
      url.pathname === "/r/accessible/availability" && url.searchParams.get("lid") === String(TOZZER)
        ? body
        : undefined;

  const failures: Record<string, (request: Request) => string | number | undefined> = {
    "Tozzer's availability answers with an error": tozzerAvailability(503),
    "Tozzer's availability isn't the page it was": tozzerAvailability("<html>Maintenance</html>"),
    "Tozzer's availability has a slot it can't read": tozzerAvailability(
      '<form id="s-lc-eq-filters-form"></form><input class="booking-checkbox" data-eid="153722" data-start="Monday">',
    ),
    "Tozzer's rooms answer with an error": ({ url }) =>
      url.searchParams.get("lid") === String(TOZZER) && url.searchParams.get("m") === "s" ? 500 : undefined,
  };

  it.each(Object.entries(failures))("says Tozzer's rooms couldn't be loaded, and shows the rest as usual, when %s", async (_, answer) => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { libraries, fetchedAt } = await librariesAt("2026-11-13T16:05:00-05:00", liveFetch(answer));
    const tozzer = await roomsAt("tozzer-library", "2026-11-16T09:00:00-05:00", liveFetch(answer));

    expect(libraries.map(({ name, freeNow, roomsLoaded }) => ({ name, freeNow, roomsLoaded }))).toEqual([
      { name: "Cabot Science Library", freeNow: 4, roomsLoaded: true },
      { name: "Ernst Mayr Library", freeNow: 0, roomsLoaded: true },
      { name: "Gutman Library", freeNow: 0, roomsLoaded: true },
      { name: "Harvard Divinity School Library", freeNow: 0, roomsLoaded: true },
      { name: "Harvard-Yenching Library", freeNow: 0, roomsLoaded: true },
      { name: "HKS Library and Research Services", freeNow: 0, roomsLoaded: true },
      { name: "Lamont Library", freeNow: 0, roomsLoaded: true },
      { name: "Loeb Music Library", freeNow: 0, roomsLoaded: true },
      { name: "Tozzer Library", freeNow: 0, roomsLoaded: false },
    ]);
    expect(fetchedAt).not.toBeNull(); // the others'
    expect(tozzer).toMatchObject({ rooms: [], fetchedAt: null, stale: false, library: { roomsLoaded: false } });
    expect(error).toHaveBeenCalledWith(expect.stringMatching(/tozzer-library/), expect.any(Error));
  });

  it("serves a library's last good availability, marked stale with when it was fetched, while LibCal fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.useFakeTimers({ toFake: ["Date"] });
    let down = false;
    const service = serviceWith(
      liveFetch(({ url }) => (down && url.pathname === "/r/accessible/availability" ? 503 : undefined)),
    );
    const query = { ...newYorkNow(new Date("2026-11-16T09:00:00-05:00")), size: 1 };

    vi.setSystemTime("2026-11-16T09:00:00-05:00");
    const fresh = await service.listRooms("tozzer-library", query);
    vi.setSystemTime("2026-11-16T09:07:00-05:00");
    down = true;
    const kept = await service.listRooms("tozzer-library", query);

    expect(fresh).toMatchObject({ stale: false, fetchedAt: "2026-11-16T14:00:00.000Z" });
    expect(kept).toMatchObject({ stale: true, fetchedAt: "2026-11-16T14:00:00.000Z", library: { roomsLoaded: true } });
    expect(kept!.rooms).toEqual(fresh!.rooms);
    // A library with no good copy yet says its rooms couldn't be loaded.
    expect(await service.listRooms("cabot-science-library", query)).toMatchObject({ library: { roomsLoaded: false } });
    vi.useRealTimers();
  });

  it("gives up on a page LibCal doesn't answer after siteConfig.requestTimeout", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    // The signal of every request, as already timed out.
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(AbortSignal.abort(new DOMException("", "TimeoutError")));
    const hanging = liveFetch();
    const fetchFn: typeof fetch = (input, init) =>
      new URL(String(input)).pathname === "/r/accessible/availability"
        ? new Promise((_, reject) => {
            const signal = init!.signal!;
            if (signal.aborted) reject(signal.reason);
            signal.addEventListener("abort", () => reject(signal.reason));
          })
        : hanging(input, init);

    const tozzer = await roomsAt("tozzer-library", "2026-11-16T09:00:00-05:00", fetchFn);

    expect(timeout).toHaveBeenCalledWith(siteConfig.requestTimeout * 1000);
    expect(tozzer).toMatchObject({ rooms: [], library: { roomsLoaded: false } });
  });

  it.each([
    ["answers with an error", 500],
    ["isn't the page it was", "<html>Maintenance</html>"],
  ])("reads a room's cut-off description from the rooms list when its own page %s", async (_, body) => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchFn = liveFetch(({ url }) => (url.pathname === "/space/16682" ? body : undefined)); // Media Studio A
    const { rooms } = await roomsAt("cabot-science-library", "2026-11-13T16:05:00-05:00", fetchFn);

    // The approval wording is in the lost tail, so Studio A shows, untagged; Studio B is still hidden.
    expect(rooms).toHaveLength(18);
    expect(rooms.find((room) => room.id === "16682")).toMatchObject({
      name: "Media Studio A (Room #LL01)",
      eligibility: null,
      description: expect.stringMatching(/^Both studios include a camera .* so that the background of the video can be\.\.\.$/),
    });
    expect(rooms.map((room) => room.id)).not.toContain("16683");
    expect(error).toHaveBeenCalledWith(expect.stringMatching(/16682/), expect.any(Error));
  });

  it("fails when no LibCal site's locations can be read, so the page can say so", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchFn = liveFetch(({ url }) => (url.pathname === "/r/accessible" ? "<html>Maintenance</html>" : undefined));

    await expect(librariesAt("2026-11-13T16:05:00-05:00", fetchFn)).rejects.toThrow(/locations/);
  });
});

describe("rooms not on LibCal, from the library feed", () => {
  // Lamont, Gutman, HKS and Ernst Mayr book their rooms some other way, so their group and independent study rooms
  // come from the feed (fixtures/library-feed-rooms.json), with no slots.
  const FEED_LIBRARIES = ["lamont-library", "gutman-library", "hks-library-and-research-services", "ernst-mayr-library"];
  const GSE = "https://reservations.gse.harvard.edu/";
  const HKS = "https://hks.emscloudservice.com/web/Default.aspx";

  it("lists each one's rooms, how each is had and who may book it, asking LibCal for no availability", async () => {
    const asked: Request[] = [];
    const fetchFn = liveFetch((request) => void asked.push(request));
    const lists = [];
    for (const slug of FEED_LIBRARIES) lists.push(await roomsAt(slug, "2026-11-13T16:05:00-05:00", fetchFn));

    expect(
      lists.map(({ rooms }) =>
        rooms.map(({ name, capacity, access, bookingUrl, eligibility }) => [name, capacity, access, bookingUrl, eligibility]),
      ),
    ).toEqual([
      [
        ["Lamont 220 - Small Group Study Room", 6, "walk-in", undefined, null],
        ["Lamont 230 - Classroom", 25, "walk-in", undefined, null],
        ["Lamont 240 - Classroom", 25, "walk-in", undefined, null],
        ["Lamont B30A- Small Group Room Study", 10, "walk-in", undefined, null],
      ],
      [
        ["HGSE Group Study Room (133)", 6, "book-elsewhere", GSE, "HGSE students"],
        ["HGSE Group Study Room (134)", 6, "book-elsewhere", GSE, "HGSE students"],
        ["HGSE Group Study Room (226)", 6, "walk-in", undefined, null],
        ["HGSE Group Study Room (269)", 6, "walk-in", undefined, null],
      ],
      [
        ["HKS Student Group Study Room G-21A", 8, "book-elsewhere", HKS, "HKS affiliates"],
        ["HKS Student Group Study Room G-21B", 8, "book-elsewhere", HKS, "HKS students"],
        ["HKS Student Group Study Room G-24A", 5, "book-elsewhere", HKS, "HKS students"],
        ["HKS Student Group Study Room G-24B", 5, "book-elsewhere", HKS, "HKS students"],
      ],
      [
        ["Ernst Mayr Agassiz Room", 12, "ask-staff", undefined, null], // reservable, with no booking link
        ["Ernst Mayr Reference Room", 14, "walk-in", undefined, null],
      ],
    ]);
    // Listing libraries reads LibCal's locations and their rooms lists (cached for a day in index.ts), but no
    // availability is asked for, and no other site.
    expect(asked.filter(({ url }) => url.pathname === "/r/accessible/availability")).toEqual([]);
    expect(new Set(asked.map(({ url }) => url.hostname))).toEqual(new Set(["library.harvard.edu", "libcal.library.harvard.edu"]));
  });

  it("gives a room the feed's details, and what to know as its description; it is never free", async () => {
    const { library, rooms } = await roomsAt("lamont-library", "2026-11-13T16:05:00-05:00");

    expect(library).toMatchObject({ open: true, hours: "12 AM – 10 PM", freeNow: 0, walkIn: 4, bookElsewhere: 0 });
    expect(rooms.find((room) => room.name === "Lamont B30A- Small Group Room Study")).toMatchObject({
      id: "171",
      type: "Group Study Room",
      floor: "Lower Level",
      noise: "Conversational",
      amenities: ["Cafe onsite", "Couches / arm chairs", "Projector / digital display", "Whiteboards / chalkboards", "Tech loan"],
      photoUrl:
        "https://library.harvard.edu/sites/default/files/spacefinder/rooms/2018-06/Lamont%20B30A%20-%20plaque%20%28clean%29.jpg",
      description:
        "Students are welcome to use the space when empty - with the knowledge that those with reservations have precedence.\nThis room is only available evenings and weekends.",
      slots: [],
      freeNow: false,
      nextAvailable: null,
      longestFree: 0,
    });
  });

  it("reads a description's links as their words, with no space before the stop that follows", async () => {
    const { rooms } = await roomsAt("ernst-mayr-library", "2026-11-13T16:05:00-05:00");

    expect(rooms.find((room) => room.name === "Ernst Mayr Agassiz Room")?.description).toBe(
      [
        `Before reserving this space, confirm Ernst Mayr Library's weekly hours on Harvard Library's "Locations & Hours" page.`,
        "There is one power outlet within reach of the table.",
        "A water dispenser and a Keurig machine are available for use in the neighboring Reference Room.",
        "♿ This room is accessible for people using wheelchairs or other mobility devices. Find more details about accessible building information on the Harvard accessibility map.",
      ].join("\n"),
    );
  });

  it("counts each library's rooms as walk-in or booked elsewhere for the home page, none free", async () => {
    const { libraries } = await librariesAt("2026-11-13T16:05:00-05:00");
    const counts = (slug: string) => {
      const { freeNow, walkIn, bookElsewhere } = libraries.find((library) => library.slug === slug)!;
      return { freeNow, walkIn, bookElsewhere };
    };

    expect(FEED_LIBRARIES.map(counts)).toEqual([
      { freeNow: 0, walkIn: 4, bookElsewhere: 0 },
      { freeNow: 0, walkIn: 2, bookElsewhere: 2 },
      { freeNow: 0, walkIn: 0, bookElsewhere: 4 },
      { freeNow: 0, walkIn: 1, bookElsewhere: 1 },
    ]);
    expect(counts("cabot-science-library")).toEqual({ freeNow: 4, walkIn: 0, bookElsewhere: 0 });
  });

  it("shows them as usual while LibCal's rooms and availability can't be had", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const down = liveFetch(({ url }) =>
      url.hostname === "libcal.library.harvard.edu" && url.pathname.startsWith("/r/") && url.pathname !== "/r/accessible"
        ? 503
        : undefined,
    );

    const { libraries } = await librariesAt("2026-11-13T16:05:00-05:00", down);
    const lamont = await roomsAt("lamont-library", "2026-11-13T16:05:00-05:00", down);

    expect(libraries.find((library) => library.slug === "cabot-science-library")).toMatchObject({ roomsLoaded: false });
    expect(libraries.find((library) => library.slug === "lamont-library")).toMatchObject({ roomsLoaded: true, walkIn: 4 });
    expect(lamont).toMatchObject({ stale: false, library: { roomsLoaded: true } });
    expect(lamont.rooms).toHaveLength(4);
  });
});

/** A space in the library feed's rooms, as much as these tests use. */
type FeedSpace = { name: string; library: string; images: string[] };
const feedSpaces = (): FeedSpace[] => JSON.parse(recorded.feedRooms).results.items;
/** The space of that name (some names end in a space). */
const space = (spaces: FeedSpace[], name: string) => spaces.find((s) => s.name.trim() === name)!;

describe("room details from the library feed", () => {
  // Each LibCal room recorded (Cabot's and Tozzer's) and shown, and the feed space it is, by name.
  const MATCHES = {
    "Chat Booth A (Room #LL00.10)": "Cabot LL00.10 — Chat Booth A",
    "Chat Booth B (Room #LL00.20)": "Cabot LL00.20 — Chat Booth B",
    "Chat Booth C (Room #LL00.30)": "Cabot LL00.30 — Chat Booth C",
    "Group Study Room (Room #L202)": "Cabot L202 — Group Study Room",
    "Group Study Room (Room #L210)": "Cabot L210 — Group Study Room",
    "Group Study Room (Room #L211)": "Cabot L211 — Group Study Room",
    "Group Study Room (Room #L212)": "Cabot L212 — Group Study Room",
    "Group Study Room (Room #L213)": "Cabot L213 — Group Study Room",
    "Group Study Room (Room #L214)": "Cabot L214 — Group Study Room",
    "Group Study Room (Room #LL05)": "Cabot LL05 — Group Study Room",
    "Group Study Room (Room #LL06)": "Cabot LL06 — Group Study Room",
    "Group Study Room (Room #LL07)": "Cabot LL07 — Group Study Room",
    "Group Study Room (Room #LL08)": "Cabot LL08 — Group Study Room",
    "Group Study Room (Room #LL09)": "Cabot LL09 — Group Study Room",
    "Group Study Room (Room #LL10)": "Cabot LL10 — Group Study Room",
    "Ice Cube (Room #103)": "Cabot L103 - The Ice Cube", // 103 is L103, the only room numbered 103
    // Media Studios A and B (feed: "Cabot LL01 — Media Studio A", "Cabot LL02 - Media Studio B") are hidden.
    "Video Conference Room (Room #L107)": "Cabot L107 — Video Conference Room",
    "Study Room A - Tozzer": "Tozzer Study Room A", // no room numbers, so by name
    "Study Room B - Tozzer": "Tozzer Study Room B",
    "Tozzer Library Seminar Room": "Tozzer Seminar Room",
  };

  it("matches every recorded LibCal room to the feed space in its library with the same name or room number", async () => {
    const cabot = await roomsAt("cabot-science-library", "2026-11-13T16:05:00-05:00");
    const tozzer = await roomsAt("tozzer-library", "2026-11-16T09:00:00-05:00");
    const photos = Object.fromEntries([...cabot.rooms, ...tozzer.rooms].map((room) => [room.name, room.photoUrl]));

    expect(photos).toEqual(
      Object.fromEntries(Object.entries(MATCHES).map(([room, name]) => [room, space(feedSpaces(), name).images[0]])),
    );
  });

  it("gives a matched room the feed's photo, amenities, noise level and floor, and keeps LibCal's capacity", async () => {
    const { rooms } = await roomsAt("cabot-science-library", "2026-11-13T16:05:00-05:00");

    expect(rooms.find((room) => room.name === "Group Study Room (Room #L202)")).toMatchObject({
      capacity: 4,
      type: "Cabot Library Group Study Rooms", // LibCal's category
      floor: "Second Floor",
      noise: "Conversational", // noise level 2
      amenities: ["Tech loan", "Cafe onsite", "Standing desks", "Single stall restrooms"],
      photoUrl:
        "https://library.harvard.edu/sites/default/files/spacefinder/rooms/2018-04/Cabot%20L202%20-%20Inside%20View.jpg",
    });
  });

  /** A fetch that answers the feed's rooms with the recorded ones, edited. */
  const editedFeedRooms = (edit: (spaces: FeedSpace[]) => void) => {
    const spaces = feedSpaces();
    edit(spaces);
    const body = JSON.stringify({ results: { items: spaces } });
    return liveFetch(({ url }) => (url.pathname === "/api/v1/rooms" ? body : undefined));
  };

  it("keeps LibCal's thumbnail for a matched room whose feed space has no photo", async () => {
    const fetchFn = editedFeedRooms((spaces) => (space(spaces, "Cabot LL00.10 — Chat Booth A").images = []));
    const { rooms } = await roomsAt("cabot-science-library", "2026-11-13T16:05:00-05:00", fetchFn);

    expect(rooms.find((room) => room.name === "Chat Booth A (Room #LL00.10)")).toMatchObject({
      floor: "Lower Level",
      photoUrl: "https://libapps.s3.amazonaws.com/customers/61/images/cabot-ll00.30-chatc-01_0.jpg",
    });
  });

  /** A copy of a recorded feed space under another name. */
  const copy = (name: string, as: string) => (spaces: FeedSpace[]) => void spaces.push({ ...space(spaces, name), name: as });
  /** A recorded feed space renamed. */
  const rename = (name: string, as: string) => (spaces: FeedSpace[]) => void (space(spaces, name).name = as);
  /** A recorded feed space moved to another library, by the library's feed id. */
  const move = (name: string, library: string) => (spaces: FeedSpace[]) => void (space(spaces, name).library = library);
  const CABOT_FEED_ID = "131";
  const TOZZER_FEED_ID = "176";

  it.each([
    [
      "two of Cabot's spaces have the room number L202",
      ["cabot-science-library", "Group Study Room (Room #L202)", copy("Cabot L202 — Group Study Room", "Cabot L202 — Annex")],
    ],
    [
      "two of Tozzer's spaces have Study Room A's name",
      ["tozzer-library", "Study Room A - Tozzer", copy("Tozzer Study Room A", "Study Room (A), Tozzer")],
    ],
    [
      "the only space named Tozzer Study Room A is Cabot's",
      ["tozzer-library", "Study Room A - Tozzer", move("Tozzer Study Room A", CABOT_FEED_ID)],
    ],
    [
      "Cabot's only space with the digits 202 is LL202, a floor below L202",
      ["cabot-science-library", "Group Study Room (Room #L202)", rename("Cabot L202 — Group Study Room", "Cabot LL202")],
    ],
    [
      "Tozzer's only space with every word of Study Room A's name has more words",
      ["tozzer-library", "Study Room A - Tozzer", rename("Tozzer Study Room A", "Tozzer Study Room A Annex")],
    ],
    [
      "the only space numbered 103 is Tozzer's",
      ["cabot-science-library", "Ice Cube (Room #103)", move("Cabot L103 - The Ice Cube", TOZZER_FEED_ID)],
    ],
  ] as const)("leaves a room with LibCal's details when %s", async (_, [slug, name, edit]) => {
    const { rooms } = await roomsAt(slug, "2026-11-16T09:00:00-05:00", editedFeedRooms(edit));
    const room = rooms.find((r) => r.name === name)!;

    expect(room).toBeDefined();
    expect([room.floor, room.noise, room.amenities]).toEqual([undefined, undefined, undefined]);
    expect(room.photoUrl ?? "").not.toMatch(/library\.harvard\.edu/);
  });

  it("keeps the last good copy of the feed's rooms when a later fetch fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    let fetchNow = liveFetch();
    const service = serviceWith((input, init) => fetchNow(input, init));
    const query = { ...newYorkNow(new Date("2026-11-16T09:00:00-05:00")), size: 1 };
    const good = await service.listRooms("tozzer-library", query);

    fetchNow = liveFetch(({ url }) => (url.pathname === "/api/v1/rooms" ? "<html>Maintenance</html>" : undefined));
    const later = await service.listRooms("tozzer-library", query);

    expect(later!.rooms.map((room) => room.floor)).toEqual(["Basement", "Basement", "1st Floor"]);
    expect(later!.rooms).toEqual(good!.rooms);
  });
});
