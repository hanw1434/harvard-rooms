// Rooms and their availability from Harvard's LibCal sites (Harvard Library's main one and Countway's, which serve
// the same pages), read from public pages anyone can open without logging in. Plain code with an injected fetch;
// index.ts caches each call.

import { addDays, toMinutes, toTime } from "../time";
import { request, slugOf } from "./library-feed";
import { newYorkNow, type Rooms, type SourceRoom } from "./service";

/** A LibCal site (see siteConfig.libcalSites): its address, and the library (slug) its locations are, if one. */
export type LibCalSite = { base: string; library?: string };

/** A LibCal page that isn't as the parser expects: LibCal's format has changed. */
export class FormatError extends Error {
  constructor(url: string, cause: unknown) {
    super(`${url} couldn't be read: ${cause instanceof Error ? cause.message : cause}`, { cause });
  }
}

/** A LibCal location: its id, and the slug of its name (the same as the library feed's for the same name). */
type LibCalLocation = { lid: number; slug: string };
/** A room as LibCal lists it; its slots and booking link depend on the date. */
type LibCalRoom = Omit<SourceRoom, "slots" | "bookingUrl">;
/**
 * A location's free slot start times on a date by room id, and when they were fetched (ISO instant); `stale` when
 * they couldn't be refreshed, so this is the last good copy (see `withLastGood` in safeguard.ts).
 */
export type LibCalAvailability = { free: Record<string, string[]>; fetchedAt: string; stale?: boolean };

const MONTHS = "January February March April May June July August September October November December".split(" ");
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " " };

/** HTML as plain text: tags dropped, entities decoded, white space collapsed. */
const plain = (html: string) =>
  html
    .replace(/<[^>]*>/g, " ")
    .replace(/&(?:#(\d+)|(\w+));/g, (entity, code, name) =>
      code ? String.fromCodePoint(Number(code)) : (ENTITIES[name] ?? entity),
    )
    .replace(/\s+/g, " ")
    .trim();

/** A description's HTML as plain text, a line per paragraph, so eligibility doesn't read two as one sentence. */
const paragraphs = (html: string) =>
  html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, "")
    .split(/\n\s*\n|<br\b[^>]*>|<\/(?:p|li|div)>/i)
    .map(plain)
    .filter(Boolean)
    .join("\n");

/** The locations in the Location menu of LibCal's accessible booking page. */
function parseLocations(html: string): LibCalLocation[] {
  const menu = /<select[^>]*id="s-lc-location"[^>]*>([\s\S]*?)<\/select>/.exec(html)?.[1] ?? "";
  const locations = [...menu.matchAll(/<option value="(\d+)"[^>]*>([^<]*)</g)].map(([, lid, name]) => ({
    lid: Number(lid),
    slug: slugOf(plain(name)),
  }));
  if (!locations.length) throw new Error("No locations in LibCal's booking page");
  return locations;
}

/** The rooms in a location's "search by space" results, which LibCal limits to spaces (not seats). */
function parseRooms(html: string, base: string): LibCalRoom[] {
  if (!html.includes('id="s-lc-eq-search-results"')) throw new Error("No search results in LibCal's page");
  return html
    .split('<div class="media s-lc-booking-suggestion">')
    .slice(1)
    .map((result) => {
      const [, id, name] = /<a href="\/space\/(\d+)"\s*>([\s\S]*?)<\/a>/.exec(result) ?? [];
      const capacity = Number(/fa-user"[^>]*><\/i>\s*(\d+)/.exec(result)?.[1]);
      if (!id || !capacity) throw new Error("Unreadable room in LibCal's search results");
      // "Study Rooms | Tozzer Study Rooms": the category, then the zone when there is one. LibCal has no floors;
      // a zone is an area, only once a floor ("Second Floor" at Harvard-Yenching).
      const type = plain(/class="s-lc-booking-group">([\s\S]*?)<\/div>/.exec(result)?.[1] ?? "").split(" | ")[0];
      const photo = /<img[^>]*src="([^"]+)"/.exec(result)?.[1];
      // Cut short after about 250 characters, ending "...".
      const description = paragraphs(/class="s-lc-booking-desc">([\s\S]*?)<\/div>/.exec(result)?.[1] ?? "");
      return {
        id,
        name: plain(name),
        capacity,
        type: type || undefined,
        // Protocol-relative ("//libapps…") made absolute; LibCal's stand-in picture is no photo.
        photoUrl: photo && !photo.endsWith("/default-space.png") ? new URL(photo, base).href : undefined,
        description: description || undefined,
      };
    });
}

/**
 * Whether a room's description is the rooms list's cut-off one.
 * shortcut: a trailing "..." is read as cut short; if LibCal marks that another way, a limit in the lost tail (as for
 * Cabot's Media Studios) is missed, so check the fixtures for it when re-recording.
 */
export const cutShort = (room: { description?: string }) => !!room.description?.endsWith("...");

/** A room's description in full, then its features and directions, from the room's own page. */
function parseDescription(html: string): string {
  // Up to the booking grid, so a <div> within the description can't cut it short.
  const section = /class="s-lc-section-description"[^>]*>([\s\S]*?)<div id="col1"/.exec(html)?.[1];
  if (section === undefined) throw new Error("No description in LibCal's room page");
  return paragraphs(section.replace(/<h2[\s\S]*?<\/h2>/gi, "")); // without the "Description" and "Directions" headings
}

const SLOT_TIME = /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/; // "2026-11-13 15:30:00", New York wall-clock
const attribute = (tag: string, name: string) => new RegExp(`${name}="([^"]*)"`).exec(tag)?.[1] ?? "";

/**
 * The free 15-minute slots on the date in a location's accessible availability page, by room id. The page has a
 * checkbox for each slot a booking can start in; booked and unavailable times aren't listed.
 */
function parseFreeTimes(html: string, date: string): Record<string, string[]> {
  if (!html.includes('id="s-lc-eq-filters-form"')) throw new Error("No availability in LibCal's page");
  const free: Record<string, string[]> = {};
  for (const [checkbox] of html.matchAll(/<input[^>]*class="booking-checkbox"[^>]*>/g)) {
    const [eid, start, end] = ["data-eid", "data-start", "data-end"].map((name) => attribute(checkbox, name));
    if (!eid || !SLOT_TIME.test(start) || !SLOT_TIME.test(end)) throw new Error(`Unreadable LibCal slot: ${checkbox}`);
    if (start.slice(0, 10) !== date) continue;
    // Slots seen so far are 15 minutes; a longer one is split. One that ends on the next day ends at midnight.
    const until = end.slice(0, 10) === date ? toMinutes(end.slice(11, 16)) : 24 * 60;
    for (let minute = toMinutes(start.slice(11, 16)); minute < until; minute += 15) {
      (free[eid] ??= []).push(toTime(minute));
    }
  }
  return free;
}

/** Slot start times over a whole day; the service keeps those within the library's opening hours. */
const DAY = Array.from({ length: 96 }, (_, i) => toTime(i * 15));

/** A LibCal site's public pages, each fetched and read as plain data. No Referer or other borrowed header is sent. */
export function libcalClient({ base, library }: LibCalSite, fetchFn: typeof fetch = fetch) {
  /** A page read by `parse`; a page it can't read throws a FormatError. */
  async function read<T>(url: string, parse: (html: string) => T): Promise<T> {
    const html = await (await request(fetchFn, url)).text();
    try {
      return parse(html);
    } catch (error) {
      throw new FormatError(url, error);
    }
  }

  return {
    base,

    /** Every location on the booking pages, in LibCal's order; each is its site's library when the site has one. */
    async locations() {
      const locations = await read(`${base}/r/accessible`, parseLocations);
      // shortcut: such a site has one location; if it gets more, all are the library but only the first one's rooms
      // show, so merge their rooms then.
      return library ? locations.map((location) => ({ ...location, slug: library })) : locations;
    },

    /**
     * A location's rooms, each description in full: from the room's own page when the list cuts it short. When that
     * page can't be read, the description stays cut short (see `cutShort`), and index.ts keeps such a list briefly.
     */
    async rooms(lid: number): Promise<LibCalRoom[]> {
      const rooms = await read(`${base}/r/search?m=s&lid=${lid}&gid=0&capacity=0`, (html) => parseRooms(html, base));
      return Promise.all(
        rooms.map(async (room) => {
          if (!cutShort(room)) return room;
          try {
            return { ...room, description: (await read(`${base}/space/${room.id}`, parseDescription)) || undefined };
          } catch (error) {
            console.error(`Couldn't read room ${room.id}'s page on LibCal; using its cut-off description.`, error);
            return room;
          }
        }),
      );
    },

    /** How many days after today a location takes bookings, which LibCal says when asked for a later date. */
    async bookingWindowDays(lid: number): Promise<number> {
      const today = newYorkNow(new Date()).date;
      // shortcut: a window of 4 weeks or more (none so far) reads as unreadable; ask further out if one appears.
      const url = `${base}/r/search?m=t&lid=${lid}&gid=0&capacity=0&date=${addDays(today, 28)}&start=10:00&end=11:00`;
      const last = await read(url, (html) => {
        // "… No bookings are possible after Friday, November 27, 2026."
        const [, month, day, year] = /No bookings are possible after \w+, (\w+) (\d{1,2}), (\d{4})/.exec(html) ?? [];
        if (!MONTHS.includes(month)) throw new Error("Unreadable booking window in LibCal's page");
        return Date.UTC(Number(year), MONTHS.indexOf(month), Number(day));
      });
      return Math.round((last - Date.parse(today)) / 86_400_000);
    },

    /** A location's free times on a date, from the page LibCal offers screen-reader users in place of its grid. */
    availability: async (lid: number, date: string): Promise<LibCalAvailability> => ({
      free: await read(
        `${base}/r/accessible/availability?lid=${lid}&zone=0&gid=0&capacity=0&space=0&date=${date}`,
        (html) => parseFreeTimes(html, date),
      ),
      fetchedAt: new Date().toISOString(),
    }),
  };
}

export type LibCal = ReturnType<typeof libcalClient>;

/** Each site's locations, each with its site, or null for a site whose locations can't be read. */
const locationsBySite = (sites: LibCal[]) =>
  Promise.all(
    sites.map((site) =>
      site.locations().then(
        (locations) => locations.map((location) => ({ ...location, site })),
        (error) => {
          console.error(`Couldn't read ${site.base}'s locations; leaving its libraries out.`, error);
          return null;
        },
      ),
    ),
  );

/**
 * The site and location that are a library (by slug), if any. A site whose locations can't be read is passed over, so
 * its trouble doesn't hide the other sites' libraries; this throws only when no site's can be read.
 */
async function locationOf(sites: LibCal[], slug: string) {
  const bySite = await locationsBySite(sites);
  if (bySite.every((locations) => !locations)) throw new Error("No LibCal site's locations could be read");
  return bySite.flatMap((locations) => locations ?? []).find((location) => location.slug === slug);
}

/** The rooms part of a Source, from LibCal sites' clients, the main site first (index.ts gives it cached ones). */
export function libcalRooms(sites: LibCal[]): Rooms {
  return {
    async rooms(slug, date) {
      try {
        const location = await locationOf(sites, slug);
        if (!location) throw new Error(`No LibCal location for ${slug}`);
        const { site, lid } = location;
        const [rooms, { free, fetchedAt, stale }] = await Promise.all([site.rooms(lid), site.availability(lid, date)]);
        return {
          rooms: rooms.map((room) => ({
            ...room,
            // The room's LibCal page, its grid opened on the date (checked on both sites: ?date=2026-11-20 shows 20
            // November).
            bookingUrl: `${site.base}/space/${room.id}?date=${date}`,
            // Every time LibCal doesn't list as free is booked or unavailable, past times today included.
            slots: DAY.map((start) => ({ start, free: free[room.id]?.includes(start) ?? false })),
          })),
          fetchedAt,
          stale,
        };
      } catch (error) {
        // One library's failure, with no good copy to fall back on, says so for it rather than breaking the page.
        console.error(`Couldn't get ${slug}'s rooms on ${date} from LibCal; saying so.`, error);
        return null;
      }
    },

    missingLibraries: async () => (await locationsBySite(sites)).includes(null),

    async bookingWindowDays() {
      try {
        // shortcut: LibCal sets the window per location, and the main site's first location's (Cabot's) stands for
        // all. Countway's was the same 14 days when checked; a date past a location's own window shows no free rooms
        // there. Ask each location if their windows turn out to differ.
        const [main] = sites;
        const [first] = await main.locations();
        return await main.bookingWindowDays(first.lid);
      } catch (error) {
        console.error("Couldn't read LibCal's booking window; offering today only.", error);
        return 0;
      }
    },
  };
}

/**
 * Whether a library (by slug) is a LibCal location with rooms; Places lists only those. A location whose rooms
 * can't be read counts, so it shows (with no rooms) rather than vanishing.
 */
export function hasLibCalRooms(sites: LibCal[]) {
  return async (slug: string) => {
    const location = await locationOf(sites, slug);
    return !!location && (await location.site.rooms(location.lid).then((rooms) => rooms.length > 0, () => true));
  };
}
