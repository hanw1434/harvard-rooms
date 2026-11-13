import "server-only";
import { cacheLife } from "next/cache";
import { cache } from "react";
import { siteConfig } from "@/lib/site-config";
import { fakeRooms, fakeSource } from "./fake-source";
import { feedPlaces, libraryFeedLoader } from "./library-feed";
import { createAvailabilityService, type Source } from "./service";

export { newYorkNow } from "./service";
export type { LibrarySummary, Room, Slot } from "./service";

const loadFeed = libraryFeedLoader();

/**
 * The library feed, fetched at most once per cache lifetime; a failed refresh keeps the last good copy. "remote"
 * shares it across serverless instances where the host provides a remote cache, and is in memory elsewhere.
 */
async function cachedFeed() {
  "use cache: remote";
  // shortcut: after a failed refresh the last good copy is kept for a whole lifetime; give that path a shorter
  // cacheLife if the feed proves flaky.
  cacheLife(siteConfig.libraryFeedCacheLife);
  return loadFeed();
}

// Rooms stay fake in both modes until the live LibCal rooms part (#9).
const sources: Record<string, Source> = {
  fake: fakeSource,
  // cache(): one cache lookup per request, though the service asks for places many times.
  live: { ...feedPlaces(cache(cachedFeed)), ...fakeRooms },
};

const source = sources[siteConfig.dataSource];
if (!source) throw new Error(`DATA_SOURCE must be "fake" or "live", not "${siteConfig.dataSource}"`);

/** The availability service on the source picked by DATA_SOURCE (see siteConfig). Server only. */
export const availability = createAvailabilityService(source);
