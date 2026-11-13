import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { hasLibCalRooms, libcalClient, libcalRooms } from "./libcal";
import { feedPlaces, libraryFeedLoader } from "./library-feed";
import { createAvailabilityService, newYorkNow } from "./service";

// Real responses from Harvard Library's LibCal, recorded on Friday 13 November 2026 around 3:15 PM. To re-record,
// ask for what libcal.ts asks for (header Referer: https://libcal.library.harvard.edu/reserve on the grid's POST):
// - libcal-locations.html: https://libcal.library.harvard.edu/r/accessible
// - libcal-rooms-<location>.html: https://libcal.library.harvard.edu/r/search?m=s&lid=<lid>&gid=0&capacity=0
// - libcal-booking-window.html: https://libcal.library.harvard.edu/r/search?m=t&lid=2521&gid=0&capacity=0&date=<today
//   plus 28 days>&start=10:00&end=11:00
// - libcal-grid-<location>-<date>.json: POST https://libcal.library.harvard.edu/spaces/availability/grid with
//   lid=<lid>&gid=0&eid=-1&seat=0&seatId=0&zone=0&start=<date>&end=<the next day>&pageIndex=0&pageSize=18
// Three were recorded at equivalent addresses LibCal serves the same page for: the locations with
// "?lid=2521&gid=4256", Cabot's rooms at "/r/search/cabotlibrary?…&search=", the window with date=2026-12-10.
// The library feed's fixtures are listed in library-feed.test.ts.
const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");

const CABOT = 2521;
const TOZZER = 17347;
const FINE_ARTS = 14422;

const recorded = {
  feedLibraries: fixture("library-feed-libraries.json"),
  feedHours: fixture("libcal-hours-grid.json"),
  locations: fixture("libcal-locations.html"),
  window: fixture("libcal-booking-window.html"),
  rooms: {
    [CABOT]: fixture("libcal-rooms-cabot.html"),
    [TOZZER]: fixture("libcal-rooms-tozzer.html"),
    [FINE_ARTS]: fixture("libcal-rooms-fine-arts.html"), // only seats, so no rooms
  } as Record<number, string>,
  grids: {
    [`${CABOT} 2026-11-13`]: fixture("libcal-grid-cabot-2026-11-13.json"),
    [`${TOZZER} 2026-11-14`]: fixture("libcal-grid-tozzer-2026-11-14.json"), // Saturday: closed
    [`${TOZZER} 2026-11-16`]: fixture("libcal-grid-tozzer-2026-11-16.json"),
  } as Record<string, string>,
};

/** A request as the fetch below sees it: its URL, and the fields of a form it posts. */
type Request = { url: URL; form: URLSearchParams };

/**
 * A fetch that answers the library feed's and LibCal's URLs with the recorded responses. `answer` can give another
 * body, or an error status, for a request. Locations without a recorded rooms page get Tozzer's as a stand-in, and
 * dates without a recorded grid get the closed day's empty one.
 */
function liveFetch(answer: (request: Request) => string | number | undefined = () => undefined): typeof fetch {
  return async (input, init) => {
    const request = { url: new URL(String(input)), form: new URLSearchParams(init?.body ? String(init.body) : "") };
    const body = answer(request) ?? recordedAnswer(request);
    return typeof body === "number" ? new Response("Server error", { status: body }) : new Response(body);
  };
}

function recordedAnswer({ url, form }: Request): string {
  const lid = Number(url.searchParams.get("lid") ?? form.get("lid"));
  switch (url.pathname) {
    case "/api/v1/library/rooms":
      return recorded.feedLibraries;
    case "/widget/hours/grid":
      return recorded.feedHours;
    case "/r/accessible":
      return recorded.locations;
    case "/r/search":
      return url.searchParams.get("m") === "t" ? recorded.window : (recorded.rooms[lid] ?? recorded.rooms[TOZZER]);
    case "/spaces/availability/grid":
      return recorded.grids[`${lid} ${form.get("start")}`] ?? recorded.grids[`${TOZZER} 2026-11-14`];
  }
  throw new Error(`Unexpected request: ${url}`);
}

/** The service on live places from the library feed and live rooms from LibCal, both fetched with the given fetch. */
function serviceWith(fetchFn: typeof fetch) {
  const libcal = libcalClient(fetchFn);
  return createAvailabilityService({
    ...feedPlaces(libraryFeedLoader(fetchFn), hasLibCalRooms(libcal)),
    ...libcalRooms(libcal),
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

    // HUNAP Carrels, also at Tozzer, is booked by the seat, so it isn't a room. LibCal has no floors.
    expect(rooms.map((room) => room.floor)).toEqual([undefined, undefined, undefined]);
    expect(rooms).toMatchObject([
      {
        id: "153722",
        name: "Study Room A - Tozzer",
        capacity: 6,
        type: "Study Rooms",
        photoUrl: undefined, // LibCal's stand-in picture
        bookingUrl: "https://libcal.library.harvard.edu/space/153722?date=2026-11-16",
      },
      {
        id: "153723",
        name: "Study Room B - Tozzer",
        capacity: 6,
        type: "Study Rooms",
        photoUrl: undefined,
        bookingUrl: "https://libcal.library.harvard.edu/space/153723?date=2026-11-16",
      },
      {
        id: "166340",
        name: "Tozzer Library Seminar Room",
        capacity: 8,
        type: "Tozzer Library Seminar Room",
        photoUrl: undefined,
        bookingUrl: "https://libcal.library.harvard.edu/space/166340?date=2026-11-16",
      },
    ]);
  });

  it("takes each room's thumbnail as its photo", async () => {
    const { rooms } = await roomsAt("cabot-science-library", "2026-11-13T15:37:00-05:00");
    const photo = (name: string) => rooms.find((room) => room.name === name)?.photoUrl;

    expect(rooms).toHaveLength(19);
    expect(photo("Chat Booth A (Room #LL00.10)")).toBe(
      "https://libapps.s3.amazonaws.com/customers/61/images/cabot-ll00.30-chatc-01_0.jpg", // given as "//libapps…"
    );
    expect(photo("Video Conference Room (Room #L107)")).toBe(
      "https://libapps.s3.amazonaws.com/customers/61/images/videoconference.jpg",
    );
    expect(photo("Group Study Room (Room #L202)")).toBeUndefined(); // LibCal's stand-in picture
  });
});

/** Slots as a strip: the first slot's start, then "." for each free slot and "x" for each other, e.g. "09:00 ...x". */
const strip = (slots: { start: string; free: boolean }[]) =>
  slots.length ? `${slots[0].start} ${slots.map((slot) => (slot.free ? "." : "x")).join("")}` : "";

describe("LibCal availability", () => {
  it("reads LibCal's 15-minute slots, a slot with a class name being booked or unavailable", async () => {
    const { rooms } = await roomsAt("tozzer-library", "2026-11-16T09:00:00-05:00");

    // Monday 9 AM – 5 PM, all free; the last 15 minutes are too short for the rooms' 30-minute minimum.
    expect(rooms.map((room) => strip(room.slots))).toEqual([
      "09:00 ...............................x",
      "09:00 ...............................x",
      "09:00 ...............................x",
    ]);
    expect(rooms.map((room) => room.nextAvailable)).toEqual(Array(3).fill({ date: "2026-11-16", time: "09:00" }));
  });

  it("has no slots for times already past today, and counts the rooms free now", async () => {
    // Recorded at 3:15 PM, so LibCal's grid starts at 3:30 PM; at 3:37 only Chat Booth B is free.
    const { library, rooms } = await roomsAt("cabot-science-library", "2026-11-13T15:37:00-05:00");

    expect(library.freeNow).toBe(1);
    expect(rooms[0]).toMatchObject({
      name: "Chat Booth B (Room #LL00.20)",
      freeNow: true,
      capacity: 1,
      type: "Cabot Library Chat Booths",
    });
    const iceCube = rooms.find((room) => room.name === "Ice Cube (Room #103)")!;
    expect(strip(iceCube.slots)).toBe("15:30 xxxxxxxxxx..........xxxx..");
    expect(iceCube.nextAvailable).toEqual({ date: "2026-11-13", time: "18:00" });
  });

  it("has no slots on a day the library is closed, and looks ahead to when it opens", async () => {
    const { rooms } = await roomsAt("tozzer-library", "2026-11-14T10:00:00-05:00"); // Saturday

    expect(rooms.map((room) => room.slots)).toEqual([[], [], []]);
    // Tozzer is closed Sunday too; Monday's grid is the recorded one.
    expect(rooms.map((room) => room.nextAvailable)).toEqual(Array(3).fill({ date: "2026-11-16", time: "09:00" }));
  });

  it("asks LibCal for the location's grid for the one date", async () => {
    const asked: Request[] = [];
    await roomsAt("tozzer-library", "2026-11-16T09:00:00-05:00", liveFetch((request) => void asked.push(request)));

    const grids = asked.filter(({ url }) => url.pathname === "/spaces/availability/grid");
    expect(grids.map(({ form }) => Object.fromEntries(form))).toEqual([
      {
        lid: "17347",
        gid: "0",
        eid: "-1",
        seat: "0",
        seatId: "0",
        zone: "0",
        start: "2026-11-16",
        end: "2026-11-17",
        pageIndex: "0",
        pageSize: "18",
      },
    ]);
  });

  it("splits a slot longer than 15 minutes into 15-minute steps, and leaves a gap where LibCal has no slot", async () => {
    const grid = JSON.stringify({
      slots: [
        { start: "2026-11-16 09:00:00", end: "2026-11-16 10:00:00", itemId: 153722, checksum: "a" },
        { start: "2026-11-16 10:00:00", end: "2026-11-16 10:30:00", itemId: 153722, className: "s-lc-eq-checkout" },
        { start: "2026-11-16 11:00:00", end: "2026-11-16 11:15:00", itemId: 153722, checksum: "b" },
      ],
    });

    const { rooms } = await roomsAt(
      "tozzer-library",
      "2026-11-16T09:00:00-05:00",
      liveFetch(({ url }) => (url.pathname === "/spaces/availability/grid" ? grid : undefined)),
    );

    expect(rooms.find((room) => room.id === "153722")!.slots).toEqual([
      { start: "09:00", free: true },
      { start: "09:15", free: true },
      { start: "09:30", free: true },
      { start: "09:45", free: true },
      { start: "10:00", free: false },
      { start: "10:15", free: false },
      { start: "11:00", free: true },
    ]);
  });
});

/** Libraries as seen at a moment in time (written with its Boston offset). */
async function librariesAt(instant: string, fetchFn = liveFetch()) {
  return serviceWith(fetchFn).listLibraries({ ...newYorkNow(new Date(instant)), size: 1 });
}

describe("LibCal libraries", () => {
  it("lists each LibCal location with rooms, at the library feed's place for the same name", async () => {
    const { libraries } = await librariesAt("2026-11-13T15:37:00-05:00");

    // Fine Arts books only seats. Widener's old LibCal location (14253) is no longer on LibCal's location menu,
    // and Lamont and the rest of the feed's libraries were never LibCal locations.
    expect(libraries.map(({ slug, name, address }) => ({ slug, name, address }))).toEqual([
      { slug: "cabot-science-library", name: "Cabot Science Library", address: "1 Oxford Street, Cambridge, MA 02138" },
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
      { slug: "loeb-music-library", name: "Loeb Music Library", address: "3 Oxford Street, Cambridge, MA 02138" },
      { slug: "tozzer-library", name: "Tozzer Library", address: "21 Divinity Avenue, Cambridge, MA 02138" },
    ]);
  });

  it("leaves out a LibCal location the library feed doesn't list, without asking for its rooms", async () => {
    const asked: Request[] = [];
    const { libraries } = await librariesAt(
      "2026-11-13T15:37:00-05:00",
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
  /** Answers Tozzer's grid with the body or status given. */
  const tozzerGrid =
    (body: string | number) =>
    ({ form }: Request) =>
      form.get("lid") === String(TOZZER) ? body : undefined;

  const failures: Record<string, (request: Request) => string | number | undefined> = {
    "Tozzer's grid answers with an error": tozzerGrid(503),
    "Tozzer's grid isn't JSON": tozzerGrid("<html>Invalid Referrer.</html>"),
    "Tozzer's grid has an unexpected shape": tozzerGrid('{"error":"x"}'),
    "Tozzer's grid has a slot it can't read": tozzerGrid('{"slots":[{"start":"Monday","end":"","itemId":153722}]}'),
    "Tozzer's rooms answer with an error": ({ url }) =>
      url.searchParams.get("lid") === String(TOZZER) && url.searchParams.get("m") === "s" ? 500 : undefined,
  };

  it.each(Object.entries(failures))("shows Tozzer with no rooms, and the rest as usual, when %s", async (_, answer) => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { libraries } = await librariesAt("2026-11-13T15:37:00-05:00", liveFetch(answer));
    const { rooms } = await roomsAt("tozzer-library", "2026-11-16T09:00:00-05:00", liveFetch(answer));

    expect(libraries.map(({ name, freeNow }) => ({ name, freeNow }))).toEqual([
      { name: "Cabot Science Library", freeNow: 1 },
      { name: "Harvard Divinity School Library", freeNow: 0 },
      { name: "Harvard-Yenching Library", freeNow: 0 },
      { name: "Loeb Music Library", freeNow: 0 },
      { name: "Tozzer Library", freeNow: 0 },
    ]);
    expect(rooms).toEqual([]);
    expect(error).toHaveBeenCalledWith(expect.stringMatching(/tozzer-library/), expect.any(Error));
  });

  it("fails when LibCal's locations can't be read, so the page can say so", async () => {
    const fetchFn = liveFetch(({ url }) => (url.pathname === "/r/accessible" ? "<html>Maintenance</html>" : undefined));

    await expect(librariesAt("2026-11-13T15:37:00-05:00", fetchFn)).rejects.toThrow(/locations/);
  });
});
