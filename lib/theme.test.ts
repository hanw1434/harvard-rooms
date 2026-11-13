import { afterEach, describe, expect, it, vi } from "vitest";
import { storeTheme, themeScript, type Theme } from "./theme";

/** Runs the pre-paint script as a browser would, with a controllable device colour setting. */
function loadPage({ prefersDark }: { prefersDark: boolean }) {
  const html = { dataset: {} as Record<string, string> };
  const listeners: (() => void)[] = [];
  const device = {
    matches: prefersDark,
    addEventListener: (_type: string, listener: () => void) => listeners.push(listener),
  };
  new Function("document", "matchMedia", themeScript)({ documentElement: html }, () => device);
  return {
    theme: () => html.dataset.theme,
    setDeviceDark(dark: boolean) {
      device.matches = dark;
      listeners.forEach((listener) => listener());
    },
  };
}

function stubStorage() {
  const data = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("theme script", () => {
  it("follows the device setting when no choice is stored", () => {
    stubStorage();

    expect(loadPage({ prefersDark: false }).theme()).toBe("light");
    expect(loadPage({ prefersDark: true }).theme()).toBe("dark");
  });

  it("keeps following the device setting while the page is open", () => {
    stubStorage();
    const page = loadPage({ prefersDark: false });

    page.setDeviceDark(true);

    expect(page.theme()).toBe("dark");
  });

  it("uses the stored choice over the device setting", () => {
    stubStorage();

    storeTheme("dark");
    expect(loadPage({ prefersDark: false }).theme()).toBe("dark");

    storeTheme("light");
    const page = loadPage({ prefersDark: true });
    expect(page.theme()).toBe("light");

    page.setDeviceDark(true);
    expect(page.theme()).toBe("light");
  });

  it("ignores a stored value that is not a theme", () => {
    stubStorage();
    storeTheme("purple" as Theme); // e.g. left behind by an older version

    expect(loadPage({ prefersDark: true }).theme()).toBe("dark");
  });

  it("falls back to the device setting when storage is blocked, without throwing", () => {
    const blocked = () => {
      throw new DOMException("The operation is insecure.", "SecurityError");
    };
    vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked });

    expect(() => storeTheme("light")).not.toThrow();
    expect(loadPage({ prefersDark: true }).theme()).toBe("dark");
  });
});
