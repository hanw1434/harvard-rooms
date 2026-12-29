"use client";

import { useEffect, useState } from "react";

const MINUTE = 60 * 1000;

/** How old the page's data is (`age` in milliseconds): "Updated just now", "Updated 1 min ago", "Updated 5 min ago". */
export function updatedLabel(age: number) {
  const minutes = Math.floor(age / MINUTE);
  return minutes > 0 ? `Updated ${minutes} min ago` : "Updated just now";
}

/** What the page couldn't refresh or load, if anything (see the service's LibraryList and RoomList). */
export type Trouble = {
  /** Some data couldn't be refreshed, so it's a last good copy. */
  stale: boolean;
  /** The names of libraries whose rooms couldn't be loaded at all. */
  unloaded: string[];
  /** Some libraries are left out, as the LibCal site listing them couldn't be read. */
  missingLibraries: boolean;
};

/**
 * The page's notice when its data is stale or missing, in one line, or null: "Couldn't refresh — showing data from 5
 * min ago", "Couldn't load rooms at Tozzer Library", "Some libraries couldn't be loaded". `age` is the oldest data's,
 * in milliseconds.
 */
export function noticeText({ age, stale, unloaded, missingLibraries }: Trouble & { age: number }): string | null {
  const parts = [];
  // Stale data is at least a minute old, however the clocks differ.
  if (stale) parts.push(`Couldn't refresh — showing data from ${Math.max(1, Math.floor(age / MINUTE))} min ago`);
  if (unloaded.length) parts.push(`Couldn't load rooms at ${new Intl.ListFormat("en").format(unloaded)}`);
  if (missingLibraries) parts.push("Some libraries couldn't be loaded");
  return parts.join(" · ") || null;
}

/**
 * "Updated 5 min ago" for data fetched at `fetchedAt` (ISO), counting on every 30 s, and under it the notice for what
 * couldn't be refreshed or loaded. Its age is measured from when the server rendered the page (`renderedAt`, epoch
 * ms), then by the time since, so a device's wrong clock can't skew it. With no `fetchedAt` (nothing loaded), only the
 * notice shows.
 */
export function Updated({
  fetchedAt,
  renderedAt,
  stale,
  unloaded = [],
  missingLibraries = false,
}: { fetchedAt: string | null; renderedAt: number } & Pick<Trouble, "stale"> & Partial<Trouble>) {
  const [ticked, setTicked] = useState({ renderedAt, elapsed: 0 });

  useEffect(() => {
    const start = performance.now();
    const timer = setInterval(() => setTicked({ renderedAt, elapsed: performance.now() - start }), 30 * 1000);
    return () => clearInterval(timer);
  }, [renderedAt]);

  const elapsed = ticked.renderedAt === renderedAt ? ticked.elapsed : 0; // a refresh starts counting again
  const age = fetchedAt ? renderedAt - Date.parse(fetchedAt) + elapsed : 0;
  const notice = noticeText({ age, stale, unloaded, missingLibraries });
  return (
    <>
      {fetchedAt && (
        <p className="text-sm text-muted">
          <time className="inline-flex items-center gap-2" dateTime={fetchedAt}>
            <span className={`size-2 rounded-full ${notice ? "bg-muted" : "bg-free"}`} />
            {updatedLabel(age)}
          </time>
        </p>
      )}
      {notice && <p className="mt-1 text-sm font-semibold text-accent">{notice}</p>}
    </>
  );
}
