import type { Hours, Source } from "./service";

type Day = [open: string, close: string] | null;

// Fake data for development and tests: real Harvard libraries at roughly their real places, with made-up
// rooms and hours. Each day of the week, Houghton or Tozzer is closed all day, so a closed library always shows.
const LIBRARIES: {
  slug: string;
  name: string;
  lat: number;
  lng: number;
  /** Hours Sunday to Saturday; null is closed all day. */
  week: Day[];
  rooms: [name: string, capacity: number][];
}[] = [
  {
    slug: "andover-harvard",
    name: "Andover-Harvard Theological Library",
    lat: 42.3797,
    lng: -71.1127,
    week: [["12:00", "22:00"], ...weekdays(["08:30", "22:00"], ["08:30", "18:00"]), ["10:00", "18:00"]],
    rooms: [["Group Study 101", 6], ["Group Study 102", 4], ["Seminar Room", 12]],
  },
  {
    slug: "cabot-science",
    name: "Cabot Science Library",
    lat: 42.3764,
    lng: -71.1166,
    week: [["10:00", "24:00"], ...weekdays(["08:00", "24:00"], ["08:00", "20:00"]), ["10:00", "20:00"]],
    rooms: [["Pod A", 4], ["Pod B", 4], ["Pod C", 6], ["Media Studio", 3], ["Carrel 1", 1]],
  },
  {
    slug: "fine-arts",
    name: "Fine Arts Library",
    lat: 42.3773,
    lng: -71.1177,
    week: [["13:00", "20:00"], ...weekdays(["09:00", "22:00"], ["09:00", "17:00"]), null],
    rooms: [["Study Room 1", 4], ["Study Room 2", 4], ["Image Lab", 2]],
  },
  {
    slug: "harvard-yenching",
    name: "Harvard-Yenching Library",
    lat: 42.3781,
    lng: -71.1146,
    week: [["13:00", "21:00"], ...weekdays(["09:00", "21:00"], ["09:00", "17:00"]), ["10:00", "17:00"]],
    rooms: [["Group Study Room", 6], ["Reading Alcove", 2], ["Seminar Room", 10]],
  },
  {
    slug: "houghton",
    name: "Houghton Library",
    lat: 42.3735,
    lng: -71.1163,
    week: [null, ["10:00", "16:00"], null, ["10:00", "16:00"], null, ["10:00", "16:00"], null],
    rooms: [["Seminar Room 1", 8], ["Seminar Room 2", 12], ["Viewing Room", 2]],
  },
  {
    slug: "lamont",
    name: "Lamont Library",
    lat: 42.3726,
    lng: -71.1153,
    week: [["08:00", "24:00"], ...weekdays(["08:00", "24:00"], ["08:00", "22:00"]), ["08:00", "22:00"]],
    rooms: [["B-30", 6], ["B-31", 6], ["B-32", 4], ["Room 330", 8], ["Room 340", 2]],
  },
  {
    slug: "loeb-music",
    name: "Loeb Music Library",
    lat: 42.3768,
    lng: -71.1154,
    week: [["12:00", "23:00"], ...weekdays(["09:00", "23:00"], ["09:00", "17:00"]), ["12:00", "17:00"]],
    rooms: [["Listening Room 1", 2], ["Listening Room 2", 2], ["Group Study", 6], ["Practice Room", 1]],
  },
  {
    slug: "tozzer",
    name: "Tozzer Library",
    lat: 42.3788,
    lng: -71.1136,
    week: [["12:00", "18:00"], null, ["09:00", "21:00"], null, ["09:00", "21:00"], null, null],
    rooms: [["Group Study", 6], ["Map Room", 4], ["Carrel 1", 1]],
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

function hoursOn(slug: string, date: string): Hours | null {
  const day = find(slug).week[new Date(`${date}T00:00:00Z`).getUTCDay()];
  return day && { open: day[0], close: day[1] };
}

const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const toTime = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** A stable pseudo-random number for a string (FNV-1a), so bookings are the same on every call. */
function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

export const fakeSource: Source = {
  async libraries() {
    return LIBRARIES.map(({ slug, name, lat, lng }) => ({ slug, name, lat, lng }));
  },

  async hours(slug, date) {
    return hoursOn(slug, date);
  },

  async rooms(slug, date) {
    const hours = hoursOn(slug, date);
    const starts: string[] = [];
    if (hours) for (let m = toMinutes(hours.open); m < toMinutes(hours.close); m += 15) starts.push(toTime(m));
    const rooms = find(slug).rooms.map(([name, capacity], i) => {
      const id = `${slug}-${i + 1}`;
      // About 40% of hours are booked, in whole hours like real bookings.
      const slots = starts.map((start) => ({ start, free: hash(`${id} ${date} ${start.slice(0, 2)}`) % 5 >= 2 }));
      return { id, name, capacity, slots };
    });
    return { rooms, fetchedAt: new Date().toISOString() };
  },
};
