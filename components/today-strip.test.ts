import { describe, expect, it } from "vitest";
import { freeTimeLabel } from "./today-strip";

/** 15-minute slots from one hour up to another, all free or all booked. */
function hours(from: number, to: number, free: boolean) {
  const slots = [];
  for (let m = from * 60; m < to * 60; m += 15) {
    slots.push({ start: `${String(m / 60 | 0).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`, free });
  }
  return slots;
}

describe("today strip: text alternative", () => {
  it("lists the free ranges", () => {
    expect(freeTimeLabel([...hours(9, 11, true), ...hours(11, 13, false), ...hours(13, 17, true)])).toBe(
      "Free 9–11 AM, 1–5 PM",
    );
  });

  it("names both ends when a range crosses noon or ends at midnight", () => {
    expect(freeTimeLabel([...hours(11, 13, true), ...hours(13, 22, false), ...hours(22, 24, true)])).toBe(
      "Free 11 AM–1 PM, 10 PM–midnight",
    );
  });

  it("says when the room is fully booked", () => {
    expect(freeTimeLabel(hours(9, 17, false))).toBe("Fully booked");
  });
});
