export type Theme = "light" | "dark";

const STORAGE_KEY = "theme";

// A valid stored choice wins, otherwise follow the device. Must stay self-contained: themeScript inlines its source.
function resolveTheme(stored: string | null, prefersDark: boolean): Theme {
  if (stored === "light" || stored === "dark") return stored;
  return prefersDark ? "dark" : "light";
}

/** Runs in <head> before first paint, so the page never shows the wrong theme. Blocked storage counts as no choice. */
export const themeScript = `(function(){var s=null;try{s=localStorage.getItem(${JSON.stringify(STORAGE_KEY)})}catch(e){}document.documentElement.dataset.theme=(${resolveTheme})(s,matchMedia("(prefers-color-scheme: dark)").matches)})()`;

// Storage can be blocked by privacy settings or full; the toggle must still work.
export function storeTheme(theme: Theme): void {
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {}
}
