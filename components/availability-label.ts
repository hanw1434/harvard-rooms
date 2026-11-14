import type { LibrarySummary, Room } from "@/lib/availability";
import { formatTime, slotOf, weekday } from "@/lib/time";

const WEEK = 7 * 24 * 60 * 60 * 1000;

/**
 * When the page's availability is for: "now" at the present moment (today, in the current 15-minute slot),
 * else the chosen slot, "at 2 PM", or "at Tue 2 PM" on another date. Reads as "Free now", "3 rooms free at 2 PM".
 */
export function freeWhen({ date, from }: { date: string; from: string }, now: { date: string; from: string }) {
  if (date === now.date && slotOf(from) === slotOf(now.from)) return "now";
  return `at ${date === now.date ? "" : `${weekday(date, "short")} `}${formatTime(slotOf(from))}`;
}

/**
 * A room's headline: "Free now" (or "Free at 2 PM" for a chosen time; `when` is from freeWhen),
 * "Next available 2:30 PM", "Next available Tue 9 AM" or "No openings soon". A room not on LibCal says how it is had
 * instead: "Walk in · first come, first served", "Book on reservations.gse.harvard.edu" or "Ask library staff to
 * reserve".
 */
export function availabilityLabel(
  { freeNow, nextAvailable, access, bookingUrl }: Pick<Room, "freeNow" | "nextAvailable" | "access" | "bookingUrl">,
  date: string,
  when: string,
) {
  if (access === "walk-in") return "Walk in · first come, first served";
  if (access === "book-elsewhere") return `Book on ${new URL(bookingUrl!).hostname}`;
  if (access === "ask-staff") return "Ask library staff to reserve";
  if (freeNow) return `Free ${when}`;
  if (!nextAvailable) return "No openings soon";
  if (nextAvailable.date === date) return `Next available ${formatTime(nextAvailable.time)}`;
  const nextWeek = Date.parse(nextAvailable.date) - Date.parse(date) >= WEEK ? "next " : "";
  return `Next available ${nextWeek}${weekday(nextAvailable.date, "short")} ${formatTime(nextAvailable.time)}`;
}

/**
 * What a library whose rooms aren't on LibCal says in place of how many are free, from its rooms that fit the group:
 * "4 walk-in rooms", "4 rooms, book elsewhere" or "4 rooms, walk-in or book elsewhere".
 */
export function notOnLibCalLabel({ walkIn, bookElsewhere }: Pick<LibrarySummary, "walkIn" | "bookElsewhere">) {
  const count = walkIn + bookElsewhere;
  const rooms = count === 1 ? "room" : "rooms";
  return bookElsewhere ? `${count} ${rooms}, ${walkIn ? "walk-in or " : ""}book elsewhere` : `${count} walk-in ${rooms}`;
}
