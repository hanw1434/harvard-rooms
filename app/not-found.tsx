import Link from "next/link";

/**
 * A page that isn't there, such as a library the site doesn't know, in the site's layout and theme with a way back.
 * shortcut: a library page has begun streaming before it knows the library, so its 404 is sent as 200 with Next's
 * noindex tag; a request-time 404 needs a Proxy that looks the library up first.
 */
export default function NotFound() {
  return (
    <>
      <h1 className="text-3xl font-semibold">Page not found</h1>
      <p className="mt-2 text-muted">No library or page is at this address.</p>
      <Link
        href="/"
        className="mt-4 inline-block font-semibold text-accent underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        See all libraries
      </Link>
    </>
  );
}
