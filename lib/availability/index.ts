import "server-only";
import { cacheLife } from "next/cache";
import { cache } from "react";
import { githubAlerter } from "@/lib/alerts";
import { siteConfig } from "@/lib/site-config";
import { fakeSource } from "./fake-source";
import { cutShort, hasLibCalRooms, libcalClient, libcalRooms, type LibCal } from "./libcal";
import { feedPlaces, libraryFeedLoader, withFeedDetails } from "./library-feed";
import { guarded, withLastGood } from "./safeguard";
import { createAvailabilityService, type Source } from "./service";

export { newYorkNow } from "./service";
export type { LibrarySummary, Room, Slot } from "./service";

const loadFeed = libraryFeedLoader();
const alert = githubAlerter({ token: process.env.ALERT_GITHUB_TOKEN });
/** Each LibCal site's client, guarded: after a failure the site is left alone for a while, and trouble is reported. */
const sites = siteConfig.libcalSites.map((site) => guarded(libcalClient(site), { name: site.name, alert }));
/** A LibCal site's client by its base URL, which is what the cached calls below are keyed by. */
const clientAt = (base: string) => sites.find((site) => site.base === base)!;

// "remote" shares each cached result across serverless instances where the host provides a remote cache, and is in
// memory elsewhere. A call that throws isn't cached: the next request calls again, and a guarded site answers at once
// without asking LibCal until its back-off is over. An entry whose refresh throws is kept until it expires: a day's
// for a week, a minute's availability for 2 minutes, after which withLastGood shows the last good copy, marked stale.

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

async function cachedLocations(base: string) {
  "use cache: remote";
  cacheLife(siteConfig.libcalRoomListCacheLife);
  return clientAt(base).locations();
}

async function cachedRooms(base: string, lid: number) {
  "use cache: remote";
  const rooms = await clientAt(base).rooms(lid);
  // A room whose page couldn't be read has only its cut-off description, so its page is asked for again soon.
  if (rooms.some(cutShort)) cacheLife(siteConfig.libcalRoomListRetryCacheLife);
  else cacheLife(siteConfig.libcalRoomListCacheLife);
  return rooms;
}

async function cachedBookingWindowDays(base: string, lid: number) {
  "use cache: remote";
  cacheLife(siteConfig.libcalRoomListCacheLife);
  return clientAt(base).bookingWindowDays(lid);
}

/** One location's availability on a date: LibCal is asked at most once a minute however many people are looking. */
async function cachedAvailability(base: string, lid: number, date: string) {
  "use cache: remote";
  cacheLife(siteConfig.availabilityCacheLife);
  return clientAt(base).availability(lid, date);
}

// cache(): one cache lookup per request, though the service asks for the same things many times.
const perRequest = {
  locations: cache(cachedLocations),
  rooms: cache(cachedRooms),
  bookingWindowDays: cache(cachedBookingWindowDays),
  availability: cache(cachedAvailability),
};

/**
 * Each site's client, cached: its calls are cached, and fail, apart from the other site's. Its last good availability
 * is kept outside the cache, from every result read, so it outlives the cache entry.
 */
const cachedSites: LibCal[] = sites.map(({ base }) =>
  withLastGood({
    base,
    locations: () => perRequest.locations(base),
    rooms: (lid) => perRequest.rooms(base, lid),
    bookingWindowDays: (lid) => perRequest.bookingWindowDays(base, lid),
    availability: (lid, date) => perRequest.availability(base, lid, date),
  }),
);

const feed = cache(cachedFeed);
const onLibCal = hasLibCalRooms(cachedSites);

const sources: Record<string, Source> = {
  fake: fakeSource,
  live: {
    ...feedPlaces(feed, onLibCal),
    ...withFeedDetails(libcalRooms(cachedSites), feed, onLibCal),
  },
};

const source = sources[siteConfig.dataSource];
if (!source) throw new Error(`DATA_SOURCE must be "fake" or "live", not "${siteConfig.dataSource}"`);

/** The availability service on the source picked by DATA_SOURCE (see siteConfig). Server only. */
export const availability = createAvailabilityService(source);
