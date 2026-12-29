import { useState } from "react";

type ColorTheme = "light" | "dark";
const KEY = "astralis-theme"; // also read by public/theme.js before the page draws

/** The student's or teacher's own light or dark choice, remembered on this device. */
export function useColorTheme() {
  const [theme, setTheme] = useState<ColorTheme>(() => (document.documentElement.dataset.theme === "light" ? "light" : "dark"));
  const toggle = () => {
    const next = theme === "light" ? "dark" : "light";
    document.documentElement.dataset.theme = next;
    setTheme(next);
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // Private windows may not allow saving; the choice then lasts until the tab closes
    }
  };
  return { theme, toggle };
}
