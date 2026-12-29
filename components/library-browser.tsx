"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useMemo, useState } from "react";
import type { LibrarySummary } from "@/lib/availability";
import { freeWhen, notOnLibCalLabel } from "./availability-label";
import { Icon } from "./icon";

const LibraryMap = dynamic(() => import("./library-map"), {
  ssr: false,
  loading: () => <p className="p-4 text-muted">Loading map…</p>,
});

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
  const [showMap, setShowMap] = useState(false);
  const [freeOnly, setFreeOnly] = useState(false);
  // Keep the same number for a location when the list narrows.
  const visible = useMemo(
    () =>
      libraries
        .map((library, index) => ({ ...library, number: index + 1 }))
        .filter((library) => !freeOnly || library.freeNow > 0),
    [libraries, freeOnly],
  );

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 id="libraries" className="text-xl font-semibold tracking-tight min-[360px]:text-2xl sm:text-[1.7rem]">
          Libraries{" "}
          <span className="align-middle font-sans text-base text-muted" aria-live="polite">
            ({visible.length})
          </span>
        </h2>
        <div className="order-last w-full sm:order-none sm:w-auto">{updated}</div>
        <div className="ml-auto flex items-center gap-2">
          <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold sm:text-base">
            <input
              className="size-4"
              type="checkbox"
              checked={freeOnly}
              onChange={(event) => setFreeOnly(event.target.checked)}
            />
            Free only
          </label>
          <button
            type="button"
            disabled={!visible.length}
            aria-expanded={showMap && visible.length > 0}
            aria-controls="campus-map"
            className="action px-2 text-sm disabled:opacity-50 md:hidden"
            onClick={() => setShowMap(!showMap)}
          >
            <Icon name="map" />
            {showMap ? "Hide map" : "Map"}
          </button>
        </div>
      </div>
      <div className="grid items-start gap-4 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-6">
        {visible.length ? (
          <ul aria-label="Libraries" className="paper divide-y divide-border">
            {visible.map((library) => (
              <li key={library.slug}>
                <Link
                  href={`/library/${library.slug}${search}`}
                  onMouseEnter={() => setActive(library.slug)}
                  onMouseLeave={() => setActive(null)}
                  onFocus={() => setActive(library.slug)}
                  onBlur={() => setActive(null)}
                  className={`flex items-center gap-3 rounded-xl px-3 py-3.5 sm:p-4 lg:gap-4 lg:px-5 ${active === library.slug ? "bg-accent/5" : ""}`}
                >
                  <span
                    aria-hidden="true"
                    className={`grid size-8 shrink-0 place-items-center rounded-full font-semibold tabular-nums ${active === library.slug ? "bg-accent text-surface" : "bg-accent/10 text-accent"}`}
                  >
                    {library.number}
                  </span>
                  <span className="flex-1">
                    <span className="block font-serif text-[1.075rem] leading-snug font-semibold">{library.name}</span>
                    <span className="mt-1 block text-sm text-muted sm:text-[.94rem]">
                      {library.open ? (
                        <>
                          {!library.roomsLoaded ? (
                            "Rooms couldn't be loaded"
                          ) : library.walkIn || library.bookElsewhere ? (
                            notOnLibCalLabel(library)
                          ) : (
                            <span className={library.freeNow ? "font-semibold text-free" : ""}>
                              {library.freeNow} {library.freeNow === 1 ? "room" : "rooms"} free{" "}
                              {freeWhen({ date, from: library.from }, now)}
                            </span>
                          )}
                          {" · "}
                          <span className="inline-block">{library.hours}</span>
                        </>
                      ) : (
                        library.hours
                      )}
                    </span>
                  </span>
                  <Icon name="next" className="size-4 shrink-0 text-muted" />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <div className="paper px-4 py-10 text-center">
            <p className="font-semibold">
              {freeOnly ? "No libraries show free rooms for this search." : "No libraries to show."}
            </p>
            {freeOnly && (
              <button className="action mt-3" onClick={() => setFreeOnly(false)}>
                Show all libraries
              </button>
            )}
          </div>
        )}
        <section
          id="campus-map"
          aria-label="Map of libraries"
          className={`${!visible.length ? "hidden" : showMap ? "" : "hidden md:block"} paper order-first h-[40dvh] overflow-hidden md:sticky md:top-5 md:order-none md:h-[clamp(26rem,64dvh,44rem)]`}
        >
          {visible.length > 0 && <LibraryMap libraries={visible} active={active} onHighlight={setActive} search={search} />}
        </section>
      </div>
    </>
  );
}
