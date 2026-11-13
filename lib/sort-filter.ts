// How a library page sorts and filters its rooms, kept in the page's address alongside the filter bar's values:
// ?sort=name&free=1&minFree=60&type=Carrel&floor=Floor+2. Safe on the server and in the browser.

import type { Room } from "@/lib/availability";
import type { Query } from "./filters";

export const SORTS = ["soonest", "name", "capacity", "longest"] as const;
export type Sort = (typeof SORTS)[number];

/** The minimum free times that can be chosen, in minutes. */
export const MIN_FREE = [30, 60, 120] as const;

/** The query parameters the filters own; "Clear filters" removes them. */
const FILTER_KEYS = ["free", "minFree", "type", "floor"] as const;
/** The query parameters the sort and filters own; any others belong to someone else and are kept as they are. */
export const SORT_FILTER_KEYS = ["sort", ...FILTER_KEYS] as const;

/** The sort and filters chosen. */
export type SortFilterChoice = {
  sort: Sort;
  /** Only rooms free at the chosen time. */
  free: boolean;
  /** Only rooms whose longest free stretch is at least this many minutes; 0 for any. */
  minFree: number;
  type: string | null;
  floor: string | null;
};

export type SortFilter = SortFilterChoice & {
  /** The types and floors to choose from; none when choosing one would keep every room. */
  types: string[];
  floors: string[];
  /** Some filter is on. */
  filtered: boolean;
  /** The page's query without the filters, keeping the sort and every other parameter ("?size=4"); "" when none are left. */
  clearSearch: string;
};

const byName = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });

/** The values the rooms have for a field, A–Z; none when they all have the same one (or none), as it would filter nothing. */
function choices(rooms: Room[], field: "type" | "floor"): string[] {
  const values = new Set(rooms.map((room) => room[field]));
  return values.size > 1 ? [...values].filter((value) => value !== undefined).sort(byName) : [];
}

/**
 * The sort and filters in a library page's query, with `rooms` being the library's rooms before filtering. Each
 * missing or invalid one is the default, and a type or floor that isn't among the choices is ignored.
 */
export function parseSortFilter(query: Query, rooms: Room[]): SortFilter {
  const first = (key: string) => [query[key]].flat()[0];
  const types = choices(rooms, "type");
  const floors = choices(rooms, "floor");
  const sort = SORTS.find((s) => s === first("sort")) ?? "soonest";
  const free = first("free") === "1";
  const minFree = MIN_FREE.find((m) => String(m) === first("minFree")) ?? 0;
  const type = types.find((t) => t === first("type")) ?? null;
  const floor = floors.find((f) => f === first("floor")) ?? null;

  const cleared = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (!(FILTER_KEYS as readonly string[]).includes(key)) for (const v of [value ?? []].flat()) cleared.append(key, v);
  }
  return {
    sort,
    free,
    minFree,
    type,
    floor,
    types,
    floors,
    filtered: free || minFree > 0 || type !== null || floor !== null,
    clearSearch: cleared.size ? `?${cleared}` : "",
  };
}

// Array sorts are stable, so ties keep the service's soonest-free order unless broken here.
const ORDER: Record<Sort, ((a: Room, b: Room) => number) | null> = {
  soonest: null, // the service's order
  name: (a, b) => byName(a.name, b.name),
  capacity: (a, b) => b.capacity - a.capacity || byName(a.name, b.name),
  longest: (a, b) => b.longestFree - a.longestFree,
};

/** The rooms that pass the filters, in the chosen order; `rooms` is in the service's soonest-free order and is left as it is. */
export function sortAndFilter(rooms: Room[], { sort, free, minFree, type, floor }: SortFilterChoice): Room[] {
  const kept = rooms.filter(
    (room) =>
      (!free || room.freeNow) &&
      room.longestFree >= minFree &&
      (type === null || room.type === type) &&
      (floor === null || room.floor === floor),
  );
  const order = ORDER[sort];
  return order ? kept.sort(order) : kept;
}
