// Library places from Harvard Library's public JSON feed (what its Find a Space pages use): where libraries are, and
// their hours. Which of them appear is up to LibCal (libcal.ts). Plain code with an injected fetch; index.ts caches it.

import { siteConfig } from "../site-config";
import { toTime } from "../time";
import type { Hours, Places, SourceLibrary } from "./service";

const LIBRARIES_URL = "https://library.harvard.edu/api/v1/library/rooms?_format=json";
// The feed has each library's hours for the current week only (Sunday to Saturday), so later dates come from the
// JSON behind LibCal's weekly-hours widget, for the same LibCal hours locations. 5 weeks cover the date picker's
// two weeks plus a week of looking ahead for when a library next opens.
const HOURS_URL = "https://libcal.library.harvard.edu/widget/hours/grid?iid=4167&format=json&weeks=5&systemTime=0";

/** What the places part needs, as plain data so Next.js can cache it. */
export type LibraryFeed = {
  libraries: SourceLibrary[];
  /** Hours by library slug, then by date; a date not listed is beyond what the feed and LibCal say. */
  hours: Record<string, Record<string, Hours | null>>;
};

// The parts of the responses that are used.
type LibCalDay = { date: string; times: { status: string; hours?: { from: string; to: string }[] } };
/** A LibCal hours location's weeks, each by weekday ("Sunday" …). */
type HoursLocation = { lid: number; weeks: Record<string, LibCalDay>[] };
type FeedLibrary = {
  id: string;
  name: string;
  coordinates: { latitude: number; longitude: number };
  address: Record<"address_line1" | "address_line2" | "locality" | "administrative_area" | "postal_code", string | null>;
  weeks_hours: { locations: HoursLocation[] };
};

/** "9am" → "09:00", "5:30pm" → "17:30", "12am" → "00:00". */
function time24(text: string): string {
  const match = /^(\d{1,2})(?::(\d{2}))?([ap]m)$/.exec(text);
  if (!match) throw new Error(`Unreadable time in the library hours: ${text}`);
  return toTime(((Number(match[1]) % 12) + (match[3] === "pm" ? 12 : 0)) * 60 + Number(match[2] ?? 0));
}

/** One day's hours as LibCal gives them, as Hours; null when closed. */
function dayHours(times: LibCalDay["times"]): Hours | null {
  if (times.status === "24hours") return { open: "00:00", close: "24:00" };
  if (times.status !== "open") return null; // "closed", and also "ByApp", "text" (a note) and "not-set"
  // shortcut: a break between two ranges reads as open, and a close after midnight as midnight (Hours has one
  // range within the day); extend Hours if a library opens past midnight.
  const open = time24(times.hours![0].from);
  const close = time24(times.hours!.at(-1)!.to);
  return { open, close: close <= open ? "24:00" : close };
}

/** A LibCal hours location's hours, by date; none for a missing location. */
function hoursByDate(location: HoursLocation | undefined): Record<string, Hours | null> {
  const days = location?.weeks.flatMap((week) => Object.values(week)) ?? [];
  return Object.fromEntries(days.map((day) => [day.date, dayHours(day.times)]));
}

/** "Cabot Science Library" → "cabot-science-library". */
export const slugOf = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

function parseFeed(libraries: FeedLibrary[], grid: { locations: HoursLocation[] }): LibraryFeed {
  const feed: LibraryFeed = { libraries: [], hours: {} };
  for (const library of libraries) {
    const { latitude, longitude } = library.coordinates;
    if (typeof latitude !== "number" || typeof longitude !== "number") {
      throw new Error(`No coordinates for ${library.name} in the library feed`);
    }
    const { address_line1, address_line2, locality, administrative_area, postal_code } = library.address;
    const region = [administrative_area, postal_code].filter(Boolean).join(" ");
    const slug = slugOf(library.name);
    feed.libraries.push({
      slug,
      name: library.name,
      lat: latitude,
      lng: longitude,
      address: [address_line1, address_line2, locality, region]
        .map((part) => part?.trim())
        .filter(Boolean)
        .join(", "),
    });
    const [location] = library.weeks_hours.locations;
    const later = grid.locations.find((l) => l.lid === location.lid);
    feed.hours[slug] = { ...hoursByDate(later), ...hoursByDate(location) };
  }
  if (!feed.libraries.length) throw new Error("No libraries in the library feed");
  return feed;
}

/** A GET or POST that names the app as an unofficial client, gives up after 10 s, and throws on an error status. */
export async function request(fetchFn: typeof fetch, url: string, init?: RequestInit): Promise<Response> {
  const response = await fetchFn(url, {
    ...init,
    headers: { "User-Agent": `${siteConfig.name.replace(/\s/g, "")}/0.1 (unofficial)`, ...init?.headers },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return response;
}

const getJson = async (fetchFn: typeof fetch, url: string) => (await request(fetchFn, url)).json();

/**
 * A loader of the library feed that keeps the last good copy: when a fetch fails or a response can't be read, it
 * returns what the last load that worked returned, and throws only when none has.
 */
export function libraryFeedLoader(fetchFn: typeof fetch = fetch): () => Promise<LibraryFeed> {
  let lastGood: LibraryFeed | undefined;
  return async () => {
    try {
      // One request after another, so a failure doesn't send the rest.
      const libraries = await getJson(fetchFn, LIBRARIES_URL);
      return (lastGood = parseFeed(libraries, await getJson(fetchFn, HOURS_URL)));
    } catch (error) {
      if (!lastGood) throw error;
      console.error("Couldn't refresh the library feed; keeping the last good copy.", error);
      return lastGood;
    }
  };
}

/** The places part of a Source, from a library feed loader: the feed's libraries that book rooms on LibCal. */
export function feedPlaces(load: () => Promise<LibraryFeed>, onLibCal: (slug: string) => Promise<boolean>): Places {
  return {
    async libraries() {
      const { libraries } = await load();
      const listed = await Promise.all(libraries.map((library) => onLibCal(library.slug)));
      return libraries.filter((_, i) => listed[i]);
    },
    hours: async (slug, date) => (await load()).hours[slug]?.[date] ?? null,
  };
}
