import "server-only";
import { siteConfig } from "@/lib/site-config";
import { fakeSource } from "./fake-source";
import { createAvailabilityService, type Source } from "./service";

export { newYorkNow } from "./service";
export type { LibrarySummary, Room, Slot } from "./service";

const sources: Record<typeof siteConfig.dataSource, Source> = { fake: fakeSource };

/** The availability service on the source picked in siteConfig. Server only. */
export const availability = createAvailabilityService(sources[siteConfig.dataSource]);
