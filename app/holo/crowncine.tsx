"use client";

/**
 * Coronation, cinema style: darkness, one spotlight falls on the king's champion, the camera tilts up from the
 * feet to the face through golden dust, then a crown draws itself in strokes of light above the head.
 */
import * as THREE from "three";
import { sfx } from "../fx";
import { Stage, type StageOpts, holoArt, loadFonts, loadImage, smooth } from "./core";
import { DUST, TITLE, titleLine, titleTexture, type Line } from "./cinema";
import { loadLayers } from "./layers";
import { Overlay } from "./scenes";

const SPOT = {
  vertexShader: TITLE.vertexShader,
  fragmentShader: /* glsl */ `
    uniform sampler2D map, mask, fill; uniform vec2 uScale, uCenter, uRes;
    uniform float uZoom, uHasMask, uSpot, uSpotX, uExp, uBand, uRim, uTime;
    varying vec2 vUv;
    vec2 cover(vec2 s){ return clamp((s - 0.5) * uScale / uZoom + uCenter, 0.001, 0.999); }
    float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
    void main(){
      vec2 uv = cover(vUv);
      vec3 c = texture2D(map, uv).rgb;
      float al = 1.0;
      vec3 bg = c;
      if (uHasMask > 0.5) {
        al = smoothstep(0.1, 0.9, texture2D(mask, uv).r);
        vec4 f = texture2D(fill, uv);
        bg = mix(c, f.rgb, smoothstep(0.04, 0.35, f.a));
      }
      float aspect = uRes.x / uRes.y;
      // The spot: a pool of light on the champion, from above.
      float dx = (vUv.x - uSpotX) * aspect;
      float pool = exp(-dx * dx * 2.6) * smoothstep(-0.2, 0.5, vUv.y);
      float lit = uSpot * (0.18 + 1.05 * pool);
      // Rim from the top edge of the cut-out.
      vec2 px = 2.0 / vec2(640.0, 378.0);
      float gy = texture2D(mask, uv + vec2(0.0, px.y)).r - texture2D(mask, uv - vec2(0.0, px.y)).r;
      float rim = clamp(-gy * 2.0, 0.0, 1.0) * al * uHasMask;
      vec3 fg = c * lit + vec3(1.0, 0.82, 0.5) * rim * uRim * pool;
      vec3 back = bg * (0.06 + 0.1 * uSpot * pool);
      vec3 col = mix(back, fg, al);
      // Visible cone of light, behind the champion.
      float w = mix(0.03, 0.42, 1.0 - vUv.y);
      float cone = smoothstep(w, w * 0.35, abs(dx)) * smoothstep(0.0, 0.6, vUv.y);
      float haze = 0.75 + 0.25 * vn(vec2(dx * 6.0, vUv.y * 3.0 - uTime * 0.15));
      col += vec3(1.0, 0.88, 0.62) * cone * haze * 0.16 * uSpot * (1.0 - al * 0.75);
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(col * vec3(0.92, 1.0, 1.06), col * vec3(1.06, 1.0, 0.92), smoothstep(0.1, 0.6, l));
      col *= uExp;
      float bar = smoothstep(uBand, uBand + 0.0015, abs(vUv.y - 0.5));
      gl_FragColor = vec4(mix(col, vec3(0.0), bar), 1.0);
    }`,
};

/** A crown drawn with strokes of light. */
const CROWN = {
  vertexShader: TITLE.vertexShader,
  fragmentShader: /* glsl */ `
    uniform vec2 uPos, uRes; uniform float uSize, uP, uOn;
    varying vec2 vUv;
    vec2 pt(int i){
      if (i == 0) return vec2(-1.0, 0.0);
      if (i == 1) return vec2(-1.0, 0.62);
      if (i == 2) return vec2(-0.5, 0.28);
      if (i == 3) return vec2(0.0, 0.85);
      if (i == 4) return vec2(0.5, 0.28);
      if (i == 5) return vec2(1.0, 0.62);
      if (i == 6) return vec2(1.0, 0.0);
      return vec2(-1.0, 0.0);
    }
    void main(){
      vec2 p = (vUv - uPos) * uRes / uRes.y / uSize;
      float total = 0.0;
      for (int i = 0; i < 7; i++) total += length(pt(i + 1) - pt(i));
      float drawn = uP * total, acc = 0.0, d = 1e3;
      for (int i = 0; i < 7; i++) {
        vec2 a = pt(i), b = pt(i + 1);
        float L = length(b - a);
        float k = clamp((drawn - acc) / L, 0.0, 1.0);
        acc += L;
        if (k <= 0.0) continue;
        vec2 ba = (b - a) * k;
        float h = clamp(dot(p - a, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
        d = min(d, length(p - a - ba * h));
      }
      float gems = 0.0;
      for (int j = 1; j < 6; j += 2) gems += exp(-pow(length(p - pt(j) - vec2(0.0, 0.1)) * 9.0, 2.0)) * step(0.999, uP);
      float px = 1.0 / (uRes.y * uSize);
      float core = 1.0 - smoothstep(px * 1.2, px * 2.6, d);
      float glow = exp(-d * 9.0) * 0.55;
      vec3 col = vec3(1.0, 0.86, 0.55) * (core * 1.4 + glow) + vec3(1.0, 0.95, 0.8) * gems * 1.5;
      float a = clamp(core + glow + gems, 0.0, 1.0);
      gl_FragColor = vec4(col * uOn, a * uOn);
    }`,
};

function headPoint(mask: HTMLImageElement) {
  const w = 160, h = 95;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const x = c.getContext("2d", { willReadFrequently: true })!;
  x.drawImage(mask, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data;
  // Largest blob near the top: take the rows of the upper part of the champion, weighted.
  let top = -1;
  for (let y = 0; y < h && top < 0; y++) {
    let cnt = 0;
    for (let xx = 0; xx < w; xx++) if (d[(y * w + xx) * 4] > 140) cnt++;
    if (cnt > 3) top = y;
  }
  if (top < 0) return new THREE.Vector2(0.5, 0.7);
  let sx = 0, sw = 0;
  for (let y = top; y < Math.min(h, top + 12); y++) for (let xx = 0; xx < w; xx++) {
    const k = d[(y * w + xx) * 4] / 255;
    sx += k * xx; sw += k;
  }
  return new THREE.Vector2(sw ? sx / sw / w : 0.5, 1 - top / h);
}

class CrownCinemaStage extends Stage {
  private shot = new THREE.ShaderMaterial({
    ...SPOT, depthWrite: false,
    uniforms: {
      map: { value: null }, mask: { value: null }, fill: { value: null }, uScale: { value: new THREE.Vector2(1, 1) }, uCenter: { value: new THREE.Vector2(0.5, 0.5) }, uRes: { value: new THREE.Vector2(1, 1) },
      uZoom: { value: 1 }, uHasMask: { value: 0 }, uSpot: { value: 0 }, uSpotX: { value: 0.5 }, uExp: { value: 1 }, uBand: { value: 0 }, uRim: { value: 0 }, uTime: { value: 0 },
    },
  });
  private plane = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.shot);
  private crown = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    ...CROWN, transparent: true, depthWrite: false, depthTest: false,
    uniforms: { uPos: { value: new THREE.Vector2(0.5, 0.7) }, uRes: { value: new THREE.Vector2(1, 1) }, uSize: { value: 0.08 }, uP: { value: 0 }, uOn: { value: 0 } },
  }));
  private dust: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private title?: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private sub?: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private imgAspect = 16 / 9;
  private subject = new THREE.Vector2(0.5, 0.5);
  private head = new THREE.Vector2(0.5, 0.75);
  private ready = -1;
  private a = 1;

  constructor(canvas: HTMLCanvasElement, private o: { champ: string; name: string; kda: string }, opts: StageOpts) {
    super(canvas, { autoExit: 11.5, outro: 1.6, ...opts });
    this.scene.fog = null;
    this.bloom.strength = 0.45;
    this.bloom.threshold = 0.78;
    this.final.uniforms.uVignette.value = 0.8;
    this.crown.position.z = 0.1;
    this.crown.renderOrder = 8;
    const N = 260, pos = new Float32Array(N * 3), seed = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (Math.random() * 2 - 1) * 0.5;
      pos[i * 3 + 1] = Math.random() * 2.4 - 1.2;
      pos[i * 3 + 2] = Math.random() * 1.2 - 0.3;
      seed[i] = Math.random();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
    this.dust = new THREE.Points(g, new THREE.ShaderMaterial({
      ...DUST,
      vertexShader: DUST.vertexShader.replace("uTime * (0.03 + aSeed * 0.04) + 1.2", "-uTime * (0.04 + aSeed * 0.05) + 1.2"),
      uniforms: { uTime: { value: 0 }, uFocusZ: { value: 0.2 }, uPx: { value: 1 }, uOffS: { value: new THREE.Vector2() }, uOn: { value: 0 }, uBand: { value: 0.5 }, uResY: { value: 1 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.dust.frustumCulled = false;
    this.scene.add(this.plane, this.dust, this.crown);
    this.load();
    this.start();
  }

  private async load() {
    const fonts = document.fonts?.load ? Promise.all([document.fonts.load("200 100px Montserrat"), document.fonts.load("500 60px Montserrat")]).catch(() => {}) : 0;
    const [img] = await Promise.all([loadImage(holoArt(this.o.champ)), loadFonts(), fonts]);
    if (this.disposed) return;
    if (img) {
      const tex = new THREE.Texture(img);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
      tex.needsUpdate = true;
      this.track(tex);
      this.shot.uniforms.map.value = tex;
      this.imgAspect = img.width / img.height;
      const L = await loadLayers(this.o.champ, img);
      if (this.disposed) return;
      if (L) {
        this.shot.uniforms.mask.value = L.mask;
        this.shot.uniforms.fill.value = L.fill;
        this.shot.uniforms.uHasMask.value = 1;
        this.subject.copy(L.subject);
        this.head.copy(headPoint(L.mask.image as HTMLImageElement));
        this.track(L.mask);
        this.track(L.fill);
      }
    }
    const mk = (lines: Line[], w: number) => {
      const t = titleTexture(lines, w);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(t.aspect, 1), new THREE.ShaderMaterial({
        ...TITLE, uniforms: { map: { value: t.tex }, uReveal: { value: 0 }, uSweep: { value: -1 }, uOn: { value: 0 } }, transparent: true, depthWrite: false, depthTest: false,
      }));
      m.position.z = 0.12;
      m.renderOrder = 9;
      this.scene.add(m);
      return m;
    };
    this.title = mk([{ ...titleLine("trailer", "ROI DE LA VILLA", 170), fill: "gold" }], 2400);
    this.sub = mk([
      { text: this.o.name.toUpperCase(), font: "500", size: 90, spacing: 30, family: "Montserrat", color: "#fff1cf" },
      { text: `Meilleur KDA ${this.o.kda}  ·  impose un champion à la prochaine game`, font: "400", size: 50, spacing: 6, family: "Montserrat", color: "#d9c9a3" },
    ], 2200);
    this.layout();
    this.ready = this.now();
  }

  protected layout() {
    this.a = this.camera.aspect;
    const D = 1 / this.halfV;
    this.camera.position.set(0, 0, D);
    this.camera.lookAt(0, 0, 0);
    this.plane.scale.set(this.a, 1, 1);
    this.crown.scale.set(this.a, 1, 1);
    const s = this.shot.uniforms.uScale.value as THREE.Vector2;
    if (this.a > this.imgAspect) s.set(1, this.imgAspect / this.a);
    else s.set(this.a / this.imgAspect, 1);
    (this.shot.uniforms.uRes.value as THREE.Vector2).set(this.w, this.h);
    (this.crown.material.uniforms.uRes.value as THREE.Vector2).set(this.w, this.h);
    this.dust.material.uniforms.uPx.value = this.pointScale;
  }

  protected update(t: number, out: number, fade: number) {
    const u = this.shot.uniforms;
    const r = this.ready < 0 ? -1 : t - this.ready;
    const wide = this.a > 1.3;
    const open = smooth(0.1, 1.2, r);
    u.uBand.value = wide ? 0.004 + open * (0.5 * Math.min(1, this.a / 2.25) - 0.004) : 0.004 + open * 0.5;
    u.uTime.value = t;
    // The spot switches on with a soft thud, then stays.
    const on = smooth(0.9, 1.3, r);
    u.uSpot.value = on * fade;
    u.uExp.value = (r < 0 ? 0 : 1) * fade;
    u.uRim.value = smooth(3, 5, r) * 0.9;
    if (r >= 0.9) this.once("spot", () => sfx.stamp());

    // Tilt up from the feet to the face while the camera slowly pulls back.
    const tilt = smooth(1.0, 5.2, r);
    const z = THREE.MathUtils.lerp(1.7, 1.12, smooth(1.0, 6.0, r)) + out * 0.03;
    u.uZoom.value = z;
    const sc = u.uScale.value as THREE.Vector2;
    const hx = (0.5 * sc.x) / z, hy = (0.5 * sc.y) / z;
    const cx = THREE.MathUtils.clamp(THREE.MathUtils.lerp(this.subject.x, this.head.x, 0.6), hx, 1 - hx);
    const yLow = hy, yHigh = THREE.MathUtils.clamp(this.head.y - (0.2 * sc.y) / z, hy, 1 - hy);
    const cy = THREE.MathUtils.lerp(yLow, yHigh, tilt);
    (u.uCenter.value as THREE.Vector2).set(cx, cy);
    const toScreen = (p: THREE.Vector2) => new THREE.Vector2((p.x - cx) * z / sc.x + 0.5, (p.y - cy) * z / sc.y + 0.5);
    const hs = toScreen(this.head);
    u.uSpotX.value = THREE.MathUtils.clamp(hs.x, 0.2, 0.8);

    // Dust drifts down in the cone.
    const dm = this.dust.material.uniforms;
    dm.uTime.value = t;
    dm.uOn.value = on * fade * 0.9;
    dm.uBand.value = u.uBand.value;
    dm.uResY.value = this.h * this.renderer.getPixelRatio();
    this.dust.position.x = (u.uSpotX.value - 0.5) * 2 * this.a;

    // The crown draws itself above the head, then settles.
    const C0 = 5.0;
    const cm = this.crown.material.uniforms;
    const p = smooth(C0, C0 + 1.6, r);
    cm.uP.value = p;
    cm.uOn.value = (r >= C0 ? 1 : 0) * fade;
    cm.uSize.value = THREE.MathUtils.clamp(0.06 * (wide ? 1 : 0.8), 0.04, 0.08);
    const settle = smooth(C0 + 1.2, C0 + 2.2, r);
    (cm.uPos.value as THREE.Vector2).set(hs.x, Math.min(0.9, hs.y + 0.1 - settle * 0.03));
    if (r >= C0) this.once("crown", () => sfx.crown());

    // Title and name.
    const T = C0 + 1.9;
    const viewW = 2 * this.a;
    if (this.title && this.sub) {
      const tm = this.title.material.uniforms, sm = this.sub.material.uniforms;
      tm.uReveal.value = smooth(T, T + 1.1, r);
      tm.uSweep.value = r < T ? -1 : -0.3 + ((r - T - 0.6) * 0.45) % 2.4;
      tm.uOn.value = (r >= T ? 1 : 0) * fade;
      this.title.scale.setScalar(Math.min(Math.min(viewW * 0.8, 2.1) / this.title.geometry.parameters.width, 0.4));
      this.title.position.y = wide ? -0.5 : -0.42;
      sm.uReveal.value = smooth(T + 0.7, T + 1.7, r);
      sm.uOn.value = (r >= T + 0.7 ? 1 : 0) * fade;
      this.sub.scale.setScalar(Math.min(Math.min(viewW * 0.84, 1.7) / this.sub.geometry.parameters.width, 0.26));
      this.sub.position.y = wide ? -0.7 : -0.62;
      if (r >= T) this.once("title", () => sfx.impact());
    }
  }
}

export function CinemaCoronation({ champ, name, kda, onClose }: { champ: string; name: string; kda: string; onClose: () => void }) {
  return <Overlay label={`${name} est couronné roi de la villa`} onClose={onClose} make={(c, o) => new CrownCinemaStage(c, { champ, name, kda }, o)} />;
}
