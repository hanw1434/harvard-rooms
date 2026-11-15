// Library places from Harvard Library's public JSON feed (what its Find a Space pages use): where libraries are, and
// their hours. A library appears if it is a LibCal location with rooms (libcal.ts), or else has rooms in the feed. The
// feed's spaces also give LibCal's rooms their photos, amenities, noise level and floor, and are the rooms of the
// libraries not on LibCal. Plain code with an injected fetch; index.ts caches it.

import { siteConfig } from "../site-config";
import { toTime } from "../time";
import type { Hours, Places, Rooms, SourceLibrary, SourceRoom } from "./service";

const LIBRARIES_URL = "https://library.harvard.edu/api/v1/library/rooms?_format=json";
const SPACES_URL = "https://library.harvard.edu/api/v1/rooms?_format=json";
// The feed has each library's hours for the current week only (Sunday to Saturday), so later dates come from the
// JSON behind LibCal's weekly-hours widget, for the same LibCal hours locations. 5 weeks cover the date picker's
// two weeks plus a week of looking ahead for when a library next opens.
const HOURS_URL = "https://libcal.library.harvard.edu/widget/hours/grid?iid=4167&format=json&weeks=5&systemTime=0";

/** What the places part needs, as plain data so Next.js can cache it. */
export type LibraryFeed = {
  libraries: SourceLibrary[];
  /** Hours by library slug, then by date; a date not listed is beyond what the feed and LibCal say. */
  hours: Record<string, Record<string, Hours | null>>;
  /** The feed's spaces (rooms, reading rooms, carrels …) by library slug; none if the feed's rooms can't be read. */
  spaces: Record<string, Space[]>;
};

/**
 * A feed space as a room with no slots (see feedRooms), its type being the feed's room type. What it can add to the
 * LibCal room it matches is its floor, noise level, amenities and photo.
 */
type Space = Omit<SourceRoom, "slots"> & { type: string; amenities: string[] };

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
type FeedSpaces = {
  results: {
    items: {
      id: string;
      name: string;
      /** "Group Study Room", "Open Space", "Study Carrel" … */
      room_type: string;
      /** The feed id of its library. */
      library: string;
      seats: string | null;
      floor: string | null;
      noise_level: string;
      features: { name: string }[];
      images: string[];
      reservable: boolean;
      booking_link: string | null;
      /** HTML. */
      what_you_need_to_know: string | null;
    }[];
  };
};

// shortcut: Find a Space renders its labels in the browser, so these are read off the data ("Silent Study Area" is 0,
// "Quiet Study Area" 1, cafés and group study rooms 2); swap them for the site's words if they turn up.
const NOISE: Record<string, string> = { "0": "Silent", "1": "Quiet", "2": "Conversational" };

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " " };

/** HTML as plain text: tags dropped, entities decoded, white space collapsed. */
export const plain = (html: string) =>
  html
    .replace(/<[^>]*>/g, " ")
    .replace(/&(?:#(\d+)|(\w+));/g, (entity, code, name) =>
      code ? String.fromCodePoint(Number(code)) : (ENTITIES[name] ?? entity),
    )
    .replace(/\s+/g, " ")
    .replace(/ ([.,;:!?])/g, "$1") // "the <a>map</a>." reads "the map."
    .trim();

/** A description's HTML as plain text, a line per paragraph, so eligibility doesn't read two as one sentence. */
export const paragraphs = (html: string) =>
  html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, "")
    .split(/\n\s*\n|<br\b[^>]*>|<\/(?:p|li|div)>/i)
    .map(plain)
    .filter(Boolean)
    .join("\n");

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

function parseFeed(libraries: FeedLibrary[], grid: { locations: HoursLocation[] }): Omit<LibraryFeed, "spaces"> {
  const feed: Omit<LibraryFeed, "spaces"> = { libraries: [], hours: {} };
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

/** The feed's spaces by the slug of their library. */
function parseSpaces({ results }: FeedSpaces, libraries: FeedLibrary[]): LibraryFeed["spaces"] {
  const slugs = Object.fromEntries(libraries.map((library) => [library.id, slugOf(library.name)]));
  const spaces: LibraryFeed["spaces"] = {};
  for (const space of results.items) {
    const slug = slugs[space.library];
    if (!slug) continue; // a library the feed doesn't list, so no LibCal room can be in it
    // The feed is outside data: a link that isn't an absolute http(s) address is no link.
    const link = space.booking_link;
    const bookingUrl = link && URL.canParse(link) && /^https?:$/.test(new URL(link).protocol) ? link : undefined;
    const access = !space.reservable ? "walk-in" : bookingUrl ? "book-elsewhere" : "ask-staff";
    (spaces[slug] ??= []).push({
      id: space.id,
      name: space.name.trim(),
      capacity: Number(space.seats),
      type: space.room_type,
      floor: space.floor?.trim() || undefined,
      noise: NOISE[space.noise_level],
      amenities: space.features.map((feature) => feature.name),
      photoUrl: space.images[0],
      description: paragraphs(space.what_you_need_to_know ?? "") || undefined,
      access,
      bookingUrl: access === "book-elsewhere" ? bookingUrl : undefined,
    });
  }
  return spaces;
}

/** A response with an error status. */
export class HttpError extends Error {
  constructor(
    url: string,
    readonly status: number,
  ) {
    super(`${url} answered ${status}`);
  }
}

/**
 * A GET that names the app as an unofficial client, gives up after siteConfig.requestTimeout, and throws an HttpError
 * on an error status.
 */
export async function request(fetchFn: typeof fetch, url: string): Promise<Response> {
  const response = await fetchFn(url, {
    headers: { "User-Agent": `${siteConfig.name.replace(/\s/g, "")}/0.1 (unofficial)` },
    signal: AbortSignal.timeout(siteConfig.requestTimeout * 1000),
  });
  if (!response.ok) throw new HttpError(url, response.status);
  return response;
}

const getJson = async (fetchFn: typeof fetch, url: string) => (await request(fetchFn, url)).json();

/**
 * A loader of the library feed that keeps the last good copy: when a fetch fails or a response can't be read, it
 * returns what the last load that worked returned, and throws only when none has.
 */
export function libraryFeedLoader(fetchFn: typeof fetch = fetch): () => Promise<LibraryFeed> {
  let lastGood: LibraryFeed | undefined;

  /** The spaces, which rooms can do without: when they can't be read, the last good ones, or none yet. */
  async function loadSpaces(libraries: FeedLibrary[]) {
    try {
      return parseSpaces(await getJson(fetchFn, SPACES_URL), libraries);
    } catch (error) {
      console.error("Couldn't refresh the library feed's rooms; keeping the last good copy if there is one.", error);
      return lastGood?.spaces ?? {};
    }
  }

  return async () => {
    try {
      // One request after another, so a failure doesn't send the rest.
      const libraries = await getJson(fetchFn, LIBRARIES_URL);
      const feed = parseFeed(libraries, await getJson(fetchFn, HOURS_URL));
      return (lastGood = { ...feed, spaces: await loadSpaces(libraries) });
    } catch (error) {
      if (!lastGood) throw error;
      console.error("Couldn't refresh the library feed; keeping the last good copy.", error);
      return lastGood;
    }
  };
}

/** The feed's room types that are rooms: a group's or one person's to use. Other spaces are open areas, carrels … */
const ROOM_TYPES = ["Group Study Room", "Independent Study Room"];

/** The rooms of a library not on LibCal: its spaces that are rooms, which have no slots. */
const feedRooms = (spaces: Space[] = []): SourceRoom[] =>
  spaces
    // shortcut: a room whose seats aren't a positive whole number (none, "6-8") is skipped, as the group size filter
    // needs one; read ranges or show "seats unknown" if a room the feed lists that way should appear.
    .filter((space) => ROOM_TYPES.includes(space.type) && Number.isInteger(space.capacity) && space.capacity > 0)
    .map((space) => ({ ...space, slots: [] }));

/**
 * The places part of a Source, from a library feed loader: the feed's libraries that are LibCal locations with rooms,
 * or else have rooms in the feed.
 */
export function feedPlaces(load: () => Promise<LibraryFeed>, onLibCal: (slug: string) => Promise<boolean>): Places {
  return {
    async libraries() {
      const { libraries, spaces } = await load();
      const listed = await Promise.all(
        libraries.map(async ({ slug }) => (await onLibCal(slug)) || feedRooms(spaces[slug]).length > 0),
      );
      return libraries.filter((_, i) => listed[i]);
    },
    hours: async (slug, date) => (await load()).hours[slug]?.[date] ?? null,
  };
}

/** A name's words: lower case, without punctuation, keeping room numbers such as "LL00.10" whole. */
const wordsOf = (name: string): string[] => name.toLowerCase().match(/[a-z0-9]+(?:\.[0-9]+)*/g) ?? [];
const hasDigit = (word: string) => /\d/.test(word);

/**
 * The space in a library's part of the feed that a LibCal room is, or none. A room with a number ("Room #L202") is
 * the space with that number, and a bare number ("Room #103") one with only letters before it ("L103"). A room
 * without one is the space with the same words, less the library's own ("Study Room A - Tozzer" is "Tozzer Study
 * Room A"). When several spaces could be, it's none.
 */
function matchSpace(room: string, slug: string, spaces: Space[]): Space | undefined {
  const only = (found: Space[]) => (found.length === 1 ? found[0] : undefined);
  const libraryWords = wordsOf(slug);
  const wordSet = (name: string) => new Set(wordsOf(name).filter((word) => !libraryWords.includes(word)));
  const words = wordSet(room);
  const numbers = [...words].filter(hasDigit);
  if (!numbers.length) {
    const same = (other: Set<string>) => other.size === words.size && [...words].every((word) => other.has(word));
    return only(spaces.filter((space) => words.size && same(wordSet(space.name))));
  }
  const numbered = (same: (number: string, word: string) => boolean) =>
    spaces.filter((space) => wordsOf(space.name).some((word) => numbers.some((number) => same(number, word))));
  const exact = numbered((number, word) => number === word);
  return only(exact.length ? exact : numbered((number, word) => number === word.replace(/^[a-z]+/, "")));
}

/**
 * A rooms part whose rooms take the photo (when it has one), amenities, noise level and floor of the feed space they
 * match in the same library. A room that matches none keeps what LibCal says. A library that isn't a LibCal location
 * with rooms has the feed's rooms instead, with no slots, and LibCal isn't asked for them.
 */
export function withFeedDetails(
  rooms: Rooms,
  load: () => Promise<LibraryFeed>,
  onLibCal: (slug: string) => Promise<boolean>,
): Rooms {
  return {
    ...rooms,
    async rooms(slug, date) {
      if (!(await onLibCal(slug))) {
        return { rooms: feedRooms((await load()).spaces[slug]), fetchedAt: new Date().toISOString() };
      }
      const [result, { spaces }] = await Promise.all([rooms.rooms(slug, date), load()]);
      return result && {
        ...result,
        rooms: result.rooms.map((room) => {
          const space = matchSpace(room.name, slug, spaces[slug] ?? []);
          if (!space) return room;
          const { floor, noise, amenities, photoUrl } = space;
          return { ...room, floor, noise, amenities, photoUrl: photoUrl ?? room.photoUrl };
        }),
      };
    },
  };
}
