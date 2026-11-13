import { describe, expect, it } from "vitest";
import type { Room } from "@/lib/availability";
import { parseSortFilter, sortAndFilter, type SortFilter } from "./sort-filter";

/** A room with only what sorting and filtering look at; the rest is filler. */
function room(name: string, fields: Partial<Room> = {}): Room {
  return {
    id: name,
    name,
    capacity: 4,
    bookingUrl: "https://libcal.example/space",
    slots: [],
    eligibility: null,
    freeNow: false,
    nextAvailable: null,
    longestFree: 0,
    ...fields,
  };
}

const lamont = [
  room("B-30", { type: "Group study", floor: "Floor 1" }),
  room("Room 330", { type: "Seminar room", floor: "Floor 2" }),
  room("B-32", { type: "Group study", floor: "Floor 10" }),
  room("Nook"), // no type or floor
];
const parse = (query: Record<string, string | string[] | undefined>) => parseSortFilter(query, lamont);

describe("sort and filters from the page address", () => {
  it("default to soonest free, with no filters", () => {
    expect(parse({})).toEqual({
      sort: "soonest",
      free: false,
      minFree: 0,
      type: null,
      floor: null,
      types: ["Group study", "Seminar room"],
      floors: ["Floor 1", "Floor 2", "Floor 10"],
      filtered: false,
      clearSearch: "",
    });
  });

  it("use the values given", () => {
    expect(parse({ sort: "capacity", free: "1", minFree: "60", type: "Seminar room", floor: "Floor 2" })).toMatchObject({
      sort: "capacity",
      free: true,
      minFree: 60,
      type: "Seminar room",
      floor: "Floor 2",
      filtered: true,
    });
  });

  it.each(["soonest", "name", "capacity", "longest"])("allow the sort %j", (sort) => {
    expect(parse({ sort }).sort).toBe(sort);
  });

  it.each(["", "Name", "price", "soonest "])("fall back to soonest free for the sort %j", (sort) => {
    expect(parse({ sort }).sort).toBe("soonest");
  });

  it.each(["", "0", "true", "yes", "2"])("ignore the free-now filter %j", (free) => {
    expect(parse({ free })).toMatchObject({ free: false, filtered: false });
  });

  it.each([
    ["30", 30],
    ["60", 60],
    ["120", 120],
  ])("allow a minimum free time of %s minutes", (minFree, minutes) => {
    expect(parse({ minFree }).minFree).toBe(minutes);
  });

  it.each(["", "0", "15", "45", "90", "1h", "060", "-30"])("ignore the minimum free time %j", (minFree) => {
    expect(parse({ minFree })).toMatchObject({ minFree: 0, filtered: false });
  });

  it("ignore a type or floor no room in the library has", () => {
    expect(parse({ type: "Carrel", floor: "Floor 9" })).toMatchObject({ type: null, floor: null, filtered: false });
    expect(parse({ type: "group study", floor: "" })).toMatchObject({ type: null, floor: null });
  });

  it("offer each type and floor once, A–Z with floor numbers in order", () => {
    const { types, floors } = parseSortFilter({}, [...lamont, room("B-31", { type: "Group study", floor: "Floor 1" })]);
    expect(types).toEqual(["Group study", "Seminar room"]);
    expect(floors).toEqual(["Floor 1", "Floor 2", "Floor 10"]);
  });

  it("offer no type or floor when every room has the same one, and ignore it", () => {
    const pods = [room("Pod A", { type: "Group study", floor: "Floor 1" }), room("Pod B", { type: "Group study", floor: "Floor 1" })];
    expect(parseSortFilter({ type: "Group study", floor: "Floor 1" }, pods)).toMatchObject({
      type: null,
      floor: null,
      types: [],
      floors: [],
      filtered: false,
    });
    expect(parseSortFilter({}, [])).toMatchObject({ types: [], floors: [] });
  });

  it("offer a lone type or floor when some rooms have none, since choosing it leaves those out", () => {
    const rooms = [room("Pod A", { type: "Group study", floor: "Floor 1" }), room("Nook")];
    expect(parseSortFilter({ type: "Group study" }, rooms)).toMatchObject({
      type: "Group study",
      types: ["Group study"],
      floors: ["Floor 1"],
    });
  });

  it("use the first of a repeated parameter", () => {
    expect(parse({ sort: ["name", "capacity"], type: ["Seminar room", "Group study"] })).toMatchObject({
      sort: "name",
      type: "Seminar room",
    });
  });

  it("clear the filters but keep the sort and every other parameter", () => {
    const query = { date: "2026-11-17", size: "4", room: "lamont-2", sort: "name", free: "1", minFree: "30", type: "Seminar room", floor: "Floor 2" };
    expect(parse(query).clearSearch).toBe("?date=2026-11-17&size=4&room=lamont-2&sort=name");
    expect(parse({ free: "1" }).clearSearch).toBe("");
    expect(parse({ size: ["4", "6"], type: "Seminar room" }).clearSearch).toBe("?size=4&size=6");
  });
});

const names = (rooms: Room[]) => rooms.map((r) => r.name);
/** Sorts and filters with the defaults, overriding some options. */
const view = (rooms: Room[], options: Partial<SortFilter>) => sortAndFilter(rooms, { ...parseSortFilter({}, rooms), ...options });

describe("sorting rooms", () => {
  // In the service's order: free now first, then soonest free.
  const rooms = [
    room("Pod B", { capacity: 4, longestFree: 60 }),
    room("pod a", { capacity: 6, longestFree: 120 }),
    room("Pod 10", { capacity: 4, longestFree: 120 }),
    room("Pod 9", { capacity: 2, longestFree: 0 }),
    room("Carrel", { capacity: 1, longestFree: 60 }),
  ];

  it("keeps the service's order for soonest free", () => {
    expect(names(view(rooms, { sort: "soonest" }))).toEqual(["Pod B", "pod a", "Pod 10", "Pod 9", "Carrel"]);
  });

  it("sorts A–Z, ignoring case and with numbers in order", () => {
    expect(names(view(rooms, { sort: "name" }))).toEqual(["Carrel", "Pod 9", "Pod 10", "pod a", "Pod B"]);
  });

  it("sorts by capacity high to low, ties A–Z", () => {
    expect(names(view(rooms, { sort: "capacity" }))).toEqual(["pod a", "Pod 10", "Pod B", "Pod 9", "Carrel"]);
  });

  it("sorts by longest free stretch high to low, ties soonest free first", () => {
    expect(names(view(rooms, { sort: "longest" }))).toEqual(["pod a", "Pod 10", "Pod B", "Carrel", "Pod 9"]);
  });

  it("leaves the rooms it was given as they were", () => {
    view(rooms, { sort: "name" });
    expect(names(rooms)).toEqual(["Pod B", "pod a", "Pod 10", "Pod 9", "Carrel"]);
  });
});

describe("filtering rooms", () => {
  const rooms = [
    room("B-30", { freeNow: true, longestFree: 45, type: "Group study", floor: "Floor 1" }),
    room("B-31", { freeNow: true, longestFree: 120, type: "Group study", floor: "Floor 2" }),
    room("Room 330", { freeNow: false, longestFree: 60, type: "Seminar room", floor: "Floor 2" }),
    room("Room 340", { freeNow: false, longestFree: 30, type: "Group study", floor: "Floor 3" }),
    room("Nook", { freeNow: true, longestFree: 0 }),
  ];

  it("keeps every room with no filters", () => {
    expect(names(view(rooms, {}))).toEqual(["B-30", "B-31", "Room 330", "Room 340", "Nook"]);
  });

  it("keeps only rooms free at the chosen time", () => {
    expect(names(view(rooms, { free: true }))).toEqual(["B-30", "B-31", "Nook"]);
  });

  it.each([
    [30, ["B-30", "B-31", "Room 330", "Room 340"]],
    [60, ["B-31", "Room 330"]],
    [120, ["B-31"]],
  ])("keeps only rooms with a free stretch of at least %i minutes", (minFree, expected) => {
    expect(names(view(rooms, { minFree }))).toEqual(expected);
  });

  it("keeps only rooms of the chosen type", () => {
    expect(names(view(rooms, { type: "Group study" }))).toEqual(["B-30", "B-31", "Room 340"]);
  });

  it("keeps only rooms on the chosen floor", () => {
    expect(names(view(rooms, { floor: "Floor 2" }))).toEqual(["B-31", "Room 330"]);
  });

  it("keeps only rooms that pass every filter, in the chosen order", () => {
    expect(names(view(rooms, { type: "Group study", minFree: 30, sort: "longest" }))).toEqual(["B-31", "B-30", "Room 340"]);
    expect(names(view(rooms, { free: true, floor: "Floor 2" }))).toEqual(["B-31"]);
    expect(names(view(rooms, { free: true, minFree: 60, type: "Group study", floor: "Floor 2" }))).toEqual(["B-31"]);
  });

  it("can leave no rooms", () => {
    expect(view(rooms, { type: "Seminar room", floor: "Floor 1" })).toEqual([]);
    expect(view(rooms, { free: true, type: "Seminar room" })).toEqual([]);
  });
});
