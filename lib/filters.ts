// The filters in a page's address: ?date=YYYY-MM-DD&from=HH:MM&size=N. Safe on the server and in the browser.

import { nextSlot } from "./time";

/** A page's query, as Next.js gives it. */
export type Query = Record<string, string | string[] | undefined>;

/** The query parameters the filters own; any others belong to someone else and are kept as they are. */
export const FILTERS = ["date", "from", "size"] as const;

/** The largest group size that can be chosen, shown as "8+": rooms that fit 8 or more. */
export const MAX_SIZE = 8;

export type Filters = {
  date: string;
  /** The chosen time; with none, the time to look for the earliest free room from (see `earliest`). */
  from: string;
  /** No time was chosen, so each library is shown at the earliest a room that fits is free from `from` on. */
  earliest: boolean;
  size: number;
  /** The given, valid filters as a query string ("?size=4"), to carry in links; "" when none were given. */
  search: string;
};

/**
 * The filters in a page's query; each missing or invalid one falls back to its default: today, the earliest a room is
 * free (from the next quarter hour today, as a slot that has begun can't be booked; from midnight on another day), a
 * group of one.
 */
export function parseFilters(
  query: Query,
  now: { date: string; from: string },
  dates: { first: string; last: string },
): Filters {
  const valid = {
    // toJSON is null for a date that doesn't exist, and rolls 2026-11-31 over to December.
    date: (value: string) =>
      /^\d{4}-\d{2}-\d{2}$/.test(value) &&
      value >= dates.first &&
      value <= dates.last &&
      new Date(value).toJSON()?.slice(0, 10) === value,
    from: (value: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value),
    size: (value: string) => /^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= MAX_SIZE,
  };
  const given = new URLSearchParams();
  for (const key of FILTERS) {
    const value = [query[key]].flat()[0];
    if (value !== undefined && valid[key](value)) given.set(key, value);
  }
  const date = given.get("date") ?? now.date;
  return {
    date,
    from: given.get("from") ?? (date === now.date ? nextSlot(now.from) : "00:00"),
    earliest: !given.has("from"),
    size: Number(given.get("size") ?? 1),
    search: given.size ? `?${given}` : "",
  };
}
