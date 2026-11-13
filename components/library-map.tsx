"use client";

import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "./library-map.css";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import type { LibrarySummary } from "@/lib/availability";

/**
 * Libraries as crimson pins on muted OpenStreetMap tiles; a pin opens its library with the page's filters
 * (`search`). The pins are not keyboard stops because the list next to the map does the same job.
 */
export default function LibraryMap({
  libraries,
  active,
  search,
}: {
  libraries: LibrarySummary[];
  active: string | null;
  search: string;
}) {
  const container = useRef<HTMLDivElement>(null);
  const pins = useRef(new Map<string, L.Marker>());
  const router = useRouter();

  useEffect(() => {
    const map = L.map(container.current!, { keyboard: false });
    const markers = pins.current;
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      className: "map-tiles",
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);
    for (const { slug, name, lat, lng } of libraries) {
      const icon = L.divIcon({ className: "map-pin", html: "<span></span>", iconSize: [16, 16] });
      const marker = L.marker([lat, lng], { icon, title: name, keyboard: false })
        .on("click", () => router.push(`/library/${slug}${search}`))
        .addTo(map);
      markers.set(slug, marker);
    }
    map.fitBounds(L.latLngBounds(libraries.map(({ lat, lng }) => [lat, lng])), { padding: [24, 24] });
    return () => {
      map.remove();
      markers.clear();
    };
  }, [libraries, router, search]);

  useEffect(() => {
    for (const [slug, marker] of pins.current) {
      marker.getElement()?.classList.toggle("is-active", slug === active);
      marker.setZIndexOffset(slug === active ? 1000 : 0);
    }
  }, [active, libraries]); // libraries too: the pins are rebuilt when they change

  return <div ref={container} className="size-full" />;
}
