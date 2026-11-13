import { describe, expect, it } from "vitest";
import { availabilityLabel } from "./availability-label";

describe("availability label", () => {
  // Friday 13 November 2026.
  const date = "2026-11-13";

  it("says a room is free now, or when it is next available", () => {
    expect(availabilityLabel({ freeNow: true, nextAvailable: { date, time: "14:30" } }, date)).toBe("Free now");
    expect(availabilityLabel({ freeNow: false, nextAvailable: { date, time: "14:30" } }, date)).toBe(
      "Next available 2:30 PM",
    );
  });

  it("names the weekday when the room is next available on a later day", () => {
    expect(availabilityLabel({ freeNow: false, nextAvailable: { date: "2026-11-17", time: "09:00" } }, date)).toBe(
      "Next available Tue 9 AM",
    );
  });

  it("says next week's weekday when that is a week away, so it doesn't read as today", () => {
    expect(availabilityLabel({ freeNow: false, nextAvailable: { date: "2026-11-20", time: "09:00" } }, date)).toBe(
      "Next available next Fri 9 AM",
    );
  });

  it("says so plainly when nothing is coming up", () => {
    expect(availabilityLabel({ freeNow: false, nextAvailable: null }, date)).toBe("No openings soon");
  });
});
