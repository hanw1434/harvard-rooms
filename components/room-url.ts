/** The page's URL with the room panel open on `room`, or closed when null, keeping the other query params. */
export function withRoom(pathname: string, search: string | URLSearchParams, room: string | null): string {
  const params = new URLSearchParams(search);
  if (room) params.set("room", room);
  else params.delete("room");
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}
