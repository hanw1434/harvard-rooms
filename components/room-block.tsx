import type { Room } from "@/lib/availability";
import { availabilityLabel } from "./availability-label";
import { Icon } from "./icon";
import { RoomLink } from "./room-panel";
import { TodayStrip } from "./today-strip";

/**
 * One room at a glance: name, floor and seats, when it is free, and its day as a strip; a room not on LibCal says how
 * it is had instead. Clicking it opens its panel.
 */
export function RoomBlock({ room, date, when }: { room: Room; date: string; when: string }) {
  const seats = `${room.capacity} ${room.capacity === 1 ? "seat" : "seats"}`;
  const emphasis = room.freeNow ? "text-free" : room.nextAvailable || room.access ? "" : "text-muted";

  return (
    <div className="paper relative flex h-full flex-col gap-4 p-5 hover:border-accent/60 hover:shadow-md motion-safe:transition">
      <div>
        <Icon name="next" className="float-right mt-1 ml-2 size-4 text-muted" />
        <h2 className="text-xl font-semibold leading-snug">
          <RoomLink id={room.id}>{room.name}</RoomLink>
        </h2>
        <p className="mt-1 flex items-center gap-2 text-sm text-muted">
          <Icon name="people" />
          {room.floor ? `${room.floor} · ${seats}` : seats}
        </p>
        {room.eligibility && (
          <p className="mt-2 w-fit rounded-full border border-border px-2 py-0.5 text-xs font-semibold text-muted">
            {room.eligibility}
          </p>
        )}
      </div>
      <p className={`flex items-center gap-2 font-semibold ${emphasis}`}>
        {room.freeNow && <span className="size-2 shrink-0 rounded-full bg-free" />}
        {availabilityLabel(room, date, when)}
      </p>
      {!room.access && (
        <div className="mt-auto">
          <TodayStrip slots={room.slots} />
        </div>
      )}
    </div>
  );
}
