import { connection } from "next/server";
import { Suspense } from "react";
import { AutoRefresh } from "@/components/auto-refresh";
import { freeWhen } from "@/components/availability-label";
import { FilterBar } from "@/components/filter-bar";
import { LibraryBrowser } from "@/components/library-browser";
import { Updated } from "@/components/updated";
import { availability, newYorkNow } from "@/lib/availability";
import { parseFilters } from "@/lib/filters";

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <>
      <AutoRefresh />
      <Suspense fallback={<p className="text-muted">Loading libraries…</p>}>
        <Libraries searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Libraries({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  await connection(); // availability is for this moment, so render per request
  const instant = new Date();
  const now = newYorkNow(instant);
  const dates = await availability.bookableDates(now.date);
  const filters = parseFilters(await searchParams, now, dates);
  // Fails only when the library feed has never loaded; the error is logged and the page says so.
  const list = await availability.listLibraries(filters).catch((error) => {
    console.error(error);
    return null;
  });
  return (
    <>
      <div className="mb-8">
        <FilterBar {...filters} dates={dates} />
      </div>
      {list ? (
        <LibraryBrowser
          libraries={list.libraries}
          search={filters.search}
          when={freeWhen(filters, now)}
          updated={
            <Updated
              fetchedAt={list.fetchedAt}
              renderedAt={instant.getTime()}
              stale={list.stale}
              unloaded={list.libraries.filter((library) => !library.roomsLoaded).map((library) => library.name)}
              missingLibraries={list.missingLibraries}
            />
          }
        />
      ) : (
        <p className="text-muted">Library information is unavailable right now.</p>
      )}
    </>
  );
}
