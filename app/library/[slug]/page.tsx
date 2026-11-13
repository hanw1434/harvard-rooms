import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { freeWhen } from "@/components/availability-label";
import { FilterBar } from "@/components/filter-bar";
import { RoomGrid } from "@/components/room-grid";
import { TodayStripKey } from "@/components/today-strip";
import { availability, newYorkNow } from "@/lib/availability";
import { parseFilters } from "@/lib/filters";

export default function LibraryPage({ params, searchParams }: PageProps<"/library/[slug]">) {
  return (
    <Suspense fallback={<p className="text-muted">Loading rooms…</p>}>
      <Library params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Library({ params, searchParams }: PageProps<"/library/[slug]">) {
  const { slug } = await params;
  await connection(); // availability is for this moment, so render per request
  const now = newYorkNow(new Date());
  const dates = await availability.bookableDates(now.date);
  const filters = parseFilters(await searchParams, now, dates);
  const { library, rooms } = (await availability.listRooms(slug, filters)) ?? notFound();

  return (
    <>
      <Link href={`/${filters.search}`} className="text-sm text-muted hover:text-accent">
        ← All libraries
      </Link>
      <h1 className="mt-2 text-3xl font-semibold">{library.name}</h1>
      <p className="mt-1 text-sm text-muted">{library.address}</p>
      <p className="mt-2 text-muted">{library.hours}</p>
      <div className="mt-6">
        <FilterBar {...filters} dates={dates} />
      </div>
      <div className="mt-8 mb-4">
        <TodayStripKey />
      </div>
      <RoomGrid rooms={rooms} date={filters.date} when={freeWhen(filters, now)} />
    </>
  );
}
