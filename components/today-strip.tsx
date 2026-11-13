import type { Room } from "@/lib/availability";
import { formatTime, toMinutes, toTime } from "@/lib/time";

type Slot = Room["slots"][number];
type Run = { free: boolean; start: string; end: string; slots: number };

// Booked time is hatched as well as grey, so it doesn't rely on colour alone.
const FREE = "bg-accent";
const BOOKED = "bg-[repeating-linear-gradient(135deg,var(--color-muted)_0_1.5px,transparent_1.5px_5px)]";

/** Back-to-back slots that are all free or all booked, merged into one run. */
function runs(slots: Slot[]): Run[] {
  const result: Run[] = [];
  for (const slot of slots) {
    const end = toTime(toMinutes(slot.start) + 15);
    const last = result.at(-1);
    if (last && last.free === slot.free && last.end === slot.start) Object.assign(last, { end, slots: last.slots + 1 });
    else result.push({ free: slot.free, start: slot.start, end, slots: 1 });
  }
  return result;
}

/** "9–11 AM", or "11 AM–1 PM" and "10 PM–midnight" when the ends differ. */
function range(start: string, end: string): string {
  const [from, to] = [formatTime(start), formatTime(end)];
  const meridiem = / [AP]M$/.exec(to)?.[0];
  return meridiem && from.endsWith(meridiem) ? `${from.slice(0, -meridiem.length)}–${to}` : `${from}–${to}`;
}

/** What the strip shows, for screen readers: "Free 9–11 AM, 1–5 PM" or "Fully booked". */
export function freeTimeLabel(slots: Slot[]): string {
  const free = runs(slots).filter((run) => run.free);
  return free.length ? `Free ${free.map((run) => range(run.start, run.end)).join(", ")}` : "Fully booked";
}

/** A room's day from opening to closing: free time solid, booked time hatched. */
export function TodayStrip({ slots }: { slots: Slot[] }) {
  if (!slots.length) return <p className="text-sm text-muted">Closed all day</p>;
  const all = runs(slots);
  // shortcut: each run's width is its slot count, so gaps in a source's slots would be squeezed out; place by time if one has gaps.
  return (
    <div>
      <div role="img" aria-label={freeTimeLabel(slots)} className="flex h-3 overflow-hidden rounded-sm border border-border">
        {all.map((run) => (
          <span key={run.start} style={{ flexGrow: run.slots }} className={`basis-0 ${run.free ? FREE : BOOKED}`} />
        ))}
      </div>
      <p aria-hidden="true" className="mt-1 flex justify-between text-xs text-muted">
        <span>{formatTime(all[0].start)}</span>
        <span>{formatTime(all[all.length - 1].end)}</span>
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
