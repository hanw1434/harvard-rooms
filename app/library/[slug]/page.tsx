import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { RoomGrid } from "@/components/room-grid";
import { TodayStripKey } from "@/components/today-strip";
import { availability, newYorkNow } from "@/lib/availability";

export default function LibraryPage({ params }: PageProps<"/library/[slug]">) {
  return (
    <Suspense fallback={<p className="text-muted">Loading rooms…</p>}>
      <Library params={params} />
    </Suspense>
  );
}

async function Library({ params }: Pick<PageProps<"/library/[slug]">, "params">) {
  const { slug } = await params;
  await connection(); // availability is for this moment, so render per request
  const query = { ...newYorkNow(new Date()), size: 1 };
  const { library, rooms } = (await availability.listRooms(slug, query)) ?? notFound();

  return (
    <>
      <Link href="/" className="text-sm text-muted hover:text-accent">
        ← All libraries
      </Link>
      <h1 className="mt-2 text-3xl font-semibold">{library.name}</h1>
      <p className="mt-2 text-muted">{library.hours}</p>
      <div className="mt-8 mb-4">
        <TodayStripKey />
      </div>
      <RoomGrid rooms={rooms} date={query.date} />
    </>
  );
}
