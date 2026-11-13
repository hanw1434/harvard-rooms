import type { Room } from "@/lib/availability";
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
 * "Next available 2:30 PM", "Next available Tue 9 AM" or "No openings soon".
 */
export function availabilityLabel(
  { freeNow, nextAvailable }: Pick<Room, "freeNow" | "nextAvailable">,
  date: string,
  when: string,
) {
  if (freeNow) return `Free ${when}`;
  if (!nextAvailable) return "No openings soon";
  if (nextAvailable.date === date) return `Next available ${formatTime(nextAvailable.time)}`;
  const nextWeek = Date.parse(nextAvailable.date) - Date.parse(date) >= WEEK ? "next " : "";
  return `Next available ${nextWeek}${weekday(nextAvailable.date, "short")} ${formatTime(nextAvailable.time)}`;
}
