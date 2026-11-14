// Keeps a failing LibCal site from being asked on every page view, keeps its last good availability to show
// meanwhile, and reports sustained trouble.

import type { Alert } from "../alerts";
import { siteConfig } from "../site-config";
import { FormatError, type LibCal, type LibCalAvailability } from "./libcal";
import { HttpError } from "./library-feed";

const SITE_CONFIG_FILE = "`lib/site-config.ts`";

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
        `\`libcalBackoff\` in ${SITE_CONFIG_FILE}. If LibCal keeps refusing, ask Harvard Library for API access.`,
    };
  }
  return {
    problem: "unreachable",
    fix:
      "Open the site in a browser. If it's down for everyone, there's nothing to change: close this once it's back. " +
      `If it works there but times out for the app, raise \`requestTimeout\` in ${SITE_CONFIG_FILE}; if it stays ` +
      "flaky, raise `availabilityCacheLife` and `libcalBackoff` there so it's asked less often.",
  };
}

/**
 * A LibCal site's client that, after a failed request, leaves the site alone for siteConfig.libcalBackoff: until then
 * every call fails at once without asking LibCal, and then one request goes out while the rest keep failing until it's
 * answered. A page it can't read (a FormatError) means the site answered, so only that page waits out the back-off.
 * After siteConfig.alerts.failuresBeforeAlert failed refreshes in a row, or at once for a page it can't read, it
 * raises an alert (`alert` never throws).
 * shortcut: this is per server instance, so with several instances LibCal is asked once per back-off by each, and each
 * counts failures alone; share the state (e.g. in a KV store) if instances multiply.
 * shortcut: the page view that raises an alert waits for it (GitHub, at most once per alert kind per
 * alerts.repeatAfter); hand it to Next's after() if that proves slow and after() is supported inside "use cache".
 */
export function guarded(
  client: LibCal,
  { name, alert, now = Date.now }: { name: string; alert: (alert: Alert) => Promise<void>; now?: () => number },
): LibCal {
  const backoff = siteConfig.libcalBackoff * 1000;
  /** The site's failed refreshes in a row, requests that fail together counting as one. */
  let failures = 0;
  /** When the first of them, and the last failed request, failed (epoch ms). */
  let failingSince = 0;
  let lastFailure = -Infinity;
  /** No request goes out before this (epoch ms). */
  let retryAt = 0;
  /** Pages it couldn't read, by request, and when each may be asked for again (epoch ms). */
  const unreadable = new Map<string, number>();

  /** A request sent after the last failure was answered, so the site is back. */
  function answered(started: number) {
    if (started <= lastFailure) return; // it was out before the site failed, so it says nothing about now
    failures = 0;
    retryAt = 0;
  }

  async function attempt<T>(page: string, call: () => Promise<T>): Promise<T> {
    const started = now();
    if (started < retryAt || started < (unreadable.get(page) ?? 0)) {
      throw new Error(`LibCal's ${name} failed recently; asking again after the back-off.`);
    }
    if (failures) retryAt = started + backoff; // the one request after a back-off
    try {
      const result = await call();
      unreadable.delete(page);
      answered(started);
      return result;
    } catch (error) {
      const failed = now();
      const unreadablePage = error instanceof FormatError;
      if (unreadablePage) {
        unreadable.set(page, failed + backoff);
        answered(started);
      } else {
        // A request that was out together with the last failed one is the same refresh.
        if (started > lastFailure) {
          if (!failures) failingSince = failed;
          failures++;
        }
        lastFailure = failed;
        retryAt = failed + backoff;
      }
      console.error(`LibCal's ${name} failed (${failures} in a row); asking again in ${siteConfig.libcalBackoff} s.`, error);
      // Alerts repeat while the trouble lasts; the alerter opens one issue for them.
      if (unreadablePage || failures >= siteConfig.alerts.failuresBeforeAlert) {
        const { problem, fix } = diagnose(error);
        await alert({
          title: `Alert: LibCal ${name} ${problem}`,
          body: [
            unreadablePage
              ? `LibCal's ${name} (${client.base}) answered with a page the app can't read.`
              : `LibCal's ${name} (${client.base}) failed ${failures} refreshes in a row.`,
            "",
            `- **When:** ${new Date(failed).toISOString()}` +
              (unreadablePage ? "" : `, failing since ${new Date(failingSince).toISOString()}`),
            `- **Site:** ${client.base}`,
            `- **Error:** ${error instanceof Error ? error.message : String(error)}`,
            "",
            "Meanwhile the libraries it serves show their last good availability, marked stale, and " +
              `${unreadablePage ? "the page" : "the site"} is asked again every ${siteConfig.libcalBackoff / 60} minutes.`,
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
    locations: () => attempt("locations", () => client.locations()),
    rooms: (lid) => attempt(`rooms ${lid}`, () => client.rooms(lid)),
    bookingWindowDays: (lid) => attempt(`booking window ${lid}`, () => client.bookingWindowDays(lid)),
    availability: (lid, date) => attempt(`availability ${lid} ${date}`, () => client.availability(lid, date)),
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
