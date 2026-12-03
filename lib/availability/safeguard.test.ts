import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { siteConfig } from "../site-config";
import type { Alert } from "../alerts";
import { FormatError, type LibCal, type LibCalAvailability } from "./libcal";
import { HttpError } from "./library-feed";
import { guarded, withLastGood } from "./safeguard";

const BACKOFF = siteConfig.libcalBackoff * 1000;

/**
 * A LibCal site that answers a location's availability as `answer` says, counting the requests that reach it: an
 * object (or a promise of one) is its availability, an Error is thrown.
 */
function fakeSite(answer: (lid: number, date: string) => Error | LibCalAvailability | Promise<LibCalAvailability>) {
  const site = {
    requests: 0,
    client: {
      base: "https://libcal.example.edu",
      locations: async () => [],
      rooms: async () => [],
      bookingWindowDays: async () => 14,
      availability: async (lid: number, date: string) => {
        site.requests++;
        const result = await answer(lid, date);
        if (result instanceof Error) throw result;
        return result;
      },
    } satisfies LibCal,
  };
  return site;
}

const AVAILABILITY = { free: { "101": ["09:00"] }, fetchedAt: "2026-11-14T14:00:00.000Z" };

/** A clock the test moves; starts at 2:00 PM on 14 November 2026 (UTC). */
function fakeClock() {
  const clock = { now: Date.parse("2026-11-14T14:00:00Z"), advance: (ms: number) => void (clock.now += ms) };
  return clock;
}

let errors: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  errors = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("back-off", () => {
  it("after a failed request, asks that location again only once the back-off is over, by one request", async () => {
    let down = true;
    const site = fakeSite((lid) =>
      down && lid === 1 ? new Error("https://libcal.example.edu/r/accessible answered 503") : AVAILABILITY,
    );
    const clock = fakeClock();
    const client = guarded(site.client, { name: "main site", alert: async () => {}, now: () => clock.now });

    await expect(client.availability(1, "2026-11-14")).rejects.toThrow(/503/);
    expect(site.requests).toBe(1);

    // Every page view meanwhile is answered without asking LibCal for that location, on any date; others are asked.
    for (const ms of [0, 60_000, BACKOFF - 60_001]) {
      clock.advance(ms); // to 0, 1 min, then a millisecond short of the back-off
      await expect(client.availability(1, "2026-11-14")).rejects.toThrow(/main site/);
      await expect(client.availability(1, "2026-11-15")).rejects.toThrow(/main site/);
      await expect(client.availability(2, "2026-11-14")).resolves.toEqual(AVAILABILITY);
    }
    expect(site.requests).toBe(4); // the failed one, and location 2 three times

    // Five minutes on, one request goes out; the others asking while it's out wait for it.
    clock.advance(1);
    down = false;
    const [first, second] = await Promise.allSettled([
      client.availability(1, "2026-11-14"),
      client.availability(1, "2026-11-15"),
    ]);
    expect(first).toEqual({ status: "fulfilled", value: AVAILABILITY });
    expect(second.status).toBe("rejected");
    expect(site.requests).toBe(5);

    // Back to normal: every request goes out.
    await expect(client.availability(1, "2026-11-15")).resolves.toEqual(AVAILABILITY);
    expect(site.requests).toBe(6);
  });

  it("logs each failed request, and not the requests it holds back", async () => {
    const site = fakeSite(() => new Error("https://libcal.example.edu/r/accessible answered 503"));
    const client = guarded(site.client, { name: "main site", alert: async () => {}, now: () => 0 });

    await client.availability(1, "2026-11-14").catch(() => {});
    await client.availability(1, "2026-11-14").catch(() => {});

    expect(errors).toHaveBeenCalledTimes(1);
    expect(errors).toHaveBeenCalledWith(expect.stringMatching(/main site/), expect.any(Error));
  });

  it("keeps backing off when a request sent before a failure comes back fine afterwards", async () => {
    let answerSlow!: () => void;
    const slow = new Promise<LibCalAvailability>((resolve) => (answerSlow = () => resolve(AVAILABILITY)));
    const site = fakeSite((_, date) => (date === "2026-11-14" ? slow : new HttpError("https://libcal.example.edu/x", 429)));
    const client = guarded(site.client, { name: "main site", alert: async () => {}, now: () => 0 });

    const first = client.availability(1, "2026-11-14"); // still out when…
    await client.availability(1, "2026-11-15").catch(() => {}); // …this one is refused
    answerSlow();
    await first;

    await expect(client.availability(1, "2026-11-16")).rejects.toThrow(/back-off/);
    expect(site.requests).toBe(2);
  });

  it("asks again for a page it can't read only after the back-off, still asking the site for others", async () => {
    const unreadable = new FormatError("https://libcal.example.edu/x", new Error("No availability in LibCal's page"));
    const site = fakeSite((lid) => (lid === 1 ? unreadable : AVAILABILITY));
    const clock = fakeClock();
    const client = guarded(site.client, { name: "main site", alert: async () => {}, now: () => clock.now });

    await expect(client.availability(1, "2026-11-14")).rejects.toThrow(FormatError);
    await expect(client.availability(1, "2026-11-14")).rejects.toThrow(/back-off/);
    await expect(client.availability(2, "2026-11-14")).resolves.toEqual(AVAILABILITY);
    expect(site.requests).toBe(2);

    clock.advance(BACKOFF);
    await expect(client.availability(1, "2026-11-14")).rejects.toThrow(FormatError);
    expect(site.requests).toBe(3);
  });
});

describe("last good availability", () => {
  it("keeps the last good copies of the 200 locations and dates asked for most recently", async () => {
    let down = false;
    const client = withLastGood(
      fakeSite((lid) => (down ? new Error("down") : { ...AVAILABILITY, free: { [lid]: ["09:00"] } })).client,
    );
    for (let lid = 0; lid < 200; lid++) await client.availability(lid, "2026-11-14");
    await client.availability(0, "2026-11-14"); // asked for again, so it's kept over 1
    await client.availability(200, "2026-11-14");

    down = true;
    await expect(client.availability(1, "2026-11-14")).rejects.toThrow("down");
    await expect(client.availability(0, "2026-11-14")).resolves.toEqual({
      free: { 0: ["09:00"] },
      fetchedAt: AVAILABILITY.fetchedAt,
      stale: true,
    });
    await expect(client.availability(200, "2026-11-14")).resolves.toMatchObject({ stale: true });
  });
});

describe("alerts", () => {
  const URL_503 = "https://libcal.example.edu/r/accessible/availability?lid=1&date=2026-11-14";

  /** A guarded site failing with `error`, and the alerts it raised. */
  function failing(error: () => Error, name = "main site") {
    const clock = fakeClock();
    const alerts: Alert[] = [];
    const client = guarded(fakeSite(error).client, {
      name,
      alert: async (alert) => void alerts.push(alert),
      now: () => clock.now,
    });
    /** Asks for a location's availability on `dates` dates at once, then waits out the back-off. */
    const refresh = async (dates = 1) => {
      await Promise.allSettled(Array.from({ length: dates }, (_, i) => client.availability(1, `2026-11-${14 + i}`)));
      clock.advance(BACKOFF);
    };
    return { alerts, refresh };
  }

  it("reports a location unreachable after 3 failed refreshes in a row, counting requests that fail together as one", async () => {
    const { alerts, refresh } = failing(() => new HttpError(URL_503, 503));

    await refresh(6); // page views asking for six dates at once
    await refresh();
    expect(alerts).toEqual([]);
    await refresh();

    expect(alerts).toHaveLength(1);
    const [{ title, body }] = alerts;
    expect(title).toBe("Alert: LibCal main site unreachable");
    expect(body).toContain("failed 3 refreshes in a row for location 1");
    expect(body).toContain("2026-11-14T14:10:00.000Z"); // when: the third failure
    expect(body).toContain("since 2026-11-14T14:00:00.000Z");
    expect(body).toContain("https://libcal.example.edu"); // the site
    expect(body).toContain(`${URL_503} answered 503`); // the error
    expect(body).toMatch(/Recommended fix.*`requestTimeout`.*`libcalBackoff`/);

    // Again on each failure while it lasts, for the alerter to keep to one open issue.
    await refresh();
    expect(alerts.map((alert) => alert.title)).toEqual(Array(2).fill("Alert: LibCal main site unreachable"));
  });

  it("starts counting again after a refresh that works", async () => {
    let calls = 0;
    const clock = fakeClock();
    const alerts: Alert[] = [];
    const site = fakeSite(() => (++calls === 3 ? AVAILABILITY : new HttpError(URL_503, 503)));
    const client = guarded(site.client, { name: "main site", alert: async (alert) => void alerts.push(alert), now: () => clock.now });

    for (let i = 0; i < 5; i++) {
      await client.availability(1, "2026-11-14").catch(() => {}); // failed, failed, worked, failed, failed
      clock.advance(BACKOFF);
    }
    expect(alerts).toEqual([]);
    await client.availability(1, "2026-11-14").catch(() => {}); // the third failure since it worked
    expect(alerts.map((alert) => alert.title)).toEqual(["Alert: LibCal main site unreachable"]);
  });

  it("reports a location that keeps failing even while the site's other locations work", async () => {
    const clock = fakeClock();
    const alerts: Alert[] = [];
    const site = fakeSite((lid) => (lid === 1 ? new HttpError(URL_503, 503) : AVAILABILITY));
    const client = guarded(site.client, { name: "main site", alert: async (alert) => void alerts.push(alert), now: () => clock.now });

    for (let i = 0; i < 3; i++) {
      // Each refresh asks for both; the working one is never held back, nor does it reset the other's count.
      await expect(client.availability(2, "2026-11-14")).resolves.toEqual(AVAILABILITY);
      await client.availability(1, "2026-11-14").catch(() => {});
      clock.advance(BACKOFF);
    }

    expect(alerts.map((alert) => alert.title)).toEqual(["Alert: LibCal main site unreachable"]);
    expect(alerts[0].body).toContain("failed 3 refreshes in a row for location 1");
  });

  it.each([403, 429])("reports a site answering %i as refusing, recommending asking for API access", async (status) => {
    const { alerts, refresh } = failing(() => new HttpError(URL_503, status), "test site");

    for (let i = 0; i < 3; i++) await refresh();

    expect(alerts.map((alert) => alert.title)).toEqual(["Alert: LibCal test site refusing requests"]);
    expect(alerts[0].body).toMatch(/`availabilityCacheLife`.*`libcalBackoff`.*ask Harvard Library for API access/);
  });

  it("reports a page it can't read at once: LibCal's format has changed", async () => {
    const { alerts, refresh } = failing(
      () => new FormatError(URL_503, new Error("No availability in LibCal's page")),
      "test site",
    );

    await refresh();

    expect(alerts).toHaveLength(1);
    expect(alerts[0].title).toBe("Alert: LibCal test site page format changed");
    expect(alerts[0].body).toContain(`${URL_503} couldn't be read: No availability in LibCal's page`);
    expect(alerts[0].body).toMatch(/re-record the fixtures.*`lib\/availability\/libcal\.ts`/);
  });
});
