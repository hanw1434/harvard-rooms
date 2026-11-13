import { describe, expect, it } from "vitest";
import { fakeSource } from "./fake-source";
import { createAvailabilityService, newYorkNow } from "./service";

const service = createAvailabilityService(fakeSource);
const listAt = (instant: string) => service.listLibraries({ ...newYorkNow(new Date(instant)), size: 1 });

describe("fake source", () => {
  it("has about 8 Harvard libraries around Harvard Yard", async () => {
    const { libraries } = await listAt("2026-11-13T14:37:00-05:00");

    expect(libraries.map((library) => library.name)).toEqual([
      "Andover-Harvard Theological Library",
      "Cabot Science Library",
      "Fine Arts Library",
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

  it("gives each library a few rooms with booked and free slots on a day it is open", async () => {
    for (const { slug } of await fakeSource.libraries()) {
      // Houghton opens Mondays, Tozzer Tuesdays; every library is open on one of these.
      const date = (await fakeSource.hours(slug, "2026-11-16")) ? "2026-11-16" : "2026-11-17";
      const { rooms } = await fakeSource.rooms(slug, date);

      expect(rooms.length, slug).toBeGreaterThanOrEqual(3);
      const slots = rooms.flatMap((room) => room.slots);
      expect(slots.some((slot) => slot.free), slug).toBe(true);
      expect(slots.some((slot) => !slot.free), slug).toBe(true);
    }
  });

  it("gives the same answer every time for the same date and time", async () => {
    const first = await listAt("2026-11-13T14:37:00-05:00");
    const second = await listAt("2026-11-13T14:37:00-05:00");

    expect(second.libraries).toEqual(first.libraries);
    expect(first.libraries.some((library) => library.freeNow > 0)).toBe(true);
  });
});
