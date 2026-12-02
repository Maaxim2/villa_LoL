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
/* Sounds, in the spirit of the LoL client: soft glassy clicks, FM      */
/* hextech bells, deep resonant booms, airy swooshes and magic risers,  */
/* brass-like swells for the big moments. All synthesized, through a    */
/* damped stereo hall and a gentle compressor.                          */
/* ------------------------------------------------------------------ */

let ac: AudioContext | undefined, out: GainNode | undefined, send: AudioNode | undefined;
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
      const comp = ac.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 12;
      comp.ratio.value = 4;
      comp.attack.value = 0.004;
      comp.release.value = 0.3;
      comp.connect(ac.destination);
      out = ac.createGain();
      out.gain.value = 1.4;
      out.connect(comp);
      // Hall: 2.8 s of stereo noise that darkens as it decays, after a short pre-delay.
      const sr = ac.sampleRate, len = Math.floor(sr * 2.8), ir = ac.createBuffer(2, len, sr);
      for (let c = 0; c < 2; c++) {
        const d = ir.getChannelData(c);
        let lp = 0;
        for (let i = 0; i < len; i++) {
          const k = i / len, cut = 0.85 - 0.75 * k;
          lp += (Math.random() * 2 - 1 - lp) * cut;
          d[i] = (lp / Math.sqrt(cut)) * Math.pow(1 - k, 2.4) * 0.5;
        }
      }
      const pre = ac.createDelay(0.1);
      pre.delayTime.value = 0.028;
      const verb = ac.createConvolver();
      verb.buffer = ir;
      const wet = ac.createGain();
      wet.gain.value = 0.5;
      pre.connect(verb).connect(wet).connect(out);
      send = pre;
    } catch {
      return;
    }
  }
  if (ac.state === "suspended") ac.resume().catch(() => {});
  return ac;
}
const live = () => (enabled ? audio() : undefined);

/** A voice's output: panned, with a send to the hall. */
function bus(a: AudioContext, pan = 0, wet = 0.35) {
  const g = a.createGain();
  let head: AudioNode = g;
  let p: StereoPannerNode | undefined;
  if (a.createStereoPanner) {
    p = a.createStereoPanner();
    p.pan.value = pan;
    g.connect(p);
    head = p;
  }
  head.connect(out!);
  const s = a.createGain();
  s.gain.value = wet;
  head.connect(s).connect(send!);
  return { g, p };
}
function env(g: GainNode, t: number, peak: number, attack: number, dur: number) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
}
function osc(a: AudioContext, type: OscillatorType, f: number, t: number, dur: number) {
  const o = a.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  o.start(t);
  o.stop(t + dur + 0.1);
  return o;
}
let noiseBuf: AudioBuffer | undefined;
function noiseSrc(a: AudioContext, t: number, dur: number) {
  if (!noiseBuf) {
    noiseBuf = a.createBuffer(1, a.sampleRate * 2, a.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const s = a.createBufferSource();
  s.buffer = noiseBuf;
  s.loop = true;
  s.start(t, Math.random());
  s.stop(t + dur + 0.1);
  return s;
}

/** Glassy hextech bell: FM with an inharmonic modulator whose brightness fades, doubled for width. */
function bell(f: number, at = 0, gain = 0.06, dur = 1.8, pan = 0, bright = 1) {
  const a = live();
  if (!a) return;
  const t = a.currentTime + at;
  for (const [det, side] of [[1, -1], [1.0025, 1]] as const) {
    const { g } = bus(a, Math.max(-1, Math.min(1, pan + side * 0.25)), 0.45);
    env(g, t, gain / 2, 0.004, dur);
    const c = osc(a, "sine", f * det, t, dur), m = osc(a, "sine", f * det * 3.5, t, dur), mg = a.createGain();
    mg.gain.setValueAtTime(f * 2.2 * bright, t);
    mg.gain.exponentialRampToValueAtTime(f * 0.05, t + dur * 0.6);
    m.connect(mg).connect(c.frequency);
    c.connect(g);
  }
  // A clear octave partial on top that dies first.
  const { g } = bus(a, pan, 0.45);
  env(g, t, gain * 0.25, 0.003, dur * 0.4);
  osc(a, "sine", f * 2, t, dur * 0.4).connect(g);
}
/** Soft rounded click, like the client's buttons. */
function pluck(f: number, at = 0, gain = 0.05, dur = 0.2, pan = 0) {
  const a = live();
  if (!a) return;
  const t = a.currentTime + at, { g } = bus(a, pan, 0.25), lp = a.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.setValueAtTime(Math.min(9000, f * 6), t);
  lp.frequency.exponentialRampToValueAtTime(Math.max(200, f * 0.9), t + dur);
  env(g, t, gain, 0.002, dur);
  osc(a, "triangle", f, t, dur).connect(lp);
  osc(a, "sine", f * 2.01, t, dur * 0.5).connect(lp);
  lp.connect(g);
  const c = bus(a, pan, 0.1), hp = a.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = 3500;
  env(c.g, t, gain * 0.35, 0.001, 0.025);
  noiseSrc(a, t, 0.03).connect(hp).connect(c.g);
}
/** Filtered noise: swooshes, air, debris. The filter and the pan can sweep. */
function air(at: number, dur: number, o: { gain?: number; type?: BiquadFilterType; f0?: number; f1?: number; q?: number; pan0?: number; pan1?: number; attack?: number; wet?: number } = {}) {
  const a = live();
  if (!a) return;
  const { gain = 0.08, type = "bandpass", f0 = 800, f1 = f0, q = 1, pan0 = 0, pan1 = pan0, attack = 0.3, wet = 0.4 } = o;
  const t = a.currentTime + at, { g, p } = bus(a, pan0, wet), f = a.createBiquadFilter();
  f.type = type;
  f.Q.value = q;
  f.frequency.setValueAtTime(f0, t);
  f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  if (p) p.pan.linearRampToValueAtTime(pan1, t + dur);
  env(g, t, gain, Math.max(0.005, dur * attack), dur);
  noiseSrc(a, t, dur).connect(f).connect(g);
}
/** Deep resonant boom: a falling sub, a body and a dark burst. */
function boom(at = 0, gain = 0.4, f0 = 95, f1 = 36, dur = 1.4) {
  const a = live();
  if (!a) return;
  const t = a.currentTime + at, { g } = bus(a, 0, 0.3);
  env(g, t, gain, 0.006, dur);
  const s = osc(a, "sine", f0, t, dur);
  s.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.7);
  s.connect(g);
  const b = bus(a, 0, 0.4);
  env(b.g, t, gain * 0.3, 0.004, dur * 0.35);
  const tr = osc(a, "triangle", f0 * 2, t, dur * 0.35);
  tr.frequency.exponentialRampToValueAtTime(f1 * 2, t + dur * 0.35);
  tr.connect(b.g);
  air(at, dur * 0.5, { gain: gain * 0.35, type: "lowpass", f0: 1400, f1: 120, q: 0.7, attack: 0.02, wet: 0.5 });
}
/** Brass-like swell: detuned saws through a filter that opens, for chords. */
function swell(freqs: number[], at = 0, dur = 2, gain = 0.03, attack = 0.4, open = 2600) {
  const a = live();
  if (!a) return;
  const t = a.currentTime + at, { g } = bus(a, 0, 0.55), lp = a.createBiquadFilter();
  lp.type = "lowpass";
  lp.Q.value = 0.8;
  lp.frequency.setValueAtTime(300, t);
  lp.frequency.exponentialRampToValueAtTime(open, t + attack);
  lp.frequency.exponentialRampToValueAtTime(500, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + attack);
  g.gain.setValueAtTime(gain, t + attack + 0.05);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  for (const f of freqs) for (const d of [-0.004, 0, 0.004]) osc(a, "sawtooth", f * (1 + d), t, dur).connect(lp);
  lp.connect(g);
}
/** Magic riser: air that climbs and a tone that rises under it. */
function riser(at = 0, dur = 1, gain = 0.06) {
  const a = live();
  if (!a) return;
  air(at, dur, { gain, f0: 300, f1: 7000, q: 2.5, pan0: -0.4, pan1: 0.4, attack: 0.92, wet: 0.5 });
  const t = a.currentTime + at, { g } = bus(a, 0, 0.5), lp = a.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.setValueAtTime(300, t);
  lp.frequency.exponentialRampToValueAtTime(3500, t + dur);
  env(g, t, gain * 0.5, dur * 0.9, dur);
  for (const d of [0.996, 1.004]) {
    const o = osc(a, "sawtooth", 147 * d, t, dur);
    o.frequency.exponentialRampToValueAtTime(587 * d, t + dur);
    o.connect(lp);
  }
  lp.connect(g);
}
// D major pentatonic, two octaves: the bells always sound in tune with each other.
const SCALE = [587.33, 659.25, 739.99, 880, 987.77, 1174.66, 1318.51, 1479.98, 1760, 1975.53];
/** A cascade of small bells, scattered across the stereo field. */
function shimmer(at = 0, n = 8, spread = 0.6, gain = 0.025) {
  for (let i = 0; i < n; i++) {
    const f = SCALE[4 + ((Math.random() * 6) | 0)];
    bell(f, at + (i / n) * spread + Math.random() * 0.03, gain * (1 - (i / n) * 0.5), 1.2, Math.random() * 1.6 - 0.8, 0.6);
  }
}
const buzz = (p: number | number[]) => { try { navigator.vibrate?.(p); } catch {} };
const later = (s: number) => (reduceMotion() ? 0 : s);

export const sfx = {
  charge() { riser(0, 0.9, 0.06); swell([146.83, 220], 0, 1.1, 0.02, 0.9, 1800); },
  impact() {
    boom(0, 0.5, 100, 34, 1.6);
    bell(587.33, 0.01, 0.07, 2.6, 0, 1.4);
    bell(880, 0.02, 0.04, 2.2, 0.2);
    shimmer(0.06, 6, 0.7, 0.022);
    buzz([90, 40, 180]);
  },
  whoosh() { air(0, 0.7, { gain: 0.16, f0: 450, f1: 3800, q: 1.3, pan0: -0.6, pan1: 0.6, attack: 0.45 }); },
  pip(i: number) { const f = SCALE[Math.min(SCALE.length - 1, i)]; bell(f, 0, 0.055, 1.1, (i - 2) * 0.2); pluck(f / 2, 0, 0.035, 0.15); },
  slam() { boom(0, 0.25, 120, 50, 0.45); pluck(220, 0, 0.05, 0.2); air(0, 0.14, { gain: 0.05, f0: 2500, q: 0.8, attack: 0.05 }); },
  chest() {
    sfx.charge();
    const t = later(0.85);
    boom(t, 0.35, 110, 40, 1.4);
    bell(1174.66, t, 0.06, 2);
    bell(1760, t + 0.06, 0.04, 1.8, 0.3);
    shimmer(t + 0.02, 10, 0.9, 0.022);
    buzz([20, 40, 60]);
  },
  draft() {
    let t = 0;
    for (let i = 0; i < 12; i++) { pluck(SCALE[i % 4] / 2, t, 0.03, 0.12, ((i % 3) - 1) * 0.3); t += later(0.03 + i * 0.006); }
    boom(t + later(0.08), 0.22, 110, 45, 0.9);
    bell(1174.66, t + later(0.08), 0.06, 1.8);
    bell(1760, t + later(0.12), 0.035, 1.6, 0.3);
    buzz(30);
  },
  vote() { pluck(880, 0, 0.09, 0.16); bell(1760, 0.02, 0.05, 0.8, 0.2, 0.7); buzz(12); },
  crown() {
    swell([293.66, 369.99, 440, 587.33], 0, 2.4, 0.026, 0.35);
    [1174.66, 1479.98, 1760, 2349.32].forEach((f, i) => bell(f, later(i * 0.09), 0.045, 1.8, (i - 1.5) * 0.3));
    shimmer(later(0.3), 8, 0.8, 0.018);
    buzz([40, 60, 80]);
  },
  stamp() { boom(0, 0.2, 140, 60, 0.3); pluck(330, 0, 0.05, 0.12); air(0, 0.1, { gain: 0.1, f0: 900, q: 1, attack: 0.05 }); buzz(50); },
  flip() { air(0, 0.22, { gain: 0.09, f0: 5000, f1: 2500, q: 1.2, pan0: -0.3, pan1: 0.3, attack: 0.3 }); },
  tick() { pluck(1760, 0, 0.045, 0.06); },
  count(last: boolean) { bell(last ? 880 : 587.33, 0, 0.065, 1.3); boom(0, last ? 0.3 : 0.14, 110, 55, 0.6); },
  rise() { riser(0, 1.2, 0.055); swell([220, 329.63], 0, 1.4, 0.018, 1.2, 1800); },
  fanfare() {
    swell([293.66, 369.99, 440], 0, 0.8, 0.026, 0.12);
    swell([277.18, 329.63, 440], later(0.42), 0.8, 0.026, 0.12);
    const t = later(0.85);
    swell([146.83, 293.66, 369.99, 440, 587.33], t, 2.6, 0.03, 0.2);
    boom(t, 0.35, 90, 40, 1.4);
    [1174.66, 1479.98, 1760].forEach((f, i) => bell(f, t + i * 0.07, 0.04, 2, (i - 1) * 0.4));
    shimmer(t + 0.15, 10, 1, 0.018);
  },
};
