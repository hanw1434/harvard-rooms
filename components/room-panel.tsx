"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Room } from "@/lib/availability";
import { availabilityLabel } from "./availability-label";
import { Icon } from "./icon";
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
      className="outline-none after:absolute after:inset-0 after:rounded-2xl hover:text-accent focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-accent"
    >
      {children}
    </Link>
  );
}

/** The room named by the URL's `room` param, in a modal side panel (a full-screen sheet on phones). */
export function RoomPanel({ rooms, date, when, search }: { search: string; rooms: Room[]; date: string; when: string }) {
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
      className="ml-auto h-dvh max-h-none w-full max-w-none border-border bg-surface text-foreground shadow-xl backdrop:bg-black/45 sm:w-[420px] sm:border-l"
    >
      {room && (
        <RoomDetails
          key={room.id}
          search={search}
          room={room}
          date={date}
          when={when}
          onClose={() => dialog.current?.close()}
        />
      )}
    </dialog>
  );
}

function RoomDetails({
  room,
  date,
  when,
  search,
  onClose,
}: {
  search: string;
  room: Room;
  date: string;
  when: string;
  onClose: () => void;
}) {
  const seats = `${room.capacity} ${room.capacity === 1 ? "seat" : "seats"}`;
  const ranges = freeRanges(room.slots);
  const [copied, setCopied] = useState(false);
  const [manualLink, setManualLink] = useState("");

  async function copyRoom() {
    // Pin the calendar day even when searching today. Share only the room and search criteria.
    const params = new URLSearchParams(search);
    params.set("date", date);
    const link = location.origin + withRoom(location.pathname, params, room.id);
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setManualLink("");
    } catch {
      setCopied(false);
      setManualLink(link);
    }
  }

  return (
    <div className="flex h-full flex-col">
      <div className="mb-5 flex items-start justify-between gap-4 border-b border-border p-6 pb-4">
        <div>
          <h2 id="room-panel-name" className="text-3xl font-semibold leading-snug">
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
          className="-mt-2 -mr-3 inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-background text-muted hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <span className="sr-only">Close</span>
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="size-5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
          >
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
        <div className="rounded-xl bg-background p-4">
          <p className="mb-1 flex items-center gap-2 text-sm text-muted">
            <Icon name="calendar" />
            {new Date(date).toLocaleDateString("en-US", {
              weekday: "short",
              month: "short",
              day: "numeric",
              timeZone: "UTC",
            })}
            {" · Boston time"}
          </p>
          <p className={`text-lg font-semibold ${room.freeNow ? "text-free" : ""}`}>{availabilityLabel(room, date, when)}</p>
        </div>
        {room.access ? (
          // A room not on LibCal has no free times; the library's notes say what to know (hours, who may book …).
          room.description && (
            <section>
              <h3 id="room-panel-about" className="text-lg font-semibold">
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
            <h3 id="room-panel-free" className="text-lg font-semibold">
              Free times
            </h3>
            {ranges.length ? (
              <ul aria-labelledby="room-panel-free" className="mt-2 flex flex-wrap gap-2">
                {ranges.map((range) => (
                  <li key={range} className="rounded-lg bg-free/10 px-2.5 py-1 font-semibold text-free">
                    {range}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-muted">{room.slots.length ? "Fully booked" : "Closed"}</p>
            )}
          </section>
        )}
        {(room.noise || !!room.amenities?.length) && (
          <section>
            <h3 id="room-panel-amenities" className="text-lg font-semibold">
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
      </div>
      <div className="border-t border-border p-4 sm:p-5">
        {manualLink && (
          <label className="field-label mb-2">
            Copy this room link
            <input className="field" value={manualLink} readOnly onFocus={(event) => event.target.select()} />
          </label>
        )}
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={copyRoom} className="action flex-1 whitespace-nowrap" aria-live="polite">
            <Icon name="link" /> {copied ? "Copied" : "Copy link"}
          </button>
          {room.bookingUrl && (
            <a
              href={room.bookingUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="action primary flex-[1.5] whitespace-nowrap py-3"
            >
              Book a room <Icon name="external" />
              <span className="sr-only">
                {" "}
                (opens {room.access ? new URL(room.bookingUrl).hostname : "LibCal"} in a new tab)
              </span>
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
