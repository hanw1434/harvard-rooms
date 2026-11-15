"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import type { LibrarySummary } from "@/lib/availability";
import { freeWhen, notOnLibCalLabel } from "./availability-label";

// Leaflet needs the browser, so the map is only loaded and drawn client-side.
const LibraryMap = dynamic(() => import("./library-map"), { ssr: false });

/**
 * The home page: libraries in a list, and on a map whose pin for the hovered or focused row is highlighted.
 * Both open a library with the page's filters (`search`, "?size=4"). Each says how many rooms are free at its time on
 * `date` (`now` is the present moment, see freeWhen); `updated` says how fresh the libraries are.
 */
export function LibraryBrowser({
  libraries,
  search,
  date,
  now,
  updated,
}: {
  libraries: LibrarySummary[];
  search: string;
  date: string;
  now: { date: string; from: string };
  updated: React.ReactNode;
}) {
  const [active, setActive] = useState<string | null>(null);

  return (
    <div className="grid gap-6 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div>
        <h1 id="libraries" className="text-2xl font-semibold">
          Libraries
        </h1>
        {updated}
        <ul aria-labelledby="libraries" className="mt-3 divide-y divide-border border-y border-border">
          {libraries.map((library) => (
            <li key={library.slug}>
              <Link
                href={`/library/${library.slug}${search}`}
                onMouseEnter={() => setActive(library.slug)}
                onMouseLeave={() => setActive(null)}
                onFocus={() => setActive(library.slug)}
                onBlur={() => setActive(null)}
                className="block px-2 py-3 hover:bg-border/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                <span className={`block font-serif text-lg font-semibold ${library.open ? "" : "text-muted"}`}>
                  {library.name}
                </span>
                <span className="block text-sm text-muted">
                  {library.open ? (
                    <>
                      {!library.roomsLoaded ? (
                        "Rooms couldn't be loaded"
                      ) : library.walkIn || library.bookElsewhere ? (
                        notOnLibCalLabel(library)
                      ) : (
                        <span className={library.freeNow ? "font-semibold text-accent" : ""}>
                          {library.freeNow} {library.freeNow === 1 ? "room" : "rooms"} free {freeWhen({ date, from: library.from }, now)}
                        </span>
                      )}
                      {` · ${library.hours}`}
                    </>
                  ) : (
                    library.hours
                  )}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
      {/* On phones the map comes first, over the top ~40% of the screen. */}
      <section
        aria-label="Map of libraries"
        className="order-first h-[40dvh] overflow-hidden rounded-lg border border-border md:order-none md:h-auto md:min-h-[28rem]"
      >
        <LibraryMap libraries={libraries} active={active} search={search} />
      </section>
    </div>
  );
}
