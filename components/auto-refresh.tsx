"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { siteConfig } from "@/lib/site-config";

/** Coming back to the page refreshes it if its last refresh is older than this, in milliseconds. */
const REFRESH_ON_RETURN_AFTER = 10 * 1000;

/**
 * Re-renders the page from the server every siteConfig.refreshInterval while it is visible, and on coming back to it
 * (tab shown or window focused); never while hidden or offline. router.refresh() keeps the URL and client state
 * (fields, an open panel, the map's view) and goes through the server's cache, which decides how often LibCal is asked.
 */
export function AutoRefresh() {
  const router = useRouter();

  useEffect(() => {
    const every = siteConfig.refreshInterval * 1000;
    let last = performance.now(); // not Date.now(), so a change to the device's clock can't stall it
    let timer = setTimeout(tick, every);

    // Offline, Next answers a failed refresh by reloading the page, which would show the browser's offline page.
    const canRefresh = () => document.visibilityState === "visible" && navigator.onLine;
    function refresh() {
      last = performance.now();
      router.refresh();
    }
    function tick() {
      if (canRefresh()) refresh();
      timer = setTimeout(tick, every);
    }
    function onReturn() {
      if (!canRefresh() || performance.now() - last <= REFRESH_ON_RETURN_AFTER) return;
      refresh();
      clearTimeout(timer); // the next one a whole interval from now
      timer = setTimeout(tick, every);
    }

    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("focus", onReturn);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("focus", onReturn);
    };
  }, [router]);

  return null;
}
