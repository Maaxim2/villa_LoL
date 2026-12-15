export const THEME_KEY = "vl-theme";
/** Inline script for <head>: applies the saved theme before React hydrates (no flash). */
export const THEME_SCRIPT = `{
  let t = new URLSearchParams(location.search).get("style");
  if (t !== "zaun" && t !== "dark" && t !== "bright") {
    try { t = localStorage.getItem("${THEME_KEY}") } catch {}
  }
  document.documentElement.dataset.theme = t === "zaun" || t === "bright" ? t : "dark";
}`;
