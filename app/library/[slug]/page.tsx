import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Loading, Unavailable } from "@/components/loading";
import { connection } from "next/server";
import { Suspense } from "react";
import { AutoRefresh } from "@/components/auto-refresh";
import { freeWhen } from "@/components/availability-label";
import { Icon } from "@/components/icon";
import { FilterBar } from "@/components/filter-bar";
import { RoomGrid } from "@/components/room-grid";
import { RoomPanel } from "@/components/room-panel";
import { SortFilterBar } from "@/components/sort-filter-bar";
import { TodayStripKey } from "@/components/today-strip";
import { Updated } from "@/components/updated";
import { availability, newYorkNow } from "@/lib/availability";
import { parseFilters } from "@/lib/filters";
import { parseSortFilter, sortAndFilter } from "@/lib/sort-filter";
import { nextSlot } from "@/lib/time";

/** The library's name as the page title, so moving to its page is announced; the site's name if it can't be had. */
export async function generateMetadata({ params }: PageProps<"/library/[slug]">): Promise<Metadata> {
  const library = await availability.library((await params).slug).catch(() => undefined);
  return library ? { title: library.name } : library === null ? { title: "Not found" } : {};
}

export default function LibraryPage({ params, searchParams }: PageProps<"/library/[slug]">) {
  return (
    <>
      <AutoRefresh />
      <Suspense fallback={<Loading what="rooms" />}>
        <Library params={params} searchParams={searchParams} />
      </Suspense>
    </>
  );
}

const roomCount = (n: number) => `${n} ${n === 1 ? "room" : "rooms"}`;

async function Library({ params, searchParams }: PageProps<"/library/[slug]">) {
  const { slug } = await params;
  await connection(); // availability is for this moment, so render per request
  const instant = new Date();
  const now = newYorkNow(instant);
  const dates = await availability.bookableDates(now.date);
  const query = await searchParams;
  const filters = parseFilters(query, now, dates);
  // Fails only when LibCal's locations or the library feed can't be had at all; the error is logged and the page says
  // so, and AutoRefresh tries again.
  const found = await availability.listRooms(slug, filters).catch((error) => {
    console.error(error);
    return undefined;
  });
  if (found === undefined) {
    return (
      <>
        <Link href={`/${filters.search}`} className="inline-block py-1 text-sm font-semibold text-accent hover:underline">
          ← All libraries
        </Link>
        <Unavailable />
      </>
    );
  }
  const { library, rooms: listed, fetchedAt, stale } = found ?? notFound();
  // Today, only the rest of the day: a slot that has begun can't be booked.
  const rooms = listed.map((room) =>
    filters.date === now.date ? { ...room, slots: room.slots.filter((slot) => slot.start >= nextSlot(now.from)) } : room,
  );
  const sortFilter = parseSortFilter(query, rooms);
  const shown = sortAndFilter(rooms, sortFilter);
  const when = freeWhen({ date: filters.date, from: library.from }, now);

  return (
    <>
      <Link href={`/${filters.search}`} className="inline-block py-1 text-sm font-semibold text-accent hover:underline">
        ← All libraries
      </Link>
      <div className="mt-2 mb-5 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{library.name}</h1>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted sm:text-base">
            <p className="flex items-center gap-1.5">
              <Icon name="pin" />
              {library.address}
            </p>
            <p className="flex items-center gap-1.5">
              <Icon name="time" />
              {library.hours}
            </p>
          </div>
        </div>
        <Updated fetchedAt={fetchedAt} renderedAt={instant.getTime()} stale={stale} />
      </div>
      <div className="rounded-2xl bg-tint px-4 py-4 sm:px-6">
        <FilterBar {...filters} dates={dates} />
        <div className="mt-3 border-t border-foreground/10 pt-3">
          <SortFilterBar {...sortFilter} when={when} />
        </div>
      </div>
      <div className="mt-6 mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <p role="status" className="font-semibold">
            {!library.roomsLoaded
              ? "Rooms couldn't be loaded"
              : sortFilter.filtered
                ? `${shown.length} of ${roomCount(rooms.length)}`
                : roomCount(shown.length)}
          </p>
          {sortFilter.filtered && shown.length > 0 && (
            <Link
              href={`/library/${slug}${sortFilter.clearSearch}`}
              className="text-sm font-semibold text-accent hover:underline"
            >
              Clear filters
            </Link>
          )}
        </div>
        {rooms.some((room) => !room.access) && <TodayStripKey />}
      </div>
      {!library.roomsLoaded ? (
        <div className="paper p-6 text-center">
          <p>Availability will refresh automatically.</p>
          <a href="" className="action mt-3">
            Try again
          </a>
        </div>
      ) : !rooms.length ? (
        <div className="paper px-4 py-10 text-center">
          <p className="font-semibold">No rooms listed for this group size</p>
          <Link href={`/${filters.search}`} className="action mt-3">
            Try another library
          </Link>
        </div>
      ) : shown.length ? (
        <RoomGrid rooms={shown} date={filters.date} when={when} />
      ) : (
        <div className="rounded-lg border border-dashed border-border px-4 py-10 text-center">
          <p className="font-semibold">No rooms match these filters</p>
          <Link
            href={`/library/${slug}${sortFilter.clearSearch}`}
            className="mt-2 inline-block font-semibold text-accent underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Clear filters
          </Link>
        </div>
      )}
      {/* Any room the service returned, even one the toolbar hides: a refresh can make it stop matching (#34). */}
      <RoomPanel search={filters.search} rooms={rooms} date={filters.date} when={when} />
    </>
  );
}
