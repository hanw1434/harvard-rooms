import "server-only";
import { cacheLife } from "next/cache";
import { cache } from "react";
import { siteConfig } from "@/lib/site-config";
import { fakeSource } from "./fake-source";
import { cutShort, hasLibCalRooms, libcalClient, libcalRooms, type LibCal } from "./libcal";
import { feedPlaces, libraryFeedLoader, withFeedDetails } from "./library-feed";
import { createAvailabilityService, type Source } from "./service";

export { newYorkNow } from "./service";
export type { LibrarySummary, Room, Slot } from "./service";

const loadFeed = libraryFeedLoader();
const libcal = libcalClient();

// "remote" shares each cached result across serverless instances where the host provides a remote cache, and is in
// memory elsewhere. A call that throws isn't cached, so the next request tries again.

/** The library feed, fetched at most once per cache lifetime; a failed refresh keeps the last good copy. */
async function cachedFeed() {
  "use cache: remote";
  // shortcut: after a failed refresh the last good copy is kept for a whole lifetime; give that path a shorter
  // cacheLife if the feed proves flaky.
  const feed = await loadFeed();
  // Rooms work without the feed's rooms, but with none yet (their fetch failed) it's asked again soon, not in a day.
  if (Object.keys(feed.spaces).length) cacheLife(siteConfig.libraryFeedCacheLife);
  else cacheLife(siteConfig.libraryFeedRetryCacheLife);
  return feed;
}

async function cachedLocations() {
  "use cache: remote";
  cacheLife(siteConfig.libcalRoomListCacheLife);
  return libcal.locations();
}

async function cachedRooms(lid: number) {
  "use cache: remote";
  const rooms = await libcal.rooms(lid);
  // A room whose page couldn't be read has only its cut-off description, so its page is asked for again soon.
  if (rooms.some(cutShort)) cacheLife(siteConfig.libcalRoomListRetryCacheLife);
  else cacheLife(siteConfig.libcalRoomListCacheLife);
  return rooms;
}

async function cachedBookingWindowDays(lid: number) {
  "use cache: remote";
  cacheLife(siteConfig.libcalRoomListCacheLife);
  return libcal.bookingWindowDays(lid);
}

/** One location's availability on a date: LibCal is asked at most once a minute however many people are looking. */
async function cachedAvailability(lid: number, date: string) {
  "use cache: remote";
  cacheLife(siteConfig.availabilityCacheLife);
  return libcal.availability(lid, date);
}

// cache(): one cache lookup per request, though the service asks for the same things many times.
const cachedLibCal: LibCal = {
  locations: cache(cachedLocations),
  rooms: cache(cachedRooms),
  bookingWindowDays: cache(cachedBookingWindowDays),
  availability: cache(cachedAvailability),
};

const feed = cache(cachedFeed);

const sources: Record<string, Source> = {
  fake: fakeSource,
  live: {
    ...feedPlaces(feed, hasLibCalRooms(cachedLibCal)),
    ...withFeedDetails(libcalRooms(cachedLibCal), feed),
  },
};

const source = sources[siteConfig.dataSource];
if (!source) throw new Error(`DATA_SOURCE must be "fake" or "live", not "${siteConfig.dataSource}"`);

/** The availability service on the source picked by DATA_SOURCE (see siteConfig). Server only. */
export const availability = createAvailabilityService(source);
