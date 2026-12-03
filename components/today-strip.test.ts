import { describe, expect, it } from "vitest";
import { toTime } from "@/lib/time";
import { freeRanges, freeTimeLabel, markers } from "./today-strip";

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

describe("today strip: a marker every 6 hours", () => {
  it("marks midnight, 6 AM, noon and 6 PM inside the day, at their place along it", () => {
    // 6 PM is a quarter of the strip from its end, too close to the wider "midnight" to label.
    expect(markers("00:00", "24:00")).toEqual([
      { time: "06:00", at: 0.25, labelled: true },
      { time: "12:00", at: 0.5, labelled: true },
      { time: "18:00", at: 0.75, labelled: false },
    ]);
  });

  it("leaves out the ends, and labels only markers clear of the ends' own labels", () => {
    // 9 AM–10 PM: noon is 3 of 13 hours in.
    expect(markers("09:00", "22:00")).toMatchObject([
      { time: "12:00", labelled: true },
      { time: "18:00", labelled: true },
    ]);
    // 11 AM–10 PM: noon is an hour in, too close to "11 AM" to label.
    expect(markers("11:00", "22:00")).toMatchObject([
      { time: "12:00", labelled: false },
      { time: "18:00", labelled: true },
    ]);
    // The rest of a day from 9:15 AM: noon is too close to the wider "9:15 AM"; 6 PM is clear of "midnight".
    expect(markers("09:15", "24:00")).toMatchObject([
      { time: "12:00", labelled: false },
      { time: "18:00", labelled: true },
    ]);
    expect(markers("06:00", "12:00")).toEqual([]);
  });
});
