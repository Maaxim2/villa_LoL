import { pageAnimationsPaused } from "./pageAnimations";

// Canvas renderer for the dark theme's hextech circuit background.
//
// The circuit is designed as an animated SVG (public/circuit-*.svg). Shown as live SVG it
// lagged badly: ~40 blurred (feGaussianBlur) shapes whose opacity animates, blurred pulses
// and rotating cogs, all inside a group that sways, so the browser re-rasterised every blur
// of a full-screen layer on every frame (main thread saturated, ~20 fps on phones).
//
// Here the SVG is only read as data and drawn on a canvas:
//   - the grey resting circuit is drawn once;
//   - each glow is blurred ONCE into a small low-res sprite, then just blitted with an alpha;
//   - crisp strokes, cogs and pulses are cheap Path2D strokes;
//   - the grey circuit sits on its own canvas, swayed by a compositor-only CSS transform;
//   - capped at 30 fps (the motion is slow), paused when the tab is hidden.
// Same timings as the SVG's SMIL animations, so it looks the same.

type Anim = { values: number[]; dur: number; begin: number };
type Box = { x0: number; y0: number; x1: number; y1: number };
type Lit = { path: Path2D; box: Box; glowW: number; crispW: number; anim: Anim; base: number; cog?: Cog; sprite?: HTMLCanvasElement };
type Cog = { cx: number; cy: number; turns: number; dur: number };
type Pulse = { path: Path2D; w: number; dash: number[]; anim: Anim; start: number; alpha: number; glow: boolean };
type Shape = { path: Path2D; w: number; cog?: Cog };

export type Circuit = {
  vw: number; vh: number;
  base: Shape[]; baseStroke: string; baseAlpha: number;
  lit: Lit[]; pulses: Pulse[];
  sway: { pts: [number, number][]; dur: number } | null;
  sigma: number;
};

const num = (s: string | null, d = 0) => (s == null || s === "" ? d : parseFloat(s));
const secs = (s: string | null) => num(s?.replace("s", "") ?? null);
const anim = (el: Element | null): Anim | null =>
  el ? { values: el.getAttribute("values")!.split(";").map(Number), dur: secs(el.getAttribute("dur")), begin: secs(el.getAttribute("begin")) } : null;

/** SMIL value of a linear `values` animation at time t (seconds), or `rest` before it begins. */
export function sample(a: Anim, t: number, rest: number) {
  if (t < a.begin) return rest;
  const p = (((t - a.begin) % a.dur) + a.dur) % a.dur / a.dur;
  const seg = a.values.length - 1;
  const f = p * seg, i = Math.min(seg - 1, Math.floor(f));
  return a.values[i] + (a.values[i + 1] - a.values[i]) * (f - i);
}

/** Bounding box of a path made of M/L/A/Z commands (the only ones the circuit uses). */
export function pathBox(d: string): Box {
  const tok = d.match(/[MLAZmlaz]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? [];
  const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  const add = (x: number, y: number, r = 0) => {
    b.x0 = Math.min(b.x0, x - r); b.y0 = Math.min(b.y0, y - r);
    b.x1 = Math.max(b.x1, x + r); b.y1 = Math.max(b.y1, y + r);
  };
  let cmd = "M", i = 0;
  while (i < tok.length) {
    if (/[A-Za-z]/.test(tok[i])) { cmd = tok[i++].toUpperCase(); if (cmd === "Z") continue; }
    if (cmd === "A") {
      const r = Math.max(+tok[i], +tok[i + 1]);
      add(+tok[i + 5], +tok[i + 6], r * 2); // endpoint ± diameter covers the arc
      i += 7;
    } else { add(+tok[i], +tok[i + 1]); i += 2; }
  }
  return b;
}

/** Reads the circuit SVG (as produced by the design generator) into drawable data. */
export function parseCircuit(svgText: string): Circuit {
  const doc = new DOMParser().parseFromString(svgText, "image/svg+xml");
  const svg = doc.documentElement;
  const [, , vw, vh] = svg.getAttribute("viewBox")!.split(/\s+/).map(Number);
  const defs = new Map<string, { d: string; path: Path2D; box: Box; cog?: Cog }>();
  for (const p of Array.from(svg.querySelectorAll("defs > path"))) {
    const d = p.getAttribute("d")!;
    const rot = p.querySelector("animateTransform[type=rotate]");
    let cog: Cog | undefined;
    if (rot) {
      const [from, cx, cy] = rot.getAttribute("from")!.split(/\s+/).map(Number);
      const to = Number(rot.getAttribute("to")!.split(/\s+/)[0]);
      cog = { cx, cy, turns: (to - from) / 360, dur: secs(rot.getAttribute("dur")) };
    }
    defs.set(p.id, { d, path: new Path2D(d), box: pathBox(d), cog });
  }
  const sigma = num(svg.querySelector("filter feGaussianBlur")?.getAttribute("stdDeviation") ?? null, 4);
  const ref = (u: Element) => defs.get((u.getAttribute("href") ?? u.getAttribute("xlink:href") ?? "").slice(1))!;

  const root = Array.from(svg.children).find((c) => c.tagName === "g")!;
  const swayEl = root.querySelector(":scope > animateTransform[type=translate]");
  const sway = swayEl ? {
    pts: swayEl.getAttribute("values")!.split(";").map((v) => v.trim().split(/\s+/).map(Number) as [number, number]),
    dur: secs(swayEl.getAttribute("dur")),
  } : null;
  const groups = Array.from(root.children).filter((c) => c.tagName === "g");

  // 1) grey resting circuit
  const baseG = groups.find((g) => g.getAttribute("stroke"))!;
  const base: Shape[] = Array.from(baseG.querySelectorAll("use")).map((u) => {
    const r = ref(u);
    return { path: r.path, w: num(u.getAttribute("stroke-width"), 1), cog: r.cog };
  });

  // 2) lit groups: one blurred + one crisp copy, opacity animated
  const lit: Lit[] = [];
  const litG = groups.find((g) => g.getAttribute("fill") === "none" && !g.getAttribute("stroke"));
  for (const g of Array.from(litG?.children ?? []).filter((c) => c.tagName === "g")) {
    const a = anim(g.querySelector(":scope > animate[attributeName=opacity]"));
    const uses = Array.from(g.querySelectorAll("use"));
    const glow = uses.find((u) => u.hasAttribute("filter"));
    const crisp = uses.find((u) => !u.hasAttribute("filter")) ?? uses[0];
    if (!a || !crisp) continue;
    const r = ref(crisp);
    lit.push({ path: r.path, box: r.box, cog: r.cog, anim: a, base: num(g.getAttribute("opacity"), 0.08),
      glowW: glow ? num(glow.getAttribute("stroke-width"), 2.5) : 0, crispW: num(crisp.getAttribute("stroke-width"), 1.1) });
  }

  // 3) energy pulses running along some traces
  const pulses: Pulse[] = [];
  const pulseG = groups.find((g) => g !== baseG && g !== litG);
  for (const p of Array.from(pulseG?.querySelectorAll("path") ?? [])) {
    const a = anim(p.querySelector("animate[attributeName=stroke-dashoffset]"));
    if (!a) continue;
    pulses.push({ path: new Path2D(p.getAttribute("d")!), w: num(p.getAttribute("stroke-width"), 1.6),
      dash: p.getAttribute("stroke-dasharray")!.split(/[\s,]+/).map(Number), anim: a,
      start: num(p.getAttribute("stroke-dashoffset")), alpha: num(p.getAttribute("opacity"), 1), glow: p.hasAttribute("filter") });
  }

  return { vw, vh, base, baseStroke: baseG.getAttribute("stroke") ?? "#a9b1b4", baseAlpha: num(baseG.getAttribute("opacity"), 0.16), lit, pulses, sway, sigma };
}

const GLOW_RES = 0.5; // glow sprites are blurry anyway: half resolution is invisible and 4x cheaper

/**
 * Starts drawing `c` into the two full-viewport canvases: `baseCanvas` holds the grey resting
 * circuit (drawn once, moved by a compositor-only CSS transform for the sway) and `canvas`
 * the lit parts. `color()` returns the current mood colour. With `still`, draws a single frame
 * (reduced motion). Returns stop / redraw functions.
 */
export function runCircuit(baseCanvas: HTMLCanvasElement, canvas: HTMLCanvasElement, c: Circuit, color: () => string, still: boolean) {
  const ctx = canvas.getContext("2d")!;
  let W = 0, H = 0, dpr = 1, s = 1, ox = 0, oy = 0;
  let spriteColor = "", spriteAt = 0;

  const makeSprite = (l: Lit, col: string) => {
    const pad = l.glowW + c.sigma * 3;
    const k = s * dpr * GLOW_RES;
    const bw = l.box.x1 - l.box.x0 + pad * 2, bh = l.box.y1 - l.box.y0 + pad * 2;
    const cv = l.sprite ?? document.createElement("canvas");
    cv.width = Math.max(1, Math.ceil(bw * k)); cv.height = Math.max(1, Math.ceil(bh * k));
    const g = cv.getContext("2d")!;
    // Shadow-only trick: draw the stroke far off-canvas and keep only its blurred shadow
    // (ctx.filter isn't available in Safari; shadowBlur is, and sigma = shadowBlur / 2).
    const far = 10000;
    g.shadowColor = col;
    g.shadowBlur = c.sigma * 2 * k;
    g.shadowOffsetX = far;
    g.setTransform(k, 0, 0, k, -far + (pad - l.box.x0) * k, (pad - l.box.y0) * k);
    g.lineWidth = l.glowW; g.lineCap = "round"; g.lineJoin = "round"; g.strokeStyle = col;
    g.stroke(l.path);
    l.sprite = cv;
  };
  const paintSprites = (col: string) => {
    spriteColor = col; spriteAt = performance.now();
    for (const l of c.lit) if (l.glowW) makeSprite(l, col);
  };

  const layout = () => {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = canvas.clientWidth; H = canvas.clientHeight;
    for (const cv of [canvas, baseCanvas]) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    s = Math.max(W / c.vw, H / c.vh); // preserveAspectRatio="xMidYMid slice"
    ox = (W - c.vw * s) / 2; oy = (H - c.vh * s) / 2;
    // resting circuit (without the cogs, which turn), drawn once
    const b = baseCanvas.getContext("2d")!;
    b.setTransform(s * dpr, 0, 0, s * dpr, ox * dpr, oy * dpr);
    b.globalAlpha = c.baseAlpha;
    b.strokeStyle = c.baseStroke; b.lineCap = "round"; b.lineJoin = "round";
    for (const sh of c.base) if (!sh.cog) { b.lineWidth = sh.w; b.stroke(sh.path); }
    paintSprites(color());
  };

  const cogAt = (cog: Cog, t: number) => {
    const a = (t / cog.dur) * cog.turns * Math.PI * 2;
    ctx.translate(cog.cx, cog.cy); ctx.rotate(a); ctx.translate(-cog.cx, -cog.cy);
  };

  const draw = (t: number) => {
    const sw = c.sway ? swayAt(c.sway, t) : [0, 0];
    baseCanvas.style.transform = `translate3d(${(sw[0] * s).toFixed(2)}px, ${(sw[1] * s).toFixed(2)}px, 0)`;
    const view = () => ctx.setTransform(s * dpr, 0, 0, s * dpr, (ox + sw[0] * s) * dpr, (oy + sw[1] * s) * dpr);
    // The mood colour glides: refresh the glow sprites a few times a second while it moves.
    const col = color();
    if (col !== spriteColor && performance.now() - spriteAt > 150) paintSprites(col);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    // grey cogs of the resting circuit (they turn)
    ctx.strokeStyle = c.baseStroke;
    ctx.globalAlpha = c.baseAlpha;
    for (const sh of c.base) if (sh.cog) { view(); cogAt(sh.cog, t); ctx.lineWidth = sh.w; ctx.stroke(sh.path); }

    // lit parts in the mood colour: cached glow sprite + crisp stroke
    ctx.strokeStyle = col;
    for (const l of c.lit) {
      const a = sample(l.anim, t, l.base);
      if (a < 0.005) continue;
      ctx.globalAlpha = a;
      view();
      if (l.cog) cogAt(l.cog, t);
      if (l.sprite) {
        const pad = l.glowW + c.sigma * 3, k = s * dpr * GLOW_RES;
        ctx.drawImage(l.sprite, l.box.x0 - pad, l.box.y0 - pad, l.sprite.width / k, l.sprite.height / k);
      }
      ctx.lineWidth = l.crispW;
      ctx.stroke(l.path);
    }
    view();
    for (const p of c.pulses) {
      ctx.setLineDash(p.dash);
      ctx.lineDashOffset = sample(p.anim, t, p.start);
      if (p.glow) {
        // soft halo: two wide translucent strokes stand in for the blur on a tiny moving dash
        ctx.globalAlpha = p.alpha * 0.18; ctx.lineWidth = p.w + c.sigma * 2.2; ctx.stroke(p.path);
        ctx.globalAlpha = p.alpha * 0.35; ctx.lineWidth = p.w + c.sigma; ctx.stroke(p.path);
      } else {
        ctx.globalAlpha = p.alpha; ctx.lineWidth = p.w; ctx.stroke(p.path);
      }
    }
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  };

  layout();
  const t0 = performance.now();
  let raf = 0, last = -1;
  const FRAME = 1000 / 30; // the motion is slow: 30 fps is plenty and halves the work
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop);
    if (pageAnimationsPaused() || (last >= 0 && now - last < FRAME - 2)) return;
    last = now;
    draw(Math.max(0, now - t0) / 1000);
  };
  if (still) draw(6); else raf = requestAnimationFrame(loop);

  // Only rebuild when the canvas really changed size (phones fire resize when the URL bar moves).
  let tm = 0;
  const onResize = () => {
    clearTimeout(tm);
    tm = window.setTimeout(() => {
      if (canvas.clientWidth === W && canvas.clientHeight === H && Math.min(2, window.devicePixelRatio || 1) === dpr) return;
      layout(); if (still) draw(6);
    }, 150);
  };
  window.addEventListener("resize", onResize);
  return {
    stop() { cancelAnimationFrame(raf); clearTimeout(tm); window.removeEventListener("resize", onResize); },
    redraw() { if (still) draw(6); },
  };
}

function swayAt(sw: { pts: [number, number][]; dur: number }, t: number): [number, number] {
  const n = sw.pts.length - 1;
  // rAF timestamps can be slightly before t0: keep t positive.
  const f = ((((t % sw.dur) + sw.dur) % sw.dur) / sw.dur) * n, i = Math.min(n - 1, Math.floor(f)), k = f - i;
  return [sw.pts[i][0] + (sw.pts[i + 1][0] - sw.pts[i][0]) * k, sw.pts[i][1] + (sw.pts[i + 1][1] - sw.pts[i][1]) * k];
}
