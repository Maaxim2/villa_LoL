"use client";

/**
 * Three more pentakill approaches for the labo, each totally different:
 * shattering glass, molten gold and particle disintegration. Same captions, same calm pace.
 */
import * as THREE from "three";
import { sfx } from "../fx";
import { Stage, type StageOpts, holoArt, loadFonts, loadImage, smooth } from "./core";
import { DUST, KILLS, SHOT, TITLE, guessDepth, titleTexture } from "./cinema";
import { Overlay } from "./scenes";

type Props = { champ: string; champName: string; player: string };

const NOISE = /* glsl */ `
  float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
`;

const COVER = /* glsl */ `
  uniform vec2 uScale, uCenter; uniform float uZoom;
  vec2 cover(vec2 s){ return clamp((s - 0.5) * uScale / uZoom + uCenter, 0.001, 0.999); }
`;

function artTexture(img: HTMLImageElement, r: THREE.WebGLRenderer) {
  const tex = new THREE.Texture(img);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = r.capabilities.getMaxAnisotropy();
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/** Cover-fit uniforms (screen uv → image uv) centred on the subject. */
function coverFit(u: Record<string, THREE.IUniform>, a: number, imgAspect: number, zoom: number, subject: THREE.Vector2, pull = 0.85) {
  const s = u.uScale.value as THREE.Vector2;
  if (a > imgAspect) s.set(1, imgAspect / a);
  else s.set(a / imgAspect, 1);
  u.uZoom.value = zoom;
  const hx = (0.5 * s.x) / zoom, hy = (0.5 * s.y) / zoom;
  (u.uCenter.value as THREE.Vector2).set(
    THREE.MathUtils.clamp(THREE.MathUtils.lerp(0.5, subject.x, pull), hx, 1 - hx),
    THREE.MathUtils.clamp(THREE.MathUtils.lerp(0.5, subject.y, 0.4), hy, 1 - hy),
  );
}

/* ------------------------------------------------------------------ */
/* Captions: five kill diamonds, the title, the player                  */
/* ------------------------------------------------------------------ */

class Captions {
  kills = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.12), new THREE.ShaderMaterial({ ...KILLS, uniforms: { uCount: { value: 0 }, uOn: { value: 0 } }, transparent: true, depthWrite: false, depthTest: false }));
  title?: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  sub?: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private fired = new Set<string>();

  constructor(private scene: THREE.Scene) {
    this.kills.position.z = 0.3;
    this.kills.renderOrder = 10;
    scene.add(this.kills);
  }

  load(p: Props, withTitle: boolean) {
    const mk = (t: ReturnType<typeof titleTexture>, z: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(t.aspect, 1), new THREE.ShaderMaterial({
        ...TITLE, uniforms: { map: { value: t.tex }, uReveal: { value: 0 }, uSweep: { value: -1 }, uOn: { value: 1 } }, transparent: true, depthWrite: false, depthTest: false,
      }));
      m.position.z = z;
      m.renderOrder = 10;
      this.scene.add(m);
      return m;
    };
    if (withTitle) this.title = mk(titleTexture([{ text: "PENTAKILL", font: "900", size: 220, spacing: 40, gold: true }], 2400), 0.32);
    this.sub = mk(titleTexture([
      { text: p.player.toUpperCase(), font: "700", size: 96, spacing: 22 },
      { text: `${p.champName}  ·  5 éliminations d'affilée`, font: "500", size: 56, spacing: 6, color: "#e9d6a8" },
    ], 2000), 0.31);
  }

  /** count: kills lit (0..5). titleT / subT: seconds since each appeared. */
  update(a: number, o: { count: number; killsOn: number; titleT: number; subT: number; fade: number; titleY: number; subY: number; killsY: number }) {
    const viewW = 2 * a;
    const km = this.kills.material.uniforms;
    km.uCount.value = o.count;
    km.uOn.value = o.killsOn * o.fade;
    this.kills.scale.setScalar(Math.min(viewW * 0.5, 0.75));
    this.kills.position.y = o.killsY;
    for (let i = 0; i < 5; i++) if (o.count >= i + 0.5) this.once(`k${i}`, () => sfx.pip(i));
    if (this.title) {
      const u = this.title.material.uniforms;
      u.uReveal.value = smooth(0, 1.1, o.titleT);
      u.uSweep.value = o.titleT < 0 ? -1 : -0.3 + ((o.titleT - 0.6) * 0.45) % 2.4;
      u.uOn.value = o.fade;
      this.title.position.y = o.titleY;
      this.title.scale.setScalar(Math.min(Math.min(viewW * 0.86, 2.3) / this.title.geometry.parameters.width, 0.5) * (1.04 - smooth(0, 3, o.titleT) * 0.04));
    }
    if (this.sub) {
      const u = this.sub.material.uniforms;
      u.uReveal.value = smooth(0, 1, o.subT);
      u.uOn.value = o.fade * 0.95;
      this.sub.position.y = o.subY;
      this.sub.scale.setScalar(Math.min(Math.min(viewW * 0.84, 1.7) / this.sub.geometry.parameters.width, 0.3));
    }
  }

  private once(k: string, f: () => void) {
    if (!this.fired.has(k)) { this.fired.add(k); f(); }
  }
}

/** Base for full-frame scenes: camera looks at a 2a × 2 view at z = 0. */
abstract class FrameStage extends Stage {
  protected a = 1;
  protected D = 1;
  protected ready = -1;
  protected imgAspect = 16 / 9;
  protected subject = new THREE.Vector2(0.5, 0.5);
  protected caps = new Captions(this.scene);

  constructor(canvas: HTMLCanvasElement, protected p: Props, opts: StageOpts) {
    super(canvas, opts);
    this.scene.fog = null;
    this.bloom.strength = 0.4;
    this.bloom.threshold = 0.78;
    this.final.uniforms.uVignette.value = 0.7;
  }

  protected async loadArt() {
    const [img] = await Promise.all([loadImage(holoArt(this.p.champ)), loadFonts()]);
    if (this.disposed) return undefined;
    if (img) this.imgAspect = img.width / img.height;
    return img;
  }

  protected layout() {
    this.a = this.camera.aspect;
    this.D = 1 / this.halfV;
    this.camera.position.set(0, 0, this.D);
    this.camera.lookAt(0, 0, 0);
  }

  protected r(t: number) { return this.ready < 0 ? -1 : t - this.ready; }
}

/* ------------------------------------------------------------------ */
/* 2. Shattering glass                                                   */
/* ------------------------------------------------------------------ */

const SHARDS = {
  vertexShader: /* glsl */ `
    attribute vec3 aCenter, aBary; attribute float aSeed;
    uniform float uE, uA; uniform vec2 uBurst;
    varying vec2 vS; varying vec3 vBary, vN; varying float vSeed, vZ; varying vec2 vC;
    mat3 rot(vec3 ax, float an){ float s = sin(an), c = cos(an), oc = 1.0 - c;
      return mat3(oc*ax.x*ax.x + c, oc*ax.x*ax.y + ax.z*s, oc*ax.z*ax.x - ax.y*s,
                  oc*ax.x*ax.y - ax.z*s, oc*ax.y*ax.y + c, oc*ax.y*ax.z + ax.x*s,
                  oc*ax.z*ax.x + ax.y*s, oc*ax.y*ax.z - ax.x*s, oc*ax.z*ax.z + c); }
    void main(){
      vec3 local = position - aCenter;
      float e = max(uE, 0.0);
      float s = 1.0 - exp(-e * 2.4);
      vec2 dir = aCenter.xy - uBurst;
      float dl = length(dir) + 0.001;
      float near = exp(-dl * 0.9);
      vec3 vel = vec3(dir / dl * (0.25 + aSeed * 0.55) * (0.6 + near), (0.5 + aSeed * 0.9) * (0.5 + near));
      float k = s * 0.85 + e * 0.1;
      vec3 ax = normalize(vec3(sin(aSeed * 91.0), cos(aSeed * 47.0), sin(aSeed * 13.0) * 0.6 + 0.1));
      mat3 R = rot(ax, (aSeed - 0.5) * 7.0 * k);
      vec3 p = aCenter + R * local + vel * k * 1.6;
      p.y -= e * e * 0.012;
      vN = R * vec3(0.0, 0.0, 1.0);
      vS = position.xy / vec2(2.0 * uA, 2.0) + 0.5;
      vC = aCenter.xy;
      vBary = aBary;
      vSeed = aSeed;
      vZ = p.z;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D map; uniform float uE, uTime, uCrack[5], uOn; uniform vec2 uImp[5];
    varying vec2 vS; varying vec3 vBary, vN; varying float vSeed, vZ; varying vec2 vC;
    ${COVER}
    void main(){
      float crack = 0.0;
      for (int i = 0; i < 5; i++) { float dd = length(vC - uImp[i]); crack = max(crack, smoothstep(uCrack[i], uCrack[i] * 0.2, dd) * step(0.001, uCrack[i])); }
      crack *= 0.35 + 0.65 * fract(vSeed * 13.7);
      vec2 uv = cover(vS + (vec2(vSeed, fract(vSeed * 7.3)) - 0.5) * 0.006 * crack);
      vec3 c = texture2D(map, uv).rgb;
      float lum = dot(c, vec3(0.299, 0.587, 0.114));
      float broken = smoothstep(0.0, 0.25, uE);
      // Before the burst: dark smoked glass with the image behind it.
      vec3 glass = mix(vec3(lum) * vec3(0.55, 0.7, 0.85), c, 0.25) * 0.42;
      float sheen = smoothstep(0.35, 0.0, abs(vS.x - vS.y * 0.6 - 0.25)) * 0.05;
      vec3 col = mix(glass + sheen, c * 1.05, broken);
      // Edges: cracks before, bright cut glass after.
      float m = min(vBary.x, min(vBary.y, vBary.z));
      float w = fwidth(m);
      float edge = 1.0 - smoothstep(0.0, w * 1.6, m);
      float halo = 1.0 - smoothstep(0.0, w * 7.0, m);
      col += vec3(0.85, 0.95, 1.0) * (edge * 0.9 + halo * 0.18) * max(crack * (1.0 - broken), broken * 0.6);
      // Glints as the shards turn.
      vec3 n = normalize(vN);
      float spec = pow(max(dot(n, normalize(vec3(0.35, 0.55, 0.76))), 0.0), 90.0);
      float fres = pow(1.0 - abs(n.z), 3.0);
      col += vec3(1.0, 0.97, 0.9) * (spec * 1.6 + fres * 0.35) * broken;
      float a = 1.0 - smoothstep(2.0, 2.6, vZ);
      gl_FragColor = vec4(col * uOn, a);
    }`,
};

class ShatterStage extends FrameStage {
  private back = new THREE.ShaderMaterial({
    ...SHOT,
    uniforms: {
      map: { value: null }, depth: { value: null }, uScale: { value: new THREE.Vector2(1, 1) }, uCenter: { value: new THREE.Vector2(0.5, 0.5) },
      uOff: { value: new THREE.Vector2() }, uRes: { value: new THREE.Vector2(1, 1) }, uBoxC: { value: new THREE.Vector2(0.5, 0.5) }, uBoxH: { value: new THREE.Vector2(0.1, 0.1) },
      uZoom: { value: 1 }, uFocus: { value: 0.9 }, uBlur: { value: 1.1 }, uExp: { value: 0 }, uBand: { value: 0.5 }, uBoxA: { value: 0 },
    },
    depthWrite: false,
  });
  private backMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.back);
  private shards?: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private imp = [V2(-0.55, 0.3), V2(0.6, -0.25), V2(0.15, 0.45), V2(-0.35, -0.4), V2(0.05, -0.02)];
  private builtFor = 0;
  private tex?: THREE.Texture;
  private static T_IMP = 1.3;
  private static T_EXP = 4.0;

  constructor(canvas: HTMLCanvasElement, p: Props, opts: StageOpts) {
    super(canvas, p, { autoExit: 11, outro: 1.6, ...opts });
    this.backMesh.position.z = -0.4;
    this.scene.add(this.backMesh);
    this.load();
    this.start();
  }

  private async load() {
    const img = await this.loadArt();
    if (!img) { if (!this.disposed) { this.caps.load(this.p, true); this.ready = this.now(); } return; }
    this.tex = artTexture(img, this.renderer);
    const d = guessDepth(img);
    this.subject.copy(d.subject);
    this.back.uniforms.map.value = this.tex;
    this.back.uniforms.depth.value = d.tex;
    this.caps.load(this.p, true);
    this.layout();
    this.ready = this.now();
  }

  private build() {
    if (!this.tex) return;
    if (this.shards) { this.scene.remove(this.shards); this.shards.geometry.dispose(); this.shards.material.dispose(); }
    const a = this.a, nx = Math.max(8, Math.round(15 * a)), ny = 15;
    const pts: number[][] = [];
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const edgeX = i === 0 || i === nx, edgeY = j === 0 || j === ny;
      const jx = edgeX ? 0 : (Math.random() - 0.5) * 0.7, jy = edgeY ? 0 : (Math.random() - 0.5) * 0.7;
      pts.push([((i + jx) / nx - 0.5) * 2 * a * 1.02, ((j + jy) / ny - 0.5) * 2 * 1.02]);
    }
    const pos: number[] = [], cen: number[] = [], bar: number[] = [], seed: number[] = [];
    const tri = (A: number[], B: number[], C: number[]) => {
      const cx = (A[0] + B[0] + C[0]) / 3, cy = (A[1] + B[1] + C[1]) / 3, s = Math.random();
      [A, B, C].forEach((P, k) => {
        pos.push(P[0], P[1], 0);
        cen.push(cx, cy, 0);
        bar.push(k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0);
        seed.push(s);
      });
    };
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const p00 = pts[j * (nx + 1) + i], p10 = pts[j * (nx + 1) + i + 1], p01 = pts[(j + 1) * (nx + 1) + i], p11 = pts[(j + 1) * (nx + 1) + i + 1];
      if (Math.random() < 0.5) { tri(p00, p10, p11); tri(p00, p11, p01); } else { tri(p00, p10, p01); tri(p10, p11, p01); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("aCenter", new THREE.Float32BufferAttribute(cen, 3));
    g.setAttribute("aBary", new THREE.Float32BufferAttribute(bar, 3));
    g.setAttribute("aSeed", new THREE.Float32BufferAttribute(seed, 1));
    const m = new THREE.ShaderMaterial({
      ...SHARDS,
      uniforms: {
        map: { value: this.tex }, uE: { value: -1 }, uA: { value: a }, uBurst: { value: new THREE.Vector2() }, uTime: { value: 0 }, uOn: { value: 1 },
        uCrack: { value: [0, 0, 0, 0, 0] }, uImp: { value: this.imp.map((v) => v.clone()) },
        uScale: { value: new THREE.Vector2(1, 1) }, uCenter: { value: new THREE.Vector2(0.5, 0.5) }, uZoom: { value: 1 },
      },
      side: THREE.DoubleSide, transparent: true,
    });
    this.shards = new THREE.Mesh(g, m);
    this.shards.frustumCulled = false;
    this.scene.add(this.shards);
    this.builtFor = a;
  }

  protected layout() {
    super.layout();
    this.backMesh.scale.set(this.a * (1 + 0.4 / this.D), 1 + 0.4 / this.D, 1);
    (this.back.uniforms.uRes.value as THREE.Vector2).set(this.w, this.h);
    if (this.tex && Math.abs(this.builtFor - this.a) > 0.01) this.build();
  }

  protected update(t: number, out: number, fade: number) {
    const r = this.r(t);
    const TI = ShatterStage.T_IMP, TE = ShatterStage.T_EXP;
    const e = r - TE;
    if (this.shards) {
      const u = this.shards.material.uniforms;
      coverFit(u, this.a, this.imgAspect, 1.02, this.subject);
      u.uE.value = e;
      u.uTime.value = t;
      u.uOn.value = smooth(0, 0.8, r) * fade;
      (u.uImp.value as THREE.Vector2[]).forEach((v, i) => v.set(this.imp[i].x * this.a * 0.8, this.imp[i].y));
      (u.uBurst.value as THREE.Vector2).copy(u.uImp.value[4] as THREE.Vector2);
      const cr = u.uCrack.value as number[];
      for (let i = 0; i < 5; i++) cr[i] = r < 0 ? 0 : (i === 4 ? 0.55 : 0.34) * smooth(TI + i * 0.5, TI + i * 0.5 + 0.35, r) * (this.a > 1 ? 1 : 0.8);
      for (let i = 0; i < 5; i++) if (r >= TI + i * 0.5) this.once(`imp${i}`, () => sfx.slam());
      if (e >= 0) this.once("burst", () => sfx.impact());
    }
    const bu = this.back.uniforms;
    coverFit(bu, this.a, this.imgAspect, 1.06 + Math.max(0, e) * 0.012 + out * 0.03, this.subject);
    bu.uExp.value = (e < 0 ? 0 : 1.1 * smooth(0, 0.9, e) + Math.exp(-e * 3) * 0.35 * smooth(0, 0.1, e)) * fade;
    const glide = smooth(0, 7, Math.max(0, e));
    (bu.uOff.value as THREE.Vector2).set(0.03 - glide * 0.06, 0);
    this.rays.uniforms.uStrength.value = e > 0 ? 0.5 * Math.exp(-e * 1.2) * fade : 0;
    (this.rays.uniforms.uLight.value as THREE.Vector2).set(0.5, 0.5);
    this.final.uniforms.uFlash.value = e > 0 ? Math.exp(-e * 5) * 0.25 : 0;
    const wide = this.a > 1.3;
    this.caps.update(this.a, {
      count: r < 0 ? 0 : Math.min(5, Math.max(0, (r - TI) / 0.5 + 1)), killsOn: smooth(TI - 0.3, TI, r),
      titleT: r - TE - 1.4, subT: r - TE - 2.1, fade, titleY: wide ? -0.32 : -0.28, subY: wide ? -0.56 : -0.5, killsY: wide ? -0.74 : -0.68,
    });
  }
}

const V2 = (x: number, y: number) => new THREE.Vector2(x, y);

/* ------------------------------------------------------------------ */
/* 3. Molten gold                                                        */
/* ------------------------------------------------------------------ */

/** Signed distance field of a line of text, 8-bit, ±range px. */
function textSdf(text: string, W = 1024, H = 256, range = 22) {
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const x = c.getContext("2d", { willReadFrequently: true })!;
  let size = 190;
  const setFont = () => { x.font = `900 ${size}px Orbitron, sans-serif`; (x as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${size * 0.08}px`; };
  setFont();
  while (x.measureText(text).width > W - 2 * range - 20 && size > 20) { size *= 0.95; setFont(); }
  x.fillStyle = "#fff";
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.fillText(text, W / 2, H / 2 + size * 0.04);
  const d = x.getImageData(0, 0, W, H).data;
  const INF = 1e10, n = W * H;
  const inside = new Float64Array(n), outside = new Float64Array(n);
  for (let i = 0; i < n; i++) { const on = d[i * 4 + 3] > 127; inside[i] = on ? INF : 0; outside[i] = on ? 0 : INF; }
  const edt = (g: Float64Array) => {
    const f = new Float64Array(Math.max(W, H)), v = new Int32Array(Math.max(W, H)), z = new Float64Array(Math.max(W, H) + 1), out = new Float64Array(Math.max(W, H));
    const pass = (len: number, get: (i: number) => number, set: (i: number, val: number) => void) => {
      for (let i = 0; i < len; i++) f[i] = get(i);
      let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
      for (let q = 1; q < len; q++) {
        let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
        while (s <= z[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
        k++; v[k] = q; z[k] = s; z[k + 1] = INF;
      }
      k = 0;
      for (let q = 0; q < len; q++) { while (z[k + 1] < q) k++; out[q] = (q - v[k]) ** 2 + f[v[k]]; }
      for (let i = 0; i < len; i++) set(i, out[i]);
    };
    for (let xx = 0; xx < W; xx++) pass(H, (i) => g[i * W + xx], (i, val) => { g[i * W + xx] = val; });
    for (let yy = 0; yy < H; yy++) pass(W, (i) => g[yy * W + i], (i, val) => { g[yy * W + i] = val; });
  };
  edt(inside);
  edt(outside);
  const data = new Uint8Array(n * 4);
  for (let yy = 0; yy < H; yy++) for (let xx = 0; xx < W; xx++) {
    const i = yy * W + xx, sd = Math.sqrt(outside[i]) - Math.sqrt(inside[i]);
    const v = Math.round(THREE.MathUtils.clamp(sd / range * 0.5 + 0.5, 0, 1) * 255);
    const o = ((H - 1 - yy) * W + xx) * 4;
    data[o] = data[o + 1] = data[o + 2] = v;
    data[o + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return { tex, aspect: W / H, range: range / W };
}

const GOLD_FS = /* glsl */ `
  uniform sampler2D sdf; uniform vec2 uView; uniform float uD, uW, uH, uY, uRange, uLevel, uTime, uStream, uSweep, uRot, uOn, uHeat;
  varying vec2 vUv;
  float sdText(vec3 p){
    vec2 q = p.xy / vec2(uW, uH) + 0.5;
    vec2 cq = clamp(q, 0.0, 1.0);
    float d2 = (texture2D(sdf, cq).r * 2.0 - 1.0) * uRange * uW + length((q - cq) * vec2(uW, uH));
    float dz = abs(p.z) - uH * 0.12;
    float d = min(max(d2, dz), 0.0) + length(max(vec2(d2, dz), 0.0)) - uH * 0.02;
    float lev = uLevel + sin(p.x * 11.0 + uTime * 2.4) * 0.012 * (1.0 - smoothstep(0.45, 0.55, uLevel / uH + 0.5));
    return max(d, p.y - lev);
  }
  float smin(float a, float b, float k){ float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }
  float map(vec3 p){
    float d = sdText(p);
    if (uStream > 0.001) {
      for (int i = 0; i < 4; i++) {
        float x = (float(i) - 1.5) * uW * 0.27 + sin(float(i) * 3.7) * 0.05;
        vec3 q = p - vec3(x + sin(p.y * 6.0 + uTime * 3.0 + float(i)) * 0.006, 0.0, 0.0);
        float top = 2.0, bot = uLevel - 0.02;
        float y = clamp(q.y, bot, top);
        float r = uStream * (0.009 + 0.0025 * sin(q.y * 20.0 - uTime * 9.0 + float(i) * 2.0));
        d = smin(d, length(vec3(q.x, q.y - y, q.z)) - r, 0.035);
      }
    }
    return d;
  }
  vec3 nrm(vec3 p){
    vec2 e = vec2(0.0015, -0.0015);
    return normalize(e.xyy * map(p + e.xyy) + e.yyx * map(p + e.yyx) + e.yxy * map(p + e.yxy) + e.xxx * map(p + e.xxx));
  }
  vec3 env(vec3 r){
    vec3 c = mix(vec3(0.03, 0.02, 0.015), vec3(0.45, 0.34, 0.2), smoothstep(-0.3, 0.6, r.y));
    c += vec3(1.5, 1.3, 1.0) * smoothstep(0.35, 0.9, r.y) * 0.9;
    c += vec3(1.1, 0.95, 0.75) * smoothstep(0.55, 1.0, r.z) * (0.55 + 0.45 * sin(r.x * 5.0 + r.y * 3.0));
    c += vec3(0.9, 0.8, 0.65) * exp(-pow((r.y - 0.15) * 9.0, 2.0)) * 0.6;
    c += vec3(1.8, 1.4, 0.9) * exp(-pow((r.x - uSweep) * 5.0, 2.0)) * smoothstep(-0.2, 0.4, r.y);
    c += vec3(0.5, 0.35, 0.2) * exp(-pow((r.x + 0.7) * 3.0, 2.0)) * 0.6;
    return c;
  }
  void main(){
    vec2 sp = (vUv - 0.5) * uView;
    if (abs(sp.x) > uW * 0.55 + 0.05 || sp.y < uY - uH * 0.65 || (uStream < 0.001 && sp.y > uY + uH * 0.65)) { gl_FragColor = vec4(0.0); return; }
    vec3 ro = vec3(0.0, 0.0, uD), rd = normalize(vec3(sp, 0.0) - ro);
    float c = cos(uRot), s = sin(uRot);
    mat2 R = mat2(c, -s, s, c);
    ro.y -= uY; ro.xz = R * ro.xz; rd.xz = R * rd.xz;
    float t = uD - 0.4, hit = 0.0;
    for (int i = 0; i < 90; i++) {
      vec3 p = ro + rd * t;
      float d = map(p);
      if (d < 0.0008) { hit = 1.0; break; }
      t += d * 0.9;
      if (t > uD + 0.6) break;
    }
    if (hit < 0.5) { gl_FragColor = vec4(0.0); return; }
    vec3 p = ro + rd * t, n = nrm(p);
    vec3 F0 = vec3(1.0, 0.74, 0.32);
    float ndv = max(dot(n, -rd), 0.0);
    vec3 F = F0 + (1.0 - F0) * pow(1.0 - ndv, 5.0);
    vec3 col = env(reflect(rd, n)) * F + F0 * 0.04;
    float heat = clamp(1.0 - (uLevel - p.y) / 0.35, 0.0, 1.0) * uHeat;
    heat = max(heat, step(uLevel + 0.01, p.y) * uHeat);
    col = mix(col, col * 0.8 + vec3(2.2, 0.9, 0.25) * (0.5 + 0.5 * ndv), heat * 0.45);
    gl_FragColor = vec4(col * uOn, uOn);
  }
`;

class GoldStage extends FrameStage {
  private bg = new THREE.ShaderMaterial({
    ...SHOT,
    uniforms: {
      map: { value: null }, depth: { value: null }, uScale: { value: new THREE.Vector2(1, 1) }, uCenter: { value: new THREE.Vector2(0.5, 0.5) },
      uOff: { value: new THREE.Vector2() }, uRes: { value: new THREE.Vector2(1, 1) }, uBoxC: { value: new THREE.Vector2(0.5, 0.5) }, uBoxH: { value: new THREE.Vector2(0.1, 0.1) },
      uZoom: { value: 1 }, uFocus: { value: 0.0 }, uBlur: { value: 1.6 }, uExp: { value: 0 }, uBand: { value: 0.5 }, uBoxA: { value: 0 },
    },
    depthWrite: false,
  });
  private bgMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.bg);
  private gold = new THREE.ShaderMaterial({
    vertexShader: TITLE.vertexShader, fragmentShader: GOLD_FS, transparent: true, depthWrite: false, depthTest: false,
    uniforms: {
      sdf: { value: null }, uView: { value: new THREE.Vector2(2, 2) }, uD: { value: 3 }, uW: { value: 2 }, uH: { value: 0.5 }, uY: { value: 0 }, uRange: { value: 0.02 },
      uLevel: { value: -1 }, uTime: { value: 0 }, uStream: { value: 0 }, uSweep: { value: -2 }, uRot: { value: 0 }, uOn: { value: 0 }, uHeat: { value: 1 },
    },
  });
  private goldMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.gold);
  private embers: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;

  constructor(canvas: HTMLCanvasElement, p: Props, opts: StageOpts) {
    super(canvas, p, { autoExit: 11, outro: 1.6, ...opts });
    this.goldMesh.position.z = 0.2;
    this.goldMesh.renderOrder = 5;
    this.embers = embers();
    this.scene.add(this.bgMesh, this.goldMesh, this.embers);
    this.load();
    this.start();
  }

  private async load() {
    const img = await this.loadArt();
    if (this.disposed) return;
    if (img) {
      const d = guessDepth(img);
      this.subject.copy(d.subject);
      this.bg.uniforms.map.value = artTexture(img, this.renderer);
      this.bg.uniforms.depth.value = d.tex;
    }
    const s = textSdf("PENTAKILL");
    this.gold.uniforms.sdf.value = s.tex;
    this.gold.uniforms.uRange.value = s.range;
    this.track(s.tex);
    this.caps.load(this.p, false);
    this.layout();
    this.ready = this.now();
  }

  protected layout() {
    super.layout();
    const viewW = 2 * this.a;
    this.bgMesh.scale.set(this.a, 1, 1);
    this.goldMesh.scale.set(this.a * (1 - 0.2 / this.D), 1 - 0.2 / this.D, 1);
    const u = this.gold.uniforms;
    (u.uView.value as THREE.Vector2).set(viewW * (1 - 0.2 / this.D), 2 * (1 - 0.2 / this.D));
    u.uD.value = this.D - 0.2;
    u.uW.value = Math.min(viewW * 0.88, 2.3);
    u.uH.value = u.uW.value / 4;
    (this.bg.uniforms.uRes.value as THREE.Vector2).set(this.w, this.h);
    this.embers.material.uniforms.uPx.value = this.pointScale;
  }

  protected update(t: number, out: number, fade: number) {
    const r = this.r(t);
    const u = this.gold.uniforms, H = u.uH.value as number;
    const wide = this.a > 1.3;
    u.uY.value = wide ? -0.08 : -0.05;
    const P0 = 2.9, P1 = 6.2;
    const pour = smooth(P0, P1, r);
    u.uLevel.value = -H * 0.62 + pour * H * 1.3;
    u.uStream.value = smooth(P0 - 0.5, P0, r) * (1 - smooth(P1 - 0.5, P1, r));
    u.uHeat.value = 1 - smooth(P1 - 0.3, P1 + 1.6, r);
    u.uTime.value = t;
    u.uSweep.value = -1.6 + smooth(P1 + 0.3, P1 + 2.6, r) * 3.2;
    u.uRot.value = Math.sin(t * 0.35) * 0.18 * smooth(P1, P1 + 2, r);
    u.uOn.value = fade * (r < 0 ? 0 : 1);
    if (r >= P0) this.once("pour", () => sfx.charge());
    if (r >= P1) this.once("set", () => sfx.crown());

    const bu = this.bg.uniforms;
    coverFit(bu, this.a, this.imgAspect, 1.08 + Math.max(0, r) * 0.01 + out * 0.03, this.subject);
    bu.uExp.value = (r < 0 ? 0 : smooth(0, 1.6, r) * (0.55 - smooth(P0, P1, r) * 0.2)) * fade;
    bu.uFocus.value = 0.0;
    bu.uBlur.value = 1.4;
    (bu.uOff.value as THREE.Vector2).set(0.025 * Math.sin(t * 0.25), 0.01 * Math.sin(t * 0.2));
    this.bloom.strength = 0.5;
    this.rays.uniforms.uStrength.value = 0;
    const em = this.embers.material.uniforms;
    em.uTime.value = t;
    em.uOn.value = smooth(P0 - 0.5, P0 + 0.5, r) * fade;
    (em.uOffS.value as THREE.Vector2).copy(bu.uOff.value as THREE.Vector2);

    this.caps.update(this.a, {
      count: r < 0 ? 0 : Math.min(5, Math.max(0, (r - 1.0) / 0.36 + 1)), killsOn: smooth(0.7, 1.0, r),
      titleT: -1, subT: r - P1 - 0.2, fade, titleY: 0, subY: (u.uY.value as number) - H * 0.5 - (wide ? 0.2 : 0.12), killsY: (u.uY.value as number) - H * 0.5 - (wide ? 0.52 : 0.3),
    });
  }
}

function embers() {
  const N = 260, pos = new Float32Array(N * 3), seed = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    pos[i * 3] = (Math.random() * 2 - 1) * 2.2;
    pos[i * 3 + 1] = Math.random() * 2.4 - 1.2;
    pos[i * 3 + 2] = Math.random() * 1.2 - 0.3;
    seed[i] = Math.random();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
  const p = new THREE.Points(g, new THREE.ShaderMaterial({
    ...DUST,
    vertexShader: DUST.vertexShader.replace("uTime * (0.03 + aSeed * 0.04)", "uTime * (0.12 + aSeed * 0.18)"),
    fragmentShader: DUST.fragmentShader.replace("vec3(1.0, 0.82, 0.55)", "vec3(1.0, 0.5, 0.15) * 1.6"),
    uniforms: { uTime: { value: 0 }, uFocusZ: { value: 0.1 }, uPx: { value: 1 }, uOffS: { value: new THREE.Vector2() }, uOn: { value: 0 }, uBand: { value: 0.5 }, uResY: { value: 1e5 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  p.frustumCulled = false;
  return p;
}

/* ------------------------------------------------------------------ */
/* 4. Particle disintegration                                           */
/* ------------------------------------------------------------------ */

const FRONT = /* glsl */ `
  float released(vec2 s, float front){ return front - (s.x * 0.9 + (vnoise(s * vec2(7.0, 5.0)) - 0.5) * 0.35 + (vnoise(s * 23.0) - 0.5) * 0.08); }
`;

const PARTS = {
  vertexShader: /* glsl */ `
    attribute vec2 aS; attribute vec3 aTarget; attribute float aSeed;
    uniform sampler2D map; uniform float uA, uAsm, uFront, uForm, uPlane, uSize, uTime, uPx, uD;
    varying vec3 vCol; varying float vAlpha;
    ${NOISE}
    ${COVER}
    ${FRONT}
    void main(){
      vec3 home = vec3((aS - 0.5) * vec2(2.0 * uA, 2.0), 0.0);
      vec3 rnd = vec3(h21(aS * 31.7), h21(aS * 57.1 + 3.0), h21(aS * 13.9 + 7.0)) - 0.5;
      vec3 cloud = home * 0.3 + rnd * vec3(4.0 * uA, 3.0, 2.5);
      float as1 = smoothstep(0.0, 1.0, clamp(uAsm * 1.7 - aSeed * 0.7, 0.0, 1.0));
      vec3 p = mix(cloud, home, as1);
      vec3 c = texture2D(map, cover(aS)).rgb;
      float rel = released(aS, uFront);
      float age = max(rel, 0.0) / 0.55;
      vec3 drift = vec3(0.35 * age + sin(age * 1.7 + aSeed * 6.3) * 0.12 * age,
                        0.45 * age + cos(age * 1.3 + aSeed * 9.1) * 0.15 * age,
                        sin(aSeed * 20.0) * 0.5 * age);
      p += drift * step(0.0, rel);
      float form = smoothstep(0.0, 1.0, clamp(uForm * 1.6 - aSeed * 0.6, 0.0, 1.0));
      p = mix(p, aTarget, form);
      float hot = step(0.0, rel) * exp(-age * 4.0);
      vec3 gold = vec3(1.0, 0.76, 0.36) * (1.1 + 0.5 * h21(aS * 91.0));
      vCol = mix(mix(c, vec3(0.6, 0.9, 1.0) * 1.05, hot * 0.7), gold, form);
      float hidden = uPlane * (1.0 - step(0.0, rel)) * (1.0 - form);
      vAlpha = (1.0 - hidden) * mix(1.0, 0.85, step(0.0, rel));
      float sz = uSize * mix(1.0, 0.55, smoothstep(0.0, 1.5, age)) * mix(1.0, 0.7, form) * (0.6 + 0.4 * as1);
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_PointSize = sz * uPx / -mv.z;
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: /* glsl */ `
    uniform float uOn; varying vec3 vCol; varying float vAlpha;
    void main(){
      if (vAlpha < 0.01) discard;
      float r = length(gl_PointCoord - 0.5) * 2.0;
      float a = 1.0 - smoothstep(0.55, 1.0, r);
      gl_FragColor = vec4(vCol * uOn, a * vAlpha * uOn);
    }`,
};

const PLANE_FS = /* glsl */ `
  uniform sampler2D map; uniform float uFront, uShow, uPulse; uniform vec2 uSub, uRes;
  varying vec2 vUv;
  ${NOISE}
  ${COVER}
  ${FRONT}
  void main(){
    vec3 c = texture2D(map, cover(vUv)).rgb;
    float rel = released(vUv, uFront);
    float keep = 1.0 - smoothstep(-0.004, 0.0, rel);
    float rim = exp(-pow((rel + 0.012) * 70.0, 2.0));
    float d = length((vUv - uSub) * vec2(uRes.x / uRes.y, 1.0));
    float ring = exp(-pow((d - uPulse * 1.4) * 18.0, 2.0)) * step(0.001, uPulse) * (1.0 - uPulse);
    vec3 col = c + vec3(0.55, 0.9, 1.0) * ring * 0.35;
    gl_FragColor = vec4(col * keep * uShow + vec3(0.75, 0.95, 1.0) * rim * 0.9 * uShow, max(keep, rim) * uShow);
  }
`;

class DissolveStage extends FrameStage {
  private plane = new THREE.ShaderMaterial({
    vertexShader: TITLE.vertexShader, fragmentShader: PLANE_FS, transparent: true, depthWrite: false,
    uniforms: {
      map: { value: null }, uFront: { value: -1 }, uShow: { value: 0 }, uPulse: { value: 0 }, uSub: { value: new THREE.Vector2(0.5, 0.5) }, uRes: { value: new THREE.Vector2(1, 1) },
      uScale: { value: new THREE.Vector2(1, 1) }, uCenter: { value: new THREE.Vector2(0.5, 0.5) }, uZoom: { value: 1 },
    },
  });
  private planeMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.plane);
  private parts?: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private tex?: THREE.Texture;
  private builtFor = 0;
  private cols = 1;

  constructor(canvas: HTMLCanvasElement, p: Props, opts: StageOpts) {
    super(canvas, p, { autoExit: 12, outro: 1.6, ...opts });
    this.scene.add(this.planeMesh);
    this.load();
    this.start();
  }

  private async load() {
    const img = await this.loadArt();
    if (this.disposed) return;
    if (img) {
      this.tex = artTexture(img, this.renderer);
      this.subject.copy(guessDepth(img).subject);
      this.plane.uniforms.map.value = this.tex;
    }
    this.caps.load(this.p, false);
    this.layout();
    this.ready = this.now();
  }

  /** Points on the title, in world units. */
  private targets(W: number, y0: number) {
    const cw = 1024, ch = 256;
    const c = document.createElement("canvas");
    c.width = cw;
    c.height = ch;
    const x = c.getContext("2d", { willReadFrequently: true })!;
    let size = 190;
    const setFont = () => { x.font = `900 ${size}px Orbitron, sans-serif`; (x as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${size * 0.08}px`; };
    setFont();
    while (x.measureText("PENTAKILL").width > cw - 40 && size > 20) { size *= 0.95; setFont(); }
    x.fillStyle = "#fff";
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillText("PENTAKILL", cw / 2, ch / 2);
    const d = x.getImageData(0, 0, cw, ch).data, out: number[] = [];
    for (let yy = 0; yy < ch; yy += 2) for (let xx = 0; xx < cw; xx += 2) if (d[(yy * cw + xx) * 4 + 3] > 128) out.push(xx / cw, yy / ch);
    const H = W / 4;
    return (k: number) => {
      const i = (k % (out.length / 2)) * 2;
      return [(out[i] - 0.5) * W + (Math.random() - 0.5) * 0.004, (0.5 - out[i + 1]) * H + y0 + (Math.random() - 0.5) * 0.004, 0.25 + (Math.random() - 0.5) * 0.02];
    };
  }

  private build() {
    if (!this.tex) return;
    if (this.parts) { this.scene.remove(this.parts); this.parts.geometry.dispose(); this.parts.material.dispose(); }
    const a = this.a, budget = 110000;
    const cols = Math.round(Math.sqrt(budget * a)), rows = Math.round(budget / cols);
    this.cols = cols;
    const n = cols * rows, s = new Float32Array(n * 2), tg = new Float32Array(n * 3), seed = new Float32Array(n), pos = new Float32Array(n * 3);
    const W = Math.min(2 * a * 0.88, 2.3);
    const pick = this.targets(W, a > 1.3 ? -0.08 : -0.05);
    const order = new Uint32Array(n);
    for (let i = 0; i < n; i++) order[i] = i;
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = order[i]; order[i] = order[j]; order[j] = t; }
    for (let j = 0, k = 0; j < rows; j++) for (let i = 0; i < cols; i++, k++) {
      s[k * 2] = (i + 0.5) / cols;
      s[k * 2 + 1] = (j + 0.5) / rows;
      const p = pick(order[k]);
      tg[k * 3] = p[0]; tg[k * 3 + 1] = p[1]; tg[k * 3 + 2] = p[2];
      seed[k] = Math.random();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aS", new THREE.BufferAttribute(s, 2));
    g.setAttribute("aTarget", new THREE.BufferAttribute(tg, 3));
    g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
    const m = new THREE.ShaderMaterial({
      ...PARTS,
      uniforms: {
        map: { value: this.tex }, uA: { value: a }, uAsm: { value: 0 }, uFront: { value: -1 }, uForm: { value: 0 }, uPlane: { value: 0 }, uSize: { value: 0.01 },
        uTime: { value: 0 }, uPx: { value: this.pointScale }, uD: { value: this.D }, uOn: { value: 1 },
        uScale: { value: new THREE.Vector2(1, 1) }, uCenter: { value: new THREE.Vector2(0.5, 0.5) }, uZoom: { value: 1 },
      },
      transparent: true, depthWrite: false,
    });
    this.parts = new THREE.Points(g, m);
    this.parts.frustumCulled = false;
    this.parts.renderOrder = 2;
    this.scene.add(this.parts);
    this.builtFor = a;
  }

  protected layout() {
    super.layout();
    this.planeMesh.scale.set(this.a, 1, 1);
    (this.plane.uniforms.uRes.value as THREE.Vector2).set(this.w, this.h);
    if (this.tex && Math.abs(this.builtFor - this.a) > 0.01) this.build();
    if (this.parts) this.parts.material.uniforms.uPx.value = this.pointScale;
  }

  protected update(t: number, out: number, fade: number) {
    const r = this.r(t);
    const A1 = 1.8, K0 = 2.3, F0 = 4.6, F1 = 7.0, M0 = 6.3, M1 = 8.6;
    const pu = this.plane.uniforms;
    coverFit(pu, this.a, this.imgAspect, 1.02 + out * 0.02, this.subject);
    const front = THREE.MathUtils.lerp(-0.35, 1.45, smooth(F0, F1, r));
    pu.uFront.value = front;
    pu.uShow.value = smooth(A1 - 0.3, A1 + 0.2, r) * fade;
    const sc = pu.uScale.value as THREE.Vector2, cen = pu.uCenter.value as THREE.Vector2, z = pu.uZoom.value as number;
    (pu.uSub.value as THREE.Vector2).set((this.subject.x - cen.x) * z / sc.x + 0.5, (this.subject.y - cen.y) * z / sc.y + 0.5);
    const kp = (r - K0) / 0.36;
    pu.uPulse.value = kp >= 0 && kp < 5 ? kp % 1 : 0;
    if (this.parts) {
      const u = this.parts.material.uniforms;
      for (const k of ["uScale", "uCenter"]) (u[k].value as THREE.Vector2).copy(pu[k].value as THREE.Vector2);
      u.uZoom.value = z;
      u.uAsm.value = r < 0 ? 0 : smooth(0, A1, r);
      u.uFront.value = front;
      u.uForm.value = smooth(M0, M1, r);
      u.uPlane.value = smooth(A1 - 0.1, A1 + 0.2, r);
      u.uSize.value = (2 * this.a / this.cols) * 1.5;
      u.uTime.value = t;
      u.uOn.value = fade * (r < 0 ? 0 : 1);
    }
    if (r >= F0) this.once("dissolve", () => sfx.whoosh());
    if (r >= M1 - 0.6) this.once("formed", () => sfx.crown());
    this.rays.uniforms.uStrength.value = 0;
    this.bloom.strength = 0.45;
    const wide = this.a > 1.3;
    const W = Math.min(2 * this.a * 0.88, 2.3), y0 = wide ? -0.08 : -0.05;
    this.caps.update(this.a, {
      count: r < 0 ? 0 : Math.min(5, Math.max(0, kp + 1)), killsOn: smooth(K0 - 0.3, K0, r) * (1 - smooth(F0, F0 + 0.6, r)) + smooth(M1, M1 + 0.5, r),
      titleT: -1, subT: r - M1 + 0.2, fade, titleY: 0, subY: y0 - W / 8 - (wide ? 0.2 : 0.12), killsY: y0 - W / 8 - (wide ? 0.52 : 0.3),
    });
  }
}

export function ShatterPentakill({ champ, champName, player, onClose }: Props & { onClose: () => void }) {
  return <Overlay label={`Pentakill de ${player} avec ${champName}`} onClose={onClose} make={(c, o) => new ShatterStage(c, { champ, champName, player }, o)} />;
}

export function GoldPentakill({ champ, champName, player, onClose }: Props & { onClose: () => void }) {
  return <Overlay label={`Pentakill de ${player} avec ${champName}`} onClose={onClose} make={(c, o) => new GoldStage(c, { champ, champName, player }, o)} />;
}

export function DissolvePentakill({ champ, champName, player, onClose }: Props & { onClose: () => void }) {
  return <Overlay label={`Pentakill de ${player} avec ${champName}`} onClose={onClose} make={(c, o) => new DissolveStage(c, { champ, champName, player }, o)} />;
}
