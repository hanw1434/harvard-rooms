import { afterEach, describe, expect, it, vi } from "vitest";
import { storeTheme, themeScript } from "./theme";

/** Runs the pre-paint script as a browser would and returns the theme it puts on <html>. */
function themeOnLoad({ prefersDark }: { prefersDark: boolean }) {
  const html = { dataset: {} as Record<string, string> };
  new Function("document", "matchMedia", themeScript)({ documentElement: html }, () => ({ matches: prefersDark }));
  return html.dataset.theme;
}

function stubStorage() {
  const data = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
  });
  return data;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("theme on load", () => {
  it("follows the device setting when no choice is stored", () => {
    stubStorage();

    expect(themeOnLoad({ prefersDark: false })).toBe("light");
    expect(themeOnLoad({ prefersDark: true })).toBe("dark");
  });

  it("uses the stored choice over the device setting", () => {
    stubStorage();

    storeTheme("dark");
    expect(themeOnLoad({ prefersDark: false })).toBe("dark");

    storeTheme("light");
    expect(themeOnLoad({ prefersDark: true })).toBe("light");
  });

  it("ignores a stored value that is not a theme", () => {
    stubStorage().set("theme", "purple");

    expect(themeOnLoad({ prefersDark: true })).toBe("dark");
  });

  it("falls back to the device setting when storage is blocked, without throwing", () => {
    const blocked = () => {
      throw new DOMException("The operation is insecure.", "SecurityError");
    };
    vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked });

    expect(() => storeTheme("light")).not.toThrow();
    expect(themeOnLoad({ prefersDark: true })).toBe("dark");
  });
});
