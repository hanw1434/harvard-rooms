import { describe, expect, it } from "vitest";
import { noticeText, updatedLabel } from "./updated";

const SECOND = 1000;
const MINUTE = 60 * SECOND;

describe("updated label", () => {
  it("says just now for data under a minute old", () => {
    expect(updatedLabel(0)).toBe("Updated just now");
    expect(updatedLabel(59 * SECOND)).toBe("Updated just now");
  });

  it("counts whole minutes after that", () => {
    expect(updatedLabel(MINUTE)).toBe("Updated 1 min ago");
    expect(updatedLabel(MINUTE + 59 * SECOND)).toBe("Updated 1 min ago");
    expect(updatedLabel(5 * MINUTE + 10 * SECOND)).toBe("Updated 5 min ago");
  });

  it("says just now when the data looks a little newer than the clock", () => {
    expect(updatedLabel(-2 * SECOND)).toBe("Updated just now");
  });
});

describe("notice", () => {
  const fresh = { age: 30 * SECOND, stale: false, unloaded: [], missingLibraries: false };

  it("is none when every library's data was refreshed and every library is listed", () => {
    expect(noticeText(fresh)).toBeNull();
  });

  it("says when the data couldn't be refreshed, and how old the data shown is", () => {
    expect(noticeText({ ...fresh, stale: true, age: 7 * MINUTE + 10 * SECOND })).toBe(
      "Couldn't refresh — showing data from 7 min ago",
    );
    expect(noticeText({ ...fresh, stale: true, age: 50 * SECOND })).toBe(
      "Couldn't refresh — showing data from 1 min ago",
    );
  });

  it("names the libraries whose rooms couldn't be loaded at all", () => {
    expect(noticeText({ ...fresh, unloaded: ["Tozzer Library"] })).toBe("Couldn't load rooms at Tozzer Library");
    expect(noticeText({ ...fresh, unloaded: ["Loeb Music Library", "Tozzer Library"] })).toBe(
      "Couldn't load rooms at Loeb Music Library and Tozzer Library",
    );
  });

  it("says when some libraries couldn't be loaded, as their LibCal site's list of them couldn't be read", () => {
    expect(noticeText({ ...fresh, missingLibraries: true })).toBe("Some libraries couldn't be loaded");
  });

  it("says it all in one line", () => {
    expect(noticeText({ age: 6 * MINUTE, stale: true, unloaded: ["Tozzer Library"], missingLibraries: true })).toBe(
      "Couldn't refresh — showing data from 6 min ago · Couldn't load rooms at Tozzer Library · " +
        "Some libraries couldn't be loaded",
    );
  });
});
