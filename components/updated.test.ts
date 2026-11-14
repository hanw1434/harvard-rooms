import { describe, expect, it } from "vitest";
import { updatedLabel } from "./updated";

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
