import { describe, expect, it } from "vitest";
import { withRoom } from "./room-url";

describe("room panel URL", () => {
  it("opens a room by adding it to the query, keeping the other params", () => {
    expect(withRoom("/library/lamont", "?date=2026-11-13&size=2", "lamont-1")).toBe(
      "/library/lamont?date=2026-11-13&size=2&room=lamont-1",
    );
    expect(withRoom("/library/lamont", "", "lamont-1")).toBe("/library/lamont?room=lamont-1");
  });

  it("switches to another room in place", () => {
    expect(withRoom("/library/lamont", "?room=lamont-1&size=2", "lamont-3")).toBe("/library/lamont?room=lamont-3&size=2");
  });

  it("closes the room, keeping the other params and dropping an empty query", () => {
    expect(withRoom("/library/lamont", "?size=2&room=lamont-1", null)).toBe("/library/lamont?size=2");
    expect(withRoom("/library/lamont", "?room=lamont-1", null)).toBe("/library/lamont");
  });
});
