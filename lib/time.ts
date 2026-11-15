// Wall-clock times "HH:MM" (24-hour) and dates "YYYY-MM-DD". Safe on the server and in the browser.

export const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

export const toTime = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** The start of the 15-minute slot a time falls in: "14:37" → "14:30". */
export function slotOf(time: string): string {
  const minutes = Number(time.slice(3));
  return `${time.slice(0, 3)}${String(minutes - (minutes % 15)).padStart(2, "0")}`;
}

/**
 * A time rounded up to the start of a 15-minute slot: "19:50" → "20:00", "14:30" stays.
 * shortcut: after 11:45 PM it stays put, as the day has no later slot; roll over to tomorrow if a library opens past
 * midnight.
 */
export function nextSlot(time: string): string {
  const minutes = Math.ceil(toMinutes(time) / 15) * 15;
  return minutes < 24 * 60 ? toTime(minutes) : time;
}

/** "09:00" → "9 AM", "17:45" → "5:45 PM", "24:00" → "midnight". */
export function formatTime(time: string): string {
  if (time === "24:00") return "midnight";
  const hour = Number(time.slice(0, 2));
  const minutes = time.slice(3) === "00" ? "" : time.slice(2);
  return `${hour % 12 || 12}${minutes} ${hour < 12 ? "AM" : "PM"}`;
}

/** 15-minute slots merged into runs of back-to-back slots that are all free or all booked, each from start to end. */
export function slotRuns(slots: { start: string; free: boolean }[]) {
  const runs: { free: boolean; start: string; end: string }[] = [];
  for (const slot of slots) {
    const end = toTime(toMinutes(slot.start) + 15);
    const last = runs.at(-1);
    if (last && last.free === slot.free && last.end === slot.start) last.end = end;
    else runs.push({ free: slot.free, start: slot.start, end });
  }
  return runs;
}

/** "2026-11-30" plus 2 days → "2026-12-02". */
export function addDays(date: string, days: number): string {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

/** "2026-11-17" → "Tuesday" (long) or "Tue" (short). */
export const weekday = (date: string, style: "long" | "short") =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { weekday: style, timeZone: "UTC" });
