import { describe, expect, it } from "vitest";
import { fakeRooms, fakeSource } from "./fake-source";
import { createAvailabilityService, newYorkNow } from "./service";

const service = createAvailabilityService(fakeSource);
const listAt = (instant: string) => service.listLibraries({ ...newYorkNow(new Date(instant)), size: 1 });

describe("fake source", () => {
  it("has about 9 Harvard libraries around Harvard Yard", async () => {
    const { libraries } = await listAt("2026-11-13T14:37:00-05:00");

    expect(libraries.map((library) => library.name)).toEqual([
      "Andover-Harvard Theological Library",
      "Cabot Science Library",
      "Fine Arts Library",
      "Gutman Library",
      "Harvard-Yenching Library",
      "Houghton Library",
      "Lamont Library",
      "Loeb Music Library",
      "Tozzer Library",
    ]);
    for (const { lat, lng } of libraries) {
      expect(lat).toBeCloseTo(42.376, 2);
      expect(lng).toBeCloseTo(-71.116, 2);
    }
  });

  it("has at least one library closed at every hour of the week, and hours that differ", async () => {
    for (let day = 15; day <= 21; day++) {
      for (let hour = 0; hour < 24; hour++) {
        const instant = `2026-11-${day}T${String(hour).padStart(2, "0")}:00:00-05:00`;
        const { libraries } = await listAt(instant);

        expect(libraries.some((library) => !library.open), instant).toBe(true);
      }
    }
    const { libraries } = await listAt("2026-11-18T12:00:00-05:00"); // Wednesday noon
    expect(new Set(libraries.filter((l) => l.open).map((l) => l.hours)).size).toBeGreaterThan(2);
  });

  it("gives each library on LibCal a few rooms with booked and free slots over a week", async () => {
    for (const { slug } of (await fakeSource.libraries()).filter((library) => library.slug !== "gutman")) {
      const week = await Promise.all(
        [15, 16, 17, 18, 19, 20, 21].map((day) => fakeSource.rooms(slug, `2026-11-${day}`)),
      );

      expect(week[0].rooms.length, slug).toBeGreaterThanOrEqual(3);
      for (const room of week[0].rooms) {
        expect(room, room.id).toMatchObject({
          floor: expect.stringMatching(/^Floor \d$/),
          type: expect.stringMatching(/^(Group study|Seminar room|Media studio|Carrel)$/),
          photoUrl: "/fake-room.svg",
          amenities: expect.arrayContaining([expect.any(String)]),
          noise: expect.stringMatching(/^(Silent|Conversational)$/),
          bookingUrl: "https://libcal.library.harvard.edu/reserve",
        });
      }
      const slots = week.flatMap(({ rooms }) => rooms.flatMap((room) => room.slots));
      expect(slots.some((slot) => slot.free), slug).toBe(true);
      expect(slots.some((slot) => !slot.free), slug).toBe(true);
    }
  });

  it("gives Gutman one room of each kind not on LibCal, with no slots", async () => {
    const { rooms } = await fakeSource.rooms("gutman", "2026-11-13");

    expect(rooms.map(({ name, access, bookingUrl, slots }) => [name, access, bookingUrl, slots])).toEqual([
      ["Room 133", "book-elsewhere", "https://reservations.gse.harvard.edu/", []],
      ["Room 226", "walk-in", undefined, []],
      ["Reading Room", "ask-staff", undefined, []],
    ]);
  });

  it("makes up 3 to 5 rooms, the same every time, for a library it doesn't list (live places, fake rooms)", async () => {
    const slugs = ["cabot-science-library", "harvard-yenching-library", "loeb-music-library", "tozzer-library"];

    for (const slug of slugs) {
      const { rooms } = await fakeRooms.rooms(slug, "2026-11-13");

      expect(rooms.length, slug).toBeGreaterThanOrEqual(3);
      expect(rooms.length, slug).toBeLessThanOrEqual(5);
      expect((await fakeRooms.rooms(slug, "2026-11-13")).rooms, slug).toEqual(rooms);
      expect(new Set(rooms.map((room) => room.id)).size, slug).toBe(rooms.length);
      const slots = rooms.flatMap((room) => room.slots);
      expect(slots.some((slot) => slot.free), slug).toBe(true);
      expect(slots.some((slot) => !slot.free), slug).toBe(true);
    }
    const counts = await Promise.all(slugs.map(async (slug) => (await fakeRooms.rooms(slug, "2026-11-13")).rooms.length));
    expect(new Set(counts).size).toBeGreaterThan(1); // seeded by the slug, not all alike
  });

  it("gives the same answer every time for the same date and time", async () => {
    const first = await listAt("2026-11-13T14:37:00-05:00");
    const second = await listAt("2026-11-13T14:37:00-05:00");

    expect(second.libraries).toEqual(first.libraries);
    expect(first.libraries.some((library) => library.freeNow > 0)).toBe(true);
  });

  it("lets rooms be booked two weeks ahead", async () => {
    expect(await service.bookableDates("2026-11-13")).toEqual({ first: "2026-11-13", last: "2026-11-27" });
  });
});
