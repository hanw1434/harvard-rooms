/** App-wide settings in one place. Rename the app here. */
export const siteConfig = {
  name: "Study Rooms",
  subtitle: "Harvard Library study rooms · unofficial",
  /** Where room availability comes from. Only "fake" exists until the live LibCal source (#9). */
  dataSource: "fake" as const,
};
