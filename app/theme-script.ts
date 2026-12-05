export const THEME_KEY = "vl-theme";
/** Inline script for <head>: applies the saved theme before React hydrates (no flash). */
export const THEME_SCRIPT = `try{var t=localStorage.getItem("${THEME_KEY}");document.documentElement.dataset.theme=t==="bright"?"bright":"dark"}catch(e){document.documentElement.dataset.theme="dark"}`;
