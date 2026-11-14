"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { siteConfig } from "@/lib/site-config";

/** Coming back to the page refreshes it if its last refresh is older than this, in milliseconds. */
const REFRESH_ON_RETURN_AFTER = 10 * 1000;

/**
 * Re-renders the page from the server every siteConfig.refreshInterval while it is visible, and on coming back to it
 * (tab shown or window focused); never while hidden. router.refresh() keeps the URL and client state (fields, an open
 * panel, the map's view) and goes through the server's cache, which decides how often LibCal is asked.
 */
export function AutoRefresh() {
  const router = useRouter();

  useEffect(() => {
    let last = performance.now(); // not Date.now(), so a change to the device's clock can't stall it
    let timer = setTimeout(tick, siteConfig.refreshInterval * 1000);

    function refresh() {
      last = performance.now();
      router.refresh();
      clearTimeout(timer);
      timer = setTimeout(tick, siteConfig.refreshInterval * 1000);
    }
    // While hidden it lapses, and coming back refreshes instead.
    function tick() {
      if (document.visibilityState === "visible") refresh();
    }
    function onReturn() {
      if (document.visibilityState === "visible" && performance.now() - last > REFRESH_ON_RETURN_AFTER) refresh();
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
