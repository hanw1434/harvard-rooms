"use client";

import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "./library-map.css";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Icon } from "./icon";
import type { LibrarySummary } from "@/lib/availability";

/**
 * Libraries as crimson pins on muted OpenStreetMap tiles; a pin opens its library with the page's filters
 * (`search`). The pins are not keyboard stops because the list next to the map does the same job.
 */
export default function LibraryMap({
  libraries,
  active,
  onHighlight,
  search,
}: {
  libraries: (LibrarySummary & { number: number })[];
  onHighlight: (slug: string | null) => void;
  active: string | null;
  search: string;
}) {
  const container = useRef<HTMLDivElement>(null);
  const view = useRef<{ map: L.Map; fit: (force?: boolean) => void }>(null);
  const pins = useRef(new Map<string, L.Marker>());
  const latestSearch = useRef(search);
  const [tileError, setTileError] = useState(false);
  const router = useRouter();

  // Made once per mount, so new filters or free counts never reset the user's view.
  useEffect(() => {
    const map = L.map(container.current!, { keyboard: false, scrollWheelZoom: false, zoomSnap: 0.25, zoomAnimation: false });
    const markers = pins.current;
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      className: "map-tiles",
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    })
      .on("tileerror", () => setTileError(true))
      .on("tileload", () => setTileError(false))
      .addTo(map);
    let fitting = false;
    let userMoved = false;
    /** Fits the view to the pins until the user pans or zooms. */
    const fit = (force = false) => {
      if (force) userMoved = false;
      if (userMoved || !markers.size) return;
      fitting = true;
      const bounds = L.latLngBounds([...markers.values()].map((marker) => marker.getLatLng()));
      map.fitBounds(bounds, { padding: [42, 46], maxZoom: 16, animate: false }); // not animated, so its zoomstart fires while `fitting`
      fitting = false;
    };
    map.on("dragstart zoomstart", () => {
      if (!fitting) userMoved = true;
    });
    // The box may have no size at first (a background tab), so fit again once it has one.
    const observer = new ResizeObserver(() => {
      map.invalidateSize();
      const { x, y } = map.getSize();
      if (x && y) fit();
    });
    observer.observe(container.current!);
    view.current = { map, fit };
    return () => {
      observer.disconnect();
      map.remove();
      markers.clear();
    };
  }, []);

  // Pins follow `libraries` by slug without touching the view; only a different set of libraries is re-fitted.
  useEffect(() => {
    const { map, fit } = view.current!;
    const markers = pins.current;
    const slugs = new Set(libraries.map(({ slug }) => slug));
    let changed = false;
    for (const [slug, marker] of markers) {
      if (slugs.has(slug)) continue;
      marker.remove();
      markers.delete(slug);
      changed = true;
    }
    for (const { slug, name, lat, lng, number } of libraries) {
      const marker = markers.get(slug);
      if (marker) {
        const pin = marker.getElement()?.querySelector("span");
        if (pin) pin.textContent = String(number);
        marker.setLatLng([lat, lng]);
        continue;
      }
      const icon = L.divIcon({ className: "map-pin", html: `<span>${number}</span>`, iconSize: [30, 30] });
      const label = document.createElement("span");
      label.textContent = name;
      const added = L.marker([lat, lng], { icon, title: name, keyboard: false })
        .bindTooltip(label, { direction: "top", offset: [0, -16] })
        .on("mouseover", () => onHighlight(slug))
        .on("mouseout", () => onHighlight(null))
        .on("click", () => router.push(`/library/${slug}${latestSearch.current}`))
        .addTo(map);
      markers.set(slug, added);
      changed = true;
    }
    if (changed) fit();
  }, [libraries, router, onHighlight]);

  useEffect(() => {
    latestSearch.current = search;
  }, [search]);

  useEffect(() => {
    for (const [slug, marker] of pins.current) {
      marker.getElement()?.classList.toggle("is-active", slug === active);
      marker.setZIndexOffset(slug === active ? 1000 : 0);
    }
  }, [active, libraries]); // libraries too: new pins may have been added

  return (
    <div className="relative isolate size-full">
      <div ref={container} className="size-full" />
      <button
        type="button"
        aria-label="Fit all libraries on the map"
        title="Fit all libraries"
        className="action absolute top-3 right-3 z-[1000] shadow-sm"
        onClick={() => view.current?.fit(true)}
      >
        <Icon name="center" className="size-5" />
      </button>
      {tileError && (
        <p className="pointer-events-none absolute inset-x-0 bottom-5 z-[1000] mx-auto w-fit rounded-md bg-surface px-2 py-1 text-center text-xs text-muted">
          Map tiles unavailable. Numbers match the list.
        </p>
      )}
    </div>
  );
}
