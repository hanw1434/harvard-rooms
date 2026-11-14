// Keeps a failing LibCal site from being asked on every page view, keeps its last good availability to show
// meanwhile, and reports sustained trouble.

import type { Alert } from "../alerts";
import { siteConfig } from "../site-config";
import { FormatError, type LibCal, type LibCalAvailability } from "./libcal";
import { HttpError } from "./library-feed";

const SITE_CONFIG = "`lib/site-config.ts`";

/** What a failure says about a site: its alert's title ending, and the fix to make. */
function diagnose(error: unknown) {
  if (error instanceof FormatError) {
    return {
      problem: "page format changed",
      fix:
        "LibCal's format changed: re-record the fixtures (their addresses are listed in " +
        "`lib/availability/libcal.test.ts`) and update the parser in `lib/availability/libcal.ts`.",
    };
  }
  if (error instanceof HttpError && (error.status === 403 || error.status === 429)) {
    return {
      problem: "refusing requests",
      fix:
        `LibCal is refusing the app's requests. Ask it less often: raise \`availabilityCacheLife\` and ` +
        `\`libcalBackoff\` in ${SITE_CONFIG}. If LibCal keeps refusing, ask Harvard Library for API access.`,
    };
  }
  return {
    problem: "unreachable",
    fix:
      "Open the site in a browser. If it's down for everyone, there's nothing to change: close this once it's back. " +
      `If it works there but times out for the app, raise \`requestTimeout\` in ${SITE_CONFIG}; if it stays flaky, ` +
      "raise `availabilityCacheLife` and `libcalBackoff` there so it's asked less often.",
  };
}

/**
 * A LibCal site's client that, after a failed request, leaves the site alone for siteConfig.libcalBackoff: until then
 * every call fails at once without asking LibCal, and then one request goes out while the rest keep failing until it's
 * answered. After siteConfig.alerts.failuresBeforeAlert failed refreshes in a row, or at once for a page it can't
 * read, it raises an alert (`alert` never throws).
 * shortcut: this is per server instance, so with several instances LibCal is asked once per back-off by each, and each
 * counts failures alone; share the state (e.g. in a KV store) if instances multiply.
 */
export function guarded(
  client: LibCal,
  { name, alert, now = Date.now }: { name: string; alert: (alert: Alert) => Promise<void>; now?: () => number },
): LibCal {
  /** Failed refreshes in a row, requests that fail together counting as one. */
  let failures = 0;
  /** When the first of them, and the last failed request, failed (epoch ms). */
  let failingSince = 0;
  let lastFailure = -Infinity;
  /** No request goes out before this (epoch ms). */
  let retryAt = 0;

  async function attempt<T>(call: () => Promise<T>): Promise<T> {
    const started = now();
    if (started < retryAt) throw new Error(`LibCal's ${name} failed recently; asking again after the back-off.`);
    if (failures) retryAt = started + siteConfig.libcalBackoff * 1000; // the one request after a back-off
    try {
      const result = await call();
      failures = 0;
      retryAt = 0;
      return result;
    } catch (error) {
      const failed = now();
      // A request that was out together with the last failed one is the same refresh.
      if (started > lastFailure) {
        if (!failures) failingSince = failed;
        failures++;
      }
      lastFailure = failed;
      retryAt = failed + siteConfig.libcalBackoff * 1000;
      console.error(`LibCal's ${name} failed (${failures} in a row); asking again in ${siteConfig.libcalBackoff} s.`, error);
      const { problem, fix } = diagnose(error);
      // Alerts repeat while the trouble lasts; the alerter opens one issue for them.
      if (error instanceof FormatError || failures >= siteConfig.alerts.failuresBeforeAlert) {
        await alert({
          title: `Alert: LibCal ${name} ${problem}`,
          body: [
            `LibCal's ${name} (${client.base}) failed ${failures} ${failures === 1 ? "refresh" : "refreshes in a row"}.`,
            "",
            `- **When:** ${new Date(failed).toISOString()}, failing since ${new Date(failingSince).toISOString()}`,
            `- **Site:** ${client.base}`,
            `- **Error:** ${error instanceof Error ? error.message : String(error)}`,
            "",
            "Meanwhile its libraries show their last good availability, marked stale, and the site is asked again " +
              `every ${siteConfig.libcalBackoff / 60} minutes.`,
            "",
            `**Recommended fix:** ${fix}`,
            "",
            "_Opened by the app's alerter (`lib/availability/safeguard.ts`). It opens no other issue with this title " +
              "while this one is open, so close it once fixed._",
          ].join("\n"),
        });
      }
      throw error;
    }
  }

  return {
    base: client.base,
    locations: () => attempt(() => client.locations()),
    rooms: (lid) => attempt(() => client.rooms(lid)),
    bookingWindowDays: (lid) => attempt(() => client.bookingWindowDays(lid)),
    availability: (lid, date) => attempt(() => client.availability(lid, date)),
  };
}

/** At most this many locations' and dates' availability are kept, the ones used longest ago going first. */
const KEPT = 200;

/**
 * A LibCal site's client whose availability, when it can't be had, is the last good copy it gave for that location and
 * date, marked stale with its real fetch time; it throws only when there's none.
 * shortcut: the copies are kept per server instance, so one that never got a location's availability has none to
 * show; keep them in a longer-lived shared store (a KV store; a "use cache" entry can't be written to directly) if
 * instances multiply.
 */
export function withLastGood(client: LibCal): LibCal {
  const kept = new Map<string, LibCalAvailability>();
  return {
    ...client,
    async availability(lid, date) {
      const key = `${lid} ${date}`;
      try {
        const fresh = await client.availability(lid, date);
        kept.delete(key); // so it's set as the newest
        kept.set(key, fresh);
        if (kept.size > KEPT) kept.delete(kept.keys().next().value!);
        return fresh;
      } catch (error) {
        const last = kept.get(key);
        if (!last) throw error;
        return { ...last, stale: true };
      }
    },
  };
}
