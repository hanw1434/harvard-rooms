import type { Slot } from "@/lib/availability";
import { formatTime, slotRuns, toMinutes, toTime } from "@/lib/time";

// Booked time is hatched as well as grey, so it doesn't rely on colour alone.
const FREE = "bg-free";
const BOOKED = "bg-[repeating-linear-gradient(135deg,var(--color-muted)_0_1.5px,transparent_1.5px_5px)]";

/** "9–11 AM", or "11 AM–1 PM" and "10 PM–midnight" when the ends differ. */
function range(start: string, end: string): string {
  const [from, to] = [formatTime(start), formatTime(end)];
  const meridiem = / [AP]M$/.exec(to)?.[0];
  return meridiem && from.endsWith(meridiem) ? `${from.slice(0, -meridiem.length)}–${to}` : `${from}–${to}`;
}

/** The day's free time as ranges: ["9–11 AM", "1–5 PM"]. */
export function freeRanges(slots: Slot[]): string[] {
  return slotRuns(slots)
    .filter((run) => run.free)
    .map((run) => range(run.start, run.end));
}

/** What the strip shows, for screen readers: "Free 9–11 AM, 1–5 PM" or "Fully booked". */
export function freeTimeLabel(slots: Slot[]): string {
  const free = freeRanges(slots);
  return free.length ? `Free ${free.join(", ")}` : "Fully booked";
}

/**
 * How far along the strip (0 to 1) a marker's label must sit from an end labelled `label`: that label's width, half a
 * marker's label and a gap. shortcut: widths are estimated for 12 px Source Sans (6 px a character, a marker's label
 * up to 30 px) on the narrowest strip (220 px, the 4-column grid); measure again if the font or grid changes.
 */
const clearance = (label: string) => (label.length * 6 + 15 + 6) / 220;

/**
 * Midnight, 6 AM, noon and 6 PM between a day's start and end, each at its place along it (0 to 1). One too close to
 * either end isn't labelled, as its label would run into the end's.
 */
export function markers(start: string, end: string) {
  const [from, to] = [toMinutes(start), toMinutes(end)];
  const [first, last] = [clearance(formatTime(start)), clearance(formatTime(end))];
  const result = [];
  for (let minutes = (Math.floor(from / 360) + 1) * 360; minutes < to; minutes += 360) {
    const at = (minutes - from) / (to - from);
    result.push({ time: toTime(minutes), at, labelled: at >= first && 1 - at >= last });
  }
  return result;
}

/** A room's day from opening to closing: free time solid, booked time hatched, a marker every 6 hours. */
export function TodayStrip({ slots }: { slots: Slot[] }) {
  if (!slots.length) return <p className="text-sm text-muted">Closed</p>;
  const runs = slotRuns(slots);
  const marks = markers(runs[0].start, runs[runs.length - 1].end);
  // shortcut: runs sit end to end, so a gap in a source's slots would be squeezed out; place runs by time if a source has gaps.
  return (
    <div>
      <div
        role="img"
        aria-label={freeTimeLabel(slots)}
        className="relative flex h-3 overflow-hidden rounded-sm border border-border"
      >
        {runs.map((run) => (
          <span
            key={run.start}
            style={{ flexGrow: toMinutes(run.end) - toMinutes(run.start) }}
            className={`basis-0 ${run.free ? FREE : BOOKED}`}
          />
        ))}
        {marks.map((mark) => (
          <span
            key={mark.time}
            style={{ left: `${mark.at * 100}%` }}
            className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-foreground"
          />
        ))}
      </div>
      <p aria-hidden="true" className="relative mt-1 flex justify-between text-xs text-muted">
        <span>{formatTime(runs[0].start)}</span>
        {marks
          .filter((mark) => mark.labelled)
          .map((mark) => (
            <span key={mark.time} style={{ left: `${mark.at * 100}%` }} className="absolute -translate-x-1/2">
              {formatTime(mark.time)}
            </span>
          ))}
        <span>{formatTime(runs[runs.length - 1].end)}</span>
      </p>
    </div>
  );
}

/** What the strip's solid and hatched parts mean. */
export function TodayStripKey() {
  return (
    <p aria-hidden="true" className="flex gap-4 text-sm text-muted">
      <span className="flex items-center gap-1.5">
        <span className={`h-3 w-5 rounded-sm ${FREE}`} /> Free
      </span>
      <span className="flex items-center gap-1.5">
        <span className={`h-3 w-5 rounded-sm border border-border ${BOOKED}`} /> Booked
      </span>
    </p>
  );
}
