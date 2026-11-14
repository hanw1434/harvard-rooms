"use client";

import { useEffect, useState } from "react";

const MINUTE = 60 * 1000;

/** How old the page's data is (`age` in milliseconds): "Updated just now", "Updated 1 min ago", "Updated 5 min ago". */
export function updatedLabel(age: number) {
  const minutes = Math.floor(age / MINUTE);
  return minutes > 0 ? `Updated ${minutes} min ago` : "Updated just now";
}

/**
 * "Updated 5 min ago" for data fetched at `fetchedAt` (ISO), counting on every 30 s. Its age is measured from when the
 * server rendered the page (`renderedAt`, epoch ms), then by the time since, so a device's wrong clock can't skew it.
 */
export function Updated({ fetchedAt, renderedAt }: { fetchedAt: string; renderedAt: number }) {
  const [ticked, setTicked] = useState({ renderedAt, elapsed: 0 });

  useEffect(() => {
    const start = performance.now();
    const timer = setInterval(() => setTicked({ renderedAt, elapsed: performance.now() - start }), 30 * 1000);
    return () => clearInterval(timer);
  }, [renderedAt]);

  const elapsed = ticked.renderedAt === renderedAt ? ticked.elapsed : 0; // a refresh starts counting again
  return (
    <p className="mt-1 text-sm text-muted">
      <time dateTime={fetchedAt}>{updatedLabel(renderedAt - Date.parse(fetchedAt) + elapsed)}</time>
    </p>
  );
}
