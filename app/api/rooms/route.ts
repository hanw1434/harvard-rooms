import { connection, type NextRequest } from "next/server";
import { availability, newYorkNow } from "@/lib/availability";
import { addDays, nextSlot, slotRuns } from "@/lib/time";

/**
 * Every library's rooms on a date (`?date=`, default today) as JSON, for the chatbots that /agent sets up: free times
 * on LibCal, or how a room is had otherwise. Times are Boston time. `dates` links each date that can be booked, so an
 * agent that may only follow links it was given can reach them all from this one address.
 */
export async function GET(request: NextRequest) {
  await connection(); // today and its free times are for this moment
  const now = newYorkNow(new Date());
  const { first, last } = await availability.bookableDates(now.date);
  const link = (path: string) => new URL(path, request.nextUrl.origin).href;
  const dates = [];
  for (let date = first; date <= last; date = addDays(date, 1)) dates.push({ date, url: link(`/api/rooms?date=${date}`) });

  const date = request.nextUrl.searchParams.get("date") ?? now.date;
  if (!dates.some((d) => d.date === date)) {
    return Response.json({ error: `Choose a date from ${first} to ${last}.`, dates }, { status: 400 });
  }
  // Today, only the rest of the day: a slot that has begun can't be booked.
  const from = date === now.date ? nextSlot(now.from) : "00:00";
  const query = { date, from, size: 1 };
  try {
    const list = await availability.listLibraries(query);
    const found = await Promise.all(list.libraries.map((library) => availability.listRooms(library.slug, query)));
    return Response.json({
      today: now.date,
      now: now.from,
      date,
      dates,
      updated: list.fetchedAt,
      stale: list.stale,
      libraries: found.flatMap((result) => result ?? []).map(({ library, rooms }) => ({
        name: library.name,
        page: link(`/library/${library.slug}?date=${date}`),
        roomsLoaded: library.roomsLoaded,
        rooms: rooms.map((room) => ({
          name: room.name,
          floor: room.floor,
          seats: room.capacity,
          type: room.type,
          noise: room.noise,
          amenities: room.amenities,
          onlyFor: room.eligibility ?? undefined,
          ...(room.access
            ? { access: room.access, book: room.bookingUrl, about: room.description }
            : {
                free: slotRuns(room.slots.filter((slot) => slot.start >= from))
                  .filter((run) => run.free)
                  .map((run) => `${run.start}-${run.end}`),
                book: room.bookingUrl,
              }),
        })),
      })),
    });
  } catch (error) {
    // Only when LibCal's locations or the library feed can't be had at all.
    console.error(error);
    return Response.json({ error: "Library information is unavailable right now. Try again in a few minutes." }, { status: 503 });
  }
}
