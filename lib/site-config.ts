/** App-wide settings in one place. Rename the app here. */
export const siteConfig = {
  name: "Study Rooms",
  subtitle: "Harvard Library study rooms · unofficial",
  /**
   * Where the data comes from, set by the DATA_SOURCE environment variable: "live" (library places from Harvard
   * Library's feed) or "fake". Defaults to live in production and fake otherwise; tests always use fake. Rooms
   * stay fake in both until the live LibCal source (#9).
   */
  dataSource: process.env.DATA_SOURCE ?? (process.env.NODE_ENV === "production" ? "live" : "fake"),
  /** How long the server keeps the library feed (and its hours): a Next.js cacheLife profile, "days" is a day. */
  libraryFeedCacheLife: "days" as const,
};
