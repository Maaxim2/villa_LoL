"use client";
// Two themes from the design system: "dark" (matte, hextech circuit background, default)
// and "bright" (the original glossy hextech look). The theme lives on <html data-theme>,
// set before first paint by THEME_SCRIPT, and is remembered per device.
import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { reduceMotion, type CoreMood } from "./hextech";
import { parseCircuit, runCircuit } from "./circuit";

export type Theme = "dark" | "bright";
import { THEME_KEY as KEY } from "./theme-script";


const listeners = new Set<() => void>();
const read = (): Theme => (typeof document !== "undefined" && document.documentElement.dataset.theme === "bright" ? "bright" : "dark");

export function setTheme(t: Theme) {
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem(KEY, t); } catch { /* private mode */ }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", t === "dark" ? "#131619" : "#111920");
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
 * with a soft glow. The design lives as SVG in /public (one layout for phones, one for wide
 * screens) but is drawn on a canvas by app/circuit.ts: the live SVG (animated blurs) lagged.
 */
export function CircuitBackground({ mood }: { mood: CoreMood }) {
  const ref = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const baseRef = useRef<HTMLCanvasElement>(null);
  const colorRef = useRef({ value: "#8fa3a6", until: 0, read: 0 });

  // The mood colour is the CSS variable --m (it glides over 1.2 s): read it every frame while it
  // moves, and a few times a second otherwise.
  const runRef = useRef<{ stop(): void; redraw(): void } | null>(null);
  useEffect(() => {
    colorRef.current.until = performance.now() + 1500;
    const tm = setTimeout(() => runRef.current?.redraw(), 1300); // reduced motion: one repaint once the colour settled
    return () => clearTimeout(tm);
  }, [mood]);

  useEffect(() => {
    const el = ref.current!, cv = cvRef.current!, base = baseRef.current!;
    const mq = window.matchMedia("(min-width: 1024px)");
    let alive = true;
    const col = colorRef.current;
    col.until = performance.now() + 1500;
    const color = () => {
      const now = performance.now();
      if (now < col.until || now - col.read > 300) {
        col.read = now;
        col.value = getComputedStyle(el).getPropertyValue("--m").trim() || col.value;
      }
      return col.value;
    };
    const load = () => {
      fetch(mq.matches ? "/circuit-web.svg" : "/circuit-mobile.svg")
        .then((r) => r.text())
        .then((svg) => {
          if (!alive) return;
          runRef.current?.stop();
          runRef.current = runCircuit(base, cv, parseCircuit(svg), color, reduceMotion());
        })
        .catch(() => {});
    };
    load();
    mq.addEventListener("change", load);
    return () => { alive = false; runRef.current?.stop(); runRef.current = null; mq.removeEventListener("change", load); };
  }, []);
  return <div ref={ref} className={`circuit-bg mood-${mood}`} aria-hidden="true"><canvas ref={baseRef} /><canvas ref={cvRef} /></div>;
}
