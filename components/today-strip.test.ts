import { describe, expect, it } from "vitest";
import { toTime } from "@/lib/time";
import { freeRanges, freeTimeLabel } from "./today-strip";

/** 15-minute slots from one hour up to another, all free or all booked. */
function slotsBetween(from: number, to: number, free: boolean) {
  const slots = [];
  for (let m = from * 60; m < to * 60; m += 15) slots.push({ start: toTime(m), free });
  return slots;
}

describe("today strip: text alternative", () => {
  it("lists the free ranges", () => {
    const slots = [...slotsBetween(9, 11, true), ...slotsBetween(11, 13, false), ...slotsBetween(13, 17, true)];

    expect(freeTimeLabel(slots)).toBe("Free 9–11 AM, 1–5 PM");
  });

  it("names both ends when a range crosses noon or ends at midnight", () => {
    const slots = [...slotsBetween(11, 13, true), ...slotsBetween(13, 22, false), ...slotsBetween(22, 24, true)];

    expect(freeTimeLabel(slots)).toBe("Free 11 AM–1 PM, 10 PM–midnight");
  });

  it("says when the room is fully booked", () => {
    expect(freeTimeLabel(slotsBetween(9, 17, false))).toBe("Fully booked");
  });

  it("splits a range where the slots have a gap", () => {
    const slots = [...slotsBetween(9, 10, true), ...slotsBetween(10.5, 11, true)]; // no 10–10:30 slots

    expect(freeTimeLabel(slots)).toBe("Free 9–10 AM, 10:30–11 AM");
  });
});

describe("free time ranges, as the room panel lists them", () => {
  it("lists each free range on its own", () => {
    const slots = [...slotsBetween(9, 11, true), ...slotsBetween(11, 13, false), ...slotsBetween(13, 17, true)];

    expect(freeRanges(slots)).toEqual(["9–11 AM", "1–5 PM"]);
  });

  it("lists none when the room is fully booked", () => {
    expect(freeRanges(slotsBetween(9, 17, false))).toEqual([]);
  });
});
