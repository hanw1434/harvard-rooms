import { toTime } from "../time";
import type { Places, Rooms, Source, SourceRoom } from "./service";

type Day = [open: string, close: string] | null;

const AMENITIES = {
  "Group study": ["Whiteboard", "Display screen"],
  "Seminar room": ["Whiteboard", "Projector", "Conference phone"],
  "Media studio": ["Display screen", "Recording equipment"],
  Carrel: ["Desk lamp", "Power outlet"],
};

// Fake data for development and tests: real Harvard libraries at roughly their real places, with made-up
// rooms and hours. Each day of the week, Houghton or Tozzer is closed all day, so a closed library always shows.
// Gutman's rooms aren't on LibCal: one of each way such a room is had, with no slots.
const LIBRARIES: {
  slug: string;
  name: string;
  lat: number;
  lng: number;
  address: string;
  /** Hours Sunday to Saturday; null is closed all day. */
  week: Day[];
  rooms: [
    name: string,
    capacity: number,
    type: keyof typeof AMENITIES,
    description?: string,
    access?: SourceRoom["access"],
    bookingUrl?: string,
  ][];
}[] = [
  {
    slug: "andover-harvard",
    name: "Andover-Harvard Theological Library",
    lat: 42.3797,
    lng: -71.1127,
    address: "45 Francis Avenue, Cambridge, MA 02138",
    week: [["12:00", "22:00"], ...weekdays(["08:30", "22:00"], ["08:30", "18:00"]), ["10:00", "18:00"]],
    rooms: [
      ["Group Study 101", 6, "Group study"],
      ["Group Study 102", 4, "Group study"],
      ["Seminar Room", 12, "Seminar room", "Reserved for Harvard Divinity School affiliates."], // tagged
    ],
  },
  {
    slug: "cabot-science",
    name: "Cabot Science Library",
    lat: 42.3764,
    lng: -71.1166,
    address: "1 Oxford Street, Cambridge, MA 02138",
    week: [["10:00", "24:00"], ...weekdays(["08:00", "24:00"], ["08:00", "20:00"]), ["10:00", "20:00"]],
    rooms: [
      ["Pod A", 4, "Group study"],
      ["Pod B", 4, "Group study"],
      ["Pod C", 6, "Group study"],
      ["Carrel 1", 1, "Carrel"],
      // Hidden, in LibCal's words for Cabot's real Media Studios.
      ["Media Studio", 3, "Media studio", "Scheduling through LibCal is a REQUEST that needs to be approved."],
    ],
  },
  {
    slug: "fine-arts",
    name: "Fine Arts Library",
    lat: 42.3773,
    lng: -71.1177,
    address: "32 Quincy Street, Cambridge, MA 02138",
    week: [["13:00", "20:00"], ...weekdays(["09:00", "22:00"], ["09:00", "17:00"]), null],
    rooms: [
      ["Study Room 1", 4, "Group study"],
      ["Study Room 2", 4, "Group study"],
      ["Image Lab", 2, "Media studio"],
    ],
  },
  {
    slug: "gutman",
    name: "Gutman Library",
    lat: 42.3749,
    lng: -71.1206,
    address: "6 Appian Way, Cambridge, MA 02138",
    week: [["12:00", "21:00"], ...weekdays(["08:00", "21:00"], ["08:00", "17:00"]), ["10:00", "17:00"]],
    rooms: [
      [
        "Room 133",
        6,
        "Group study",
        "Reservations available for HGSE Students only\nReservable for up to 4 hrs/day for group study",
        "book-elsewhere",
        "https://reservations.gse.harvard.edu/",
      ],
      ["Room 226", 6, "Group study", "This room is available on a first-come, first-served basis.", "walk-in"],
      ["Reading Room", 12, "Seminar room", "Ask at the circulation desk to reserve this room.", "ask-staff"],
    ],
  },
  {
    slug: "harvard-yenching",
    name: "Harvard-Yenching Library",
    lat: 42.3781,
    lng: -71.1146,
    address: "2 Divinity Avenue, Cambridge, MA 02138",
    week: [["13:00", "21:00"], ...weekdays(["09:00", "21:00"], ["09:00", "17:00"]), ["10:00", "17:00"]],
    rooms: [
      ["Group Study Room", 6, "Group study"],
      ["Reading Alcove", 2, "Carrel"],
      ["Seminar Room", 10, "Seminar room"],
    ],
  },
  {
    slug: "houghton",
    name: "Houghton Library",
    lat: 42.3735,
    lng: -71.1163,
    address: "Harvard Yard, Cambridge, MA 02138",
    week: [null, ["10:00", "16:00"], null, ["10:00", "16:00"], null, ["10:00", "16:00"], null],
    rooms: [
      ["Seminar Room 1", 8, "Seminar room"],
      ["Seminar Room 2", 12, "Seminar room"],
      ["Viewing Room", 2, "Media studio"],
    ],
  },
  {
    slug: "lamont",
    name: "Lamont Library",
    lat: 42.3726,
    lng: -71.1153,
    address: "11 Quincy Street, Cambridge, MA 02138",
    week: [["08:00", "24:00"], ...weekdays(["08:00", "24:00"], ["08:00", "22:00"]), ["08:00", "22:00"]],
    rooms: [
      ["B-30", 6, "Group study"],
      ["B-31", 6, "Group study"],
      ["B-32", 4, "Group study"],
      ["Room 330", 8, "Seminar room"],
      ["Room 340", 2, "Group study"],
    ],
  },
  {
    slug: "loeb-music",
    name: "Loeb Music Library",
    lat: 42.3768,
    lng: -71.1154,
    address: "3 Oxford Street, Cambridge, MA 02138",
    week: [["12:00", "23:00"], ...weekdays(["09:00", "23:00"], ["09:00", "17:00"]), ["12:00", "17:00"]],
    rooms: [
      ["Listening Room 1", 2, "Media studio"],
      ["Listening Room 2", 2, "Media studio"],
      ["Group Study", 6, "Group study"],
      ["Practice Room", 1, "Media studio"],
    ],
  },
  {
    slug: "tozzer",
    name: "Tozzer Library",
    lat: 42.3788,
    lng: -71.1136,
    address: "21 Divinity Avenue, Cambridge, MA 02138",
    week: [["12:00", "18:00"], null, ["09:00", "21:00"], null, ["09:00", "21:00"], null, null],
    rooms: [
      ["Group Study", 6, "Group study"],
      ["Map Room", 4, "Seminar room"],
      ["Carrel 1", 1, "Carrel"],
    ],
  },
];

/** Monday to Friday: the same hours Monday to Thursday, then Friday's. */
function weekdays(monToThu: Day, fri: Day): Day[] {
  return [monToThu, monToThu, monToThu, monToThu, fri];
}

function find(slug: string) {
  const library = LIBRARIES.find((l) => l.slug === slug);
  if (!library) throw new Error(`Unknown library: ${slug}`);
  return library;
}

/** A stable pseudo-random number for a string (FNV-1a), so bookings are the same on every call. */
function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** A listed library's rooms, or 3–5 made up from the slug for any other (the live places' libraries). */
function roomsOf(slug: string): (typeof LIBRARIES)[number]["rooms"] {
  const listed = LIBRARIES.find((l) => l.slug === slug);
  if (listed) return listed.rooms;
  const types = Object.keys(AMENITIES) as (keyof typeof AMENITIES)[];
  return Array.from({ length: 3 + (hash(slug) % 3) }, (_, i) => {
    const h = hash(`${slug} ${i}`);
    const type = types[h % types.length];
    return [`${type} ${i + 1}`, type === "Carrel" ? 1 : 2 + (h % 7), type];
  });
}

/** Slot start times over a whole day; the service keeps those within the library's hours. */
const SLOT_STARTS = Array.from({ length: 96 }, (_, i) => toTime(i * 15));

/** The fake libraries and their hours. */
export const fakePlaces: Places = {
  async libraries() {
    return LIBRARIES.map(({ slug, name, lat, lng, address }) => ({ slug, name, lat, lng, address }));
  },

  async hours(slug, date) {
    const day = find(slug).week[new Date(`${date}T00:00:00Z`).getUTCDay()];
    return day && { open: day[0], close: day[1] };
  },
};

/** Made-up rooms and bookings for any library, fake or from the library feed. */
export const fakeRooms = {
  async rooms(slug, date) {
    const rooms = roomsOf(slug).map(([name, capacity, type, description, access, bookingUrl], i) => {
      const id = `${slug}-${i + 1}`;
      // About 40% of hours are booked, in whole hours like real bookings; a room not on LibCal has no slots.
      const slots = access
        ? []
        : SLOT_STARTS.map((start) => ({ start, free: hash(`${id} ${date} ${start.slice(0, 2)}`) % 5 >= 2 }));
      return {
        id,
        name,
        capacity,
        floor: `Floor ${Math.floor(i / 2) + 1}`,
        type,
        photoUrl: "/fake-room.svg",
        amenities: AMENITIES[type],
        noise: type === "Carrel" ? "Silent" : "Conversational",
        description,
        // A real, generic LibCal page, so no made-up room id leads to a broken one.
        bookingUrl: access ? bookingUrl : "https://libcal.library.harvard.edu/reserve",
        slots,
        access,
      };
    });
    return { rooms, fetchedAt: new Date().toISOString() };
  },

  async bookingWindowDays() {
    return 14;
  },

  async missingLibraries() {
    return false;
  },
} satisfies Rooms;

export const fakeSource = { ...fakePlaces, ...fakeRooms } satisfies Source;
