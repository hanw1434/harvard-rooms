"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import type { Room } from "@/lib/availability";
import { slotRuns, toMinutes, toTime } from "@/lib/time";
import { AgentForm } from "./agent-form";
import { availabilityLabel } from "./availability-label";
import { withRoom } from "./room-url";
import { freeRanges } from "./today-strip";

const linkId = (roomId: string) => `room-${roomId}`;

/**
 * A room's name as a link that opens its panel. Its ::after covers the nearest `relative` ancestor,
 * so the whole block is clickable and shows the focus ring.
 */
export function RoomLink({ id, children }: { id: string; children: React.ReactNode }) {
  const href = withRoom(usePathname(), useSearchParams(), id);

  return (
    <Link
      id={linkId(id)}
      href={href}
      prefetch={false}
      // Opening the panel changes only the URL, so skip the server round trip a navigation would make.
      onNavigate={(event) => {
        event.preventDefault();
        // The marker tells RoomPanel the entry before this one is the same page without the room (it survives reloads).
        history.pushState({ roomPanel: true }, "", href);
      }}
      className="outline-none after:absolute after:inset-0 after:rounded-lg hover:text-accent focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-accent"
    >
      {children}
    </Link>
  );
}

/**
 * The room named by the URL's `room` param, in a modal side panel (a full-screen sheet on phones). `library` is the
 * library's name and `size` the group's, for booking with an agent.
 */
export function RoomPanel({
  rooms,
  date,
  when,
  library,
  size,
}: {
  rooms: Room[];
  date: string;
  when: string;
  library: string;
  size: number;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const opened = useRef<string>(null); // whose link gets focus back on close
  const openedFromPage = useRef(false); // RoomLink's history marker, read on opening: a refresh (#13) drops it
  const pressedBackdrop = useRef(false);
  const pathname = usePathname();
  const params = useSearchParams();
  const room = rooms.find(({ id }) => id === params.get("room"));
  const roomId = room?.id;

  useEffect(() => {
    if (!roomId) return dialog.current?.close();
    opened.current = roomId;
    openedFromPage.current = history.state?.roomPanel === true;
    if (!dialog.current?.open) dialog.current?.showModal();
  }, [roomId]);

  // Esc, the close button, the backdrop, or Back (which has already dropped `room`). If RoomLink opened the panel,
  // go back so the page isn't left in history twice (#23); if the URL was loaded with `room`, replace it as #6 did,
  // since going back could leave the site.
  function handleClose() {
    if (params.has("room")) {
      if (openedFromPage.current) history.back();
      else history.replaceState(null, "", withRoom(pathname, params, null));
    }
    if (opened.current) document.getElementById(linkId(opened.current))?.focus();
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="room-panel-name"
      onClose={handleClose}
      // Content fills the dialog, so the dialog itself is the backdrop. A click must also start there,
      // so dragging out of the panel (selecting text) doesn't close it.
      onPointerDown={(event) => (pressedBackdrop.current = event.target === event.currentTarget)}
      onClick={(event) => pressedBackdrop.current && event.target === event.currentTarget && event.currentTarget.close()}
      className="ml-auto h-dvh max-h-none w-full max-w-none border-border bg-background text-foreground backdrop:bg-black/40 sm:w-[420px] sm:border-l"
    >
      {room && (
        <RoomDetails room={room} date={date} when={when} library={library} size={size} onClose={() => dialog.current?.close()} />
      )}
    </dialog>
  );
}

function RoomDetails({
  room,
  date,
  when,
  library,
  size,
  onClose,
}: {
  room: Room;
  date: string;
  when: string;
  library: string;
  size: number;
  onClose: () => void;
}) {
  const seats = `${room.capacity} ${room.capacity === 1 ? "seat" : "seats"}`;
  const ranges = freeRanges(room.slots);
  // For an agent: the room's next free time that day (else its first), for up to an hour of that free run.
  const free = slotRuns(room.slots).filter((run) => run.free);
  const start = room.nextAvailable?.date === date ? room.nextAvailable.time : free[0]?.start;
  const run = start ? free.find((r) => r.start <= start && start < r.end) : undefined;
  const end = run && start ? toTime(Math.min(toMinutes(start) + 60, toMinutes(run.end))) : undefined;

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-start justify-between gap-4 p-6 pb-4">
        <div>
          <h2 id="room-panel-name" className="text-2xl font-semibold leading-snug">
            {room.name}
          </h2>
          <p className="mt-1 text-muted">{[room.floor, seats, room.type].filter(Boolean).join(" · ")}</p>
          {room.eligibility && (
            <p className="mt-2 w-fit rounded-full border border-border px-2 py-0.5 text-sm font-semibold text-muted">
              {room.eligibility}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="-mt-2 -mr-3 inline-flex size-11 shrink-0 items-center justify-center rounded-full text-muted hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <span className="sr-only">Close</span>
          <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
      {/* A named tab stop, so a keyboard can scroll it: it holds no link or button. Its ring is inset to stay in view. */}
      <div
        role="region"
        aria-label="Room details"
        tabIndex={0}
        className="flex-1 space-y-6 overflow-y-auto overscroll-contain px-6 pb-6 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
      >
        {room.photoUrl && (
          // A plain <img>: photos come from LibCal and the library feed, which next/image would need configured.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={room.photoUrl} alt={room.name} loading="lazy" className="aspect-[20/13] w-full rounded-lg object-cover" />
        )}
        <p className="text-lg font-semibold">{availabilityLabel(room, date, when)}</p>
        {(room.noise || !!room.amenities?.length) && (
          <section>
            <h3 id="room-panel-amenities" className="font-semibold">
              Amenities
            </h3>
            {room.noise && <p className="mt-1 text-muted">Noise: {room.noise}</p>}
            {!!room.amenities?.length && (
              <ul aria-labelledby="room-panel-amenities" className="mt-1 list-inside list-disc text-muted">
                {room.amenities.map((amenity) => (
                  <li key={amenity}>{amenity}</li>
                ))}
              </ul>
            )}
          </section>
        )}
        {room.access ? (
          // A room not on LibCal has no free times; the library's notes say what to know (hours, who may book …).
          room.description && (
            <section>
              <h3 id="room-panel-about" className="font-semibold">
                What you need to know
              </h3>
              <ul aria-labelledby="room-panel-about" className="mt-1 list-inside list-disc text-muted">
                {room.description.split("\n").map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </section>
          )
        ) : (
          <section>
            <h3 id="room-panel-free" className="font-semibold">
              Free times
            </h3>
            {ranges.length ? (
              <ul aria-labelledby="room-panel-free" className="mt-1 list-inside list-disc text-muted">
                {ranges.map((range) => (
                  <li key={range}>{range}</li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-muted">{room.slots.length ? "Fully booked" : "Closed"}</p>
            )}
          </section>
        )}
        {!room.access && room.bookingUrl && run && (
          <details>
            <summary className="w-fit cursor-pointer rounded-sm font-semibold hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
              Book with an agent
            </summary>
            <div className="mt-3">
              <AgentForm
                room={{ name: room.name, library, bookingUrl: room.bookingUrl }}
                date={date}
                size={size}
                start={start}
                end={end}
              />
            </div>
          </details>
        )}
      </div>
      {room.bookingUrl && (
        <div className="border-t border-border p-6">
          <a
            href={room.bookingUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="block rounded-md bg-accent px-4 py-3 text-center font-semibold text-background hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Book a room
            <span className="sr-only"> (opens {room.access ? new URL(room.bookingUrl).hostname : "LibCal"} in a new tab)</span>
          </a>
        </div>
      )}
    </div>
  );
}
