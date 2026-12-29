// Runs before the page draws, so a light-theme user never sees a dark flash. Kept in a file: the site allows no inline scripts.
try {
  document.documentElement.dataset.theme = localStorage.getItem("astralis-theme") === "light" ? "light" : "dark";
} catch {
  document.documentElement.dataset.theme = "dark";
}
