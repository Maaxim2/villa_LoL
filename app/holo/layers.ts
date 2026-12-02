/**
 * Real 2.5D: the champion is cut out with a precomputed mask (public/masks), the background behind it is
 * rebuilt, and the two layers slide at different speeds as rigid planes. Nothing is warped.
 */
import * as THREE from "three";
import { loadImage } from "./core";

type Index = Record<string, number[]>;
let indexP: Promise<Index> | undefined;
const index = () => (indexP ??= fetch("/masks/index.json").then((r) => (r.ok ? r.json() : {})).catch(() => ({})) as Promise<Index>);

/** 16 × 9 average colours of the art, to check the mask was made from this exact image. */
function fingerprint(img: HTMLImageElement) {
  const c = document.createElement("canvas");
  c.width = 160;
  c.height = 90;
  const x = c.getContext("2d", { willReadFrequently: true })!;
  x.drawImage(img, 0, 0, 160, 90);
  const d = x.getImageData(0, 0, 160, 90).data, out: number[] = [];
  for (let by = 0; by < 9; by++) for (let bx = 0; bx < 16; bx++) {
    const s = [0, 0, 0];
    for (let y = 0; y < 10; y++) for (let xx = 0; xx < 10; xx++) {
      const o = ((by * 10 + y) * 160 + bx * 10 + xx) * 4;
      s[0] += d[o]; s[1] += d[o + 1]; s[2] += d[o + 2];
    }
    out.push(s[0] / 100, s[1] / 100, s[2] / 100);
  }
  return out;
}

function boxBlur(a: Float32Array, w: number, h: number, ch: number, r: number) {
  const t = new Float32Array(a.length);
  for (let y = 0; y < h; y++) for (let k = 0; k < ch; k++) {
    let s = 0;
    for (let x = -r; x <= r; x++) s += a[(y * w + Math.min(w - 1, Math.max(0, x))) * ch + k];
    for (let x = 0; x < w; x++) {
      t[(y * w + x) * ch + k] = s / (2 * r + 1);
      s += a[(y * w + Math.min(w - 1, x + r + 1)) * ch + k] - a[(y * w + Math.max(0, x - r)) * ch + k];
    }
  }
  for (let x = 0; x < w; x++) for (let k = 0; k < ch; k++) {
    let s = 0;
    for (let y = -r; y <= r; y++) s += t[(Math.min(h - 1, Math.max(0, y)) * w + x) * ch + k];
    for (let y = 0; y < h; y++) {
      a[(y * w + x) * ch + k] = s / (2 * r + 1);
      s += t[(Math.min(h - 1, y + r + 1) * w + x) * ch + k] - t[(Math.max(0, y - r) * w + x) * ch + k];
    }
  }
  return a;
}

/** Background plate: the hole left by the champion is filled from its surroundings (normalised blur). */
function fillPlate(img: HTMLImageElement, mask: HTMLImageElement) {
  const w = 320, h = Math.round((320 * img.height) / img.width);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const x = c.getContext("2d", { willReadFrequently: true })!;
  x.drawImage(img, 0, 0, w, h);
  const col = x.getImageData(0, 0, w, h).data;
  x.clearRect(0, 0, w, h);
  x.drawImage(mask, 0, 0, w, h);
  const mk = x.getImageData(0, 0, w, h).data;
  const n = w * h;
  // Grow the mask a little: the soft edge of the champion must not bleed into the plate.
  let m = new Float32Array(n);
  for (let i = 0; i < n; i++) m[i] = mk[i * 4] / 255;
  const grown = new Float32Array(n);
  const R = 4;
  for (let y = 0; y < h; y++) for (let xx = 0; xx < w; xx++) {
    let v = 0;
    for (let dy = -R; dy <= R; dy += 2) for (let dx = -R; dx <= R; dx += 2) {
      const yy = Math.min(h - 1, Math.max(0, y + dy)), x2 = Math.min(w - 1, Math.max(0, xx + dx));
      v = Math.max(v, m[yy * w + x2]);
    }
    grown[y * w + xx] = v;
  }
  m = grown;
  const out = new Float32Array(n * 3), have = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const k = m[i] < 0.08 ? 1 : 0;
    have[i] = k;
    for (let j = 0; j < 3; j++) out[i * 3 + j] = (col[i * 4 + j] / 255) * k;
  }
  // Fill from small to large radius so nearby colours win.
  for (const r of [3, 6, 12, 24, 48, 96]) {
    const cw = boxBlur(out.slice(), w, h, 3, r), ww = boxBlur(have.slice(), w, h, 1, r);
    for (let i = 0; i < n; i++) {
      if (have[i] >= 0.999 || ww[i] < 1e-4) continue;
      const add = (1 - have[i]) * Math.min(1, ww[i] * 3);
      for (let j = 0; j < 3; j++) out[i * 3 + j] += (cw[i * 3 + j] / ww[i]) * add;
      have[i] += add;
    }
  }
  for (let i = 0; i < n; i++) if (have[i] > 1e-4) for (let j = 0; j < 3; j++) out[i * 3 + j] /= have[i];
  boxBlur(out, w, h, 3, 1);
  const data = new Uint8Array(n * 4);
  for (let y = 0; y < h; y++) for (let xx = 0; xx < w; xx++) {
    const i = y * w + xx, o = ((h - 1 - y) * w + xx) * 4;
    for (let j = 0; j < 3; j++) data[o + j] = Math.round(Math.min(1, out[i * 3 + j]) * 255);
    data[o + 3] = Math.round(m[i] * 255);
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  // Centre of the champion, texture space (y up).
  let sx = 0, sy = 0, sw = 0;
  for (let y = 0; y < h; y++) for (let xx = 0; xx < w; xx++) {
    const k = mk[(y * w + xx) * 4] / 255;
    sx += k * xx; sy += k * y; sw += k;
  }
  const subject = sw > n * 0.01 ? new THREE.Vector2(sx / sw / w, 1 - sy / sw / h) : new THREE.Vector2(0.5, 0.5);
  return { tex, subject };
}

export type Layers = { mask: THREE.Texture; fill: THREE.DataTexture; subject: THREE.Vector2 };

/** The precomputed mask for this art, if it was made from this exact image. */
async function maskFor(champ: string, img: HTMLImageElement) {
  const idx = await index();
  const ref = idx[champ];
  if (!ref) return undefined;
  const fp = fingerprint(img);
  let diff = 0;
  for (let i = 0; i < fp.length; i++) diff += Math.abs(fp[i] - ref[i]);
  if (diff / fp.length > 14) return undefined;
  return loadImage(`/masks/${encodeURIComponent(champ)}.webp`);
}

/** edges: which sides of the cut-out touch the frame of the art (the champion is cut off there). */
export type Cutout = { url: string; aspect: number; subject: { x: number; y: number }; edges: { l: boolean; r: boolean; t: boolean; b: boolean } };

/** The champion alone, cropped to its outline, as an image URL with transparency (for DOM effects). */
export async function loadCutout(champ: string, img: HTMLImageElement): Promise<Cutout | undefined> {
  const m = await maskFor(champ, img);
  if (!m) return undefined;
  const w = Math.min(1280, img.width), h = Math.round((w * img.height) / img.width);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const x = c.getContext("2d", { willReadFrequently: true })!;
  x.drawImage(m, 0, 0, w, h);
  const mk = x.getImageData(0, 0, w, h).data;
  x.clearRect(0, 0, w, h);
  x.drawImage(img, 0, 0, w, h);
  const px = x.getImageData(0, 0, w, h);
  let x0 = w, y0 = h, x1 = 0, y1 = 0, sx = 0, sy = 0, sw = 0;
  for (let y = 0; y < h; y++) for (let xx = 0; xx < w; xx++) {
    const o = (y * w + xx) * 4, a = mk[o];
    px.data[o + 3] = a;
    if (a > 40) {
      if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (y < y0) y0 = y; if (y > y1) y1 = y;
      sx += xx; sy += y; sw++;
    }
  }
  if (sw < w * h * 0.01) return undefined;
  x.putImageData(px, 0, 0);
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1;
  const o = document.createElement("canvas");
  o.width = cw;
  o.height = ch;
  o.getContext("2d")!.drawImage(c, x0, y0, cw, ch, 0, 0, cw, ch);
  const blob = await new Promise<Blob | null>((r) => o.toBlob(r, "image/png"));
  if (!blob) return undefined;
  const e = Math.round(w * 0.01);
  const edges = { l: x0 <= e, r: x1 >= w - 1 - e, t: y0 <= e, b: y1 >= h - 1 - e };
  return { url: URL.createObjectURL(blob), aspect: cw / ch, subject: { x: sx / sw / w, y: sy / sw / h }, edges };
}

/** The champion cut-out for this art, or undefined if we have none that matches it. */
export async function loadLayers(champ: string, img: HTMLImageElement): Promise<Layers | undefined> {
  const m = await maskFor(champ, img);
  if (!m) return undefined;
  const mask = new THREE.Texture(m);
  mask.colorSpace = THREE.NoColorSpace;
  mask.minFilter = THREE.LinearFilter;
  mask.generateMipmaps = false;
  mask.needsUpdate = true;
  const { tex, subject } = fillPlate(img, m);
  return { mask, fill: tex, subject };
}

/** Two rigid layers: the rebuilt background, and the champion in front. */
export const LAYERS = {
  vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D map, mask, fill; uniform vec2 uScale, uCenter, uRes, uBoxC, uBoxH, uBgOff, uFgOff, uLightDir;
    uniform float uHasMask, uBgZoom, uFgZoom, uBgBlur, uFgBlur, uExp, uBand, uBoxA, uRim;
    varying vec2 vUv;
    vec2 cover(vec2 s, float z, vec2 off){ return clamp((s - 0.5) * uScale / z + uCenter + off, 0.001, 0.999); }
    vec3 plate(vec2 uv){
      vec3 c = texture2D(map, uv).rgb;
      if (uHasMask < 0.5) return c;
      vec4 f = texture2D(fill, uv);
      return mix(c, f.rgb, smoothstep(0.04, 0.35, f.a));
    }
    void main(){
      vec2 bu = cover(vUv, uBgZoom, uBgOff);
      vec3 bg = plate(bu);
      if (uBgBlur > 0.01) {
        vec3 acc = bg; float r = uBgBlur * 0.012;
        for (int k = 0; k < 16; k++) {
          float a = float(k) * 2.39996, rr = sqrt((float(k) + 0.5) / 16.0);
          acc += plate(clamp(bu + vec2(cos(a), sin(a)) * rr * r * vec2(1.0, 1.7), 0.001, 0.999));
        }
        bg = acc / 17.0;
      }
      vec3 col = bg;
      if (uHasMask > 0.5) {
        vec2 fu = cover(vUv, uFgZoom, uFgOff);
        vec3 fg = texture2D(map, fu).rgb; float al = texture2D(mask, fu).r;
        if (uFgBlur > 0.01) {
          vec3 acc = fg; float aa = al; float r = uFgBlur * 0.012;
          for (int k = 0; k < 12; k++) {
            float a = float(k) * 2.39996, rr = sqrt((float(k) + 0.5) / 12.0);
            vec2 q = clamp(fu + vec2(cos(a), sin(a)) * rr * r * vec2(1.0, 1.7), 0.001, 0.999);
            acc += texture2D(map, q).rgb; aa += texture2D(mask, q).r;
          }
          fg = acc / 13.0; al = aa / 13.0;
        }
        al = smoothstep(0.1, 0.9, al);
        // Rim light on the edge facing the light.
        vec2 px = 1.5 / vec2(640.0, 378.0);
        float gx = texture2D(mask, fu + vec2(px.x, 0.0)).r - texture2D(mask, fu - vec2(px.x, 0.0)).r;
        float gy = texture2D(mask, fu + vec2(0.0, px.y)).r - texture2D(mask, fu - vec2(0.0, px.y)).r;
        float rim = clamp(dot(-vec2(gx, gy), uLightDir) * 1.2, 0.0, 1.0) * al;
        fg += vec3(1.0, 0.85, 0.6) * rim * uRim;
        // A faint shadow of the champion on the plate behind.
        float sh = texture2D(mask, cover(vUv - uLightDir * 0.012, uFgZoom, uFgOff)).r;
        col = bg * (1.0 - sh * 0.25 * (1.0 - al));
        col = mix(col, fg, al);
      }
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(col * vec3(0.9, 1.0, 1.08), col * vec3(1.05, 1.0, 0.94), smoothstep(0.15, 0.7, l));
      col = col * col * (3.0 - 2.0 * col) * 0.3 + col * 0.7;
      col *= uExp;
      vec2 p = (vUv - uBoxC) * uRes, hb = uBoxH * uRes;
      vec2 q = abs(p) - hb;
      float edge = max(q.x, q.y);
      float onLine = 1.0 - smoothstep(0.6, 1.6, abs(edge));
      vec2 cornerD = hb - abs(p);
      float corner = step(cornerD.x, 22.0) * step(cornerD.y, 22.0);
      col += vec3(0.85, 0.95, 1.0) * onLine * corner * uBoxA * 0.9;
      float bar = smoothstep(uBand, uBand + 0.0015, abs(vUv.y - 0.5));
      col = mix(col, vec3(0.0), bar);
      gl_FragColor = vec4(col, 1.0);
    }`,
};
