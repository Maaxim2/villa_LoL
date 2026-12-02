"use client";

/**
 * Trophy ceremony, Oscars style: the trophy's name on black, then the nominees' champions flash past faster
 * than you can read, slow down like a slot machine and land on the winner, who takes the golden light.
 * Votes are counted in strokes of light. Tap for the next trophy.
 */
import * as THREE from "three";
import { sfx } from "../fx";
import { Stage, type StageOpts, holoArt, loadFonts, loadImage, smooth } from "./core";
import { DUST, TALLY, TITLE, titleLine, titleTexture, type Line } from "./cinema";
import { LAYERS, loadLayers, type Layers } from "./layers";
import { Overlay } from "./scenes";

export type OscarTrophy = { label: string; winner: string; champ: string; votes: string };
type Art = { tex: THREE.Texture; L?: Layers; aspect: number; subject: THREE.Vector2 };
type Mat = THREE.ShaderMaterial;
type Text = THREE.Mesh<THREE.PlaneGeometry, Mat>;

const SEG = 9;

class OscarStage extends Stage {
  private shot = new THREE.ShaderMaterial({
    ...LAYERS, depthWrite: false,
    uniforms: {
      map: { value: null }, mask: { value: null }, fill: { value: null }, uScale: { value: new THREE.Vector2(1, 1) }, uCenter: { value: new THREE.Vector2(0.5, 0.5) },
      uRes: { value: new THREE.Vector2(1, 1) }, uBoxC: { value: new THREE.Vector2(0.5, 0.5) }, uBoxH: { value: new THREE.Vector2(0.1, 0.1) },
      uBgOff: { value: new THREE.Vector2() }, uFgOff: { value: new THREE.Vector2() }, uLightDir: { value: new THREE.Vector2(0, 1) },
      uHasMask: { value: 0 }, uBgZoom: { value: 1 }, uFgZoom: { value: 1 }, uBgBlur: { value: 0 }, uFgBlur: { value: 0 }, uExp: { value: 0 }, uBand: { value: 0 }, uBoxA: { value: 0 }, uRim: { value: 0 },
    },
  });
  private plane = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.shot);
  private tally = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.2), new THREE.ShaderMaterial({ ...TALLY, uniforms: { uCount: { value: 0 }, uOn: { value: 0 }, uAspect: { value: 2.5 } }, transparent: true, depthWrite: false, depthTest: false }));
  private dust: THREE.Points<THREE.BufferGeometry, Mat>;
  private arts = new Map<string, Art>();
  private texts: { label: Text; name: Text; votes: Text; count: number }[] = [];
  private nominees: string[] = [];
  private seg = 0;
  private segAt = 0;
  private plan: { champ: string; name: string; at: number }[] = [];
  private ready = -1;
  private a = 1;
  private lastFrame = -1;

  constructor(canvas: HTMLCanvasElement, private o: { trophies: OscarTrophy[]; names: string[]; champs: string[] }, opts: StageOpts) {
    super(canvas, { outro: 1.4, ...opts });
    this.scene.fog = null;
    this.bloom.strength = 0.4;
    this.bloom.threshold = 0.8;
    this.final.uniforms.uVignette.value = 0.75;
    this.tally.renderOrder = 9;
    this.tally.position.z = 0.1;
    const N = 220, pos = new Float32Array(N * 3), seed = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (Math.random() * 2 - 1) * 2.2;
      pos[i * 3 + 1] = Math.random() * 2.4 - 1.2;
      pos[i * 3 + 2] = Math.random() * 1.2 - 0.3;
      seed[i] = Math.random();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
    this.dust = new THREE.Points(g, new THREE.ShaderMaterial({
      ...DUST, uniforms: { uTime: { value: 0 }, uFocusZ: { value: 0.1 }, uPx: { value: 1 }, uOffS: { value: new THREE.Vector2() }, uOn: { value: 0 }, uBand: { value: 0.5 }, uResY: { value: 1 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.dust.frustumCulled = false;
    this.scene.add(this.plane, this.dust, this.tally);
    this.load();
    this.start();
  }

  private async load() {
    await Promise.all([loadFonts(), document.fonts?.load ? Promise.all([document.fonts.load("200 100px Montserrat"), document.fonts.load("500 60px Montserrat")]).catch(() => {}) : 0]);
    this.nominees = this.o.names.map((n, i) => `${n}|${this.o.champs[i] ?? this.o.trophies[0]?.champ ?? "Jinx"}`);
    const champs = new Set<string>([...this.o.champs, ...this.o.trophies.map((t) => t.champ)].filter(Boolean));
    await Promise.all([...champs].map(async (c) => {
      const img = await loadImage(holoArt(c));
      if (!img || this.disposed) return;
      const tex = new THREE.Texture(img);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
      tex.needsUpdate = true;
      this.track(tex);
      const L = await loadLayers(c, img);
      if (L) { this.track(L.mask); this.track(L.fill); }
      this.arts.set(c, { tex, L, aspect: img.width / img.height, subject: L?.subject ?? new THREE.Vector2(0.5, 0.5) });
    }));
    if (this.disposed) return;
    const mk = (lines: Line[], w: number) => {
      const t = titleTexture(lines, w);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(t.aspect, 1), new THREE.ShaderMaterial({
        ...TITLE, uniforms: { map: { value: t.tex }, uReveal: { value: 0 }, uSweep: { value: -1 }, uOn: { value: 0 } }, transparent: true, depthWrite: false, depthTest: false,
      }));
      m.position.z = 0.12;
      m.renderOrder = 10;
      this.scene.add(m);
      return m;
    };
    for (const tr of this.o.trophies) {
      const n = parseInt(tr.votes, 10);
      this.texts.push({
        label: mk([titleLine("trailer", tr.label.toUpperCase(), 130)], 2400),
        name: mk([{ ...titleLine("trailer", tr.winner.toUpperCase(), 190), fill: "gold" }], 2400),
        votes: mk([{ text: tr.votes, font: "400", size: 56, spacing: 10, family: "Montserrat", color: "#e6d7b0" }], 1600),
        count: Number.isFinite(n) ? Math.max(0, Math.min(5, n)) : 0,
      });
    }
    this.layout();
    this.ready = this.now();
    this.startSeg(0);
  }

  /** Build the flash montage of a trophy: nominees, faster then slower, landing on the winner. */
  private startSeg(i: number) {
    this.seg = i;
    this.segAt = this.ready < 0 ? 0 : this.now() - this.ready;
    const tr = this.o.trophies[i];
    const pool = this.nominees.map((s) => { const [name, champ] = s.split("|"); return { name, champ }; }).filter((x) => this.arts.has(x.champ));
    const plan: { champ: string; name: string; at: number }[] = [];
    let at = 1.2, d = 0.11, k = Math.floor(Math.random() * Math.max(1, pool.length));
    while (at < 3.6 && pool.length) {
      const pick = pool[k % pool.length];
      if (pick.name !== tr.winner || at < 3.0) plan.push({ ...pick, at });
      k++;
      at += d;
      d *= 1.22;
    }
    plan.push({ name: tr.winner, champ: this.arts.has(tr.champ) ? tr.champ : pool[0]?.champ ?? tr.champ, at: Math.max(at, 3.7) });
    this.plan = plan;
    this.lastFrame = -1;
  }

  exit() {
    if (this.ready >= 0 && this.seg < this.o.trophies.length - 1) this.startSeg(this.seg + 1);
    else super.exit();
  }

  protected layout() {
    this.a = this.camera.aspect;
    const D = 1 / this.halfV;
    this.camera.position.set(0, 0, D);
    this.camera.lookAt(0, 0, 0);
    this.plane.scale.set(this.a, 1, 1);
    (this.shot.uniforms.uRes.value as THREE.Vector2).set(this.w, this.h);
    this.dust.material.uniforms.uPx.value = this.pointScale;
  }

  private show(champ: string) {
    const art = this.arts.get(champ);
    const u = this.shot.uniforms;
    if (!art) return;
    u.map.value = art.tex;
    u.mask.value = art.L?.mask ?? null;
    u.fill.value = art.L?.fill ?? null;
    u.uHasMask.value = art.L ? 1 : 0;
    const s = u.uScale.value as THREE.Vector2;
    if (this.a > art.aspect) s.set(1, art.aspect / this.a);
    else s.set(this.a / art.aspect, 1);
  }

  protected update(t: number, out: number, fade: number) {
    const u = this.shot.uniforms;
    const r = this.ready < 0 ? -1 : t - this.ready;
    const q = r - this.segAt;
    const wide = this.a > 1.3;
    const open = smooth(0.1, 1.2, r);
    const band = wide ? 0.004 + open * (0.5 * Math.min(1, this.a / 2.25) - 0.004) : 0.004 + open * 0.5;
    u.uBand.value = band;

    // Which frame of the montage is on screen.
    let fi = -1;
    for (let i = 0; i < this.plan.length; i++) if (q >= this.plan[i].at) fi = i;
    const win = fi === this.plan.length - 1;
    if (fi !== this.lastFrame && fi >= 0) {
      this.lastFrame = fi;
      this.show(this.plan[fi].champ);
      if (win) sfx.crown();
      else sfx.tick();
    }
    const fT = fi >= 0 ? q - this.plan[fi].at : -1;
    const hold = win ? fT : 0;

    // Framing: each flash slightly zoomed; the winner gets a slow push-in and rack focus.
    const art = fi >= 0 ? this.arts.get(this.plan[fi].champ) : undefined;
    const z = win ? 1.05 + hold * 0.012 + out * 0.02 : 1.12 + fT * 0.25;
    u.uBgZoom.value = z;
    u.uFgZoom.value = z * (win ? 1 + hold * 0.006 : 1);
    const sc = u.uScale.value as THREE.Vector2;
    const sub = art?.subject ?? new THREE.Vector2(0.5, 0.5);
    const hx = (0.5 * sc.x) / z, hy = (0.5 * sc.y) / z;
    (u.uCenter.value as THREE.Vector2).set(
      THREE.MathUtils.clamp(THREE.MathUtils.lerp(0.5, sub.x, 0.85), hx, 1 - hx),
      THREE.MathUtils.clamp(THREE.MathUtils.lerp(0.5, sub.y, 0.15) + 0.02, hy, 1 - hy),
    );
    const glide = win ? smooth(0, 6, hold) - 0.5 : 0;
    (u.uBgOff.value as THREE.Vector2).set(glide * 0.02, 0);
    (u.uFgOff.value as THREE.Vector2).set(-glide * 0.025, 0);
    u.uFgBlur.value = win ? 0.8 * (1 - smooth(0.2, 1.4, hold)) : 0;
    u.uBgBlur.value = win ? 0.75 * smooth(0.2, 1.4, hold) : 0.3;
    u.uRim.value = win ? smooth(0.8, 2, hold) * 0.7 : 0;
    (u.uLightDir.value as THREE.Vector2).set(-0.4, 0.9).normalize();
    const flashIn = fi >= 0 ? smooth(0, 0.05, fT) : 0;
    u.uExp.value = (fi < 0 ? 0 : win ? 0.8 + 0.3 * smooth(0, 1.2, hold) : 0.62 * flashIn) * fade;
    this.final.uniforms.uFlash.value = win ? Math.exp(-hold * 6) * 0.18 : 0;

    const dm = this.dust.material.uniforms;
    dm.uTime.value = t;
    dm.uOn.value = (win ? smooth(0.3, 1.5, hold) : 0) * fade * 0.8;
    dm.uBand.value = band;
    dm.uResY.value = this.h * this.renderer.getPixelRatio();

    // Texts of the current trophy.
    const viewW = 2 * this.a, bandY = 2 * band;
    this.texts.forEach((x, i) => {
      const cur = i === this.seg;
      const lu = x.label.material.uniforms, nu = x.name.material.uniforms, vu = x.votes.material.uniforms;
      // Label: centred on black, then small at the top.
      const intro = smooth(0.1, 0.9, q) * (1 - smooth(1.0, 1.25, q));
      const top = win ? smooth(0.6, 1.4, hold) : 0;
      lu.uReveal.value = q < 1.25 ? smooth(0.1, 0.9, q) : smooth(0.6, 1.4, hold);
      lu.uSweep.value = -1;
      lu.uOn.value = cur ? Math.max(intro, top) * fade : 0;
      const ls = Math.min((viewW * (top > 0 ? 0.5 : 0.7)) / x.label.geometry.parameters.width, top > 0 ? 0.2 : 0.3);
      x.label.scale.setScalar(ls);
      x.label.position.y = top > 0 ? bandY * (wide ? 0.82 : 0.86) : 0;
      // Winner's name and votes.
      nu.uReveal.value = smooth(1.2, 2.2, hold);
      nu.uSweep.value = hold < 1.6 ? -1 : -0.3 + ((hold - 1.6) * 0.45) % 2.4;
      nu.uOn.value = cur && win ? smooth(1.2, 1.5, hold) * fade : 0;
      x.name.scale.setScalar(Math.min(Math.min(viewW * 0.8, 2.1) / x.name.geometry.parameters.width, 0.42));
      x.name.position.y = wide ? -0.42 : -0.36;
      vu.uReveal.value = smooth(2.6, 3.4, hold);
      vu.uOn.value = cur && win ? smooth(2.6, 2.8, hold) * fade : 0;
      x.votes.scale.setScalar(Math.min((viewW * 0.6) / x.votes.geometry.parameters.width, 0.16));
      x.votes.position.y = wide ? -0.62 : -0.54;
      if (cur && win && hold >= 1.2) this.once(`name${i}`, () => sfx.impact());
    });
    const tu = this.tally.material.uniforms;
    const cur = this.texts[this.seg];
    tu.uCount.value = cur && win ? Math.min(cur.count, Math.max(0, (hold - 2.0) / 0.3 + 0.6)) : 0;
    tu.uOn.value = cur && win ? smooth(1.9, 2.1, hold) * fade : 0;
    this.tally.scale.setScalar(Math.min(1, (viewW * 0.4) / 0.5) * 0.7);
    this.tally.position.y = wide ? -0.08 : -0.05;
    if (cur && win) for (let k = 0; k < cur.count; k++) if (hold >= 2.0 + k * 0.3) this.once(`v${this.seg}-${k}`, () => sfx.pip(k));

    // Auto-advance; the last trophy stays until tapped.
    if (q > SEG + 2 && this.seg < this.o.trophies.length - 1) this.startSeg(this.seg + 1);
  }
}

export function CinemaCeremony({ trophies, names, champs, onClose }: { trophies: OscarTrophy[]; names: string[]; champs: string[]; onClose: () => void }) {
  return <Overlay label="Cérémonie des trophées" hint="Touche pour passer au trophée suivant" onClose={onClose} make={(c, o) => new OscarStage(c, { trophies, names, champs }, o)} />;
}
