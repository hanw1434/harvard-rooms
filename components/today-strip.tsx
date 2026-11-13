import type { Slot } from "@/lib/availability";
import { formatTime, slotRuns, toMinutes } from "@/lib/time";

// Booked time is hatched as well as grey, so it doesn't rely on colour alone.
const FREE = "bg-accent";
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

/** A room's day from opening to closing: free time solid, booked time hatched. */
export function TodayStrip({ slots }: { slots: Slot[] }) {
  if (!slots.length) return <p className="text-sm text-muted">Closed all day</p>;
  const runs = slotRuns(slots);
  // shortcut: runs sit end to end, so a gap in a source's slots would be squeezed out; place runs by time if a source has gaps.
  return (
    <div>
      <div role="img" aria-label={freeTimeLabel(slots)} className="flex h-3 overflow-hidden rounded-sm border border-border">
        {runs.map((run) => (
          <span
            key={run.start}
            style={{ flexGrow: toMinutes(run.end) - toMinutes(run.start) }}
            className={`basis-0 ${run.free ? FREE : BOOKED}`}
          />
        ))}
      </div>
      <p aria-hidden="true" className="mt-1 flex justify-between text-xs text-muted">
        <span>{formatTime(runs[0].start)}</span>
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
