/** Preserve the filter and results space as live availability streams in. */
export function Loading({ what }: { what: string }) {
  return (
    <div role="status">
      <div className="flex min-h-48 items-center rounded-2xl bg-tint p-6 font-serif text-xl font-semibold">
        Loading {what}…
      </div>
      <div aria-hidden="true" className="mt-6 grid gap-4 motion-safe:animate-pulse md:grid-cols-2">
        {[0, 1, 2, 3].map((n) => (
          <div key={n} className="paper h-28" />
        ))}
      </div>
    </div>
  );
}

export function Unavailable() {
  return (
    <div className="paper mt-5 p-6 text-center">
      <p className="font-semibold">Library information is unavailable right now.</p>
      <a href="" className="action mt-4">
        Try again
      </a>
    </div>
  );
}
