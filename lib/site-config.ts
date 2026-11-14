/** App-wide settings in one place. Rename the app here. */
export const siteConfig = {
  name: "Study Rooms",
  subtitle: "Harvard Library study rooms · unofficial",
  /**
   * Where the data comes from, set by the DATA_SOURCE environment variable: "live" (library places from Harvard
   * Library's feed, rooms and availability from the LibCal sites below) or "fake". Defaults to live in production and
   * fake otherwise; tests always use fake.
   */
  dataSource: process.env.DATA_SOURCE ?? (process.env.NODE_ENV === "production" ? "live" : "fake"),
  /**
   * The LibCal sites rooms are booked on, the main one first: it names its locations as the library feed names
   * libraries, and its booking window is the date picker's. Countway's own site has one location, "Countway Study
   * Rooms"; `library` is the slug of the library all of a site's locations belong to.
   */
  libcalSites: [
    { base: "https://libcal.library.harvard.edu" },
    { base: "https://libcal.countway.harvard.edu", library: "countway-library" },
  ],
  /** How long the server keeps the library feed (and its hours): a Next.js cacheLife profile, "days" is a day. */
  libraryFeedCacheLife: "days" as const,
  /** How long the server keeps the library feed when its rooms couldn't be read and there's no good copy of them. */
  libraryFeedRetryCacheLife: "minutes" as const,
  /** How long the server keeps LibCal's locations, their rooms and the booking window. */
  libcalRoomListCacheLife: "days" as const,
  /** How long it keeps a location's rooms when a room's full description couldn't be read: "minutes" is an hour at
   * most, asking again after a minute. */
  libcalRoomListRetryCacheLife: "minutes" as const,
  /**
   * How long the server keeps one library's availability on one date, in seconds: LibCal is asked again after a
   * minute (the asker gets the kept copy meanwhile) and a copy over 2 minutes old is never shown.
   */
  availabilityCacheLife: { stale: 60, revalidate: 60, expire: 120 },
  /**
   * How often an open, visible page re-renders itself from the server, in seconds. Each refresh reads the cache
   * above, so however many pages are open LibCal is still asked at most once a minute per library and date.
   */
  refreshInterval: 60,
};
