"use client";

/**
 * End of game as a movie poster: the five champions, cut out, stand side by side. The camera glides past each
 * one (rack focus, name and KDA), then pulls back on the whole cast: the MVP takes the light, the boulet is
 * crossed out in red, and the forfeit rolls like a credit.
 */
import * as THREE from "three";
import { sfx } from "../fx";
import type { RevealPlayer } from "../fx-scenes";
import { Stage, type StageOpts, holoArt, loadFonts, loadImage, smooth } from "./core";
import { DUST, TITLE, titleLine, titleTexture, type Line } from "./cinema";
import { loadLayers } from "./layers";
import { Overlay } from "./scenes";

const CUT = {
  vertexShader: TITLE.vertexShader,
  fragmentShader: /* glsl */ `
    uniform sampler2D map, mask; uniform vec4 uRect; uniform vec3 uRimCol;
    uniform float uBlur, uSat, uExp, uRim, uOn, uHasMask, uRed;
    varying vec2 vUv;
    float A(vec2 uv, vec2 q){
      if (uHasMask > 0.5) return texture2D(mask, uv).r;
      vec2 e = (q - 0.5) * 2.0;
      return smoothstep(1.0, 0.7, length(e * vec2(1.0, 0.85)));
    }
    void main(){
      vec2 span = uRect.zw - uRect.xy;
      vec2 uv = uRect.xy + vUv * span;
      vec3 c = texture2D(map, uv).rgb; float a = A(uv, vUv);
      if (uBlur > 0.01) {
        vec3 acc = c; float aa = a; float r = uBlur * 0.012;
        for (int k = 0; k < 12; k++) {
          float an = float(k) * 2.39996, rr = sqrt((float(k) + 0.5) / 12.0);
          vec2 o = vec2(cos(an), sin(an)) * rr * r * vec2(1.0, 1.7);
          vec2 u2 = clamp(uv + o, 0.001, 0.999);
          acc += texture2D(map, u2).rgb; aa += A(u2, vUv + o / span);
        }
        c = acc / 13.0; a = aa / 13.0;
      }
      vec2 px = vec2(2.0 / 640.0, 2.0 / 378.0);
      float gx = A(uv + vec2(px.x, 0.0), vUv) - A(uv - vec2(px.x, 0.0), vUv);
      float gy = A(uv + vec2(0.0, px.y), vUv) - A(uv - vec2(0.0, px.y), vUv);
      a = smoothstep(0.1, 0.9, a);
      float rim = clamp(length(vec2(gx, gy)) * 1.6, 0.0, 1.0) * a * smoothstep(-0.2, 0.6, gy - gx * 0.3);
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(vec3(l), c, uSat);
      c = mix(c, vec3(l) * vec3(1.1, 0.35, 0.3), uRed);
      c = c * uExp + uRimCol * rim * uRim;
      gl_FragColor = vec4(c, a * uOn);
    }`,
};

const BACK = {
  vertexShader: TITLE.vertexShader,
  fragmentShader: /* glsl */ `
    uniform sampler2D map; uniform float uOn, uWarm; varying vec2 vUv;
    void main(){
      vec3 c = vec3(0.0);
      for (int k = 0; k < 9; k++) { float an = float(k) * 2.39996, rr = sqrt((float(k) + 0.5) / 9.0) * 0.03; c += texture2D(map, vUv + vec2(cos(an), sin(an)) * rr, 3.0).rgb; }
      c /= 9.0;
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(vec3(l), c, 0.6) * 0.32;
      c = mix(c, c * vec3(1.25, 1.0, 0.7), uWarm);
      vec2 e = vUv - 0.5;
      c *= 1.0 - smoothstep(0.15, 0.7, dot(e, e) * 2.2);
      gl_FragColor = vec4(c * uOn, 1.0);
    }`,
};

/** One stroke of light drawn across its plane (the boulet's name gets crossed out). */
const STROKE = {
  vertexShader: TITLE.vertexShader,
  fragmentShader: /* glsl */ `
    uniform float uP, uOn, uAspect; uniform vec3 uCol; varying vec2 vUv;
    void main(){
      vec2 p = vUv * vec2(uAspect, 1.0);
      vec2 a = vec2(uAspect * 0.04, 0.3), b = vec2(uAspect * 0.96, 0.7);
      vec2 ba = (b - a) * (1.0 - pow(1.0 - clamp(uP, 0.0, 1.0), 3.0));
      float h = clamp(dot(p - a, ba) / max(dot(ba, ba), 1e-5), 0.0, 1.0);
      float d = length(p - a - ba * h);
      float core = 1.0 - smoothstep(0.018, 0.03, d);
      float glow = exp(-d * 22.0) * 0.6;
      gl_FragColor = vec4(uCol * (core * 1.3 + glow) * uOn, clamp(core + glow, 0.0, 1.0) * uOn * step(0.001, uP));
    }`,
};

type Mat = THREE.ShaderMaterial;
type Actor = { p: RevealPlayer; mesh: THREE.Mesh<THREE.PlaneGeometry, Mat>; label?: THREE.Mesh<THREE.PlaneGeometry, Mat>; strike?: THREE.Mesh<THREE.PlaneGeometry, Mat>; x: number; seen: number };

const textMesh = (lines: Line[], width: number) => {
  const t = titleTexture(lines, width);
  return new THREE.Mesh(new THREE.PlaneGeometry(t.aspect, 1), new THREE.ShaderMaterial({
    ...TITLE, uniforms: { map: { value: t.tex }, uReveal: { value: 0 }, uSweep: { value: -1 }, uOn: { value: 0 } }, transparent: true, depthWrite: false,
  }));
};

/** Bounding box of the champion in its mask, texture space (y up). */
function maskRect(img: HTMLImageElement): [number, number, number, number] {
  const w = 160, h = 95;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const x = c.getContext("2d", { willReadFrequently: true })!;
  x.drawImage(img, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data;
  let x0 = w, x1 = 0, y0 = h, y1 = 0;
  for (let y = 0; y < h; y++) for (let xx = 0; xx < w; xx++) if (d[(y * w + xx) * 4] > 90) {
    x0 = Math.min(x0, xx); x1 = Math.max(x1, xx); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  if (x1 <= x0 || y1 <= y0) return [0, 0, 1, 1];
  const px = 3;
  return [Math.max(0, (x0 - px) / w), Math.max(0, 1 - (y1 + 1 + px) / h), Math.min(1, (x1 + 1 + px) / w), Math.min(1, 1 - (y0 - px) / h)];
}

class PosterStage extends Stage {
  private actors: Actor[] = [];
  private back = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ ...BACK, uniforms: { map: { value: null }, uOn: { value: 0 }, uWarm: { value: 0 } } }));
  private dust: THREE.Points<THREE.BufferGeometry, Mat>;
  private bars = [0, 1].map(() => new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x000000, depthTest: false, depthWrite: false })));
  private title?: THREE.Mesh<THREE.PlaneGeometry, Mat>;
  private credit?: THREE.Mesh<THREE.PlaneGeometry, Mat>;
  private ready = -1;
  private a = 1;
  private STEP = 1.55;
  private P = 1.35;
  private T0 = 2.0;

  constructor(canvas: HTMLCanvasElement, private o: { players: RevealPlayer[]; win: boolean; gage: string }, opts: StageOpts) {
    super(canvas, { autoExit: 2.0 + 1.35 * 4 + 7.6, outro: 1.6, ...opts });
    this.scene.fog = null;
    this.bloom.strength = 0.4;
    this.bloom.threshold = 0.8;
    this.final.uniforms.uVignette.value = 0.75;
    this.scene.add(this.camera);
    this.bars.forEach((b) => { b.renderOrder = 50; this.camera.add(b); });
    this.back.position.z = -5;
    this.scene.add(this.back);
    const N = 320, pos = new Float32Array(N * 3), seed = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (Math.random() * 2 - 1) * 6;
      pos[i * 3 + 1] = Math.random() * 2.4 - 1.2;
      pos[i * 3 + 2] = Math.random() * 3 - 2;
      seed[i] = Math.random();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
    this.dust = new THREE.Points(g, new THREE.ShaderMaterial({
      ...DUST, uniforms: { uTime: { value: 0 }, uFocusZ: { value: 0 }, uPx: { value: 1 }, uOffS: { value: new THREE.Vector2() }, uOn: { value: 0 }, uBand: { value: 0.5 }, uResY: { value: 1e5 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.dust.frustumCulled = false;
    this.scene.add(this.dust);
    this.load();
    this.start();
  }

  private async load() {
    await Promise.all([loadFonts(), document.fonts?.load ? Promise.all([document.fonts.load("200 100px Montserrat"), document.fonts.load("500 60px Montserrat")]).catch(() => {}) : 0]);
    // MVP in the middle of the poster.
    const src = this.o.players.slice(0, 5);
    const mv = src.find((p) => p.mvp);
    const rest = src.filter((p) => p !== mv);
    const ps = mv ? [...rest.slice(0, Math.floor(rest.length / 2)), mv, ...rest.slice(Math.floor(rest.length / 2))] : src;
    const n = ps.length;
    const made = await Promise.all(ps.map(async (p, i) => {
      const img = await loadImage(holoArt(p.champ));
      const L = img ? await loadLayers(p.champ, img) : undefined;
      const pic = L ? img : await loadImage(holoArt(p.champ, "loading"));
      return { p, i, img: pic, L };
    }));
    if (this.disposed) return;
    for (const { p, i, img, L } of made) {
      const tex = img ? new THREE.Texture(img) : null;
      if (tex) {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
        tex.needsUpdate = true;
        this.track(tex);
      }
      const rect: [number, number, number, number] = L ? maskRect(L.mask.image as HTMLImageElement) : [0.05, 0.02, 0.95, 0.98];
      const iw = img?.width ?? 1, ih = img?.height ?? 1;
      let H = p.mvp ? 1.95 : 1.7, W = (H * (rect[2] - rect[0]) * iw) / ((rect[3] - rect[1]) * ih);
      if (W > 1.9) { H *= 1.9 / W; W = 1.9; }
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.ShaderMaterial({
        ...CUT, transparent: true, depthWrite: false,
        uniforms: {
          map: { value: tex }, mask: { value: L?.mask ?? null }, uRect: { value: new THREE.Vector4(...rect) }, uRimCol: { value: new THREE.Color(1, 0.85, 0.55) },
          uBlur: { value: 1 }, uSat: { value: 1 }, uExp: { value: 0.6 }, uRim: { value: 0 }, uOn: { value: 0 }, uHasMask: { value: L ? 1 : 0 }, uRed: { value: 0 },
        },
      }));
      const prev = this.actors[this.actors.length - 1];
      const x = prev ? prev.x + ((prev.mesh.geometry.parameters.width + W) / 2) * 0.72 : 0;
      void i; void n;
      const z = p.mvp ? 0.35 : p.boulet ? -0.25 : 0;
      mesh.position.set(x, -0.72 + H / 2, z);
      mesh.renderOrder = p.mvp ? 3 : 2;
      this.scene.add(mesh);
      if (L) this.track(L.fill);
      const lines: Line[] = [];
      if (p.mvp) lines.push({ text: "MVP", font: "600", size: 46, spacing: 22, family: "Montserrat", fill: "gold" });
      lines.push({ text: p.name.toUpperCase(), font: "500", size: 72, spacing: 26, family: "Montserrat", color: p.mvp ? "#ffe2a0" : "#f2efe8" });
      lines.push({ text: `${p.champName}  ·  ${p.kda}`, font: "400", size: 44, spacing: 6, family: "Montserrat", color: "#c9c3b4" });
      const label = textMesh(lines, 1200);
      label.scale.setScalar(Math.min(0.9 / label.geometry.parameters.width, 0.34));
      label.position.set(x, -0.84 - (p.mvp ? 0.04 : 0), z + 0.05);
      label.renderOrder = 6;
      this.scene.add(label);
      let strike: Actor["strike"];
      if (p.boulet) {
        strike = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.22), new THREE.ShaderMaterial({
          ...STROKE, transparent: true, depthWrite: false, uniforms: { uP: { value: 0 }, uOn: { value: 1 }, uAspect: { value: 4.5 }, uCol: { value: new THREE.Color(1, 0.25, 0.22) } },
        }));
        strike.position.set(x, -0.84, z + 0.08);
        strike.renderOrder = 7;
        this.scene.add(strike);
      }
      this.actors.push({ p, mesh, label, strike, x, seen: -1 });
      if (p.mvp && tex) (this.back.material.uniforms.map.value = tex);
    }
    const mid = (this.actors[0]?.x ?? 0) + ((this.actors[this.actors.length - 1]?.x ?? 0) - (this.actors[0]?.x ?? 0)) / 2;
    for (const ac of this.actors) {
      ac.x -= mid;
      ac.mesh.position.x = ac.x;
      if (ac.label) ac.label.position.x = ac.x;
      if (ac.strike) ac.strike.position.x = ac.x;
    }
    if (!this.back.material.uniforms.map.value && this.actors[0]) this.back.material.uniforms.map.value = this.actors[0].mesh.material.uniforms.map.value;
    this.title = textMesh([titleLine("trailer", this.o.win ? "VICTOIRE" : "DÉFAITE", 200)], 2400);
    this.title.material.depthTest = false;
    this.title.renderOrder = 60;
    this.camera.add(this.title);
    const boulet = ps.find((p) => p.boulet);
    this.credit = textMesh([{ text: `${boulet ? boulet.name + " " : ""}${this.o.gage}`, font: "300", size: 70, spacing: 10, family: "Montserrat", color: "#f4f1ea" }], 2000);
    this.credit.material.depthTest = false;
    this.credit.renderOrder = 60;
    this.camera.add(this.credit);
    this.layout();
    this.ready = this.now();
  }

  protected layout() {
    this.a = this.camera.aspect;
    this.dust.material.uniforms.uPx.value = this.pointScale;
    this.back.scale.set(22, 22 / 1.7, 1);
  }

  private camX(r: number) {
    const xs = this.actors.map((x) => x.x);
    if (!xs.length) return 0;
    const u = THREE.MathUtils.clamp((r - this.T0) / this.P, 0, xs.length - 1);
    const i = Math.min(xs.length - 2, Math.floor(u));
    if (xs.length < 2) return xs[0];
    const f = u - i;
    const e = f < 0.3 ? 0 : smooth(0.3, 1, f);
    return xs[i] + (xs[i + 1] - xs[i]) * e;
  }

  protected update(t: number, out: number, fade: number) {
    const r = this.ready < 0 ? -1 : t - this.ready;
    const loaded = r >= 0;
    const n = this.actors.length;
    const T1 = this.T0 + this.P * Math.max(0, n - 1) + 0.9;
    const pull = smooth(T1, T1 + 2.0, r);
    const wide = this.a >= 1;

    // Camera: close travelling, then pull back on the whole cast (on a phone: settle on the MVP).
    const halfV = this.halfV;
    const close = 1.35 / halfV;
    const xs = this.actors.map((x) => x.x);
    const span = (xs.length ? Math.max(...xs) - Math.min(...xs) : 0) + 2.0;
    const far = Math.max(close, (span / 2) / (halfV * this.a * 0.95), 1.45 / halfV);
    const mvp = this.actors.find((x) => x.p.mvp) ?? this.actors[0];
    const cx = this.camX(r);
    const endX = wide ? 0 : mvp?.x ?? 0;
    const endZ = wide ? far : close * 1.05;
    const drift = Math.sin(t * 0.25) * 0.05;
    this.camera.position.set(THREE.MathUtils.lerp(cx, endX, pull) + drift, 0.12 + pull * 0.1, THREE.MathUtils.lerp(close, endZ, pull) + (1 - smooth(0, this.T0, r)) * 0.6 + out * 0.4);
    this.camera.lookAt(this.camera.position.x - drift * 0.5, 0.05 + pull * 0.05, 0);

    // Letterbox.
    const open = smooth(0.1, 1.2, r);
    const band = wide ? 0.004 + open * (0.5 * Math.min(1, this.a / 2.2) - 0.004) : 0.004 + open * 0.43;
    const hv = halfV;
    this.bars.forEach((b, i) => {
      const h = hv * (1 - 2 * band) + 0.01;
      b.scale.set(2 * hv * this.a + 0.1, h, 1);
      b.position.set(0, (i ? -1 : 1) * (hv - h / 2 + 0.005), -1);
    });

    // Back plate and dust.
    const bm = this.back.material.uniforms;
    bm.uOn.value = (loaded ? smooth(0.2, 1.6, r) : 0) * fade;
    bm.uWarm.value = pull;
    this.back.position.x = this.camera.position.x * 0.7;
    const dm = this.dust.material.uniforms;
    dm.uTime.value = t;
    dm.uOn.value = smooth(0.8, 2.2, r) * fade * 0.8;

    // Each champion: focus when the camera is in front of it, then the final lighting.
    for (const ac of this.actors) {
      const u = ac.mesh.material.uniforms;
      const d = Math.abs(ac.x - cx);
      const inFocus = 1 - smooth(0.25, 1.1, d);
      const travel = 1 - pull;
      u.uOn.value = (loaded ? smooth(0.4, 1.6, r) : 0) * fade;
      const endBlur = ac.p.boulet ? 0.45 : 0;
      u.uBlur.value = r < this.T0 - 0.4 ? 1 : travel * (1 - inFocus) * 1.0 + pull * endBlur;
      const endExp = ac.p.mvp ? 1.15 : ac.p.boulet ? 0.5 : 0.72;
      u.uExp.value = travel * (0.45 + inFocus * 0.6) + pull * endExp;
      u.uRim.value = ac.p.mvp ? pull * 0.9 + travel * inFocus * 0.4 : travel * inFocus * 0.35;
      u.uSat.value = ac.p.boulet ? 1 - pull * 0.85 : 1;
      u.uRed.value = ac.p.boulet ? pull * 0.35 : 0;
      if (r >= this.T0 - 0.4 && cx >= ac.x - 0.3 && ac.seen < 0) {
        ac.seen = r;
        this.once(`see${ac.x}`, () => sfx.whoosh());
      }
      const since = ac.seen < 0 ? -1 : r - ac.seen;
      if (ac.label) {
        const lu = ac.label.material.uniforms;
        lu.uReveal.value = smooth(0, 0.7, since);
        lu.uOn.value = (since >= 0 ? 1 : 0) * fade * (ac.p.boulet ? 1 - pull * 0.4 : 1);
      }
      if (ac.strike) {
        const su = ac.strike.material.uniforms;
        su.uP.value = smooth(0.5, 0.9, since);
        su.uOn.value = fade;
        if (since >= 0.5) this.once("strike", () => sfx.stamp());
      }
    }
    if (pull > 0.6) this.once("mvp", () => sfx.crown());

    // Rays from the MVP at the end.
    if (mvp) {
      this.tmp.set(mvp.x, 0.6, 0.3).project(this.camera);
      (this.rays.uniforms.uLight.value as THREE.Vector2).set(this.tmp.x * 0.5 + 0.5, this.tmp.y * 0.5 + 0.5);
    }
    this.rays.uniforms.uStrength.value = pull * 0.35 * fade;

    // Title card, then the credit.
    const dist = 2;
    const viewW = 2 * hv * dist * this.a;
    if (this.title) {
      const tu = this.title.material.uniforms;
      const card = smooth(0.4, 1.4, r) * (1 - smooth(this.T0 - 0.4, this.T0 + 0.2, r));
      const c0 = T1 + 3.2;
      const top = smooth(T1 + 1.2, T1 + 2.2, r) * (1 - smooth(c0 - 0.5, c0, r));
      tu.uReveal.value = Math.max(smooth(0.4, 1.4, r) * (r < this.T0 + 0.2 ? 1 : 0), r > T1 ? smooth(T1 + 1.2, T1 + 2.2, r) : 0);
      tu.uOn.value = Math.max(card, top) * fade;
      const s = Math.min((viewW * (top > 0 ? 0.5 : 0.62)) / this.title.geometry.parameters.width, 0.36 * dist / 2);
      this.title.scale.setScalar(s);
      const topY = hv * dist * (2 * band) * 0.5 * (wide ? 0.82 : 0.86);
      this.title.position.set(0, top > 0 ? topY : 0, -dist);
    }
    if (this.credit) {
      const cu = this.credit.material.uniforms;
      const c0 = T1 + 3.2;
      cu.uReveal.value = smooth(c0, c0 + 1.2, r);
      cu.uOn.value = smooth(c0, c0 + 0.3, r) * fade;
      this.credit.scale.setScalar(Math.min((viewW * 0.62) / this.credit.geometry.parameters.width, 0.2));
      this.credit.position.set(0, hv * dist * (2 * band) * 0.5 * (wide ? 0.8 : 0.84), -dist);
      if (r >= c0) this.once("credit", () => sfx.vote());
    }
  }
}

export function CinemaReveal({ players, win, gage, onClose }: { players: RevealPlayer[]; win: boolean; gage: string; onClose: () => void }) {
  return <Overlay label={win ? "Victoire" : "Défaite"} onClose={onClose} make={(c, o) => new PosterStage(c, { players, win, gage }, o)} />;
}
