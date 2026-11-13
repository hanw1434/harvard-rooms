// The availability service: the one place pages and API routes get data from. It sits on a Source
// (fake or live LibCal, picked in siteConfig) that supplies raw facts; everything derived is computed here.
// Dates are "YYYY-MM-DD" and times "HH:MM" (24-hour), both wall-clock in America/New_York.

/** Opening hours on one date. A close at midnight is "24:00". */
// shortcut: no closes after midnight (e.g. 2 AM reads as closed all day); extend if LibCal hours need it (#9).
export type Hours = { open: string; close: string };

export type SourceLibrary = { slug: string; name: string; lat: number; lng: number };

export type SourceRoom = {
  id: string;
  name: string;
  capacity: number;
  /** The room's bookable 15-minute slots that day, by start time. */
  slots: { start: string; free: boolean }[];
};

/** Raw facts about libraries and rooms. A live LibCal source must implement the same interface. */
export interface Source {
  libraries(): Promise<SourceLibrary[]>;
  /** A library's hours on a date, or null when it is closed all day. */
  hours(slug: string, date: string): Promise<Hours | null>;
  /** A library's rooms on a date, and when that availability was fetched (ISO instant). */
  rooms(slug: string, date: string): Promise<{ rooms: SourceRoom[]; fetchedAt: string }>;
}

export type LibraryQuery = { date: string; from: string; size: number };

export type LibrarySummary = SourceLibrary & {
  /** Open at the from-time. */
  open: boolean;
  /** Today's hours when open ("9 AM – 10 PM"). */
  hours: string;
  /** Rooms that fit the group and are free at the from-time. */
  freeNow: number;
};

export type LibraryList = {
  /** Sorted by name. */
  libraries: LibrarySummary[];
  /** When the oldest of the libraries' data was fetched (ISO instant). */
  fetchedAt: string;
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

/** The start of the 15-minute slot a time falls in: "14:37" → "14:30". */
function slotOf(time: string): string {
  const minutes = Number(time.slice(3));
  return `${time.slice(0, 3)}${String(minutes - (minutes % 15)).padStart(2, "0")}`;
}

/** "09:00" → "9 AM", "17:45" → "5:45 PM", "24:00" → "midnight". */
function formatTime(time: string): string {
  if (time === "24:00") return "midnight";
  const hour = Number(time.slice(0, 2));
  const minutes = time.slice(3) === "00" ? "" : time.slice(2);
  return `${hour % 12 || 12}${minutes} ${hour < 12 ? "AM" : "PM"}`;
}

function addDays(date: string, days: number): string {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

export function createAvailabilityService(source: Source) {
  /** For a library closed at the from-time: "Closed · opens 9 AM", "… opens tomorrow 9 AM", "… opens Monday 9 AM". */
  async function closedLabel(slug: string, date: string, from: string, today: Hours | null): Promise<string> {
    if (today && from < today.open) return `Closed · opens ${formatTime(today.open)}`;
    for (let days = 1; days <= 7; days++) {
      const day = addDays(date, days);
      const hours = await source.hours(slug, day);
      if (!hours) continue;
      const weekday = new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
      const when = days === 1 ? "tomorrow" : days === 7 ? `next ${weekday}` : weekday;
      return `Closed · opens ${when} ${formatTime(hours.open)}`;
    }
    return "Closed";
  }

  return {
    async listLibraries({ date, from, size }: LibraryQuery): Promise<LibraryList> {
      const slot = slotOf(from);
      const results = await Promise.all(
        (await source.libraries()).map(async (library) => {
          const [hours, { rooms, fetchedAt }] = await Promise.all([
            source.hours(library.slug, date),
            source.rooms(library.slug, date),
          ]);
          const open = !!hours && hours.open <= from && from < hours.close;
          const freeNow = open
            ? rooms.filter((room) => room.capacity >= size && room.slots.some((s) => s.start === slot && s.free)).length
            : 0;
          const label = open
            ? `${formatTime(hours.open)} – ${formatTime(hours.close)}`
            : await closedLabel(library.slug, date, from, hours);
          return { summary: { ...library, open, hours: label, freeNow }, fetchedAt };
        }),
      );
      return {
        libraries: results.map((result) => result.summary).sort((a, b) => a.name.localeCompare(b.name)),
        fetchedAt: results.map((result) => result.fetchedAt).sort()[0],
      };
    },
  };
}
