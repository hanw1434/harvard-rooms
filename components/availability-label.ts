import type { Room } from "@/lib/availability";
import { formatTime, weekday } from "@/lib/time";

/** A room's headline: "Free now", "Next available 2:30 PM", "Next available Tue 9 AM" or "No openings soon". */
export function availabilityLabel({ freeNow, nextAvailable }: Pick<Room, "freeNow" | "nextAvailable">, date: string) {
  if (freeNow) return "Free now";
  if (!nextAvailable) return "No openings soon";
  const day = nextAvailable.date === date ? "" : `${weekday(nextAvailable.date, "short")} `;
  return `Next available ${day}${formatTime(nextAvailable.time)}`;
}
