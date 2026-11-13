import type { Room } from "@/lib/availability";
import { RoomBlock } from "./room-block";
import { RoomPanel } from "./room-panel";

/** Rooms as blocks, in the order given: 1 per row on phones, 2 or 3 on tablets, 4 on desktops; and the open room's panel. */
export function RoomGrid({ rooms, date, when }: { rooms: Room[]; date: string; when: string }) {
  return (
    <>
      <ul aria-label="Rooms" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {rooms.map((room) => (
          <li key={room.id}>
            <RoomBlock room={room} date={date} when={when} />
          </li>
        ))}
      </ul>
      <RoomPanel rooms={rooms} date={date} when={when} />
    </>
  );
}
