import { describe, expect, it } from "vitest";
import { createAvailabilityService, newYorkNow, type Hours, type Source, type SourceRoom } from "./service";

const NINE_TO_TEN: Hours = { open: "09:00", close: "22:00" };

type StubLibrary = {
  slug: string;
  name?: string;
  /** Opening hours by date; dates not listed are open 9 AM–10 PM. */
  hours?: Record<string, Hours | null>;
  rooms?: SourceRoom[];
  fetchedAt?: string;
};

function stubSource(libraries: StubLibrary[]): Source {
  const find = (slug: string) => libraries.find((library) => library.slug === slug)!;
  return {
    libraries: async () =>
      libraries.map(({ slug, name = slug }) => ({ slug, name, lat: 42.37, lng: -71.11 })),
    hours: async (slug, date) => {
      const { hours = {} } = find(slug);
      return date in hours ? hours[date] : NINE_TO_TEN;
    },
    rooms: async (slug) => {
      const { rooms = [], fetchedAt = "2026-11-13T19:00:00.000Z" } = find(slug);
      return { rooms, fetchedAt };
    },
  };
}

/** A room with 15-minute slots from 9 AM to 10 PM, free except the booked ones. */
function room(capacity: number, booked: string[] = []): SourceRoom {
  const slots = [];
  for (let minutes = 9 * 60; minutes < 22 * 60; minutes += 15) {
    const start = `${String(minutes / 60 | 0).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
    slots.push({ start, free: !booked.includes(start) });
  }
  return { id: `room-${capacity}-${booked.join()}`, name: `Room for ${capacity}`, capacity, slots };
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
