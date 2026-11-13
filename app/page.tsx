import { connection } from "next/server";
import { Suspense } from "react";
import { LibraryBrowser } from "@/components/library-browser";
import { availability, newYorkNow } from "@/lib/availability";

export default function Home() {
  return (
    <Suspense fallback={<p className="text-muted">Loading libraries…</p>}>
      <Libraries />
    </Suspense>
  );
}

async function Libraries() {
  await connection(); // availability is for this moment, so render per request
  const { libraries } = await availability.listLibraries({ ...newYorkNow(new Date()), size: 1 });
  return <LibraryBrowser libraries={libraries} />;
}
