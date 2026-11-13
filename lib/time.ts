// Wall-clock times "HH:MM" (24-hour) and dates "YYYY-MM-DD". Safe on the server and in the browser.

export const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

export const toTime = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** "09:00" → "9 AM", "17:45" → "5:45 PM", "24:00" → "midnight". */
export function formatTime(time: string): string {
  if (time === "24:00") return "midnight";
  const hour = Number(time.slice(0, 2));
  const minutes = time.slice(3) === "00" ? "" : time.slice(2);
  return `${hour % 12 || 12}${minutes} ${hour < 12 ? "AM" : "PM"}`;
}

/** "2026-11-17" → "Tuesday" (long) or "Tue" (short). */
export const weekday = (date: string, style: "long" | "short") =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { weekday: style, timeZone: "UTC" });
