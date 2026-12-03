import { describe, expect, it } from "vitest";
import { parseFilters } from "./filters";

// Friday 13 November 2026 at 2:37 PM in Boston, with a two-week booking window.
const now = { date: "2026-11-13", from: "14:37" };
const dates = { first: "2026-11-13", last: "2026-11-27" };
const parse = (query: Record<string, string | string[] | undefined>) => parseFilters(query, now, dates);

describe("filters from the page address", () => {
  it("default to today, the earliest free from the next quarter hour, and a group of one, carrying nothing", () => {
    expect(parse({})).toEqual({ date: "2026-11-13", from: "14:45", earliest: true, size: 1, search: "" });
  });

  it("look from midnight on another day, for the earliest free time that day", () => {
    expect(parse({ date: "2026-11-17" })).toMatchObject({ from: "00:00", earliest: true });
  });

  it("start at the next quarter hour, as a slot that has begun can't be booked", () => {
    const at = (from: string) => parseFilters({}, { date: "2026-11-13", from }, dates).from;
    expect(at("19:50")).toBe("20:00");
    expect(at("14:31")).toBe("14:45");
    expect(at("14:30")).toBe("14:30");
    expect(at("00:00")).toBe("00:00");
    expect(at("23:50")).toBe("24:00"); // the day's end: its last slot has begun, so nothing is free now
  });

  it("use the values given, and carry only those", () => {
    expect(parse({ date: "2026-11-17", from: "09:15", size: "4" })).toEqual({
      date: "2026-11-17",
      from: "09:15",
      earliest: false,
      size: 4,
      search: "?date=2026-11-17&from=09%3A15&size=4",
    });
    expect(parse({ size: "4" })).toEqual({ date: "2026-11-13", from: "14:45", earliest: true, size: 4, search: "?size=4" });
  });

  it("allow dates from today to the last day of the booking window", () => {
    expect(parse({ date: "2026-11-13" }).date).toBe("2026-11-13");
    expect(parse({ date: "2026-11-27" }).date).toBe("2026-11-27");
    expect(parse({ date: "2026-11-12" })).toMatchObject({ date: "2026-11-13", search: "" });
    expect(parse({ date: "2026-11-28" })).toMatchObject({ date: "2026-11-13", search: "" });
  });

  it.each(["", "tomorrow", "2026-11-1", "2026-11-14T00:00", "20261114", "2026-11-31", "2026-13-01"])(
    "fall back to today for the date %j",
    (date) => {
      // In a window running into next year, 2026-11-31 and 2026-13-01 sort inside it, but they aren't days.
      const intoNextYear = parseFilters({ date }, now, { first: "2026-11-13", last: "2027-01-10" });
      expect(intoNextYear).toMatchObject({ date: "2026-11-13", search: "" });
    },
  );

  it.each(["", "9:00", "24:00", "14:60", "2:30 PM", "14:30:00", "1430"])(
    "fall back to the next quarter hour for the time %j",
    (from) => {
      expect(parse({ from })).toMatchObject({ from: "14:45", earliest: true, search: "" });
    },
  );

  it("allow any time of day", () => {
    expect(parse({ from: "00:00" }).from).toBe("00:00");
    expect(parse({ from: "23:59" }).from).toBe("23:59");
  });

  it("allow groups of 1 to 8, where 8 stands for 8 or more", () => {
    expect(parse({ size: "1" }).size).toBe(1);
    expect(parse({ size: "8" }).size).toBe(8);
  });

  it.each(["", "0", "9", "20", "-2", "2.5", "1e1", "four", " 4"])("fall back to a group of one for the size %j", (size) => {
    expect(parse({ size })).toMatchObject({ size: 1, search: "" });
  });

  it("keep the valid values when others are invalid", () => {
    expect(parse({ date: "nope", from: "16:00", size: "99" })).toEqual({
      date: "2026-11-13",
      from: "16:00",
      earliest: false,
      size: 1,
      search: "?from=16%3A00",
    });
  });

  it("use the first of a repeated parameter", () => {
    expect(parse({ size: ["3", "5"] })).toMatchObject({ size: 3, search: "?size=3" });
  });

  it("leave other parameters out of the links", () => {
    expect(parse({ room: "lamont-1", size: "2", sort: "name" }).search).toBe("?size=2");
  });
});
