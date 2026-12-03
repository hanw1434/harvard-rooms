// The availability service: the one place pages and API routes get data from. It sits on a Source that supplies
// raw facts, made of a places part and a rooms part (each fake or live, picked in index.ts); everything derived is
// computed here.
// Dates are "YYYY-MM-DD" and times "HH:MM" (24-hour), both wall-clock in America/New_York.

import { addDays, formatTime, slotOf, slotRuns, toMinutes, weekday } from "../time";
import { eligibility } from "./eligibility";

/** Opening hours on one date. A close at midnight is "24:00". */
// shortcut: no closes after midnight (e.g. 2 AM reads as closed all day); extend if a library opens past midnight.
export type Hours = { open: string; close: string };

export type SourceLibrary = {
  slug: string;
  name: string;
  lat: number;
  lng: number;
  /** One line: "1 Oxford Street, Cambridge, MA 02138". */
  address: string;
};

export type Slot = { start: string; free: boolean };

export type SourceRoom = {
  id: string;
  name: string;
  capacity: number;
  /** Where the room is, as the library names it: "Floor 2", "Lower level". */
  floor?: string;
  /** The kind of room: "Group study", "Media studio", "Carrel", "Seminar room". */
  type?: string;
  photoUrl?: string;
  amenities?: string[];
  /** How loud it may be, as the library feed says: "Silent", "Quiet", "Conversational". */
  noise?: string;
  /** The library's description of the room, as plain text with a line per paragraph; who may book it is read from
   * this and its type. */
  description?: string;
  /** The room's booking page: its LibCal page, or the site a room not on LibCal is booked on; none for a room that
   * isn't booked online. */
  bookingUrl?: string;
  /** The room's bookable 15-minute slots that day, by start time; none for a room not on LibCal. */
  slots: Slot[];
  /**
   * For a room not on LibCal (from the library feed), whose free times aren't known, how it is had instead: first
   * come, first served, booked on another site (its `bookingUrl`), or reserved by asking library staff.
   */
  access?: "walk-in" | "book-elsewhere" | "ask-staff";
};

/** Raw facts about libraries and rooms. A live LibCal source must implement the same interface. */
export interface Source {
  libraries(): Promise<SourceLibrary[]>;
  /** A library's hours on a date, or null when it is closed all day. */
  hours(slug: string, date: string): Promise<Hours | null>;
  /**
   * A library's rooms on a date, and when that availability was fetched (ISO instant); `stale` when it couldn't be
   * refreshed, so this is the last good copy. Null when they couldn't be loaded at all.
   */
  rooms(slug: string, date: string): Promise<{ rooms: SourceRoom[]; fetchedAt: string; stale?: boolean } | null>;
  /** How many days ahead of today rooms can be booked: the last bookable date is today plus this many days. */
  bookingWindowDays(): Promise<number>;
  /** Whether libraries() leaves some libraries out because the site listing their rooms couldn't be read. */
  missingLibraries(): Promise<boolean>;
}

/** The part of a Source that says where libraries are and when they're open (fake, or the library feed). */
export type Places = Pick<Source, "libraries" | "hours">;
/** The part of a Source about rooms and their availability (fake, or LibCal). */
export type Rooms = Omit<Source, keyof Places>;

export type LibraryQuery = {
  date: string;
  from: string;
  size: number;
  /** No time was chosen: each library is shown at the first slot from `from` on that a room that fits is free in, or
   * at opening if that's later and none is. */
  earliest?: boolean;
};

export type LibrarySummary = SourceLibrary & {
  /** The time it is shown at: the chosen one, or the earliest a room is free (see LibraryQuery's `earliest`). */
  from: string;
  /** Open at the from-time. */
  open: boolean;
  /** Today's hours when open ("9 AM – 10 PM"). */
  hours: string;
  /** Rooms that fit the group and are free at the from-time. */
  freeNow: number;
  /** Rooms not on LibCal that fit the group (never free now): walk-in ones, and ones booked on another site or
   * through library staff. */
  walkIn: number;
  bookElsewhere: number;
  /** False when its rooms couldn't be loaded at all, so it has none (and none free). */
  roomsLoaded: boolean;
};

export type LibraryList = {
  /** Sorted by name. */
  libraries: LibrarySummary[];
  /** When the oldest of the libraries' data was fetched (ISO instant); null when none's could be loaded. */
  fetchedAt: string | null;
  /** Some library's data couldn't be refreshed, so it's a last good copy. */
  stale: boolean;
  /** Some libraries are left out, as the site listing their rooms couldn't be read. */
  missingLibraries: boolean;
};

export type Room = SourceRoom & {
  /** The school whose affiliates or students alone may book it ("Divinity affiliates", "HGSE students"); null when
   * the room's wording gives no clear signal. */
  eligibility: string | null;
  /** Free at the from-time. */
  freeNow: boolean;
  /** The first free slot at or after the from-time, up to the end of the next open day; null when there is none. */
  nextAvailable: { date: string; time: string } | null;
  /** Minutes in the longest run of free slots on the date from the from-time on (a run already under way counts from it). */
  longestFree: number;
};

export type RoomList = {
  library: LibrarySummary;
  /** Rooms that fit the group, with their slots within the date's opening hours; free now first, then soonest free. */
  rooms: Room[];
  /**
   * When the rooms' availability was fetched (ISO instant): the older fetch if the next open day was looked at too.
   * Null when the rooms couldn't be loaded (see `library.roomsLoaded`).
   */
  fetchedAt: string | null;
  /** The availability couldn't be refreshed, so it's a last good copy. */
  stale: boolean;
};

const TIME_ZONE = "America/New_York";

/** The date and time it is in America/New_York at an instant, e.g. the current time. */
export function newYorkNow(now: Date): { date: string; from: string } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: TIME_ZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(now)
      .map((part) => [part.type, part.value]),
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, from: `${parts.hour}:${parts.minute}` };
}

/** Minutes in the longest run of back-to-back free slots, counting a run that has already begun from the from-time. */
function longestFree(slots: Slot[], from: string): number {
  const lengths = slotRuns(slots)
    .filter((run) => run.free)
    .map((run) => toMinutes(run.end) - Math.max(toMinutes(run.start), toMinutes(from)));
  return Math.max(0, ...lengths);
}

/** Rooms free now first, then by next available (none last), then by name. */
function soonestFree(a: Room, b: Room): number {
  const when = (room: Room) => (room.nextAvailable ? `${room.nextAvailable.date} ${room.nextAvailable.time}` : "~"); // "~" sorts after digits
  return (
    Number(b.freeNow) - Number(a.freeNow) ||
    (when(a) < when(b) ? -1 : when(a) > when(b) ? 1 : 0) ||
    a.name.localeCompare(b.name)
  );
}

/** The slots that start while the library is open; none when it is closed all day. */
const withinHours = (slots: Slot[], hours: Hours | null) =>
  slots.filter((slot) => hours && hours.open <= slot.start && slot.start < hours.close);

export function createAvailabilityService(source: Source) {
  /** The first day after a date that the library is open, within a week. */
  async function nextOpenDay(slug: string, date: string) {
    for (let days = 1; days <= 7; days++) {
      const day = addDays(date, days);
      const hours = await source.hours(slug, day);
      if (hours) return { date: day, days, hours };
    }
    return null;
  }

  /** For a library closed at the from-time: "Closed · opens 9 AM", "… opens tomorrow 9 AM", "… opens Monday 9 AM". */
  async function closedLabel(slug: string, date: string, from: string, today: Hours | null): Promise<string> {
    if (today && from < today.open) return `Closed · opens ${formatTime(today.open)}`;
    const next = await nextOpenDay(slug, date);
    if (!next) return "Closed";
    const when = next.days === 1 ? "tomorrow" : `${next.days === 7 ? "next " : ""}${weekday(next.date, "long")}`;
    return `Closed · opens ${when} ${formatTime(next.hours.open)}`;
  }

  /** A library at the from-time, and its rooms that fit the group, with slots within opening hours. */
  async function summarize(library: SourceLibrary, { date, from: start, size, earliest }: LibraryQuery) {
    const [hours, loaded] = await Promise.all([source.hours(library.slug, date), source.rooms(library.slug, date)]);
    // Rooms only faculty or staff may book, or that can't be booked online, are never shown.
    const fits = (loaded?.rooms ?? []).flatMap((room) => {
      const { hidden, tag } = eligibility(`${room.type ?? ""}\n${room.description ?? ""}`);
      if (hidden || room.capacity < size) return [];
      return [{ ...room, eligibility: tag, slots: withinHours(room.slots, hours) }];
    });
    const firstFree = fits.flatMap((room) => room.slots.filter((s) => s.free && s.start >= start).map((s) => s.start));
    const from = earliest ? (firstFree.sort()[0] ?? (hours && start < hours.open ? hours.open : start)) : start;
    const fromSlot = slotOf(from);
    const open = !!hours && hours.open <= from && from < hours.close;
    const fitting = fits.map((room) => ({
      ...room,
      freeNow: open && room.slots.some((s) => s.start === fromSlot && s.free),
    }));
    const freeNow = fitting.filter((room) => room.freeNow).length;
    const walkIn = fitting.filter((room) => room.access === "walk-in").length;
    const bookElsewhere = fitting.filter((room) => room.access && room.access !== "walk-in").length;
    const label = open
      ? `${formatTime(hours.open)} – ${formatTime(hours.close)}`
      : await closedLabel(library.slug, date, from, hours);
    return {
      summary: { ...library, from, open, hours: label, freeNow, walkIn, bookElsewhere, roomsLoaded: !!loaded },
      rooms: fitting,
      fetchedAt: loaded?.fetchedAt ?? null,
      stale: !!loaded?.stale,
    };
  }

  /** A library by its slug, or null when there is no such library. */
  const libraryOf = async (slug: string) => (await source.libraries()).find((l) => l.slug === slug) ?? null;

  return {
    library: libraryOf,

    async listLibraries(query: LibraryQuery): Promise<LibraryList> {
      const [libraries, missingLibraries] = await Promise.all([source.libraries(), source.missingLibraries()]);
      const results = await Promise.all(libraries.map((library) => summarize(library, query)));
      return {
        libraries: results.map((result) => result.summary).sort((a, b) => a.name.localeCompare(b.name)),
        fetchedAt: results.flatMap((result) => result.fetchedAt ?? []).sort()[0] ?? null,
        stale: results.some((result) => result.stale),
        missingLibraries,
      };
    },

    /** One library's rooms at the from-time, or null when there is no such library. */
    async listRooms(slug: string, query: LibraryQuery): Promise<RoomList | null> {
      const library = await libraryOf(slug);
      if (!library) return null;
      const { summary, rooms, fetchedAt, stale } = await summarize(library, query);
      const fromSlot = slotOf(summary.from);

      // The next open day and its rooms (null if they couldn't be loaded), fetched once and only if some room has
      // nothing free on the date.
      let nextDay: ReturnType<typeof fetchNextDay> | undefined;
      async function fetchNextDay() {
        const day = await nextOpenDay(slug, query.date);
        const loaded = day && (await source.rooms(slug, day.date));
        return loaded && { ...day, ...loaded };
      }

      async function nextAvailable(room: SourceRoom, later: Slot[]) {
        const today = later.find((s) => s.free);
        if (today) return { date: query.date, time: today.start };
        const day = await (nextDay ??= fetchNextDay());
        if (!day) return null;
        const slots = day.rooms.find((r) => r.id === room.id)?.slots ?? [];
        const free = withinHours(slots, day.hours).find((s) => s.free);
        return free ? { date: day.date, time: free.start } : null;
      }

      const withAvailability = await Promise.all(
        rooms.map(async (room) => {
          const later = room.slots.filter((s) => s.start >= fromSlot);
          return {
            ...room,
            nextAvailable: await nextAvailable(room, later),
            longestFree: longestFree(later, summary.from),
          };
        }),
      );
      // The data is as old, and as stale, as the older of the date's and, if it was needed, the next open day's.
      const next = await nextDay;
      return {
        library: summary,
        rooms: withAvailability.sort(soonestFree),
        fetchedAt: next && fetchedAt && next.fetchedAt < fetchedAt ? next.fetchedAt : fetchedAt,
        stale: stale || !!next?.stale,
      };
    },

    /** The dates that can be chosen: from today to the end of the booking window. */
    async bookableDates(today: string): Promise<{ first: string; last: string }> {
      return { first: today, last: addDays(today, await source.bookingWindowDays()) };
    },
  };
}
