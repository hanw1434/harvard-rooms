export type Theme = "light" | "dark";

const STORAGE_KEY = "theme";

// Sets data-theme on <html> from the stored choice, else the device setting, and re-applies when the
// device setting changes. Must stay self-contained (no outside references): themeScript inlines its source.
function initTheme(storageKey: string) {
  const device = matchMedia("(prefers-color-scheme: dark)");
  const apply = () => {
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(storageKey);
    } catch {} // blocked storage counts as no choice
    document.documentElement.dataset.theme =
      stored === "light" || stored === "dark" ? stored : device.matches ? "dark" : "light";
  };
  apply();
  device.addEventListener("change", apply);
}

/** Runs in <head> before first paint, so the page never shows the wrong theme. */
export const themeScript = `(${initTheme})(${JSON.stringify(STORAGE_KEY)})`;

// Storage can be blocked by privacy settings or full; the toggle must still work.
export function storeTheme(theme: Theme): void {
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {}
}
