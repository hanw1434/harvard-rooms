import "server-only";
import { cacheLife } from "next/cache";
import { siteConfig } from "@/lib/site-config";
import { fakePlaces, fakeRooms } from "./fake-source";
import { feedPlaces, libraryFeed } from "./library-feed";
import { createAvailabilityService, type Source } from "./service";

export { newYorkNow } from "./service";
export type { LibrarySummary, Room, Slot } from "./service";

const loadFeed = libraryFeed();

/** The library feed, fetched at most once a day per server; a failed refresh keeps the last good copy. */
async function cachedFeed() {
  "use cache";
  // shortcut: after a failed refresh the last good copy is kept for another day; add a shorter cacheLife on that
  // path if the feed proves flaky.
  cacheLife("days");
  return loadFeed();
}

// Rooms stay fake in both modes until the live LibCal rooms part (#9).
const sources: Record<string, Source> = {
  fake: { ...fakePlaces, ...fakeRooms },
  live: { ...feedPlaces(cachedFeed), ...fakeRooms },
};

const source = sources[siteConfig.dataSource];
if (!source) throw new Error(`DATA_SOURCE must be "fake" or "live", not "${siteConfig.dataSource}"`);

/** The availability service on the source picked by DATA_SOURCE (see siteConfig). Server only. */
export const availability = createAvailabilityService(source);
