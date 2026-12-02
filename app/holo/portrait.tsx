"use client";

/**
 * The leader's living portrait (replaces the crystal): their champion's splash in two rigid layers that breathe,
 * graded by the mood of the villa. Calm is neutral; a sync sends scans of light down the frame; a win streak
 * warms it to gold with embers; a losing streak drains the colour and leaves it cold.
 */
import { useEffect, useRef } from "react";
import * as THREE from "three";
import type { CrystalMood } from "../fx-scenes";
import { Stage, holoArt, loadImage, smooth } from "./core";
import { DUST, TITLE, titleLine, titleTexture } from "./cinema";
import { LAYERS, loadLayers } from "./layers";

type Mat = THREE.ShaderMaterial;
type Grade = { tint: THREE.Vector3; sat: number; exp: number; rim: number; embers: number; scan: number; breathe: number; vig: number };

const GRADES: Record<CrystalMood, Grade> = {
  calm: { tint: new THREE.Vector3(1, 1, 1), sat: 1, exp: 0.95, rim: 0.25, embers: 0.25, scan: 0, breathe: 1, vig: 0.75 },
  sync: { tint: new THREE.Vector3(0.9, 1.02, 1.12), sat: 0.95, exp: 1.0, rim: 0.35, embers: 0.15, scan: 1, breathe: 1.6, vig: 0.7 },
  streak: { tint: new THREE.Vector3(1.14, 1.0, 0.8), sat: 1.15, exp: 1.08, rim: 0.85, embers: 1, scan: 0, breathe: 1.3, vig: 0.65 },
  lose: { tint: new THREE.Vector3(0.82, 0.92, 1.08), sat: 0.3, exp: 0.68, rim: 0, embers: 0, scan: 0, breathe: 0.6, vig: 1 },
};

/** LAYERS with a colour grade added before exposure. */
const GRADED = {
  vertexShader: LAYERS.vertexShader,
  fragmentShader: LAYERS.fragmentShader
    .replace("varying vec2 vUv;", "uniform vec3 uTint; uniform float uSat; varying vec2 vUv;")
    .replace("col *= uExp;", "col = mix(vec3(dot(col, vec3(0.299, 0.587, 0.114))), col, uSat) * uTint; col *= uExp;"),
};

/** A soft line of light that runs down the frame (the sync scan). */
const SCAN = {
  vertexShader: LAYERS.vertexShader,
  fragmentShader: /* glsl */ `
    uniform float uY, uOn; varying vec2 vUv;
    void main(){
      float d = vUv.y - uY;
      float line = exp(-d * d * 9000.0) * 0.8 + exp(-max(d, 0.0) * 18.0) * step(0.0, d) * 0.12;
      gl_FragColor = vec4(vec3(0.55, 0.92, 1.0) * line * uOn, 1.0);
    }`,
};

class PortraitStage extends Stage {
  private shot: Mat = new THREE.ShaderMaterial({
    ...GRADED, depthWrite: false,
    uniforms: {
      map: { value: null }, mask: { value: null }, fill: { value: null }, uScale: { value: new THREE.Vector2(1, 1) }, uCenter: { value: new THREE.Vector2(0.5, 0.5) },
      uRes: { value: new THREE.Vector2(1, 1) }, uBoxC: { value: new THREE.Vector2(0.5, 0.5) }, uBoxH: { value: new THREE.Vector2(0.1, 0.1) },
      uBgOff: { value: new THREE.Vector2() }, uFgOff: { value: new THREE.Vector2() }, uLightDir: { value: new THREE.Vector2(0, 1) },
      uHasMask: { value: 0 }, uBgZoom: { value: 1 }, uFgZoom: { value: 1 }, uBgBlur: { value: 0.45 }, uFgBlur: { value: 0 }, uExp: { value: 0 }, uBand: { value: 0.5 }, uBoxA: { value: 0 }, uRim: { value: 0 },
      uTint: { value: new THREE.Vector3(1, 1, 1) }, uSat: { value: 1 },
    },
  });
  private plane = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.shot);
  private scan = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ ...SCAN, uniforms: { uY: { value: 2 }, uOn: { value: 0 } }, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending }));
  private dust: THREE.Points<THREE.BufferGeometry, Mat>;
  private name?: THREE.Mesh<THREE.PlaneGeometry, Mat>;
  private sub?: THREE.Mesh<THREE.PlaneGeometry, Mat>;
  private mood: CrystalMood;
  private cur: Grade;
  private aspect = 16 / 9;
  private subject = new THREE.Vector2(0.5, 0.5);
  private ready = -1;
  private changed = -9;
  private last = 0;
  private a = 1;

  constructor(canvas: HTMLCanvasElement, private o: { champ: string; name: string; line: string }, mood: CrystalMood) {
    super(canvas, {});
    this.mood = mood;
    const g = GRADES[mood];
    this.cur = { ...g, tint: g.tint.clone() };
    this.scene.fog = null;
    this.bloom.strength = 0.35;
    this.bloom.threshold = 0.82;
    this.scan.renderOrder = 5;
    this.scan.position.z = 0.05;
    const N = 160, pos = new Float32Array(N * 3), seed = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (Math.random() * 2 - 1) * 2.4;
      pos[i * 3 + 1] = Math.random() * 2.4 - 1.2;
      pos[i * 3 + 2] = Math.random() * 1.2 - 0.3;
      seed[i] = Math.random();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
    this.dust = new THREE.Points(geo, new THREE.ShaderMaterial({
      ...DUST, uniforms: { uTime: { value: 0 }, uFocusZ: { value: 0.1 }, uPx: { value: 1 }, uOffS: { value: new THREE.Vector2() }, uOn: { value: 0 }, uBand: { value: 0.5 }, uResY: { value: 1 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.dust.frustumCulled = false;
    this.scene.add(this.plane, this.scan, this.dust);
    this.load();
    this.start();
  }

  setMood(m: CrystalMood) {
    if (m === this.mood) return;
    this.mood = m;
    this.changed = this.now();
  }

  private async load() {
    const fonts = document.fonts?.load ? Promise.all([document.fonts.load("200 100px Montserrat"), document.fonts.load("400 60px Montserrat")]).catch(() => {}) : 0;
    const [img] = await Promise.all([loadImage(holoArt(this.o.champ)), fonts]);
    if (!img || this.disposed) return;
    const tex = new THREE.Texture(img);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    tex.needsUpdate = true;
    this.track(tex);
    const L = await loadLayers(this.o.champ, img);
    if (this.disposed) return;
    const u = this.shot.uniforms;
    u.map.value = tex;
    if (L) {
      this.track(L.mask);
      this.track(L.fill);
      u.mask.value = L.mask;
      u.fill.value = L.fill;
      u.uHasMask.value = 1;
      this.subject.copy(L.subject);
    }
    this.aspect = img.width / img.height;
    const mk = (line: ReturnType<typeof titleLine>, w: number) => {
      const t = titleTexture([line], w);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(t.aspect, 1), new THREE.ShaderMaterial({
        ...TITLE, uniforms: { map: { value: t.tex }, uReveal: { value: 0 }, uSweep: { value: -1 }, uOn: { value: 0 } }, transparent: true, depthWrite: false, depthTest: false,
      }));
      m.position.z = 0.1;
      m.renderOrder = 10;
      this.scene.add(m);
      return m;
    };
    this.name = mk(titleLine("trailer", this.o.name.toUpperCase(), 160), 2400);
    this.sub = mk({ text: this.o.line.toUpperCase(), font: "400", size: 52, spacing: 18, family: "Montserrat", color: "#d9dde4" }, 1800);
    this.layout();
    this.ready = this.now();
  }

  protected layout() {
    this.a = this.camera.aspect;
    this.camera.position.set(0, 0, 1 / this.halfV);
    this.camera.lookAt(0, 0, 0);
    this.plane.scale.set(this.a, 1, 1);
    this.scan.scale.set(this.a, 1, 1);
    (this.shot.uniforms.uRes.value as THREE.Vector2).set(this.w, this.h);
    this.dust.material.uniforms.uPx.value = this.pointScale;
    const s = this.shot.uniforms.uScale.value as THREE.Vector2;
    if (this.a > this.aspect) s.set(1, this.aspect / this.a);
    else s.set(this.a / this.aspect, 1);
  }

  protected update(t: number) {
    const dt = Math.min(0.1, Math.max(0, t - this.last));
    this.last = t;
    const g = GRADES[this.mood], c = this.cur, k = 1 - Math.exp(-dt * 1.8);
    c.tint.lerp(g.tint, k);
    for (const key of ["sat", "exp", "rim", "embers", "scan", "breathe", "vig"] as const) c[key] += (g[key] - c[key]) * k;
    const u = this.shot.uniforms;
    const r = this.ready < 0 ? -1 : t - this.ready;
    const on = smooth(0, 1.6, r);

    // Breathing: the champion swells a little and the background drifts the other way, both rigid.
    const ph = t * 0.55 * c.breathe;
    const br = Math.sin(ph) * 0.5 + 0.5;
    const z = 1.04 + Math.sin(t * 0.07) * 0.01;
    u.uBgZoom.value = z;
    u.uFgZoom.value = z * (1.008 + br * 0.012);
    (u.uBgOff.value as THREE.Vector2).set(Math.sin(t * 0.11) * 0.012, Math.cos(t * 0.09) * 0.004);
    (u.uFgOff.value as THREE.Vector2).set(-Math.sin(t * 0.11) * 0.01, -br * 0.004);
    const sc = u.uScale.value as THREE.Vector2;
    const hx = (0.5 * sc.x) / z, hy = (0.5 * sc.y) / z;
    (u.uCenter.value as THREE.Vector2).set(
      THREE.MathUtils.clamp(THREE.MathUtils.lerp(0.5, this.subject.x, 0.8), hx, 1 - hx),
      THREE.MathUtils.clamp(THREE.MathUtils.lerp(0.5, this.subject.y, 0.3), hy, 1 - hy),
    );
    // The light swings slowly around the champion; the rim follows it.
    const la = 1.9 + Math.sin(t * 0.23) * 0.6;
    (u.uLightDir.value as THREE.Vector2).set(Math.cos(la), Math.sin(la));
    u.uRim.value = c.rim * (0.75 + 0.25 * br);
    u.uTint.value.copy(c.tint);
    u.uSat.value = c.sat;
    // A mood change dips the exposure and brings it back, like a cut in the edit.
    const since = t - this.changed;
    const dip = since < 1.2 ? Math.sin((since / 1.2) * Math.PI) * 0.35 : 0;
    u.uExp.value = c.exp * on * (1 - dip);
    u.uBgBlur.value = 0.45 + (1 - c.sat) * 0.3;
    this.final.uniforms.uVignette.value = c.vig;

    // Sync: a scan of light every 1.6 s.
    const sm = this.scan.material.uniforms;
    sm.uY.value = 1.15 - ((t % 1.6) / 1.6) * 1.3;
    sm.uOn.value = c.scan * on * 0.6;

    const dm = this.dust.material.uniforms;
    dm.uTime.value = t * (0.6 + c.embers * 0.9);
    dm.uOn.value = c.embers * on;
    dm.uResY.value = this.h * this.renderer.getPixelRatio();

    // Name bottom left, the line under it.
    if (this.name && this.sub) {
      const viewW = 2 * this.a, left = -this.a + Math.min(0.14, this.a * 0.08);
      const ns = Math.min((viewW * 0.5) / this.name.geometry.parameters.width, 0.3);
      this.name.scale.setScalar(ns);
      this.name.position.set(left + (this.name.geometry.parameters.width * ns) / 2, -0.62, 0.1);
      const ss = Math.min((viewW * 0.42) / this.sub.geometry.parameters.width, 0.11);
      this.sub.scale.setScalar(ss);
      this.sub.position.set(left + (this.sub.geometry.parameters.width * ss) / 2 + 0.01, -0.8, 0.1);
      const nu = this.name.material.uniforms, su = this.sub.material.uniforms;
      nu.uReveal.value = smooth(0.4, 1.6, r);
      nu.uOn.value = smooth(0.4, 0.7, r);
      nu.uSweep.value = r < 2 ? -1 : -0.3 + ((r - 2) * 0.35) % 3;
      su.uReveal.value = smooth(1.0, 2.0, r);
      su.uOn.value = smooth(1.0, 1.3, r) * (0.55 + 0.45 * c.sat);
    }
  }
}

export function LivingPortrait({ champ, name, line, mood }: { champ: string; name: string; line: string; mood: CrystalMood }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<PortraitStage>(undefined);
  useEffect(() => {
    const s = new PortraitStage(canvas.current!, { champ, name, line }, mood);
    stage.current = s;
    return () => s.dispose();
  }, [champ, name, line]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => stage.current?.setMood(mood), [mood]);
  return <canvas ref={canvas} className="holo-inline holo-portrait" aria-label={`Portrait de ${name}, en tête du classement`} role="img" />;
}
