"use client";

import { useEffect, useRef, useState } from "react";
import { pageAnimationsPaused } from "./pageAnimations";

export const reduceMotion = () =>
  typeof window !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ------------------------------------------------------------------ */
/* Hextech core: a rotating faceted crystal with runes and arcs        */
/* ------------------------------------------------------------------ */

type V3 = [number, number, number];
const PHI = (1 + Math.sqrt(5)) / 2;
const VERTS: V3[] = [
  [-1, PHI, 0], [1, PHI, 0], [-1, -PHI, 0], [1, -PHI, 0],
  [0, -1, PHI], [0, 1, PHI], [0, -1, -PHI], [0, 1, -PHI],
  [PHI, 0, -1], [PHI, 0, 1], [-PHI, 0, -1], [-PHI, 0, 1],
].map(([x, y, z]) => {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l] as V3;
});
const FACES: [number, number, number][] = (() => {
  const f: [number, number, number][] = [];
  const d = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const e = d(VERTS[0], VERTS[1]) + 0.01;
  for (let i = 0; i < 12; i++)
    for (let j = i + 1; j < 12; j++)
      for (let k = j + 1; k < 12; k++)
        if (d(VERTS[i], VERTS[j]) < e && d(VERTS[j], VERTS[k]) < e && d(VERTS[i], VERTS[k]) < e) f.push([i, j, k]);
  return f;
})();
// One rune per face: small line glyphs in face-local coordinates.
const RUNES: number[][][] = [
  [[-0.3, 0.2, 0, -0.3, 0.3, 0.2]],
  [[-0.3, -0.2, 0.3, -0.2], [0, -0.2, 0, 0.3]],
  [[-0.25, 0.3, 0, -0.3, 0.25, 0.3], [-0.12, 0.05, 0.12, 0.05]],
  [[0, -0.3, 0.28, 0, 0, 0.3, -0.28, 0, 0, -0.3]],
  [[-0.3, 0, 0.3, 0], [0.1, -0.2, 0.3, 0, 0.1, 0.2]],
];

export type CoreMode = "idle" | "charge" | "burst";
/** Colour of the crystal's light: cyan (default), gold (winning streak) or red (losing streak). */
export type CoreTone = "cyan" | "gold" | "red" | "teal";
const TONES: Record<CoreTone, { glow: string; glowHot: string; mid: string; face: [number, number, number, number, number, number]; rune: string; runeGlow: string; arc: string }> = {
  cyan: { glow: "79,240,255", glowHot: "180,250,255", mid: "40,140,255", face: [10, 30, 40, 70, 90, 90], rune: "150,245,255", runeGlow: "#4ff0ff", arc: "220,252,255" },
  gold: { glow: "255,205,110", glowHot: "255,240,190", mid: "255,150,40", face: [70, 60, 45, 60, 10, 30], rune: "255,236,170", runeGlow: "#ffd36e", arc: "255,246,214" },
  // Matte teal: the dark theme's resting colour (design system, CrystalLogo).
  teal: { glow: "141,188,193", glowHot: "205,228,230", mid: "70,122,132", face: [30, 50, 50, 70, 55, 70], rune: "185,216,219", runeGlow: "#8dbcc1", arc: "225,240,241" },
  red: { glow: "255,70,90", glowHot: "255,170,170", mid: "150,20,60", face: [60, 70, 8, 20, 20, 30], rune: "255,150,160", runeGlow: "#ff4d5e", arc: "255,210,215" },
};

/** The villa's mood, shown by the crystal: calm, a sync running, a winning streak, a losing streak. */
export type CoreMood = "calm" | "sync" | "streak" | "lose";
export const MOOD_LOOK: Record<CoreMood, { tone: CoreTone; energy: number; mode: CoreMode }> = {
  calm: { tone: "cyan", energy: 1, mode: "idle" },
  sync: { tone: "cyan", energy: 2.4, mode: "idle" },
  streak: { tone: "gold", energy: 1.5, mode: "idle" },
  lose: { tone: "red", energy: 0.4, mode: "idle" },
};
const nums = (s: string) => s.split(",").map(Number);
const hexNums = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
type ToneNums = { glow: number[]; glowHot: number[]; mid: number[]; face: number[]; rune: number[]; runeGlow: number[]; arc: number[] };
const toNums = (t: (typeof TONES)[CoreTone]): ToneNums => ({ glow: nums(t.glow), glowHot: nums(t.glowHot), mid: nums(t.mid), face: [...t.face], rune: nums(t.rune), runeGlow: hexNums(t.runeGlow), arc: nums(t.arc) });
const TONE_NUMS = { cyan: toNums(TONES.cyan), gold: toNums(TONES.gold), red: toNums(TONES.red), teal: toNums(TONES.teal) };
const str = (a: number[]) => a.map((v) => Math.round(v)).join(",");

export function HexCore({ size = 140, mode = "idle", className, tone = "cyan", energy = 1, mood, dark }: {
  size?: number; mode?: CoreMode; className?: string;
  tone?: CoreTone;
  /** Spin and arc rate multiplier (0.4 = sluggish, 3 = frantic). */
  energy?: number;
  /** When set, the crystal shows this mood (colour, pace and its own effects) and glides from one mood to the next. */
  mood?: CoreMood;
  /** Dark theme: the calm mood rests in matte teal instead of cyan; streak, lose and sync keep their colours. */
  dark?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const look = mood ? (dark && mood === "calm" ? { ...MOOD_LOOK.calm, tone: "teal" as CoreTone } : MOOD_LOOK[mood]) : undefined;
  const modeRef = useRef<CoreMode>(mode);
  modeRef.current = mode === "idle" && look ? look.mode : mode;
  const toneRef = useRef(tone);
  toneRef.current = look?.tone ?? tone;
  const energyRef = useRef(energy);
  energyRef.current = look?.energy ?? energy;
  const moodRef = useRef(mood);
  moodRef.current = mood;

  useEffect(() => {
    const cv = ref.current!;
    const ctx = cv.getContext("2d")!;
    const dpr = Math.min(2, devicePixelRatio || 1);
    cv.width = size * dpr;
    cv.height = size * dpr;
    ctx.scale(dpr, dpr);
    const still = reduceMotion();
    let raf = 0;
    let ax = 0.5, ay = 0.3, spin = 0;
    const c = size / 2, R = size * 0.3;
    let arcs: { pts: [number, number][]; life: number }[] = [];
    // Colours glide to the target tone instead of switching.
    const cur: ToneNums = JSON.parse(JSON.stringify(TONE_NUMS[toneRef.current] ?? TONE_NUMS.cyan));
    let en = energyRef.current, t = 0, last = performance.now();
    // Mood effects: rising embers (streak), slow drops (lose), scan rings (sync). Each fades in and out.
    const fx = { streak: 0, lose: 0, sync: 0 };
    let motes: { x: number; y: number; vy: number; life: number; r: number }[] = [];

    const rot = ([x, y, z]: V3): V3 => {
      const cy = Math.cos(ay), sy = Math.sin(ay), cx = Math.cos(ax), sx = Math.sin(ax);
      const x1 = x * cy + z * sy, z1 = -x * sy + z * cy;
      const y1 = y * cx - z1 * sx, z2 = y * sx + z1 * cx;
      return [x1, y1, z2];
    };
    const proj = ([x, y, z]: V3): [number, number] => {
      const p = 3 / (3 - z);
      return [c + x * R * p, c + y * R * p];
    };

    const frame = () => {
      if (!still) {
        raf = requestAnimationFrame(frame);
        if (pageAnimationsPaused()) return;
      }
      const m = modeRef.current;
      const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      t += dt;
      const k = still ? 1 : 1 - Math.exp(-dt * 2.5);
      const target = TONE_NUMS[toneRef.current] ?? TONE_NUMS.cyan;
      for (const key of Object.keys(cur) as (keyof ToneNums)[]) cur[key] = cur[key].map((v, i) => v + (target[key][i] - v) * k);
      en += (energyRef.current - en) * k;
      const md = moodRef.current;
      for (const key of ["streak", "lose", "sync"] as const) fx[key] += ((md === key ? 1 : 0) - fx[key]) * k;
      const T = { glow: str(cur.glow), glowHot: str(cur.glowHot), mid: str(cur.mid), face: cur.face, rune: str(cur.rune), runeGlow: `rgb(${str(cur.runeGlow)})`, arc: str(cur.arc) };
      const speed = (m === "idle" ? 1 : m === "charge" ? 7 : 14) * en;
      if (!still) {
        ay += .36 * dt * speed;
        ax += .15 * dt * speed;
        spin += .6 * dt * speed;
      }
      ctx.clearRect(0, 0, size, size);

      // Glow behind the crystal
      const glow = ctx.createRadialGradient(c, c, R * 0.2, c, c, R * (m === "idle" ? 1.7 : 2.1));
      glow.addColorStop(0, m === "idle" ? `rgba(${T.glow},${0.4 + 0.15 * Math.min(2, en)})` : `rgba(${T.glowHot},.85)`);
      glow.addColorStop(0.5, `rgba(${T.mid},.18)`);
      glow.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, size, size);

      // Sync: rings of light leave the crystal one after the other.
      if (fx.sync > 0.01 && !still) {
        for (let i = 0; i < 2; i++) {
          const ph = (t / 1.4 + i / 2) % 1;
          ctx.beginPath();
          ctx.ellipse(c, c, R * (0.9 + ph * 0.75), R * (0.9 + ph * 0.75) * 0.92, 0, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(${T.glowHot},${(1 - ph) * 0.55 * fx.sync})`;
          ctx.lineWidth = Math.max(1, size * 0.008);
          ctx.stroke();
        }
      }
      // Losing streak: the glow sinks and breathes slowly.
      if (fx.lose > 0.01) {
        ctx.fillStyle = `rgba(2,4,8,${fx.lose * (0.18 + 0.1 * Math.sin(t * 1.2))})`;
        ctx.beginPath();
        ctx.arc(c, c, R * 2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Orbit rings
      ctx.save();
      ctx.translate(c, c);
      for (let i = 0; i < 2; i++) {
        ctx.save();
        ctx.rotate(spin * (i ? -0.6 : 0.4) + i * 1.1);
        ctx.scale(1, 0.32);
        ctx.beginPath();
        ctx.arc(0, 0, R * (1.45 + i * 0.18), 0, Math.PI * 2);
        ctx.strokeStyle = i ? "rgba(215,180,106,.45)" : `rgba(${T.glow},.55)`;
        ctx.lineWidth = 1.2;
        ctx.setLineDash(i ? [2, 6] : [14, 6]);
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();

      // Faces, back to front
      const rv = VERTS.map(rot);
      const faces = FACES.map((f, idx) => {
        const [a, b, d] = f.map((i) => rv[i]);
        const n: V3 = [
          (b[1] - a[1]) * (d[2] - a[2]) - (b[2] - a[2]) * (d[1] - a[1]),
          (b[2] - a[2]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[2] - a[2]),
          (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]),
        ];
        const cz = (a[2] + b[2] + d[2]) / 3;
        const nl = Math.hypot(...n);
        const facing = (n[2] / nl) * Math.sign(cz || 1);
        return { idx, pts: [a, b, d], z: cz, facing };
      }).sort((p, q) => p.z - q.z);

      for (const f of faces) {
        const p = f.pts.map(proj);
        const lit = Math.max(0, f.z + 0.4);
        ctx.beginPath();
        ctx.moveTo(...p[0]);
        ctx.lineTo(...p[1]);
        ctx.lineTo(...p[2]);
        ctx.closePath();
        const F = T.face;
        ctx.fillStyle = `rgba(${F[0] + lit * F[1]},${F[2] + lit * F[3]},${F[4] + lit * F[5]},${0.55 + lit * 0.3})`;
        ctx.fill();
        ctx.strokeStyle = `rgba(215,180,106,${0.25 + lit * 0.5})`;
        ctx.lineWidth = 1;
        ctx.stroke();
        if (f.z > 0.15) {
          // Rune carved in the face, glowing
          const [o, u, v] = [p[0], p[1], p[2]];
          const cx = (o[0] + u[0] + v[0]) / 3, cy = (o[1] + u[1] + v[1]) / 3;
          const s = Math.hypot(u[0] - o[0], u[1] - o[1]) * 0.55;
          ctx.save();
          ctx.translate(cx, cy);
          ctx.strokeStyle = `rgba(${T.rune},${Math.min(1, f.z * 1.4)})`;
          ctx.shadowColor = T.runeGlow;
          ctx.shadowBlur = 6;
          ctx.lineWidth = 1.2;
          for (const line of RUNES[f.idx % RUNES.length]) {
            ctx.beginPath();
            for (let i = 0; i < line.length; i += 2) ctx.lineTo(line[i] * s, line[i + 1] * s);
            ctx.stroke();
          }
          ctx.restore();
        }
      }

      // Electric arcs
      if (!still && Math.random() < (m === "idle" ? 0.05 * en * en : 0.45)) {
        const a0 = Math.random() * Math.PI * 2, len = 0.8 + Math.random() * 1.4, r = R * (1.05 + Math.random() * 0.35);
        const pts: [number, number][] = [];
        for (let i = 0; i <= 14; i++) {
          const a = a0 + (len * i) / 14, j = (Math.random() - 0.5) * R * 0.18;
          pts.push([c + Math.cos(a) * (r + j), c + Math.sin(a) * (r + j) * 0.9]);
        }
        arcs.push({ pts, life: 1 });
      }
      arcs = arcs.filter((a) => (a.life -= m === "idle" ? 0.08 : 0.12) > 0);
      for (const a of arcs) {
        ctx.beginPath();
        a.pts.forEach((pt, i) => (i ? ctx.lineTo(...pt) : ctx.moveTo(...pt)));
        ctx.strokeStyle = `rgba(${T.arc},${a.life})`;
        ctx.shadowColor = T.runeGlow;
        ctx.shadowBlur = 10;
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.shadowBlur = 0;
      }
      // Embers rise from a winning crystal; a losing one sheds slow red drops.
      if (!still) {
        if (Math.random() < fx.streak * dt * 14) motes.push({ x: c + (Math.random() - 0.5) * R * 1.4, y: c + R * 0.3, vy: -(0.25 + Math.random() * 0.35) * size, life: 1, r: 0.6 + Math.random() * 0.9 });
        if (Math.random() < fx.lose * dt * 3) motes.push({ x: c + (Math.random() - 0.5) * R * 0.8, y: c + R * 0.8, vy: (0.08 + Math.random() * 0.06) * size, life: 1, r: 0.8 + Math.random() * 0.5 });
        motes = motes.filter((p) => (p.life -= dt * 0.7) > 0);
        for (const p of motes) {
          p.y += p.vy * dt;
          p.x += Math.sin(t * 2 + p.r * 9) * size * 0.02 * dt;
          const a = Math.min(1, p.life * 1.5) * Math.min(1, (1 - p.life) * 6);
          const gold = p.vy < 0;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r * Math.max(1, size / 90), 0, Math.PI * 2);
          ctx.fillStyle = gold ? `rgba(255,${200 + 40 * p.life},${120 + 80 * p.life},${a * fx.streak})` : `rgba(255,80,95,${a * 0.8 * fx.lose})`;
          ctx.shadowColor = gold ? "#ffbe5a" : "#ff4d5e";
          ctx.shadowBlur = 6;
          ctx.fill();
          ctx.shadowBlur = 0;
        }
      }
    };
    frame();
    return () => cancelAnimationFrame(raf);
  }, [size]);

  return <canvas ref={ref} className={className} style={{ width: size, height: size }} aria-hidden="true" />;
}

/* ------------------------------------------------------------------ */
/* Dial: tick ring like the client's frames                             */
/* ------------------------------------------------------------------ */

export function Dial({ size = 220 }: { size?: number }) {
  const ticks = Array.from({ length: 60 }, (_, i) => i);
  return (
    <svg className="dial" width={size} height={size} viewBox="-110 -110 220 220" aria-hidden="true">
      <g className="dial-ticks">
        {ticks.map((i) => (
          <line key={i} x1="0" y1={i % 5 ? -100 : -104} x2="0" y2="-94" transform={`rotate(${i * 6})`} />
        ))}
      </g>
      <circle className="dial-arc a1" r="86" pathLength="100" />
      <circle className="dial-arc a2" r="78" pathLength="100" />
      {[0, 90, 180, 270].map((r) => (
        <path key={r} className="dial-mark" d="M-6 -108 L0 -100 L6 -108" transform={`rotate(${r + 45})`} />
      ))}
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Loader                                                             */
/* ------------------------------------------------------------------ */

export function HexLoader({ label = "Initialisation hextech", core }: { label?: string; core?: React.ReactNode }) {
  return (
    <div className="loader" role="status" aria-label={label}>
      <div className="loader-core">
        <Dial size={230} />
        {core || <HexCore size={170} mode="charge" />}
      </div>
      <div className="loader-label">{label}<span className="dots"><i>.</i><i>.</i><i>.</i></span></div>
    </div>
  );
}

/** Small inline spinner for buttons. */
export function MiniCore() {
  return (
    <svg className="mini-core" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 2 20.5 7v10L12 22 3.5 17V7z" />
      <path d="M12 6.5 16 9v6l-4 2.5L8 15V9z" />
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Halo: rings of light that expand once, re-fired by changing `fire`  */
/* ------------------------------------------------------------------ */

export function Halo({ fire, gold = false }: { fire: number | string; gold?: boolean }) {
  if (!fire) return null;
  return (
    <span key={fire} className={`halo ${gold ? "gold" : ""}`} aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Energy wave (the blue ribbon from the logo plate)                   */
/* ------------------------------------------------------------------ */

export function EnergyWave() {
  return (
    <svg className="energy" viewBox="0 0 400 60" preserveAspectRatio="none" aria-hidden="true">
      {[0, 1, 2, 3].map((i) => (
        <path
          key={i}
          d={`M0 30 C 60 ${8 + i * 6}, 120 ${52 - i * 6}, 200 30 S 340 ${10 + i * 7}, 400 30`}
          style={{ animationDelay: `${-i * 1.3}s`, opacity: 0.25 + i * 0.15 }}
        />
      ))}
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Icon set: thin, angular, hextech line work                          */
/* ------------------------------------------------------------------ */

const P: Record<string, React.ReactNode> = {
  rank: <><path d="M4 8l4 3 4-6 4 6 4-3-2 10H6z" /><path d="M6 21h12" /><circle cx="12" cy="14" r="1.6" /></>,
  challenge: <><path d="M5 3l8.5 8.5M3 5l2-2M10 14l-4 4M4 16l4 4" /><path d="M19 3l-8.5 8.5M21 5l-2-2M14 14l4 4M20 16l-4 4" /></>,
  bingo: <><path d="M8 3l3.5 2v4L8 11 4.5 9V5z" /><path d="M16 3l3.5 2v4L16 11l-3.5-2V5z" /><path d="M12 11l3.5 2v4L12 19l-3.5-2v-4z" /><path d="M10.5 15l1.2 1.2 2.3-2.4" /></>,
  games: <><path d="M12 3a9 9 0 1 0 9 9" /><path d="M12 7v5l3 2" /><path d="M17 3h4v4" /><path d="M21 3l-5 5" /></>,
  settings: <><path d="M12 2l8.5 5v10L12 22 3.5 17V7z" /><circle cx="12" cy="12" r="3" /><path d="M12 5v2M12 17v2M6 8.5l1.7 1M16.3 14.5l1.7 1M6 15.5l1.7-1M16.3 9.5l1.7-1" /></>,
  crystal: <><path d="M12 2l7 6-7 14L5 8z" /><path d="M5 8h14M9 8l3 14 3-14M9 8l3-6 3 6" /></>,
  eye: <><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z" /><path d="M12 9l3 3-3 3-3-3z" /></>,
  coin: <><circle cx="12" cy="12" r="8.5" /><path d="M12 6l4 6-4 6-4-6z" /><path d="M8 12h8" /></>,
  mask: <><path d="M3 6c3 1 6 1 9-1 3 2 6 2 9 1-0.5 7-4 12-9 13-5-1-8.5-6-9-13z" /><path d="M7 11l3 1M17 11l-3 1M9.5 16c1.5 1 3.5 1 5 0" /></>,
  boss: <><path d="M4 3l3 6M20 3l-3 6" /><path d="M7 9c0-1 2-2 5-2s5 1 5 2l1 5-3 4H9l-3-4z" /><path d="M9.5 12.5l1.5 1M14.5 12.5l-1.5 1M10 18l2 3 2-3" /></>,
  star: <><path d="M12 2l2.6 6.5L21 9.3l-5 4.4 1.5 6.8L12 17l-5.5 3.5L8 13.7 3 9.3l6.4-.8z" /></>,
  chain: <><circle cx="16.5" cy="16.5" r="4.5" /><path d="M13.3 13.3L10 10" /><path d="M5 4l3 1 1 3-3 1-1-3z" /><path d="M8.5 8.5l1.5 1.5" /></>,
  sync: <><path d="M20 11a8 8 0 0 0-14.5-4.5L4 8" /><path d="M4 3v5h5" /><path d="M4 13a8 8 0 0 0 14.5 4.5L20 16" /><path d="M20 21v-5h-5" /></>,
  key: <><circle cx="8" cy="15" r="4" /><path d="M11 12l9-9M16 7l3 3M18 5l2 2" /></>,
  users: <><path d="M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z" /><path d="M2.5 20c.8-3.5 3.3-5.5 6.5-5.5s5.7 2 6.5 5.5" /><path d="M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.8c1.8.8 3 2.5 3.5 5.2" /></>,
  globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18" /></>,
  scroll: <><path d="M6 3h11a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7" /><path d="M6 3a2 2 0 0 0-2 2v2h4V5a2 2 0 0 0-2-2zM9 8h6M9 12h6M9 16h4" /></>,
  bolt: <><path d="M13 2L4 14h7l-1 8 9-12h-7z" /></>,
  map: <><path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z" /><path d="M9 4v14M15 6v14" /></>,
  // Game notes and trophies
  penta: <><path d="M12 21V12M12 21l-5.5-7.5M12 21l5.5-7.5M12 21l-8.5-4.5M12 21l8.5-4.5" /><path d="M12 3l2.2 3.3L12 9.6 9.8 6.3z" /></>,
  card: <><rect x="6" y="3" width="12" height="18" rx="1.5" /><path d="M12 8l3 4-3 4-3-4z" /><path d="M9 5.5h6" /></>,
  hammer: <><path d="M13.5 3.5l7 7-3 3-7-7z" /><path d="M12.5 8.5L3.5 17.5l3 3 9-9" /></>,
  target: <><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="4.5" /><path d="M12 2v4M12 18v4M2 12h4M18 12h4" /></>,
  flame: <><path d="M12 21.5c-4 0-6.5-2.8-6.5-6.3 0-3.6 3-5.4 3.6-9.7 2.3 1.6 3.4 3.8 3.3 5.9 1-.7 1.7-1.9 2-3.3 1.9 1.9 2.1 4.4 2.1 6.6 0 3.9-2.5 6.8-4.5 6.8z" /><path d="M12 21.5c-1.6 0-2.6-1.2-2.6-2.7 0-1.6 1.5-2.6 2.6-4.3 1.1 1.7 2.6 2.7 2.6 4.3 0 1.5-1 2.7-2.6 2.7z" /></>,
  hourglass: <><path d="M6.5 3h11M6.5 21h11" /><path d="M7.5 3c0 4.5 4.5 6 4.5 9s-4.5 4.5-4.5 9M16.5 3c0 4.5-4.5 6-4.5 9s4.5 4.5 4.5 9" /><path d="M9.5 18.5L12 16l2.5 2.5" /></>,
  climb: <><path d="M5 12l7-6 7 6" /><path d="M5 19l7-6 7 6" /></>,
  crest: <><path d="M12 2.5l7.5 4v6c0 4.3-3.2 7.6-7.5 9-4.3-1.4-7.5-4.7-7.5-9v-6z" /><path d="M12 7l2.5 4-2.5 5-2.5-5z" /></>,
  chest: <><path d="M3 10.5h18V20H3z" /><path d="M3 10.5c0-3.8 3.2-6.5 9-6.5s9 2.7 9 6.5" /><path d="M10.5 12h3v3.5h-3z" /></>,
  ticket: <><path d="M3 7h18v3a2 2 0 0 0 0 4v3H3v-3a2 2 0 0 0 0-4z" /><path d="M14.5 8v1.5M14.5 11.25v1.5M14.5 14.5V16" /></>,
  crown: <><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z" /><path d="M5 15.5h14" /></>,
  ban: <><circle cx="12" cy="12" r="8.5" /><path d="M6 6l12 12" /></>,
  compass: <><circle cx="12" cy="12" r="9" /><path d="M15.5 8.5l-2 5-5 2 2-5z" /></>,
  trophy: <><path d="M7 3.5h10v5.5a5 5 0 0 1-10 0z" /><path d="M7 5.5H4c0 3 1.5 4.8 3.2 5M17 5.5h3c0 3-1.5 4.8-3.2 5M12 14v3.5M8 20.5h8M9.5 17.5h5" /></>,
  skull: <><path d="M12 3c-4.4 0-7.5 3-7.5 7 0 2.4 1.1 4.2 3 5.3V19h9v-3.7c1.9-1.1 3-2.9 3-5.3 0-4-3.1-7-7.5-7z" /><circle cx="9" cy="11" r="1.6" /><circle cx="15" cy="11" r="1.6" /><path d="M10 19v2M14 19v2" /></>,
  heart: <><path d="M12 20.5s-8-4.6-8-10.4C4 7.3 6 5.5 8.3 5.5c1.6 0 2.9.9 3.7 2.2.8-1.3 2.1-2.2 3.7-2.2C18 5.5 20 7.3 20 10.1c0 5.8-8 10.4-8 10.4z" /></>,
  anchor: <><circle cx="12" cy="5" r="2" /><path d="M12 7v14M8 11h8M4.5 14c.5 4 3.5 7 7.5 7s7-3 7.5-7" /></>,
  cake: <><path d="M4 20.5h16M5 20.5v-6.5h14v6.5" /><path d="M5 16.5c1.2 1 2.3 1 3.5 0s2.3-1 3.5 0 2.3 1 3.5 0 2.3-1 3.5 0" /><path d="M8.5 14v-3M12 14v-3M15.5 14v-3" /><path d="M8.5 9c-.7-.6-.7-1.5 0-2.5.7 1 .7 1.9 0 2.5zM12 9c-.7-.6-.7-1.5 0-2.5.7 1 .7 1.9 0 2.5zM15.5 9c-.7-.6-.7-1.5 0-2.5.7 1 .7 1.9 0 2.5z" /></>,
  check: <><path d="M5 12.5l4.5 4.5L19 7.5" /></>,
  warn: <><path d="M12 3l9.5 17h-19z" /><path d="M12 10v4.5M12 17.5h.01" /></>,
  ball: <><circle cx="12" cy="12" r="8.5" /><path d="M8.5 15.5l7-7M9 8.5h.01M15 15.5h.01" /></>,
};

/* ------------------------------------------------------------------ */
/* Rank emblems: the official League ranked emblems                    */
/* ------------------------------------------------------------------ */

/** Where the emblem sits inside its picture (the files have wide transparent margins for the wings). */
type Box = { x: number; y: number; w: number; h: number; W: number; H: number };
const BOX_KEY = "villa:rankBoxes";
const boxes = new Map<string, Box | null>();
const pending = new Map<string, Promise<Box | null>>();
const rankSrc = (id: string) => `/api/art?kind=rank&id=${id}`;

function measure(id: string): Promise<Box | null> {
  if (boxes.has(id)) return Promise.resolve(boxes.get(id)!);
  if (!pending.has(id)) {
    try {
      const saved = JSON.parse(localStorage.getItem(BOX_KEY) || "{}")[id];
      if (saved) { boxes.set(id, saved); return Promise.resolve(saved); }
    } catch { /* private mode */ }
    pending.set(id, new Promise((done) => {
      const img = new Image();
      img.onload = () => {
        try {
          const W = img.naturalWidth, H = img.naturalHeight;
          const c = document.createElement("canvas");
          c.width = W; c.height = H;
          const g = c.getContext("2d", { willReadFrequently: true })!;
          g.drawImage(img, 0, 0);
          const a = g.getImageData(0, 0, W, H).data;
          let x0 = W, y0 = H, x1 = -1, y1 = -1;
          for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
            if (a[(y * W + x) * 4 + 3] < 16) continue;
            if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
          }
          const box = x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, W, H };
          boxes.set(id, box);
          try { const all = JSON.parse(localStorage.getItem(BOX_KEY) || "{}"); all[id] = box; localStorage.setItem(BOX_KEY, JSON.stringify(all)); } catch { /* private mode */ }
          done(box);
        } catch { boxes.set(id, null); done(null); }
      };
      img.onerror = () => { boxes.set(id, null); done(null); };
      img.src = rankSrc(id);
    }));
  }
  return pending.get(id)!;
}

/**
 * Official ranked emblem (Fer to Challenger), cropped to the emblem itself so it fills `size`.
 * Falls back to a drawn crest in the rank colour when the picture can't be loaded.
 */
export function RankEmblem({ id, size = 28, className }: { id: string; size?: number; className?: string }) {
  const [box, setBox] = useState<Box | null | undefined>(() => boxes.get(id));
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    setFailed(false);
    measure(id).then((b) => { if (!live) return; setBox(b); if (b === null) setFailed(true); });
    return () => { live = false; };
  }, [id]);
  if (failed) return <RankCrest id={id} size={size} className={className} />;
  const k = box ? size / Math.max(box.w, box.h) : 0;
  return (
    <span className={`rank-emblem rk-${id} ${className ?? ""}`} style={{ width: size, height: size }} aria-hidden="true">
      {box && (
        <img
          src={rankSrc(id)}
          alt=""
          draggable={false}
          style={{ width: box.W * k, height: box.H * k, left: (size - box.w * k) / 2 - box.x * k, top: (size - box.h * k) / 2 - box.y * k }}
        />
      )}
    </span>
  );
}

/** Drawn crest in the rank colour (fallback when the official emblem is unavailable). */
function RankCrest({ id, size = 28, className }: { id: string; size?: number; className?: string }) {
  const order = ["iron", "bronze", "silver", "gold", "platinum", "emerald", "diamond", "master", "grandmaster", "challenger"];
  const i = Math.max(0, order.indexOf(id));
  return (
    <svg className={`rank-emblem rk-${id} ${className ?? ""}`} width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      {i >= 4 && <path d="M7 9L1.5 6.5 4 15l4 2M25 9l5.5-2.5L28 15l-4 2" fill="none" stroke="var(--rk)" strokeWidth="1.4" strokeLinejoin="round" opacity=".85" />}
      {i >= 7 && <path d="M11 4.5L13.5 1 16 3.5 18.5 1 21 4.5" fill="none" stroke="var(--rk)" strokeWidth="1.4" strokeLinejoin="round" />}
      <path d="M16 3.5l9 5v10.5c0 4.7-3.9 8.1-9 9.5-5.1-1.4-9-4.8-9-9.5V8.5z" fill="rgb(0 0 0 / .35)" stroke="var(--rk)" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M16 9.5l4.5 6.5-4.5 7-4.5-7z" fill="var(--rk)" opacity={0.55 + i * 0.045} />
      {i >= 2 && <path d="M10.5 12.5h11" stroke="var(--rk)" strokeWidth="1.2" opacity=".6" />}
    </svg>
  );
}

export type IconName = keyof typeof P;

export function Icon({ name, size = 22, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      className={`ico ${className ?? ""}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {P[name]}
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Global animated background, in the spirit of the game client:        */
/* energy ribbons, drifting motes, a slow rune dial and light shafts.   */
/* ------------------------------------------------------------------ */

export function ClientBackground() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!;
    const ctx = cv.getContext("2d")!;
    const still = reduceMotion();
    let w = 0, h = 0, dpr = 1, raf = 0, last = 0;
    type Mote = { x: number; y: number; r: number; vy: number; vx: number; tw: number; gold: boolean };
    let motes: Mote[] = [];

    const resize = () => {
      dpr = Math.min(2, devicePixelRatio || 1);
      w = cv.clientWidth;
      h = cv.clientHeight;
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      const n = Math.round(Math.min(110, (w * h) / 14000));
      motes = Array.from({ length: n }, () => ({
        x: Math.random() * w, y: Math.random() * h, r: 0.6 + Math.random() * 1.8,
        vy: -(0.08 + Math.random() * 0.35), vx: (Math.random() - 0.5) * 0.12,
        tw: Math.random() * Math.PI * 2, gold: Math.random() < 0.22,
      }));
    };
    resize();
    window.addEventListener("resize", resize);

    const ribbons = [
      { y: 0.3, amp: 0.07, len: 1.3, speed: 0.00011, hue: "79,240,255", lines: 7 },
      { y: 0.62, amp: 0.09, len: 0.9, speed: -0.00008, hue: "60,140,255", lines: 6 },
      { y: 0.85, amp: 0.05, len: 1.7, speed: 0.00014, hue: "198,63,255", lines: 4 },
    ];

    const draw = (t: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      // Light shafts from the top
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < 4; i++) {
        const x = w * (0.15 + i * 0.25) + Math.sin(t / 7000 + i * 2) * w * 0.05;
        const g = ctx.createLinearGradient(x, 0, x + w * 0.08, h * 0.8);
        g.addColorStop(0, "rgba(79,240,255,0.06)");
        g.addColorStop(1, "rgba(79,240,255,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(x - 30, 0);
        ctx.lineTo(x + 50, 0);
        ctx.lineTo(x + w * 0.16, h);
        ctx.lineTo(x + w * 0.02, h);
        ctx.closePath();
        ctx.fill();
      }

      // Rune dial, slowly turning
      const cx = w * (w > 1024 ? 0.68 : 0.5), cy = h * 0.42, R = Math.min(w, h) * 0.42;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(t / 60000);
      ctx.strokeStyle = "rgba(215,180,106,0.10)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, 0, R, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 72; i++) {
        ctx.rotate(Math.PI / 36);
        ctx.beginPath();
        ctx.moveTo(0, -R);
        ctx.lineTo(0, -R + (i % 6 ? 6 : 14));
        ctx.stroke();
      }
      ctx.rotate(-t / 30000);
      ctx.strokeStyle = "rgba(79,240,255,0.10)";
      ctx.setLineDash([R * 0.5, R * 0.18]);
      ctx.beginPath();
      ctx.arc(0, 0, R * 0.82, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // Energy ribbons
      for (const rb of ribbons) {
        for (let l = 0; l < rb.lines; l++) {
          ctx.beginPath();
          const off = l / rb.lines;
          for (let x = -20; x <= w + 20; x += 14) {
            const p = (x / w) * Math.PI * 2 * rb.len;
            const y = h * rb.y
              + Math.sin(p + t * rb.speed * 10 + off * 1.6) * h * rb.amp * (0.6 + off * 0.6)
              + Math.sin(p * 2.3 - t * rb.speed * 6 + l) * h * 0.012;
            x < 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
          }
          ctx.strokeStyle = `rgba(${rb.hue},${0.05 + 0.07 * (1 - off)})`;
          ctx.lineWidth = l === 0 ? 2 : 1;
          ctx.shadowColor = `rgba(${rb.hue},0.8)`;
          ctx.shadowBlur = l === 0 ? 12 : 0;
          ctx.stroke();
        }
      }
      ctx.shadowBlur = 0;

      // Motes
      for (const m of motes) {
        if (!still) {
          m.y += m.vy;
          m.x += m.vx + Math.sin(t / 2000 + m.tw) * 0.08;
          if (m.y < -10) { m.y = h + 10; m.x = Math.random() * w; }
        }
        const a = 0.25 + 0.5 * (0.5 + 0.5 * Math.sin(t / 700 + m.tw));
        const g = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.r * 4);
        g.addColorStop(0, m.gold ? `rgba(255,231,168,${a})` : `rgba(160,250,255,${a})`);
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r * 4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalCompositeOperation = "source-over";
    };

    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      if (pageAnimationsPaused() || t - last < 33) return; // ~30 fps is plenty for ambience
      last = t;
      draw(t);
    };
    if (still) draw(0);
    else raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, []);
  return <canvas className="client-bg" ref={ref} aria-hidden="true" />;
}
