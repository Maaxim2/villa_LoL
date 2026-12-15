"use client";
// The city skyline and the animated circuit share the same controls and saved theme keys.
import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { reduceMotion, type CoreMood } from "./hextech";
import { parseCircuit, runCircuit } from "./circuit";

export type Theme = "dark" | "bright" | "zaun";
import { THEME_KEY as KEY } from "./theme-script";


const listeners = new Set<() => void>();
const read = (): Theme => {
  const t = typeof document !== "undefined" && document.documentElement.dataset.theme;
  return t === "zaun" || t === "bright" ? t : "dark";
};

export function setTheme(t: Theme) {
  document.documentElement.dataset.theme = t;
  // A shared preview link never overwrites the saved style. An explicit
  // selection takes precedence over that preview, including on reload.
  const url = new URL(location.href);
  if (url.searchParams.has("style")) {
    url.searchParams.delete("style");
    history.replaceState(history.state,"",url);
  }
  try { localStorage.setItem(KEY, t); } catch { /* private mode */ }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", t === "zaun" ? "#091812" : t === "dark" ? "#080f19" : "#111920");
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
 * Circuit theme background: a large, asymmetric hextech circuit (crystal cores, bus traces,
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
