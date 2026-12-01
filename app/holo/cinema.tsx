"use client";

/**
 * "Plan de cinéma" approach: the splash art becomes a 2.5D shot. A depth map is guessed from the image,
 * a parallax shader moves the camera inside it, with a focus pull, depth of field, floating dust,
 * light rays from the image's own light source and a metallic title. Calm, no flicker.
 */
import * as THREE from "three";
import { sfx } from "../fx";
import { Stage, type StageOpts, holoArt, loadFonts, loadImage, smooth } from "./core";
import { Overlay } from "./scenes";

/* ------------------------------------------------------------------ */
/* Depth guess                                                          */
/* ------------------------------------------------------------------ */

function blur(a: Float32Array, w: number, h: number, r: number, passes = 3) {
  const t = new Float32Array(a.length);
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < h; y++) {
      let s = 0;
      for (let x = -r; x <= r; x++) s += a[y * w + Math.min(w - 1, Math.max(0, x))];
      for (let x = 0; x < w; x++) {
        t[y * w + x] = s / (2 * r + 1);
        s += a[y * w + Math.min(w - 1, x + r + 1)] - a[y * w + Math.max(0, x - r)];
      }
    }
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let y = -r; y <= r; y++) s += t[Math.min(h - 1, Math.max(0, y)) * w + x];
      for (let y = 0; y < h; y++) {
        a[y * w + x] = s / (2 * r + 1);
        s += t[Math.min(h - 1, y + r + 1) * w + x] - t[Math.max(0, y - r) * w + x];
      }
    }
  }
  return a;
}

const norm = (a: Float32Array) => {
  const s = Array.from(a).sort((x, y) => x - y);
  const lo = s[Math.floor(s.length * 0.02)], hi = s[Math.floor(s.length * 0.98)] || 1;
  for (let i = 0; i < a.length; i++) a[i] = Math.min(1, Math.max(0, (a[i] - lo) / (hi - lo || 1)));
  return a;
};

/** Guess a depth map (1 = near) from the art: the detailed, saturated, central subject comes forward. */
export function guessDepth(img: HTMLImageElement) {
  const w = 256, h = Math.max(32, Math.round((256 * img.height) / img.width));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const x2 = c.getContext("2d", { willReadFrequently: true })!;
  x2.drawImage(img, 0, 0, w, h);
  const px = x2.getImageData(0, 0, w, h).data;
  const n = w * h, lum = new Float32Array(n), sat = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const r = px[i * 4] / 255, g = px[i * 4 + 1] / 255, b = px[i * 4 + 2] / 255;
    lum[i] = 0.299 * r + 0.587 * g + 0.114 * b;
    sat[i] = Math.max(r, g, b) - Math.min(r, g, b);
  }
  const soft = blur(lum.slice(), w, h, 2, 2);
  const detail = new Float32Array(n);
  for (let i = 0; i < n; i++) detail[i] = Math.abs(lum[i] - soft[i]);
  norm(blur(detail, w, h, 4));
  norm(blur(sat, w, h, 3));
  const d = new Float32Array(n);
  let sx = 0, sy = 0, sw = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, u = x / w, v = y / h;
    const center = Math.exp(-((u - 0.52) ** 2 / 0.07 + (v - 0.55) ** 2 / 0.22));
    d[i] = 0.42 * center + 0.33 * detail[i] + 0.15 * sat[i] + 0.1 * v;
  }
  norm(blur(d, w, h, 5));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, k = d[i] ** 4;
    sx += k * (x / w); sy += k * (y / h); sw += k;
  }
  // Brightest spot in the upper part: where the light comes from.
  const glow = blur(lum.slice(), w, h, 8);
  let best = -1, lx = 0.5, ly = 0.2;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const s = glow[y * w + x] * (1 - 0.6 * (y / h)) * (1 - 0.5 * d[y * w + x]);
    if (s > best) { best = s; lx = x / w; ly = y / h; }
  }
  const data = new Uint8Array(n * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = Math.round(d[(h - 1 - y) * w + x] * 255), o = (y * w + x) * 4;
    data[o] = data[o + 1] = data[o + 2] = v;
    data[o + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  // Image coordinates with y up (texture space).
  return { tex, subject: new THREE.Vector2(sx / sw, 1 - sy / sw), light: new THREE.Vector2(lx, 1 - ly) };
}

/* ------------------------------------------------------------------ */
/* Shot                                                                 */
/* ------------------------------------------------------------------ */

export const SHOT = {
  vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D map, depth; uniform vec2 uScale, uCenter, uOff, uRes, uBoxC, uBoxH;
    uniform float uZoom, uFocus, uBlur, uExp, uBand, uBoxA;
    varying vec2 vUv;
    vec2 toImg(vec2 s){ return (s - 0.5) * uScale / uZoom + uCenter; }
    void main(){
      vec2 base = toImg(vUv);
      // Parallax with occlusion: march from near to far until the surface is hit.
      vec2 uv = base; float dh = 0.0, tHit = 0.0, tPrev = 1.0;
      for (int i = 0; i <= 40; i++) {
        float t = 1.0 - float(i) / 40.0;
        uv = clamp(base + uOff * (t - 0.5), 0.001, 0.999);
        dh = texture2D(depth, uv).r;
        tHit = t;
        if (dh >= t) break;
        tPrev = t;
      }
      // Refine between the last two steps: no layering.
      float lo = tHit, hi = tPrev;
      for (int j = 0; j < 6; j++) {
        float mid = 0.5 * (lo + hi);
        vec2 u2 = clamp(base + uOff * (mid - 0.5), 0.001, 0.999);
        if (texture2D(depth, u2).r >= mid) lo = mid; else hi = mid;
      }
      uv = clamp(base + uOff * (lo - 0.5), 0.001, 0.999);
      dh = texture2D(depth, uv).r;
      // Depth of field.
      float coc = clamp(abs(dh - uFocus) * uBlur, 0.0, 1.0);
      vec3 col = texture2D(map, uv).rgb;
      if (coc > 0.02) {
        vec3 acc = col; float r = coc * 0.011;
        for (int k = 0; k < 12; k++) {
          float a = float(k) * 2.39996, rr = sqrt((float(k) + 0.5) / 12.0);
          acc += texture2D(map, clamp(uv + vec2(cos(a), sin(a)) * rr * r * vec2(1.0, 1.7), 0.001, 0.999)).rgb;
        }
        col = acc / 13.0;
      }
      // Grade: deep teal shadows, warm highlights, gentle contrast.
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(col * vec3(0.88, 1.0, 1.1), col * vec3(1.06, 1.0, 0.93), smoothstep(0.15, 0.7, l));
      col = mix(vec3(l), col, 1.08);
      col = col * col * (3.0 - 2.0 * col) * 0.35 + col * 0.65;
      col *= uExp;
      // Autofocus brackets locking on the subject.
      vec2 p = (vUv - uBoxC) * uRes, hb = uBoxH * uRes;
      vec2 q = abs(p) - hb;
      float edge = max(q.x, q.y);
      float onLine = 1.0 - smoothstep(0.6, 1.6, abs(edge));
      vec2 cornerD = hb - abs(p);
      float corner = step(min(cornerD.x, cornerD.y), -2.0) + step(cornerD.x, 22.0) * step(cornerD.y, 22.0);
      col += vec3(0.75, 0.95, 1.0) * onLine * min(1.0, corner) * uBoxA * 0.9;
      // Letterbox.
      float bar = smoothstep(uBand, uBand + 0.0015, abs(vUv.y - 0.5));
      col = mix(col, vec3(0.0), bar);
      gl_FragColor = vec4(col, 1.0);
    }`,
};

export const DUST = {
  vertexShader: /* glsl */ `
    attribute float aSeed; uniform float uTime, uFocusZ, uPx; uniform vec2 uOffS; varying float vA, vB;
    void main(){
      vec3 p = position;
      p.y = mod(p.y + uTime * (0.03 + aSeed * 0.04) + 1.2, 2.4) - 1.2;
      p.x += sin(uTime * 0.3 + aSeed * 40.0) * 0.05;
      p.xy += uOffS * p.z * 1.4;
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      float b = clamp(abs(p.z - uFocusZ) * 2.2, 0.0, 1.0);
      vB = b;
      vA = (0.25 + 0.75 * fract(aSeed * 7.31)) * (1.0 - b * 0.6) * smoothstep(1.2, 0.9, abs(p.y));
      gl_PointSize = (0.005 + b * 0.05 + aSeed * 0.004) * uPx / -mv.z;
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: /* glsl */ `
    uniform float uOn, uBand, uResY; varying float vA, vB;
    void main(){
      if (abs(gl_FragCoord.y / uResY - 0.5) > uBand) discard;
      float r = length(gl_PointCoord - 0.5) * 2.0;
      float disc = mix(1.0 - smoothstep(0.2, 1.0, r), (1.0 - smoothstep(0.85, 1.0, r)) * (0.55 + 0.45 * r), vB);
      gl_FragColor = vec4(vec3(1.0, 0.82, 0.55) * disc * vA * uOn * mix(1.0, 0.35, vB), 1.0);
    }`,
};

export const TITLE = {
  vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D map; uniform float uReveal, uSweep, uOn; varying vec2 vUv;
    void main(){
      vec4 t = texture2D(map, vUv);
      float wipe = smoothstep(uReveal * 1.2 - 0.2, uReveal * 1.2, vUv.x + (1.0 - vUv.y) * 0.08);
      float shown = 1.0 - wipe;
      float band = exp(-pow((vUv.x - vUv.y * 0.25 - uSweep) * 7.0, 2.0));
      vec3 col = t.rgb + vec3(1.0, 0.95, 0.85) * band * t.a * 0.9;
      gl_FragColor = vec4(col * shown * uOn, t.a * shown * uOn);
    }`,
};

export function titleTexture(lines: { text: string; font: string; size: number; spacing: number; gold?: boolean; color?: string }[], width: number) {
  const pad = 40;
  const hgt = lines.reduce((s, l) => s + l.size * 1.25, 0) + pad * 2;
  const c = document.createElement("canvas");
  c.width = width;
  c.height = Math.ceil(hgt);
  const x = c.getContext("2d")!;
  let y = pad;
  for (const l of lines) {
    x.font = `${l.font} ${l.size}px ${l.gold ? "Orbitron" : "'Exo 2'"}, sans-serif`;
    (x as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${l.spacing}px`;
    x.textAlign = "center";
    x.textBaseline = "top";
    let size = l.size;
    while (x.measureText(l.text).width > width - pad * 2 && size > 10) {
      size *= 0.92;
      x.font = `${l.font} ${size}px ${l.gold ? "Orbitron" : "'Exo 2'"}, sans-serif`;
    }
    const ty = y + (l.size - size) / 2;
    if (l.gold) {
      const g = x.createLinearGradient(0, ty, 0, ty + size);
      g.addColorStop(0, "#fff6d8");
      g.addColorStop(0.45, "#f3cf7a");
      g.addColorStop(0.55, "#c8913a");
      g.addColorStop(1, "#8a5a1e");
      x.shadowColor = "rgba(255, 190, 90, 0.45)";
      x.shadowBlur = size * 0.25;
      x.fillStyle = g;
      x.fillText(l.text, width / 2, ty);
      x.shadowBlur = 0;
      x.lineWidth = Math.max(1, size * 0.012);
      x.strokeStyle = "rgba(255, 240, 200, 0.8)";
      x.strokeText(l.text, width / 2, ty);
    } else {
      x.shadowColor = "rgba(0, 0, 0, 0.7)";
      x.shadowBlur = 16;
      x.fillStyle = l.color ?? "#f4f1ea";
      x.fillText(l.text, width / 2, ty);
    }
    y += l.size * 1.25;
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return { tex, aspect: c.width / c.height };
}

export const KILLS = {
  vertexShader: TITLE.vertexShader,
  fragmentShader: /* glsl */ `
    uniform float uCount, uOn; varying vec2 vUv;
    void main(){
      vec3 col = vec3(0.0); float a = 0.0;
      for (int i = 0; i < 5; i++) {
        vec2 c = vec2(0.1 + float(i) * 0.2, 0.5);
        vec2 d = abs((vUv - c) * vec2(5.0, 1.0));
        float dia = d.x + d.y;
        float lit = clamp(uCount - float(i), 0.0, 1.0);
        float shape = 1.0 - smoothstep(0.22, 0.26, dia);
        float rim = (1.0 - smoothstep(0.02, 0.05, abs(dia - 0.3))) * 0.5;
        float glow = exp(-dia * 5.0) * lit;
        col += vec3(1.0, 0.8, 0.45) * (shape * mix(0.12, 1.2, lit) + rim + glow * 0.6);
        a = max(a, max(shape, rim));
      }
      gl_FragColor = vec4(col * uOn, a * uOn);
    }`,
};

class CinemaStage extends Stage {
  private shot = new THREE.ShaderMaterial({
    ...SHOT,
    uniforms: {
      map: { value: null }, depth: { value: null }, uScale: { value: new THREE.Vector2(1, 1) }, uCenter: { value: new THREE.Vector2(0.5, 0.5) },
      uOff: { value: new THREE.Vector2() }, uRes: { value: new THREE.Vector2(1, 1) }, uBoxC: { value: new THREE.Vector2(0.5, 0.5) }, uBoxH: { value: new THREE.Vector2(0.1, 0.1) },
      uZoom: { value: 1 }, uFocus: { value: 0.1 }, uBlur: { value: 3 }, uExp: { value: 0 }, uBand: { value: 0 }, uBoxA: { value: 0 },
    },
    depthWrite: false,
  });
  private plane = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.shot);
  private dust: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private title?: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private sub?: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private kills = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.12), new THREE.ShaderMaterial({ ...KILLS, uniforms: { uCount: { value: 0 }, uOn: { value: 0 } }, transparent: true, depthWrite: false }));
  private imgAspect = 16 / 9;
  private subject = new THREE.Vector2(0.5, 0.5);
  private light = new THREE.Vector2(0.5, 0.8);
  private ready = -1;
  private D = 1;
  private a = 1;

  constructor(canvas: HTMLCanvasElement, private o: { champ: string; champName: string; player: string }, opts: StageOpts) {
    super(canvas, { autoExit: 10.5, outro: 1.6, ...opts });
    this.scene.fog = null;
    this.bloom.strength = 0.35;
    this.bloom.threshold = 0.8;
    this.final.uniforms.uVignette.value = 0.7;
    const N = 240, pos = new Float32Array(N * 3), seed = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (Math.random() * 2 - 1) * 2.2;
      pos[i * 3 + 1] = Math.random() * 2.4 - 1.2;
      pos[i * 3 + 2] = Math.random() * 1.3 - 0.3;
      seed[i] = Math.random();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
    this.dust = new THREE.Points(g, new THREE.ShaderMaterial({
      ...DUST,
      uniforms: { uTime: { value: 0 }, uFocusZ: { value: 0 }, uPx: { value: 1 }, uOffS: { value: new THREE.Vector2() }, uOn: { value: 0 }, uBand: { value: 0.5 }, uResY: { value: 1 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.kills.position.z = 0.03;
    this.scene.add(this.plane, this.dust, this.kills);
    this.load();
    this.start();
  }

  private async load() {
    const [img] = await Promise.all([loadImage(holoArt(this.o.champ)), loadFonts()]);
    if (this.disposed) return;
    if (img) {
      const tex = new THREE.Texture(img);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.needsUpdate = true;
      const d = guessDepth(img);
      this.shot.uniforms.map.value = tex;
      this.shot.uniforms.depth.value = d.tex;
      this.imgAspect = img.width / img.height;
      this.subject.copy(d.subject);
      this.light.copy(d.light);
    }
    const mk = (t: ReturnType<typeof titleTexture>, z: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(t.aspect, 1), new THREE.ShaderMaterial({
        ...TITLE, uniforms: { map: { value: t.tex }, uReveal: { value: 0 }, uSweep: { value: -1 }, uOn: { value: 1 } }, transparent: true, depthWrite: false,
      }));
      m.position.z = z;
      this.scene.add(m);
      return m;
    };
    this.title = mk(titleTexture([{ text: "PENTAKILL", font: "900", size: 220, spacing: 40, gold: true }], 2400), 0.05);
    this.sub = mk(titleTexture([
      { text: this.o.player.toUpperCase(), font: "700", size: 96, spacing: 22 },
      { text: `${this.o.champName}  ·  5 éliminations d'affilée`, font: "500", size: 56, spacing: 6, color: "#e9d6a8" },
    ], 2000), 0.04);
    this.ready = this.now();
    this.layout();
  }

  protected layout() {
    this.a = this.camera.aspect;
    this.D = 1 / this.halfV;
    this.plane.scale.set(this.a, 1, 1);
    this.camera.position.set(0, 0, this.D);
    this.camera.lookAt(0, 0, 0);
    const s = this.shot.uniforms.uScale.value as THREE.Vector2;
    if (this.a > this.imgAspect) s.set(1, this.imgAspect / this.a);
    else s.set(this.a / this.imgAspect, 1);
    (this.shot.uniforms.uRes.value as THREE.Vector2).set(this.w, this.h);
    this.dust.material.uniforms.uPx.value = this.pointScale;
    const viewW = 2 * this.a;
    const tw = Math.min(viewW * 0.86, 2.3);
    if (this.title) this.title.scale.setScalar(tw / (this.title.geometry.parameters.width));
    if (this.sub) this.sub.scale.setScalar(Math.min(viewW * 0.84, 1.7) / this.sub.geometry.parameters.width);
    this.kills.scale.setScalar(Math.min(viewW * 0.5, 0.75));
  }

  protected update(t: number, out: number, fade: number) {
    const u = this.shot.uniforms;
    const r = this.ready < 0 ? -1 : t - this.ready;
    const loaded = r >= 0;
    const wide = this.a > 1.3;

    // Letterbox opens from a thin line, the image fades in.
    const open = smooth(0.1, 1.4, r);
    u.uBand.value = wide ? (0.004 + open * (0.5 * Math.min(1, this.a / 2.25) - 0.004)) : 0.004 + open * 0.5;
    u.uExp.value = 1.12 * (loaded ? smooth(0.2, 1.6, r) : 0) * fade * (1 + 0.08 * Math.exp(-Math.max(0, r - 3.2) * 2) * (r > 3.2 ? 1 : 0));

    // Slow dolly push-in with a lateral glide: the subject slides against the background.
    const k = Math.max(0, r);
    u.uZoom.value = 1.04 + k * 0.012 + out * 0.03;
    const glide = smooth(0, 10, k);
    (u.uOff.value as THREE.Vector2).set(0.05 - glide * 0.1 + Math.sin(k * 0.4) * 0.006, 0.012 * Math.sin(k * 0.3));
    // Crop centred on the subject when the screen is narrower than the art.
    const sc = u.uScale.value as THREE.Vector2, z = u.uZoom.value as number;
    const hx = (0.5 * sc.x) / z, hy = (0.5 * sc.y) / z;
    const cx = THREE.MathUtils.clamp(THREE.MathUtils.lerp(0.5, this.subject.x, 0.85), hx, 1 - hx);
    const cy = THREE.MathUtils.clamp(THREE.MathUtils.lerp(0.5, this.subject.y, 0.4), hy, 1 - hy);
    (u.uCenter.value as THREE.Vector2).set(cx, cy);

    // Focus pull: background first, then the champion snaps into focus.
    const pull = smooth(1.0, 2.6, r);
    u.uFocus.value = THREE.MathUtils.lerp(0.15, 0.92, pull);
    u.uBlur.value = THREE.MathUtils.lerp(2.2, 1.25, pull) + smooth(4.5, 6, r) * 0.4;

    // Autofocus brackets.
    const toScreen = (p: THREE.Vector2) => new THREE.Vector2((p.x - cx) * z / sc.x + 0.5, (p.y - cy) * z / sc.y + 0.5);
    const sp = toScreen(this.subject);
    const lock = smooth(1.0, 2.4, r);
    (u.uBoxC.value as THREE.Vector2).set(THREE.MathUtils.clamp(sp.x, 0.25, 0.75), THREE.MathUtils.clamp(sp.y, 0.35, 0.7));
    const bw = THREE.MathUtils.lerp(0.36, 0.14, lock);
    (u.uBoxH.value as THREE.Vector2).set(bw / Math.max(1, this.a / 1.4), bw * 1.25);
    u.uBoxA.value = loaded ? smooth(0.7, 1.1, r) * (1 - smooth(2.6, 3.2, r)) * fade : 0;
    if (loaded && r > 2.3) this.once("focus", () => sfx.vote());

    // Light rays from the image's own light source.
    const lp = toScreen(this.light);
    (this.rays.uniforms.uLight.value as THREE.Vector2).set(lp.x, lp.y);
    this.rays.uniforms.uStrength.value = loaded ? smooth(1.2, 3.5, r) * 0.55 * fade : 0;

    // Dust.
    const dm = this.dust.material.uniforms;
    dm.uTime.value = t;
    dm.uFocusZ.value = THREE.MathUtils.lerp(-0.4, 0.6, pull);
    (dm.uOffS.value as THREE.Vector2).copy(u.uOff.value as THREE.Vector2);
    dm.uOn.value = smooth(0.8, 2.2, r) * fade * 0.8;
    dm.uBand.value = u.uBand.value;
    dm.uResY.value = this.h * this.renderer.getPixelRatio();

    // Five kills light up, then the title.
    const kc = r >= 0 ? (r - 2.9) / 0.32 : 0;
    const km = this.kills.material.uniforms;
    km.uCount.value = Math.max(0, Math.min(5, kc + 1));
    km.uOn.value = smooth(2.6, 3.0, r) * fade;
    for (let i = 0; i < 5; i++) if (r >= 2.9 + i * 0.32) this.once(`kill${i}`, () => sfx.pip(i));
    this.kills.position.y = wide ? -0.72 : -0.68;

    const tT = r - 4.6;
    if (this.title && this.sub) {
      const tm = this.title.material.uniforms, sm = this.sub.material.uniforms;
      tm.uReveal.value = smooth(0, 1.1, tT);
      tm.uSweep.value = tT < 0 ? -1 : -0.3 + ((tT - 0.6) * 0.45) % 2.4;
      tm.uOn.value = fade;
      this.title.position.y = wide ? -0.32 : -0.28;
      this.title.scale.setScalar((Math.min(2 * this.a * 0.86, 2.3) / this.title.geometry.parameters.width) * (1.04 - smooth(0, 3, tT) * 0.04));
      sm.uReveal.value = smooth(0.7, 1.7, tT);
      sm.uSweep.value = -1;
      sm.uOn.value = fade * 0.95;
      this.sub.position.y = wide ? -0.56 : -0.5;
      if (tT >= 0) this.once("title", () => sfx.impact());
    }
  }
}

export function CinemaPentakill({ champ, champName, player, onClose }: { champ: string; champName: string; player: string; onClose: () => void }) {
  return <Overlay label={`Pentakill de ${player} avec ${champName}`} onClose={onClose} make={(c, o) => new CinemaStage(c, { champ, champName, player }, o)} />;
}
