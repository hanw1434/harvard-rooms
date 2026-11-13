import type { Room } from "@/lib/availability";
import { formatTime, weekday } from "@/lib/time";

const WEEK = 7 * 24 * 60 * 60 * 1000;

/** A room's headline: "Free now", "Next available 2:30 PM", "Next available Tue 9 AM" or "No openings soon". */
export function availabilityLabel({ freeNow, nextAvailable }: Pick<Room, "freeNow" | "nextAvailable">, date: string) {
  if (freeNow) return "Free now";
  if (!nextAvailable) return "No openings soon";
  if (nextAvailable.date === date) return `Next available ${formatTime(nextAvailable.time)}`;
  const nextWeek = Date.parse(nextAvailable.date) - Date.parse(date) >= WEEK ? "next " : "";
  return `Next available ${nextWeek}${weekday(nextAvailable.date, "short")} ${formatTime(nextAvailable.time)}`;
}
