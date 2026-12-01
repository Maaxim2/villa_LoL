"use client";

/**
 * Hextech effects toolkit: an additive-light particle engine, metallic gold titles,
 * hextech frames and a small synthesized sound bank. Used by the scenes in fx-scenes.tsx.
 */
import { useEffect, useRef } from "react";
import { reduceMotion } from "./hextech";
import "./fx.css";

export const DD = "https://ddragon.leagueoflegends.com/cdn";
export const splashArt = (c: string) => `${DD}/img/champion/splash/${c}_0.jpg`;
export const loadingArt = (c: string) => `${DD}/img/champion/loading/${c}_0.jpg`;
export const champIcon = (v: string, c: string) => `${DD}/${v}/img/champion/${c}.png`;
export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, reduceMotion() ? 0 : ms));

/* ------------------------------------------------------------------ */
/* Light engine: additive sprites on a canvas                           */
/* ------------------------------------------------------------------ */

type Spark = { k: "spark"; x: number; y: number; vx: number; vy: number; g: number; drag: number; life: number; max: number; size: number; color: string; stretch: boolean };
type Ring = { k: "ring"; x: number; y: number; r: number; max: number; life: number; dur: number; color: string; width: number };
type Rays = { k: "rays"; x: number; y: number; life: number; dur: number; color: string; n: number; len: number; rot: number };
type Shard = { k: "shard"; x: number; y: number; vx: number; vy: number; r: number; vr: number; tilt: number; vt: number; size: number; hue: "gold" | "cyan" | "violet"; life: number; max: number };
type Emitter = { k: "emit"; until: number; every: number; acc: number; fn: (fx: Fx) => void };
type Part = Spark | Ring | Rays | Shard | Emitter;

export class Fx {
  private ctx: CanvasRenderingContext2D;
  private parts: Part[] = [];
  private raf = 0;
  private last = 0;
  private sprites = new Map<string, HTMLCanvasElement>();
  w = 0;
  h = 0;
  constructor(private cv: HTMLCanvasElement) {
    this.ctx = cv.getContext("2d")!;
    this.resize();
  }
  resize() {
    const r = this.cv.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1);
    this.w = r.width;
    this.h = r.height;
    this.cv.width = Math.max(1, r.width * d);
    this.cv.height = Math.max(1, r.height * d);
    this.ctx.setTransform(d, 0, 0, d, 0, 0);
  }
  /** Soft round glow, white-hot core fading to the colour. */
  private sprite(color: string) {
    let s = this.sprites.get(color);
    if (s) return s;
    s = document.createElement("canvas");
    s.width = s.height = 64;
    const x = s.getContext("2d")!, g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.18, color);
    g.addColorStop(0.45, color.replace(/[\d.]+\)$/, "0.25)"));
    g.addColorStop(1, "rgba(0,0,0,0)");
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 64);
    this.sprites.set(color, s);
    return s;
  }
  private kick() {
    if (this.raf || reduceMotion()) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }
  burst(o: { x: number; y: number; n?: number; speed?: number; color?: string; life?: number; gravity?: number; size?: number; drag?: number; angle?: number; spread?: number; stretch?: boolean }) {
    const { x, y, n = 40, speed = 8, color = "rgba(255,214,120,1)", life = 1.1, gravity = 0.12, size = 10, drag = 0.965, angle = 0, spread = Math.PI * 2, stretch = true } = o;
    for (let i = 0; i < n; i++) {
      const a = angle + (Math.random() - 0.5) * spread, v = speed * (0.35 + Math.random() * 0.65);
      const l = life * (0.5 + Math.random() * 0.6);
      this.parts.push({ k: "spark", x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: gravity, drag, life: l, max: l, size: size * (0.5 + Math.random() * 0.8), color, stretch });
    }
    this.kick();
  }
  ring(o: { x: number; y: number; max?: number; dur?: number; color?: string; width?: number }) {
    const { x, y, max = 400, dur = 0.8, color = "rgba(150,245,255,1)", width = 6 } = o;
    this.parts.push({ k: "ring", x, y, r: 0, max, life: 0, dur, color, width });
    this.kick();
  }
  rays(o: { x: number; y: number; dur?: number; color?: string; n?: number; len?: number }) {
    const { x, y, dur = 2.5, color = "rgba(255,220,140,1)", n = 14, len = 700 } = o;
    this.parts.push({ k: "rays", x, y, life: 0, dur, color, n, len, rot: Math.random() * Math.PI });
    this.kick();
  }
  shards(o: { x: number; y: number; n?: number; speed?: number }) {
    const { x, y, n = 160, speed = 16 } = o;
    const hues: Shard["hue"][] = ["gold", "gold", "gold", "cyan", "violet"];
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.3, v = speed * (0.4 + Math.random() * 0.7);
      const l = 3 + Math.random() * 2.5;
      this.parts.push({ k: "shard", x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.3, tilt: Math.random() * 6, vt: 0.05 + Math.random() * 0.15, size: 5 + Math.random() * 7, hue: hues[(Math.random() * hues.length) | 0], life: l, max: l });
    }
    this.kick();
  }
  /** Call fn every `every` seconds for `dur` seconds (embers, sparkles…). */
  emit(dur: number, every: number, fn: (fx: Fx) => void) {
    this.parts.push({ k: "emit", until: dur, every, acc: 0, fn });
    this.kick();
  }
  clear() {
    this.parts = [];
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.ctx.clearRect(0, 0, this.w, this.h);
  }
  private frame = (t: number) => {
    const dt = Math.max(0, Math.min(0.05, (t - this.last) / 1000)), f = dt * 60;
    this.last = t;
    const x = this.ctx;
    x.clearRect(0, 0, this.w, this.h);
    x.globalCompositeOperation = "lighter";
    const next: Part[] = [];
    for (const p of this.parts) {
      if (p.k === "emit") {
        p.until -= dt;
        p.acc += dt;
        while (p.acc >= p.every) { p.acc -= p.every; p.fn(this); }
        if (p.until > 0) next.push(p);
      } else if (p.k === "spark") {
        p.vx *= Math.pow(p.drag, f);
        p.vy = p.vy * Math.pow(p.drag, f) + p.g * f;
        p.x += p.vx * f;
        p.y += p.vy * f;
        p.life -= dt;
        if (p.life <= 0) continue;
        const a = Math.min(1, (p.life / p.max) * 1.6), s = p.size * (0.6 + 0.4 * (p.life / p.max));
        const img = this.sprite(p.color);
        x.globalAlpha = a;
        const sp = Math.hypot(p.vx, p.vy);
        if (p.stretch && sp > 2) {
          x.save();
          x.translate(p.x, p.y);
          x.rotate(Math.atan2(p.vy, p.vx));
          const L = s + sp * 2.2;
          x.drawImage(img, -L, -s / 2, L * 2, s);
          x.restore();
        } else x.drawImage(img, p.x - s, p.y - s, s * 2, s * 2);
        next.push(p);
      } else if (p.k === "ring") {
        p.life += dt;
        const k = p.life / p.dur;
        if (k >= 1) continue;
        const e = 1 - Math.pow(1 - k, 3);
        x.globalAlpha = (1 - k) * 0.9;
        x.strokeStyle = p.color;
        x.lineWidth = p.width * (1 - k) + 0.5;
        x.shadowColor = p.color;
        x.shadowBlur = 24;
        x.beginPath();
        x.arc(p.x, p.y, e * p.max, 0, Math.PI * 2);
        x.stroke();
        x.shadowBlur = 0;
        next.push(p);
      } else if (p.k === "rays") {
        p.life += dt;
        const k = p.life / p.dur;
        if (k >= 1) continue;
        const a = Math.sin(Math.min(1, k * 4) * Math.PI / 2) * (1 - Math.max(0, (k - 0.6) / 0.4));
        p.rot += 0.12 * dt;
        x.save();
        x.translate(p.x, p.y);
        x.rotate(p.rot);
        for (let i = 0; i < p.n; i++) {
          x.rotate((Math.PI * 2) / p.n);
          const w = 0.06 + (i % 3) * 0.03, L = p.len * (0.7 + ((i * 37) % 10) / 25);
          const g = x.createLinearGradient(0, 0, L, 0);
          g.addColorStop(0, p.color.replace(/[\d.]+\)$/, `${0.55 * a})`));
          g.addColorStop(1, "rgba(0,0,0,0)");
          x.fillStyle = g;
          x.beginPath();
          x.moveTo(0, 0);
          x.lineTo(L, -L * w);
          x.lineTo(L, L * w);
          x.closePath();
          x.globalAlpha = 1;
          x.fill();
        }
        x.restore();
        next.push(p);
      } else if (p.k === "shard") {
        p.vx *= Math.pow(0.985, f);
        p.vy = p.vy * Math.pow(0.985, f) + 0.32 * f;
        if (p.vy > 3.2) p.vy = 3.2 + (p.vy - 3.2) * 0.9;
        p.vx += Math.sin(p.tilt * 0.7) * 0.04 * f;
        p.x += p.vx * f;
        p.y += p.vy * f;
        p.r += p.vr * f;
        p.tilt += p.vt * f;
        p.life -= dt;
        if (p.life <= 0 || p.y > this.h + 40) continue;
        // Metallic shading: brightness follows the tilt, so the shard flickers like real foil.
        const lum = 0.5 + 0.5 * Math.cos(p.tilt), sx = Math.max(0.15, Math.abs(Math.cos(p.tilt)));
        const col = p.hue === "gold" ? [255, 190 + lum * 50, 90 + lum * 110] : p.hue === "cyan" ? [80 + lum * 150, 230, 255] : [170 + lum * 60, 110 + lum * 90, 255];
        x.globalCompositeOperation = "source-over";
        x.globalAlpha = Math.min(1, p.life / 0.6);
        x.save();
        x.translate(p.x, p.y);
        x.rotate(p.r);
        x.scale(sx, 1);
        x.fillStyle = `rgb(${col[0] * (0.45 + lum * 0.55)},${col[1] * (0.45 + lum * 0.55)},${col[2] * (0.45 + lum * 0.55)})`;
        x.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3;
          x.lineTo(Math.cos(a) * p.size * 0.6, Math.sin(a) * p.size);
        }
        x.fill();
        if (lum > 0.85) {
          x.globalCompositeOperation = "lighter";
          x.drawImage(this.sprite("rgba(255,240,200,1)"), -p.size * 1.5, -p.size * 1.5, p.size * 3, p.size * 3);
        }
        x.restore();
        x.globalCompositeOperation = "lighter";
        next.push(p);
      }
    }
    x.globalAlpha = 1;
    x.globalCompositeOperation = "source-over";
    this.parts = next;
    this.raf = next.length ? requestAnimationFrame(this.frame) : 0;
  };
}

/** A full-size canvas wired to an Fx engine. */
export function useFx() {
  const ref = useRef<HTMLCanvasElement>(null);
  const fx = useRef<Fx | null>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    fx.current = new Fx(cv);
    const ro = new ResizeObserver(() => fx.current?.resize());
    ro.observe(cv);
    return () => { ro.disconnect(); fx.current?.clear(); fx.current = null; };
  }, []);
  return { ref, fx };
}

/** Embers drifting up from the bottom of an area. */
export function embers(fx: Fx, color = "rgba(255,170,80,1)") {
  fx.emit(60, 0.05, (f) =>
    f.burst({ x: Math.random() * f.w, y: f.h + 10, n: 1, speed: 1.4, angle: -Math.PI / 2, spread: 0.8, gravity: -0.012, drag: 0.995, life: 3.2, size: 3 + Math.random() * 4, color, stretch: false }),
  );
}

/* ------------------------------------------------------------------ */
/* Metallic title and hextech frame                                    */
/* ------------------------------------------------------------------ */

/** Forged-gold letters. `slam` drops them one by one; a specular glint sweeps across after. */
export function GoldText({ text, tone = "gold", slam = false, delay = 0, step = 0.07, className = "" }: {
  text: string; tone?: "gold" | "blood" | "steel"; slam?: boolean; delay?: number; step?: number; className?: string;
}) {
  const sweepDelay = delay + (slam ? text.length * step + 0.35 : 0.3);
  return (
    <span className={`gold-text ${tone} ${slam ? "slam" : ""} ${className}`} aria-label={text} style={{ ["--sweep-delay" as string]: `${sweepDelay}s` }}>
      {[...text].map((ch, i) => (
        <span key={i} className="gt-l" aria-hidden="true" style={slam ? { animationDelay: `${delay + i * step}s` } : undefined} data-ch={ch}>
          {ch === " " ? " " : ch}
        </span>
      ))}
      <span className="gt-glint" aria-hidden="true">{text}</span>
    </span>
  );
}

/** Notched gold frame with cyan inner filament, drawn on when it mounts. */
export function HexFrame({ draw = true, delay = 0, className = "" }: { draw?: boolean; delay?: number; className?: string }) {
  return (
    <svg className={`hex-frame ${draw ? "draw" : ""} ${className}`} viewBox="0 0 400 240" preserveAspectRatio="none" aria-hidden="true" style={{ ["--d" as string]: `${delay}s` }}>
      <defs>
        <linearGradient id="hfGold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff1c4" />
          <stop offset=".35" stopColor="#d7b46a" />
          <stop offset=".6" stopColor="#8a6424" />
          <stop offset="1" stopColor="#f3d98b" />
        </linearGradient>
      </defs>
      <path className="hf-outer" pathLength={1} vectorEffect="non-scaling-stroke" d="M18 2 H382 L398 18 V222 L382 238 H18 L2 222 V18 Z" />
      <path className="hf-inner" pathLength={1} vectorEffect="non-scaling-stroke" d="M24 8 H376 L392 24 V216 L376 232 H24 L8 216 V24 Z" />
      <path className="hf-corner" vectorEffect="non-scaling-stroke" d="M2 40 V18 L18 2 H40 M360 2 H382 L398 18 V40 M398 200 V222 L382 238 H360 M40 238 H18 L2 222 V200" />
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Sounds: synthesized, with a short hall reverb                         */
/* ------------------------------------------------------------------ */

let ac: AudioContext | undefined, verb: ConvolverNode | undefined, out: GainNode | undefined;
let enabled = false;
export const sound = {
  get on() { return enabled; },
  set(on: boolean) {
    enabled = on;
    if (on) audio();
  },
};
function audio() {
  if (typeof window === "undefined") return;
  if (!ac) {
    try {
      ac = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
      out = ac.createGain();
      out.gain.value = 0.9;
      out.connect(ac.destination);
      // Impulse response: 1.8 s of decaying stereo noise
      const len = ac.sampleRate * 1.8, ir = ac.createBuffer(2, len, ac.sampleRate);
      for (let c = 0; c < 2; c++) {
        const d = ir.getChannelData(c);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
      }
      verb = ac.createConvolver();
      verb.buffer = ir;
      const wet = ac.createGain();
      wet.gain.value = 0.35;
      verb.connect(wet).connect(out);
    } catch {
      return;
    }
  }
  ac.resume();
  return ac;
}
function voice(node: AudioNode) {
  node.connect(out!);
  node.connect(verb!);
}
function tone(freq: number, at: number, dur: number, type: OscillatorType = "sine", gain = 0.15, slideTo?: number) {
  const a = enabled && audio();
  if (!a) return;
  const t = a.currentTime + at, o = a.createOscillator(), g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g);
  voice(g);
  o.start(t);
  o.stop(t + dur + 0.05);
}
function hiss(at: number, dur: number, gain = 0.1, freq = 3000, q = 0.8, sweepTo?: number) {
  const a = enabled && audio();
  if (!a) return;
  const t = a.currentTime + at, len = Math.floor(a.sampleRate * dur), buf = a.createBuffer(1, len, a.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.5);
  const src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  src.buffer = buf;
  f.type = "bandpass";
  f.Q.value = q;
  f.frequency.setValueAtTime(freq, t);
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
  g.gain.value = gain;
  src.connect(f).connect(g);
  voice(g);
  src.start(t);
}
const buzz = (p: number | number[]) => { try { navigator.vibrate?.(p); } catch {} };
/** Bell-like hextech chime: a few inharmonic partials. */
function chime(f: number, at = 0, gain = 0.08, dur = 1.6) {
  [1, 2.76, 5.4].forEach((m, i) => tone(f * m, at, dur / (1 + i * 0.6), "sine", gain / (1 + i * 1.5)));
}
export const sfx = {
  charge() { tone(110, 0, 0.9, "sawtooth", 0.035, 880); hiss(0, 0.9, 0.05, 400, 1.5, 6000); },
  impact() { tone(70, 0, 1.2, "sine", 0.45, 32); tone(140, 0, 0.4, "triangle", 0.12, 50); hiss(0, 0.7, 0.22, 900, 0.6, 200); chime(1318, 0.04, 0.07, 2.2); buzz([90, 40, 180]); },
  whoosh() { hiss(0, 0.6, 0.09, 600, 1.2, 5000); },
  pip(i: number) { chime(660 * Math.pow(1.122, i * 2), 0, 0.06, 0.6); tone(220, 0, 0.12, "square", 0.025); },
  slam() { tone(90, 0, 0.25, "sine", 0.18, 50); hiss(0, 0.12, 0.08, 2500); },
  chest() { this.charge(); setTimeout(() => { chime(1046, 0, 0.09); chime(1568, 0.08, 0.06); }, reduceMotion() ? 0 : 850); buzz([20, 40, 60]); },
  draft() { for (let i = 0; i < 14; i++) tone(900 + (i % 4) * 150, i * (0.035 + i * 0.005), 0.05, "triangle", 0.035); chime(988, 0.98, 0.09); buzz(30); },
  vote() { chime(2093, 0, 0.05, 0.5); buzz(12); },
  crown() { [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => chime(f, i * 0.11, 0.07, 1.8)); buzz([40, 60, 80]); },
  stamp() { tone(110, 0, 0.2, "square", 0.08, 55); hiss(0, 0.15, 0.2, 700); buzz(50); },
  flip() { hiss(0, 0.18, 0.06, 3500, 2); },
  tick() { tone(1500, 0, 0.04, "square", 0.025); },
  count(last: boolean) { chime(last ? 880 : 587, 0, 0.08, 0.9); tone(last ? 110 : 82, 0, 0.5, "sine", 0.18); },
  rise() { tone(220, 0, 1.2, "sawtooth", 0.02, 660); hiss(0, 1.2, 0.04, 800, 1, 6000); },
  fanfare() { [[523.25, 0], [659.25, 0.12], [783.99, 0.24], [1046.5, 0.42]].forEach(([f, t]) => { tone(f, t, 0.9, "sawtooth", 0.03); chime(f, t, 0.06, 1.6); }); },
};
