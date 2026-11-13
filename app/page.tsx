import { connection } from "next/server";
import { Suspense } from "react";
import { freeWhen } from "@/components/availability-label";
import { FilterBar } from "@/components/filter-bar";
import { LibraryBrowser } from "@/components/library-browser";
import { availability, newYorkNow } from "@/lib/availability";
import { parseFilters } from "@/lib/filters";

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <Suspense fallback={<p className="text-muted">Loading libraries…</p>}>
      <Libraries searchParams={searchParams} />
    </Suspense>
  );
}

async function Libraries({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  await connection(); // availability is for this moment, so render per request
  const now = newYorkNow(new Date());
  const dates = await availability.bookableDates(now.date);
  const filters = parseFilters(await searchParams, now, dates);
  const { libraries } = await availability.listLibraries(filters);
  return (
    <>
      <div className="mb-8">
        <FilterBar {...filters} dates={dates} />
      </div>
      <LibraryBrowser libraries={libraries} search={filters.search} when={freeWhen(filters, now)} />
    </>
  );
}
