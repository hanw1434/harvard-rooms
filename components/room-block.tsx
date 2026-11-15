import type { Room } from "@/lib/availability";
import { availabilityLabel } from "./availability-label";
import { RoomLink } from "./room-panel";
import { TodayStrip } from "./today-strip";

/**
 * One room at a glance: name, floor and seats, when it is free, and its day as a strip; a room not on LibCal says how
 * it is had instead. Clicking it opens its panel.
 */
export function RoomBlock({ room, date, when }: { room: Room; date: string; when: string }) {
  const seats = `${room.capacity} ${room.capacity === 1 ? "seat" : "seats"}`;
  const emphasis = room.freeNow ? "text-accent" : room.nextAvailable || room.access ? "" : "text-muted";

  return (
    <div className="relative flex h-full flex-col gap-3 rounded-lg border border-border p-4">
      <div>
        <h2 className="text-lg font-semibold leading-snug">
          <RoomLink id={room.id}>{room.name}</RoomLink>
        </h2>
        <p className="text-sm text-muted">{room.floor ? `${room.floor} · ${seats}` : seats}</p>
        {room.eligibility && (
          <p className="mt-2 w-fit rounded-full border border-border px-2 py-0.5 text-xs font-semibold text-muted">
            {room.eligibility}
          </p>
        )}
      </div>
      <p className={`font-semibold ${emphasis}`}>{availabilityLabel(room, date, when)}</p>
      {!room.access && (
        <div className="mt-auto">
          <TodayStrip slots={room.slots} />
        </div>
      )}
    </div>
  );
}
