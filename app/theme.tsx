"use client";
// Two themes from the design system: "dark" (matte, hextech circuit background, default)
// and "bright" (the original glossy hextech look). The theme lives on <html data-theme>,
// set before first paint by THEME_SCRIPT, and is remembered per device.
import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { reduceMotion, type CoreMood } from "./hextech";

export type Theme = "dark" | "bright";
import { THEME_KEY as KEY } from "./theme-script";


const listeners = new Set<() => void>();
const read = (): Theme => (typeof document !== "undefined" && document.documentElement.dataset.theme === "bright" ? "bright" : "dark");

export function setTheme(t: Theme) {
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem(KEY, t); } catch { /* private mode */ }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", t === "dark" ? "#171b1f" : "#061018");
  listeners.forEach((l) => l());
}

export function useTheme(): [Theme, (t: Theme) => void] {
  const theme = useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
    read,
    () => "dark" as Theme,
  );
  return [theme, useCallback((t: Theme) => setTheme(t), [])];
}

/**
 * Dark theme background: a large, asymmetric hextech circuit (crystal cores, bus traces,
 * via pads, cogs) at rest in neutral grey; parts of it light up in the group's mood colour
 * with a soft glow. The SVG lives in /public (one layout for phones, one for wide screens).
 */
export function CircuitBackground({ mood }: { mood: CoreMood }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current!;
    const mq = window.matchMedia("(min-width: 1024px)");
    let alive = true;
    const load = () => {
      fetch(mq.matches ? "/circuit-web.svg" : "/circuit-mobile.svg")
        .then((r) => r.text())
        .then((svg) => {
          if (!alive) return;
          el.innerHTML = svg;
          const s = el.querySelector("svg");
          if (s && reduceMotion()) { s.pauseAnimations(); s.setCurrentTime(6); }
        })
        .catch(() => {});
    };
    load();
    mq.addEventListener("change", load);
    return () => { alive = false; mq.removeEventListener("change", load); };
  }, []);
  return <div ref={ref} className={`circuit-bg mood-${mood}`} aria-hidden="true" />;
}
