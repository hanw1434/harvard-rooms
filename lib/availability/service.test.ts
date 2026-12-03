import { describe, expect, it } from "vitest";
import { nextSlot, toMinutes, toTime } from "../time";
import { createAvailabilityService, newYorkNow, type Hours, type Source, type SourceRoom } from "./service";

const NINE_TO_TEN: Hours = { open: "09:00", close: "22:00" };

type StubLibrary = {
  slug: string;
  name?: string;
  /** Opening hours by date; dates not listed are open 9 AM–10 PM. */
  hours?: Record<string, Hours | null>;
  rooms?: SourceRoom[];
  /** Rooms by date, for dates whose rooms differ from `rooms`. */
  roomsOn?: Record<string, SourceRoom[]>;
  /** When the rooms were fetched: one time for every date, or a time by date. */
  fetchedAt?: string | Record<string, string>;
  /** The rooms are a last good copy, as they couldn't be refreshed. */
  stale?: boolean;
  /** The rooms couldn't be loaded at all. */
  unloaded?: boolean;
};

function stubSource(libraries: StubLibrary[], { missingLibraries = false } = {}): Source {
  const find = (slug: string) => libraries.find((library) => library.slug === slug)!;
  return {
    libraries: async () =>
      libraries.map(({ slug, name = slug }) => ({ slug, name, lat: 42.37, lng: -71.11, address: "1 Oxford Street" })),
    hours: async (slug, date) => {
      const { hours = {} } = find(slug);
      return date in hours ? hours[date] : NINE_TO_TEN;
    },
    rooms: async (slug, date) => {
      const { rooms = [], roomsOn = {}, fetchedAt = "2026-11-13T19:00:00.000Z", stale, unloaded } = find(slug);
      if (unloaded) return null;
      const at = typeof fetchedAt === "string" ? fetchedAt : fetchedAt[date];
      return { rooms: roomsOn[date] ?? rooms, fetchedAt: at, ...(stale && { stale }) };
    },
    bookingWindowDays: async () => 14,
    missingLibraries: async () => missingLibraries,
  };
}

/** A room with 15-minute slots from 9 AM to 10 PM, free except the booked ones. */
function room(capacity: number, booked: string[] = [], name = `Room for ${capacity}`): SourceRoom {
  const slots = times("09:00", "22:00").map((start) => ({ start, free: !booked.includes(start) }));
  return { id: name, name, capacity, slots, bookingUrl: `https://libcal.example/space/${name}` };
}

/** Slot start times from one time up to (not including) another: times("14:00", "15:00") → 14:00 … 14:45. */
function times(from: string, to: string): string[] {
  const result = [];
  for (let m = toMinutes(from); m < toMinutes(to); m += 15) result.push(toTime(m));
  return result;
}

/** Lists libraries as seen at a moment in time (written with its Boston offset), for a group size. */
async function listAt(source: Source, instant: string, size = 1) {
  return createAvailabilityService(source).listLibraries({ ...newYorkNow(new Date(instant)), size });
}

describe("list libraries: rooms free now", () => {
  it("counts rooms whose current 15-minute slot is free", async () => {
    const source = stubSource([
      { slug: "cabot", rooms: [room(4), room(4, ["14:30"]), room(4, ["14:45"]), room(4, ["14:15"])] },
    ]);

    // 2:37 PM falls in the 2:30 slot: only the room booked at 2:30 is not free.
    const { libraries } = await listAt(source, "2026-11-13T14:37:00-05:00");

    expect(libraries[0].freeNow).toBe(3);
  });

  it("leaves out rooms too small for the group", async () => {
    const source = stubSource([{ slug: "cabot", rooms: [room(1), room(2), room(4), room(6, ["14:30"])] }]);

    const { libraries } = await listAt(source, "2026-11-13T14:37:00-05:00", 2);

    expect(libraries[0].freeNow).toBe(2);
  });
});

describe("list libraries: hours", () => {
  it("shows today's hours for a library that is open", async () => {
    const source = stubSource([
      { slug: "cabot", hours: { "2026-11-13": { open: "08:30", close: "24:00" } } },
      { slug: "lamont", hours: { "2026-11-13": { open: "12:00", close: "17:45" } } },
    ]);

    const { libraries } = await listAt(source, "2026-11-13T14:37:00-05:00");

    expect(libraries).toMatchObject([
      { slug: "cabot", open: true, hours: "8:30 AM – midnight" },
      { slug: "lamont", open: true, hours: "12 PM – 5:45 PM" },
    ]);
  });

  it("says a library that opens later today is closed until then", async () => {
    const source = stubSource([{ slug: "cabot", rooms: [room(4)] }]);

    const { libraries } = await listAt(source, "2026-11-13T07:50:00-05:00");

    expect(libraries[0]).toMatchObject({ open: false, hours: "Closed · opens 9 AM", freeNow: 0 });
  });

  it("says a library that has closed for the day opens tomorrow", async () => {
    const source = stubSource([
      {
        slug: "houghton",
        hours: { "2026-11-13": { open: "09:00", close: "17:00" }, "2026-11-14": { open: "10:30", close: "17:00" } },
        rooms: [room(4)], // the room's slots run past closing; it still isn't free
      },
    ]);

    const { libraries } = await listAt(source, "2026-11-13T18:00:00-05:00");

    expect(libraries[0]).toMatchObject({ open: false, hours: "Closed · opens tomorrow 10:30 AM", freeNow: 0 });
  });

  it("says a library closing at midnight has closed once its last slot has begun", async () => {
    const lateRoom = { ...room(4), slots: times("08:00", "24:00").map((start) => ({ start, free: true })) };
    const source = stubSource([{ slug: "lamont", hours: { "2026-11-13": { open: "08:00", close: "24:00" } }, rooms: [lateRoom] }]);

    // At 11:50 PM the 11:45 slot has begun, so the from-time is the day's end.
    const { libraries } = await createAvailabilityService(source).listLibraries({
      date: "2026-11-13",
      from: nextSlot("23:50"),
      size: 1,
    });

    expect(libraries[0]).toMatchObject({ open: false, hours: "Closed · opens tomorrow 9 AM", freeNow: 0 });
  });

  it("names the weekday when a library next opens after tomorrow", async () => {
    // Saturday 14 and Sunday 15 November 2026 closed; Monday 16 open from 9 AM.
    const source = stubSource([{ slug: "houghton", hours: { "2026-11-14": null, "2026-11-15": null } }]);

    const { libraries } = await listAt(source, "2026-11-14T11:00:00-05:00");

    expect(libraries[0]).toMatchObject({ open: false, hours: "Closed · opens Monday 9 AM" });
  });

  it("says next week's weekday when a library next opens on the same weekday a week later", async () => {
    // Closed from Friday 13 to Thursday 19 November 2026; open again Friday 20.
    const closed = Object.fromEntries([13, 14, 15, 16, 17, 18, 19].map((day) => [`2026-11-${day}`, null]));
    const source = stubSource([{ slug: "houghton", hours: closed }]);

    const { libraries } = await listAt(source, "2026-11-13T11:00:00-05:00");

    expect(libraries[0]).toMatchObject({ open: false, hours: "Closed · opens next Friday 9 AM" });
  });

  it("says only closed when a library doesn't open in the next week", async () => {
    const closedAllWeek = Object.fromEntries(
      ["13", "14", "15", "16", "17", "18", "19", "20"].map((day) => [`2026-11-${day}`, null]),
    );
    const source = stubSource([{ slug: "houghton", hours: closedAllWeek }]);

    const { libraries } = await listAt(source, "2026-11-13T11:00:00-05:00");

    expect(libraries[0]).toMatchObject({ open: false, hours: "Closed" });
  });
});

describe("with no time chosen: the earliest a room is free", () => {
  // As the pages ask: from the next quarter hour today, from midnight on another day.
  const earliest = (date: string, from: string) => ({ date, from, size: 1, earliest: true });
  const list = (source: Source, date: string, from: string) =>
    createAvailabilityService(source).listLibraries(earliest(date, from));

  it("counts rooms at the first slot one is free, on another day from opening", async () => {
    const source = stubSource([
      { slug: "cabot", rooms: [room(4, times("09:00", "11:00")), room(4, times("09:00", "10:30"))] },
    ]);

    const { libraries } = await list(source, "2026-11-14", "00:00");

    expect(libraries[0]).toMatchObject({ from: "10:30", open: true, freeNow: 1, hours: "9 AM – 10 PM" });
  });

  it("looks only from the given time on, as a slot that has begun can't be booked", async () => {
    // Both rooms are free at 2:45, before the given time.
    const source = stubSource([{ slug: "cabot", rooms: [room(4, ["15:00"]), room(4, ["15:00", "15:15"])] }]);

    expect((await list(source, "2026-11-13", "15:00")).libraries[0]).toMatchObject({ from: "15:15", freeNow: 1 });
  });

  it("counts only rooms that fit the group", async () => {
    const source = stubSource([{ slug: "cabot", rooms: [room(2), room(6, times("09:00", "12:00"))] }]);

    const query = { ...earliest("2026-11-14", "00:00"), size: 4 };
    const { libraries } = await createAvailabilityService(source).listLibraries(query);

    expect(libraries[0]).toMatchObject({ from: "12:00", freeNow: 1 });
  });

  it("falls back to opening time when nothing is free that day", async () => {
    const source = stubSource([{ slug: "cabot", rooms: [room(4, times("09:00", "22:00"))] }]);

    const { libraries } = await list(source, "2026-11-14", "00:00");

    expect(libraries[0]).toMatchObject({ from: "09:00", open: true, freeNow: 0 });
  });

  it("stays closed when nothing is free for the rest of the day", async () => {
    const source = stubSource([{ slug: "cabot", rooms: [room(4)] }]);

    expect((await list(source, "2026-11-13", "22:15")).libraries[0]).toMatchObject({
      from: "22:15",
      open: false,
      hours: "Closed · opens tomorrow 9 AM",
    });
  });

  it("keeps a chosen time", async () => {
    const source = stubSource([{ slug: "cabot", rooms: [room(4, times("09:00", "11:00"))] }]);

    const query = { date: "2026-11-14", from: "09:00", size: 1 };
    const { libraries } = await createAvailabilityService(source).listLibraries(query);

    expect(libraries[0]).toMatchObject({ from: "09:00", freeNow: 0 });
  });

  it("gives a library's rooms for that time: free then, or next available after it", async () => {
    const source = stubSource([
      { slug: "cabot", rooms: [room(4, times("09:00", "11:00"), "A"), room(4, times("09:00", "10:30"), "B")] },
    ]);

    const list = await createAvailabilityService(source).listRooms("cabot", earliest("2026-11-14", "00:00"));

    expect(list!.library.from).toBe("10:30");
    expect(list!.rooms.map(({ name, freeNow, nextAvailable }) => ({ name, freeNow, at: nextAvailable?.time }))).toEqual([
      { name: "B", freeNow: true, at: "10:30" },
      { name: "A", freeNow: false, at: "11:00" },
    ]);
  });
});

describe("list libraries: America/New_York time", () => {
  it("uses the Boston date when it is already tomorrow in UTC", async () => {
    // 02:30 UTC on Saturday is 9:30 PM on Friday in Boston, when the library is still open.
    const source = stubSource([{ slug: "cabot", hours: { "2026-11-14": null }, rooms: [room(4)] }]);

    const { libraries } = await listAt(source, "2026-11-14T02:30:00Z");

    expect(libraries[0]).toMatchObject({ open: true, hours: "9 AM – 10 PM", freeNow: 1 });
  });

  it("follows daylight saving time", async () => {
    const source = stubSource([{ slug: "cabot" }]);

    // 13:15 UTC is 9:15 AM in Boston in July (EDT) but 8:15 AM in November (EST).
    expect((await listAt(source, "2026-07-10T13:15:00Z")).libraries[0].open).toBe(true);
    expect((await listAt(source, "2026-11-13T13:15:00Z")).libraries[0].open).toBe(false);
  });
});

describe("list libraries: the list", () => {
  it("returns every library by name, with its place on the map", async () => {
    const source = stubSource([
      { slug: "tozzer", name: "Tozzer Library" },
      { slug: "cabot", name: "Cabot Science Library" },
    ]);

    const { libraries } = await listAt(source, "2026-11-13T14:37:00-05:00");

    expect(libraries).toMatchObject([
      { slug: "cabot", name: "Cabot Science Library", lat: 42.37, lng: -71.11 },
      { slug: "tozzer", name: "Tozzer Library", lat: 42.37, lng: -71.11 },
    ]);
  });

  it("says when its data was fetched: the oldest library's fetch time", async () => {
    const source = stubSource([
      { slug: "cabot", fetchedAt: "2026-11-13T19:36:10.000Z" },
      { slug: "lamont", fetchedAt: "2026-11-13T19:35:40.000Z" },
      { slug: "tozzer", fetchedAt: "2026-11-13T19:37:00.000Z" },
    ]);

    const { fetchedAt } = await listAt(source, "2026-11-13T14:37:00-05:00");

    expect(fetchedAt).toBe("2026-11-13T19:35:40.000Z");
  });
});

describe("list libraries: data that couldn't be refreshed", () => {
  it("is fresh when every library's rooms were refreshed and every library is listed", async () => {
    const list = await listAt(stubSource([{ slug: "cabot" }]), "2026-11-13T14:37:00-05:00");

    expect(list).toMatchObject({ stale: false, missingLibraries: false, libraries: [{ roomsLoaded: true }] });
  });

  it("is stale when a library's rooms are a last good copy, fetched when that copy was", async () => {
    const source = stubSource([
      { slug: "cabot", fetchedAt: "2026-11-13T19:36:10.000Z" },
      { slug: "tozzer", fetchedAt: "2026-11-13T19:29:00.000Z", stale: true, rooms: [room(4)] },
    ]);

    const list = await listAt(source, "2026-11-13T14:37:00-05:00");

    expect(list).toMatchObject({ stale: true, fetchedAt: "2026-11-13T19:29:00.000Z" });
    expect(list.libraries.map(({ slug, roomsLoaded, freeNow }) => ({ slug, roomsLoaded, freeNow }))).toEqual([
      { slug: "cabot", roomsLoaded: true, freeNow: 0 },
      { slug: "tozzer", roomsLoaded: true, freeNow: 1 }, // the last good copy's rooms
    ]);
  });

  it("says which libraries' rooms couldn't be loaded, leaving them out of when the data was fetched", async () => {
    const source = stubSource([
      { slug: "cabot", fetchedAt: "2026-11-13T19:36:10.000Z", rooms: [room(4)] },
      { slug: "tozzer", unloaded: true },
    ]);

    const list = await listAt(source, "2026-11-13T14:37:00-05:00");

    expect(list.fetchedAt).toBe("2026-11-13T19:36:10.000Z");
    expect(list.libraries.map(({ slug, roomsLoaded, freeNow }) => ({ slug, roomsLoaded, freeNow }))).toEqual([
      { slug: "cabot", roomsLoaded: true, freeNow: 1 },
      { slug: "tozzer", roomsLoaded: false, freeNow: 0 },
    ]);
  });

  it("has no fetch time when no library's rooms could be loaded", async () => {
    const list = await listAt(stubSource([{ slug: "tozzer", unloaded: true }]), "2026-11-13T14:37:00-05:00");

    expect(list.fetchedAt).toBeNull();
  });

  it("says when some libraries are missing because their LibCal site couldn't be read", async () => {
    const list = await listAt(stubSource([{ slug: "cabot" }], { missingLibraries: true }), "2026-11-13T14:37:00-05:00");

    expect(list.missingLibraries).toBe(true);
  });
});

/** Lists a library's rooms as seen at a moment in time (written with its Boston offset), for a group size. */
async function roomsAt(source: Source, slug: string, instant: string, size = 1) {
  return createAvailabilityService(source).listRooms(slug, { ...newYorkNow(new Date(instant)), size });
}

describe("list rooms: the library and its rooms", () => {
  it("returns the library's summary and each room's details", async () => {
    const source = stubSource([
      {
        slug: "cabot",
        name: "Cabot Science Library",
        fetchedAt: "2026-11-13T19:36:10.000Z",
        rooms: [
          {
            ...room(6, [], "Pod C"),
            floor: "Floor 2",
            type: "Group study",
            photoUrl: "https://example.com/pod-c.jpg",
            amenities: ["Whiteboard", "Display screen"],
            bookingUrl: "https://libcal.example/space/pod-c",
          },
        ],
      },
    ]);

    const list = await roomsAt(source, "cabot", "2026-11-13T14:37:00-05:00");

    expect(list).toMatchObject({
      library: { slug: "cabot", name: "Cabot Science Library", open: true, hours: "9 AM – 10 PM" },
      fetchedAt: "2026-11-13T19:36:10.000Z",
      rooms: [
        {
          id: "Pod C",
          name: "Pod C",
          floor: "Floor 2",
          capacity: 6,
          type: "Group study",
          eligibility: null,
          photoUrl: "https://example.com/pod-c.jpg",
          amenities: ["Whiteboard", "Display screen"],
          bookingUrl: "https://libcal.example/space/pod-c",
        },
      ],
    });
    expect(list!.rooms[0].slots).toHaveLength(52); // 9 AM to 10 PM
  });

  it("says when its data was fetched: the older of the date's and the next open day's", async () => {
    const source = stubSource([
      {
        slug: "cabot",
        rooms: [room(4, times("14:30", "22:00"))], // nothing left today, so tomorrow's rooms are fetched too
        fetchedAt: { "2026-11-13": "2026-11-13T19:36:10.000Z", "2026-11-14": "2026-11-13T19:35:40.000Z" },
      },
    ]);

    const list = await roomsAt(source, "cabot", "2026-11-13T14:37:00-05:00");

    expect(list!.fetchedAt).toBe("2026-11-13T19:35:40.000Z");
  });

  it("is null for a library that doesn't exist", async () => {
    const source = stubSource([{ slug: "cabot" }]);

    expect(await roomsAt(source, "nowhere", "2026-11-13T14:37:00-05:00")).toBeNull();
  });

  it("is fresh when its rooms were refreshed", async () => {
    const list = await roomsAt(stubSource([{ slug: "cabot", rooms: [room(4)] }]), "cabot", "2026-11-13T14:37:00-05:00");

    expect(list).toMatchObject({ stale: false, library: { roomsLoaded: true } });
  });

  it("is stale when its rooms are a last good copy, fetched when that copy was", async () => {
    const source = stubSource([{ slug: "cabot", rooms: [room(4)], stale: true, fetchedAt: "2026-11-13T19:29:00.000Z" }]);

    const list = await roomsAt(source, "cabot", "2026-11-13T14:37:00-05:00");

    expect(list).toMatchObject({ stale: true, fetchedAt: "2026-11-13T19:29:00.000Z", library: { roomsLoaded: true } });
    expect(list!.rooms).toHaveLength(1);
  });

  it("says its rooms couldn't be loaded, with no rooms and no fetch time", async () => {
    const list = await roomsAt(stubSource([{ slug: "cabot", unloaded: true }]), "cabot", "2026-11-13T14:37:00-05:00");

    expect(list).toMatchObject({ rooms: [], fetchedAt: null, stale: false, library: { roomsLoaded: false } });
  });
});

/** The only room of the only library, as seen at a moment in time. */
async function onlyRoomAt(source: Source, instant: string) {
  const [library] = await source.libraries();
  return (await roomsAt(source, library.slug, instant))!.rooms[0];
}

describe("list rooms: next available", () => {
  it("is the from-time's slot for a room free now", async () => {
    const source = stubSource([{ slug: "cabot", rooms: [room(4, ["14:15", "14:45"])] }]);

    // 2:37 PM falls in the 2:30 slot, which is free.
    expect(await onlyRoomAt(source, "2026-11-13T14:37:00-05:00")).toMatchObject({
      freeNow: true,
      nextAvailable: { date: "2026-11-13", time: "14:30" },
    });
  });

  it("is the first free slot later the same day for a room booked now", async () => {
    const source = stubSource([{ slug: "cabot", rooms: [room(4, [...times("14:30", "16:00"), "16:30"])] }]);

    expect(await onlyRoomAt(source, "2026-11-13T14:37:00-05:00")).toMatchObject({
      freeNow: false,
      nextAvailable: { date: "2026-11-13", time: "16:00" },
    });
  });

  it("is the opening time when the library hasn't opened yet", async () => {
    const source = stubSource([{ slug: "cabot", rooms: [room(4)] }]);

    expect(await onlyRoomAt(source, "2026-11-13T07:50:00-05:00")).toMatchObject({
      freeNow: false,
      nextAvailable: { date: "2026-11-13", time: "09:00" },
    });
  });

  it("is on the next day for a room booked until closing", async () => {
    const source = stubSource([
      {
        slug: "cabot",
        rooms: [room(4, times("14:30", "22:00"), "Pod A")],
        roomsOn: { "2026-11-14": [room(4, times("09:00", "10:00"), "Pod A")] },
      },
    ]);

    expect(await onlyRoomAt(source, "2026-11-13T14:37:00-05:00")).toMatchObject({
      freeNow: false,
      nextAvailable: { date: "2026-11-14", time: "10:00" },
    });
  });

  it("is on the next day after the library has closed, not in the room's slots past closing", async () => {
    const source = stubSource([
      {
        slug: "cabot",
        hours: { "2026-11-13": { open: "09:00", close: "17:00" } },
        rooms: [room(4)], // free until 10 PM, but the library closes at 5 PM
      },
    ]);

    expect(await onlyRoomAt(source, "2026-11-13T18:00:00-05:00")).toMatchObject({
      freeNow: false,
      nextAvailable: { date: "2026-11-14", time: "09:00" },
    });
  });

  it("skips days the library is closed", async () => {
    // Saturday 14 November closed; Sunday 15 open from noon.
    const source = stubSource([
      {
        slug: "cabot",
        hours: { "2026-11-14": null, "2026-11-15": { open: "12:00", close: "18:00" } },
        rooms: [room(4, times("14:30", "22:00"))],
        roomsOn: { "2026-11-15": [room(4)] },
      },
    ]);

    expect(await onlyRoomAt(source, "2026-11-13T14:37:00-05:00")).toMatchObject({
      nextAvailable: { date: "2026-11-15", time: "12:00" },
    });
  });

  it("is null when nothing is free up to the end of the next open day", async () => {
    const source = stubSource([
      {
        slug: "cabot",
        rooms: [room(4, times("14:30", "22:00"))],
        roomsOn: { "2026-11-14": [room(4, times("09:00", "22:00"))], "2026-11-15": [room(4)] },
      },
    ]);

    expect(await onlyRoomAt(source, "2026-11-13T14:37:00-05:00")).toMatchObject({
      freeNow: false,
      nextAvailable: null,
    });
  });
});

describe("list rooms: longest free stretch", () => {
  it("is the longest run of free slots from the from-time on, in minutes", async () => {
    // Free 9 AM–2 PM (before the from-time), then 2:30–3 PM, 3:15–4 PM, and booked from 4 PM to closing.
    const source = stubSource([
      { slug: "cabot", rooms: [room(4, ["14:00", "14:15", "15:00", ...times("16:00", "22:00")])] },
    ]);

    expect((await onlyRoomAt(source, "2026-11-13T14:37:00-05:00")).longestFree).toBe(45);
  });

  it("counts from the from-time itself and ends at closing time", async () => {
    const source = stubSource([
      { slug: "cabot", hours: { "2026-11-13": { open: "09:00", close: "17:00" } }, rooms: [room(4)] },
    ]);

    expect((await onlyRoomAt(source, "2026-11-13T14:37:00-05:00")).longestFree).toBe(143); // 2:37–5 PM
  });

  it("is 0 when the room is booked for the rest of the day", async () => {
    const source = stubSource([{ slug: "cabot", rooms: [room(4, times("14:30", "22:00"))] }]);

    expect((await onlyRoomAt(source, "2026-11-13T14:37:00-05:00")).longestFree).toBe(0);
  });
});

describe("list rooms: which rooms, in what order", () => {
  it("puts rooms free now first, then the soonest available, then rooms with no openings; ties by name", async () => {
    const restOfToday = times("14:30", "22:00");
    const source = stubSource([
      {
        slug: "cabot",
        rooms: [
          room(4, restOfToday, "Foxtrot"),
          room(4, ["14:30", "14:45"], "Charlie"),
          room(4, restOfToday, "Golf"),
          room(4, [], "Delta"),
          room(4, ["14:30"], "Hotel"),
          room(4, restOfToday, "Echo"),
          room(4, ["14:30", "14:45"], "Bravo"),
          room(4, [], "Alpha"),
        ],
        roomsOn: {
          "2026-11-14": [
            room(4, times("09:00", "22:00"), "Foxtrot"),
            room(4, ["09:00"], "Golf"),
            room(4, [], "Echo"),
          ],
        },
      },
    ]);

    const list = await roomsAt(source, "cabot", "2026-11-13T14:37:00-05:00");

    expect(list!.rooms.map((r) => r.name)).toEqual([
      "Alpha", // free now
      "Delta", // free now
      "Hotel", // 2:45 PM
      "Bravo", // 3 PM
      "Charlie", // 3 PM
      "Echo", // tomorrow 9 AM
      "Golf", // tomorrow 9:15 AM
      "Foxtrot", // no openings
    ]);
  });

  it("leaves out rooms too small for the group", async () => {
    const source = stubSource([{ slug: "cabot", rooms: [room(2), room(4), room(6)] }]);

    const list = await roomsAt(source, "cabot", "2026-11-13T14:37:00-05:00", 4);

    expect(list!.rooms.map((r) => r.capacity)).toEqual([4, 6]);
  });
});

describe("eligibility", () => {
  const rooms = [
    { ...room(4, [], "Pod A"), type: "Group study" },
    { ...room(4, [], "Studio"), type: "Media studio", description: "Scheduling is a REQUEST that needs to be approved." },
    { ...room(4, [], "Staff room"), floor: "Floor 9", description: "Faculty and staff only." },
    { ...room(4, [], "HDS room"), description: "Reserved for Harvard Divinity School affiliates." },
  ];
  const source = stubSource([{ slug: "cabot", rooms }]);

  it("tags a room limited to one school's affiliates, and leaves the rest untagged", async () => {
    const list = await roomsAt(source, "cabot", "2026-11-13T14:37:00-05:00");

    expect(list!.rooms.map(({ name, eligibility }) => ({ name, eligibility }))).toEqual([
      { name: "HDS room", eligibility: "Divinity affiliates" },
      { name: "Pod A", eligibility: null },
    ]);
  });

  it("leaves out rooms only faculty or staff may book, or that can't be booked online, from rooms free now", async () => {
    const { libraries } = await listAt(source, "2026-11-13T14:37:00-05:00");

    expect(libraries[0].freeNow).toBe(2); // all four are free
  });
});

describe("rooms not on LibCal", () => {
  // Rooms from the library feed: no slots, and how each is had in place of free times.
  const walkIn: SourceRoom = { id: "220", name: "Lamont 220", capacity: 6, slots: [], access: "walk-in" };
  const bookElsewhere: SourceRoom = {
    id: "133",
    name: "Gutman 133",
    capacity: 6,
    slots: [],
    access: "book-elsewhere",
    bookingUrl: "https://reservations.gse.harvard.edu/",
  };
  const askStaff: SourceRoom = { id: "496", name: "Agassiz Room", capacity: 12, slots: [], access: "ask-staff" };

  it("are never free now, and are counted as walk-in or booked elsewhere, if they fit the group", async () => {
    const source = stubSource([{ slug: "gutman", rooms: [walkIn, bookElsewhere, askStaff] }, { slug: "cabot", rooms: [room(4)] }]);

    const forOne = await listAt(source, "2026-11-13T14:37:00-05:00");
    const forEight = await listAt(source, "2026-11-13T14:37:00-05:00", 8);

    expect(forOne.libraries).toMatchObject([
      { slug: "cabot", freeNow: 1, walkIn: 0, bookElsewhere: 0 },
      { slug: "gutman", freeNow: 0, walkIn: 1, bookElsewhere: 2, roomsLoaded: true },
    ]);
    expect(forEight.libraries[1]).toMatchObject({ freeNow: 0, walkIn: 0, bookElsewhere: 1 }); // the Agassiz Room
  });

  it("have no next free time or free stretch, and come after rooms with a known free time", async () => {
    const source = stubSource([
      { slug: "cabot", rooms: [walkIn, room(4, times("09:00", "22:00"), "Booked"), room(4, ["14:30"], "Later")] },
    ]);

    const list = await roomsAt(source, "cabot", "2026-11-13T14:37:00-05:00");

    expect(list!.rooms.map(({ name, freeNow, nextAvailable, longestFree }) => [name, freeNow, nextAvailable, longestFree])).toEqual([
      ["Later", false, { date: "2026-11-13", time: "14:45" }, 435],
      ["Booked", false, null, 0],
      ["Lamont 220", false, null, 0],
    ]);
    expect(list!.rooms[2]).toMatchObject({ access: "walk-in", slots: [] });
  });
});

describe("bookable dates", () => {
  it("run from today to the end of the source's booking window", async () => {
    const source = { ...stubSource([]), bookingWindowDays: async () => 3 };

    expect(await createAvailabilityService(source).bookableDates("2026-11-30")).toEqual({
      first: "2026-11-30",
      last: "2026-12-03",
    });
  });
});
