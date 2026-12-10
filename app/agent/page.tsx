import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { AgentForm } from "@/components/agent-form";
import { availability, newYorkNow } from "@/lib/availability";
import { nextSlot } from "@/lib/time";

export const metadata: Metadata = { title: "Book with an agent" };

export default function AgentPage() {
  return (
    <div className="max-w-xl">
      <h1 className="text-3xl font-semibold">Book with an agent</h1>
      <p className="mt-2 text-muted">
        Choose a library and a time and add your details: an AI agent picks a free room and books it for you.
      </p>
      <div className="mt-6">
        <Suspense fallback={<p className="text-muted">Loading libraries…</p>}>
          <Form />
        </Suspense>
      </div>
    </div>
  );
}

async function Form() {
  await connection(); // the dates start today
  const now = newYorkNow(new Date());
  const dates = await availability.bookableDates(now.date);
  const list = await availability.listLibraries({ date: now.date, from: nextSlot(now.from), size: 1 }).catch((error) => {
    console.error(error);
    return null;
  });
  // Only libraries booked on LibCal, where the agent books: none of their rooms is had another way. One whose rooms
  // couldn't be loaded is kept, as only LibCal's can fail to load.
  const libraries = list?.libraries
    .filter((library) => !library.roomsLoaded || library.walkIn + library.bookElsewhere === 0)
    .map(({ slug, name }) => ({ slug, name }));
  if (!libraries?.length) return <p className="text-muted">Library information is unavailable right now.</p>;
  return <AgentForm libraries={libraries} date={dates.first} dates={dates} />;
}
