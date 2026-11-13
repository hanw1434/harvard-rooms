/** The page's URL with the room panel open on `roomId`, or closed when null, keeping the other query params. */
export function withRoom(pathname: string, search: string | URLSearchParams, roomId: string | null): string {
  const params = new URLSearchParams(search);
  if (roomId) params.set("room", roomId);
  else params.delete("room");
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}
