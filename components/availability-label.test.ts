import { describe, expect, it } from "vitest";
import { availabilityLabel, freeWhen } from "./availability-label";

describe("availability label", () => {
  // Friday 13 November 2026.
  const date = "2026-11-13";

  it("says a room is free now, or when it is next available", () => {
    expect(availabilityLabel({ freeNow: true, nextAvailable: { date, time: "14:30" } }, date, "now")).toBe("Free now");
    expect(availabilityLabel({ freeNow: false, nextAvailable: { date, time: "14:30" } }, date, "now")).toBe(
      "Next available 2:30 PM",
    );
  });

  it("says a room is free at the chosen time when that isn't now", () => {
    expect(availabilityLabel({ freeNow: true, nextAvailable: { date, time: "16:00" } }, date, "at 4 PM")).toBe(
      "Free at 4 PM",
    );
  });

  it("names the weekday when the room is next available on a later day", () => {
    expect(
      availabilityLabel({ freeNow: false, nextAvailable: { date: "2026-11-17", time: "09:00" } }, date, "now"),
    ).toBe("Next available Tue 9 AM");
  });

  it("says next week's weekday when that is a week away, so it doesn't read as today", () => {
    expect(
      availabilityLabel({ freeNow: false, nextAvailable: { date: "2026-11-20", time: "09:00" } }, date, "now"),
    ).toBe("Next available next Fri 9 AM");
  });

  it("says so plainly when nothing is coming up", () => {
    expect(availabilityLabel({ freeNow: false, nextAvailable: null }, date, "now")).toBe("No openings soon");
  });
});

describe("free when", () => {
  // Friday 13 November 2026 at 2:37 PM.
  const now = { date: "2026-11-13", from: "14:37" };

  it("is now for the present moment", () => {
    expect(freeWhen(now, now)).toBe("now");
  });

  it("is now for any time in the current 15-minute slot today", () => {
    expect(freeWhen({ date: "2026-11-13", from: "14:30" }, now)).toBe("now");
    expect(freeWhen({ date: "2026-11-13", from: "14:44" }, now)).toBe("now");
  });

  it("names the chosen time's slot for another time today", () => {
    expect(freeWhen({ date: "2026-11-13", from: "14:45" }, now)).toBe("at 2:45 PM");
    expect(freeWhen({ date: "2026-11-13", from: "09:00" }, now)).toBe("at 9 AM");
    expect(freeWhen({ date: "2026-11-13", from: "16:10" }, now)).toBe("at 4 PM");
  });

  it("names the weekday on another date, even at the current time", () => {
    expect(freeWhen({ date: "2026-11-17", from: "14:00" }, now)).toBe("at Tue 2 PM");
    expect(freeWhen({ date: "2026-11-14", from: "14:37" }, now)).toBe("at Sat 2:30 PM");
  });
});
