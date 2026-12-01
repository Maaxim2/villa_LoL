"use client";

/** The big moments of the app as WebGL holograms. Each scene is a Stage; React only mounts its canvas. */
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import * as THREE from "three";
import { sfx } from "../fx";
import {
  Bolts, CYAN, GOLD, RED, Stage, type StageOpts, V, confetti, crown, floor, beam, holoArt, hologram, holoText,
  hud, loadFonts, loadImage, orbs, rig, shock, smooth, type Rig,
} from "./core";

type Holo = ReturnType<typeof hologram>;
type Text = ReturnType<typeof holoText>;

/** Drive a hologram's uniforms for a build that started `built` seconds ago. */
function driveHolo(h: Holo, time: number, built: number, glitch: number, out: number, fade: number) {
  const u = h.mat.uniforms;
  u.uTime.value = time;
  u.uBuild.value = built >= 0 ? built / 1.35 : 0;
  u.uGlitch.value = glitch;
  u.uDissolve.value = out > 0 ? out : 0;
  u.uSweep.value = built >= 0 ? ((built * 0.55) % 1.6) - 0.2 : -1;
  u.uSettle.value = smooth(1.4, 2.4, built);
  h.fillMat.uniforms.uOn.value = fade * (glitch > 0.5 ? 0.6 : 1);
  h.fillMat.uniforms.uReveal.value = built >= 0 ? smooth(0.5, 1.9, built) : 0;
}

/** Reveal a line of holographic text that started `since` seconds ago. */
function driveText(x: Text, time: number, since: number, glitch: number, gain: number, dur = 0.55) {
  const u = x.mat.uniforms;
  u.uReveal.value = since >= 0 ? Math.min(1, since / dur) : 0;
  u.uTime.value = time;
  u.uGlitch.value = glitch + (since >= 0 && since < 0.2 ? 1 : 0);
  u.uGain.value = gain;
}

const lerpColor = (a: THREE.Color, b: THREE.Color, k: number) => a.clone().lerp(b, k);

/* ------------------------------------------------------------------ */
/* 1. Pentakill                                                         */
/* ------------------------------------------------------------------ */

class PentaStage extends Stage {
  private rig: Rig = rig();
  private bolts = new Bolts(10);
  private orbs = orbs();
  private shock = shock();
  private shock2 = shock();
  private holo?: Holo;
  private hud?: ReturnType<typeof hud>;
  private title?: Text;
  private sub?: Text;
  private H = 3.1;
  private dist = 9;
  private textScale = 1;
  private nextBolt = 0;

  constructor(canvas: HTMLCanvasElement, private o: { champ: string; champName: string; player: string }, opts: StageOpts) {
    super(canvas, { autoExit: 9.5, ...opts });
    this.scene.add(this.rig.group, this.bolts.group, this.orbs.group, this.shock.mesh, this.shock2.mesh);
    this.track(this.bolts);
    this.load();
    this.start();
  }

  private async load() {
    const [img] = await Promise.all([loadImage(holoArt(this.o.champ)), loadFonts()]);
    if (this.disposed) return;
    if (img) {
      this.holo = hologram(img, 5.9);
      this.H = this.holo.height;
      this.holo.group.position.y = 1.2;
      this.holo.refl.position.y = -1.2;
      this.hud = hud(5.9, this.H);
      this.hud.mesh.position.set(0, 1.2 + this.H / 2, -0.7);
      this.scene.add(this.holo.group, this.holo.refl, this.hud.mesh);
    }
    this.title = holoText([{ text: "PENTAKILL", font: "900", size: 230, spacing: 34 }], 5.0);
    this.title.mesh.position.set(0, 2.3, 1.2);
    this.sub = holoText([
      { text: this.o.player.toUpperCase(), font: "700", size: 120, spacing: 18 },
      { text: `${this.o.champName}  ·  5 éliminations d'affilée`, font: "500", size: 70, spacing: 6, color: "#bfefff" },
    ], 3.4);
    this.sub.mesh.position.set(0, 1.68, 1.2);
    this.scene.add(this.title.mesh, this.sub.mesh);
    this.resize();
  }

  protected layout() {
    this.bolts.setResolution(this.w, this.h);
    const portrait = this.camera.aspect < 1;
    this.dist = this.fit(0, 5, portrait ? 2.1 : 2.8);
    const halfW = (this.dist - 1.2) * this.halfV * this.camera.aspect;
    this.textScale = Math.min(1, (halfW * 2 * 0.92) / 5.0);
    this.sub?.mesh.scale.setScalar(Math.min(1, (halfW * 2 * 0.95) / 3.4));
    this.rig.dust.mat.uniforms.uScale.value = this.pointScale;
    if (this.holo) this.holo.mat.uniforms.uScale.value = this.pointScale;
  }

  protected update(t: number, out: number, fade: number) {
    const T_IMPACT = 1.75, T_TITLE = 3.4;
    const power = smooth(0, 0.9, t) * fade;
    const pips = Math.min(5, Math.max(0, Math.floor((t - 0.55) / 0.2) + 1));
    this.once("charge", () => sfx.charge());
    for (let i = 1; i <= pips; i++) this.once(`pip${i}`, () => sfx.pip(i));
    const since = t - T_IMPACT;
    if (since >= 0) this.once("impact", () => sfx.impact());
    const flash = since >= 0 ? Math.exp(-since * 7) * 0.8 : 0;
    const built = this.holo ? since : -1;

    this.rig.update(t, power * (0.6 + smooth(0, 1.6, t) * 0.4), flash, (since >= 0 ? 1 : smooth(0.3, 1.6, t) * 0.25) * fade);
    this.rig.floor.mat.uniforms.uWave.value = since >= 0 ? Math.min(1, since / 1.6) : -1;
    this.rig.rings.mat.uniforms.uPips.value = since >= 0 ? 5 : pips;
    this.rig.light.intensity *= fade;

    const glitch = this.glitch(t, T_IMPACT + 2) + (since >= 0 && since < 0.35 ? 1 : 0) + (out > 0 && out < 0.3 ? 1 : 0);
    if (this.holo) {
      driveHolo(this.holo, t, built, glitch, out, fade);
      this.holo.group.rotation.y = this.holo.refl.rotation.y = Math.sin(t * 0.35) * 0.08;
    }
    const titleT = t - T_TITLE;
    if (this.title && this.sub) {
      if (titleT >= 0) this.once("title", () => { for (let i = 0; i < 5; i++) setTimeout(() => !this.disposed && sfx.slam(), i * 70); });
      driveText(this.title, t, titleT, glitch, 1.05 * fade);
      driveText(this.sub, t, titleT - 0.5, glitch * 0.6, 0.95 * fade, 0.5);
      this.title.mesh.scale.setScalar((1 + (titleT >= 0 ? Math.exp(-titleT * 9) * 0.25 : 0)) * this.textScale);
    }

    // Lightning and kill orbs
    const C = this.rig.crystalPos;
    const pipPos = (i: number) => { const pa = -Math.PI / 2 + (i - 2) * 0.34; return V(Math.cos(pa) * 1.42, 0.22, -Math.sin(pa) * 1.42); };
    if (out === 0) {
      if (t > 0.3 && since < 0 && t >= this.nextBolt) {
        const a = Math.random() * Math.PI * 2, r = 1 + Math.random() * 1.2;
        this.bolts.strike(C, V(Math.cos(a) * r, 0.21, Math.sin(a) * r), t, 0.1 + Math.random() * 0.08, 0.9);
        this.nextBolt = t + 0.07 + Math.random() * 0.1;
      }
      if (since >= 0 && since < 0.6 && t >= this.nextBolt) {
        for (let k = 0; k < 2; k++) this.bolts.strike(C, V((Math.random() - 0.5) * 5.4, 1.4 + Math.random() * 3, (Math.random() - 0.5) * 0.6), t, 0.12, 0.7);
        this.nextBolt = t + 0.04;
      }
      if (since >= 2 && t >= this.nextBolt) {
        const side = Math.random() < 0.5 ? -1 : 1, y0 = 1.4 + Math.random() * (this.H - 0.4);
        this.bolts.strike(V(side * 2.9, y0, 0), V(side * 2.6, y0 + 0.4 + Math.random() * 0.8, 0.2), t, 0.12, 1.3);
        this.nextBolt = t + 0.7 + Math.random() * 1.4;
      }
    }
    this.orbs.list.forEach((o, i) => {
      const tStart = 0.55 + i * 0.2;
      if (t >= tStart && o.t0 < 0) { o.t0 = tStart; this.bolts.strike(pipPos(i), C, t, 0.22, 0.6); }
      o.trail.forEach((s, k) => {
        const u = (t - tStart - k * 0.035) / 0.42;
        s.visible = u >= 0 && u <= 1 && out === 0;
        if (!s.visible) return;
        const e = u * u * (3 - 2 * u), a = pipPos(i), ctrl = V(a.x * 0.6, 1.6, a.z * 0.6);
        s.position.copy(a.clone().multiplyScalar((1 - e) * (1 - e)).addScaledVector(ctrl, 2 * (1 - e) * e).addScaledVector(C, e * e));
        s.scale.setScalar((0.34 - k * 0.04) * (1 - u * 0.4));
      });
    });
    this.bolts.update(t, fade);
    this.shock.mat.uniforms.uP.value = since >= 0 ? since / 0.9 : -1;
    this.shock.mesh.scale.setScalar(0.3 + Math.max(0, since) * 9);
    this.shock2.mat.uniforms.uP.value = since >= 0.08 ? (since - 0.08) / 1.3 : -1;
    this.shock2.mesh.scale.setScalar(0.3 + Math.max(0, since - 0.08) * 5);
    if (this.hud) {
      this.hud.mat.uniforms.uTime.value = t;
      this.hud.mat.uniforms.uOn.value = smooth(1.2, 2.2, built) * fade * (glitch > 0.5 ? 0.4 : 1);
      this.hud.mesh.rotation.y = this.holo ? this.holo.group.rotation.y : 0;
    }

    // Camera
    const intro = 1 - smooth(0, 2.6, t);
    const d = this.dist * (1 + intro * 0.35);
    const ang = Math.sin(t * 0.22) * 0.2 - intro * 0.35;
    const shake = flash * 0.12;
    this.camera.position.set(Math.sin(ang) * d + (Math.random() - 0.5) * shake, 2.65 + intro * 0.6 + (Math.random() - 0.5) * shake, Math.cos(ang) * d);
    this.camera.lookAt(0, 2.5, 0);
    const punch = since >= 0 ? Math.exp(-since * 3.5) * Math.min(1, since * 30) : 0;
    this.camera.fov = 38 - punch * 6;
    this.camera.updateProjectionMatrix();
    this.raysFrom(V(0, 0.85, 0), (power * 0.12 + flash * 0.9) * fade);
    this.final.uniforms.uFlash.value = flash * 0.3;
    this.final.uniforms.uCA.value = flash * 0.03 + glitch * 0.006;
    this.bloom.strength = 0.7 + flash * 1.2;
  }
}

/* ------------------------------------------------------------------ */
/* 3. Coronation                                                        */
/* ------------------------------------------------------------------ */

class CrownStage extends Stage {
  private rig: Rig = rig(GOLD, new THREE.Color(0.22, 0.12, 0.02));
  private bolts = new Bolts(8, GOLD);
  private crown = crown();
  private shock = shock(GOLD);
  private confetti = confetti(140);
  private holo?: Holo;
  private hud?: ReturnType<typeof hud>;
  private title?: Text;
  private sub?: Text;
  private H = 2.95;
  private dist = 9;
  private textScale = 1;
  private nextBolt = 0;
  private crownLight = new THREE.PointLight(0xffd27a, 0, 6, 1.5);

  constructor(canvas: HTMLCanvasElement, private o: { champ: string; name: string; kda: string }, opts: StageOpts) {
    super(canvas, { autoExit: 11, ...opts });
    this.crown.group.position.y = 9;
    const key = new THREE.DirectionalLight(0xfff0d0, 1.6);
    key.position.set(2, 6, 5);
    this.scene.add(this.rig.group, this.bolts.group, this.crown.group, this.shock.mesh, this.confetti.mesh, this.crownLight, key);
    this.track(this.bolts);
    this.load();
    this.start();
  }

  private async load() {
    const [img] = await Promise.all([loadImage(holoArt(this.o.champ)), loadFonts()]);
    if (this.disposed) return;
    if (img) {
      this.holo = hologram(img, 5.0, GOLD);
      this.holo.mat.uniforms.uTintMix.value = 0.38;
      this.H = this.holo.height;
      this.holo.group.position.y = 1.2;
      this.holo.refl.position.y = -1.2;
      this.hud = hud(5.0, this.H, GOLD);
      this.hud.mesh.position.set(0, 1.2 + this.H / 2, -0.7);
      this.scene.add(this.holo.group, this.holo.refl, this.hud.mesh);
    }
    this.title = holoText([{ text: "ROI DE LA VILLA", font: "900", size: 190, spacing: 26 }], 5.2, GOLD);
    this.title.mesh.position.set(0, 2.05, 1.2);
    this.sub = holoText([
      { text: this.o.name.toUpperCase(), font: "700", size: 120, spacing: 18 },
      { text: `Meilleur KDA ${this.o.kda}  ·  impose un champion à la prochaine game`, font: "500", size: 66, spacing: 4, color: "#ffe6b0" },
    ], 3.6, GOLD);
    this.sub.mesh.position.set(0, 1.45, 1.2);
    this.scene.add(this.title.mesh, this.sub.mesh);
    this.resize();
  }

  protected layout() {
    this.bolts.setResolution(this.w, this.h);
    this.dist = this.fit(0, 5.9, this.camera.aspect < 1 ? 2.0 : 2.7);
    const halfW = (this.dist - 1.2) * this.halfV * this.camera.aspect;
    this.textScale = Math.min(1, (halfW * 2 * 0.92) / 5.2);
    this.sub?.mesh.scale.setScalar(Math.min(1, (halfW * 2 * 0.95) / 3.6));
    this.rig.dust.mat.uniforms.uScale.value = this.pointScale;
    if (this.holo) this.holo.mat.uniforms.uScale.value = this.pointScale;
  }

  protected update(t: number, out: number, fade: number) {
    const T_BUILD = 1.0, T_CROWN = 2.5, T_LAND = 3.7, T_TITLE = 3.9;
    const power = smooth(0, 0.9, t) * fade;
    this.once("rise", () => sfx.rise());
    const built = this.holo ? t - T_BUILD : -1;
    if (built >= 0) this.once("build", () => sfx.whoosh());
    const land = t - T_LAND;
    if (land >= 0) this.once("land", () => { sfx.crown(); this.confetti.burst(t, V(0, 1.2 + this.H + 0.4, 0)); });
    const flash = (land >= 0 ? Math.exp(-land * 6) * 0.7 : 0) + (built >= 0 ? Math.exp(-built * 8) * 0.35 : 0);

    this.rig.update(t, power, flash, (built >= 0 ? 1 : smooth(0.2, 1, t) * 0.3) * fade, 0.8);
    this.rig.floor.mat.uniforms.uWave.value = land >= 0 ? Math.min(1, land / 1.6) : -1;
    this.rig.rings.mat.uniforms.uShowPips.value = 0;
    this.rig.light.intensity *= fade;

    const glitch = this.glitch(t, T_TITLE + 2) + (land >= 0 && land < 0.3 ? 0.8 : 0) + (out > 0 && out < 0.3 ? 1 : 0);
    if (this.holo) {
      driveHolo(this.holo, t, built, glitch, out, fade);
      this.holo.group.rotation.y = this.holo.refl.rotation.y = Math.sin(t * 0.35) * 0.06;
    }
    if (this.hud) {
      this.hud.mat.uniforms.uTime.value = t;
      this.hud.mat.uniforms.uOn.value = smooth(1.2, 2.2, built) * fade;
    }

    // The crown falls from the sky, slows, and settles above the hologram with a small bounce.
    const rest = 1.2 + this.H + 0.42;
    const c = t - T_CROWN, dur = T_LAND - T_CROWN;
    let y = 9;
    if (c >= 0) {
      const u = Math.min(1, c / dur);
      const e = 1 - Math.pow(1 - u, 3);
      y = 9 + (rest - 9) * e;
      if (u >= 1) y = rest + Math.sin(Math.min(1, (c - dur) / 0.5) * Math.PI) * 0.08 * Math.exp(-(c - dur) * 3) + Math.sin(t * 1.6) * 0.04;
    }
    this.crown.group.position.y = y;
    this.crown.group.rotation.y = t * 0.7;
    this.crown.group.rotation.z = Math.sin(t * 0.9) * 0.05;
    this.crown.group.visible = out < 0.9;
    this.crown.gem.emissiveIntensity = 1.6 + Math.sin(t * 5) * 0.4 + flash * 6;
    this.crownLight.position.set(0.6, y + 0.8, 1.4);
    this.crownLight.intensity = (c >= 0 ? 2 : 0) * fade + flash * 8;
    this.confetti.update(t);

    if (out === 0) {
      if (c >= 0 && land < 0 && t >= this.nextBolt) {
        this.bolts.strike(V(0, y - 0.15, 0), V((Math.random() - 0.5) * 3, y - 0.8 - Math.random(), (Math.random() - 0.5)), t, 0.1, 0.9);
        this.nextBolt = t + 0.12;
      }
      if (land >= 0 && land < 0.5 && t >= this.nextBolt) {
        for (let k = 0; k < 2; k++) this.bolts.strike(V(0, rest, 0), V((Math.random() - 0.5) * 5, 1.4 + Math.random() * this.H, (Math.random() - 0.5) * 0.5), t, 0.12, 0.7);
        this.nextBolt = t + 0.05;
      }
      if (land >= 1.5 && t >= this.nextBolt) {
        const a = Math.random() * Math.PI * 2;
        this.bolts.strike(V(Math.cos(a) * 0.6, rest + 0.55, Math.sin(a) * 0.6), V(Math.cos(a) * 1.2, rest + 1 + Math.random() * 0.4, Math.sin(a) * 1.2), t, 0.12, 1.2);
        this.nextBolt = t + 0.5 + Math.random() * 1.2;
      }
    }
    this.bolts.update(t, fade);
    this.shock.mesh.position.y = rest;
    this.shock.mat.uniforms.uP.value = land >= 0 ? land / 1.0 : -1;
    this.shock.mesh.scale.setScalar(0.4 + Math.max(0, land) * 7);

    const titleT = t - T_TITLE;
    if (this.title && this.sub) {
      if (titleT >= 0) this.once("title", () => sfx.fanfare());
      driveText(this.title, t, titleT, glitch, 1.0 * fade);
      driveText(this.sub, t, titleT - 0.5, glitch * 0.6, 0.95 * fade, 0.5);
      this.title.mesh.scale.setScalar((1 + (titleT >= 0 ? Math.exp(-titleT * 9) * 0.25 : 0)) * this.textScale);
    }

    const intro = 1 - smooth(0, 3, t);
    const d = this.dist * (1 + intro * 0.3);
    const ang = Math.sin(t * 0.2) * 0.22 + intro * 0.3;
    const lookY = 3.0 + (c >= 0 && land < 0 ? 0.25 : 0) * (1 - smooth(0, 1, land));
    const shake = flash * 0.1;
    this.camera.position.set(Math.sin(ang) * d + (Math.random() - 0.5) * shake, lookY + 0.2 - intro * 0.8 + (Math.random() - 0.5) * shake, Math.cos(ang) * d);
    this.camera.lookAt(0, lookY, 0);
    this.raysFrom(V(0, land >= 0 ? rest : 0.85, 0), (power * 0.1 + flash * 1.1 + (land >= 0 ? 0.12 : 0)) * fade);
    this.final.uniforms.uFlash.value = flash * 0.3;
    (this.final.uniforms.uFlashColor.value as THREE.Color).set(1.0, 0.85, 0.5);
    this.final.uniforms.uCA.value = flash * 0.02 + glitch * 0.006;
    this.bloom.strength = 0.7 + flash * 1.0;
  }
}

/* ------------------------------------------------------------------ */
/* 2. End-of-game reveal                                                */
/* ------------------------------------------------------------------ */

export type RevealPlayer = { name: string; champ: string; champName: string; kda: string; mvp?: boolean; boulet?: boolean };

type Card = { holo?: Holo; label: Text; beam: ReturnType<typeof beam>; lens: THREE.Mesh; root: THREE.Group; home: THREE.Vector3; rot: number; p: RevealPlayer };

class RevealStage extends Stage {
  private floor: ReturnType<typeof floor>;
  private bolts: Bolts;
  private cards: Card[] = [];
  private title?: Text;
  private mvpText?: Text;
  private stamp?: Text;
  private gage?: Text;
  private shock: ReturnType<typeof shock>;
  private tint: THREE.Color;
  private dist = 9;
  private nextBolt = 0;

  constructor(canvas: HTMLCanvasElement, private o: { players: RevealPlayer[]; win: boolean; gage: string }, opts: StageOpts) {
    super(canvas, { autoExit: 14, ...opts });
    this.tint = o.win ? CYAN : RED;
    this.floor = floor(this.tint);
    this.bolts = new Bolts(8, this.tint);
    this.shock = shock(GOLD);
    this.scene.add(this.floor.mesh, this.bolts.group, this.shock.mesh);
    this.track(this.bolts);
    const n = o.players.length;
    o.players.forEach((p, i) => {
      const k = i - (n - 1) / 2;
      const root = new THREE.Group();
      const home = V(k * 1.42, 0.72, -Math.abs(k) * 0.42);
      root.position.copy(home);
      const rot = -k * 0.13;
      root.rotation.y = rot;
      const b = beam(this.tint, 0.78, 2.3);
      b.mesh.position.set(home.x, 0.02 + 2.3 / 2, home.z);
      b.mesh.rotation.y = rot;
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.06, 6), new THREE.MeshStandardMaterial({ color: 0x0d141c, metalness: 0.85, roughness: 0.55, emissive: this.tint.clone().multiplyScalar(0.5), emissiveIntensity: 0.12 }));
      lens.position.set(home.x, 0.03, home.z);
      const label = holoText([
        { text: p.name.toUpperCase(), font: "700", size: 120, spacing: 10 },
        { text: `${p.champName}  ·  ${p.kda}`, font: "500", size: 78, spacing: 4, color: "#cfefff" },
      ], 1.5, this.tint);
      label.mesh.position.set(home.x, 0.4, home.z + 0.45);
      label.mesh.rotation.y = rot;
      this.scene.add(root, b.mesh, lens, label.mesh);
      this.cards.push({ label, beam: b, lens, root, home, rot, p });
    });
    this.load();
    this.start();
  }

  private async load() {
    const [imgs] = await Promise.all([Promise.all(this.o.players.map((p) => loadImage(holoArt(p.champ, "loading")))), loadFonts()]);
    if (this.disposed) return;
    imgs.forEach((img, i) => {
      if (!img) return;
      const c = this.cards[i];
      c.holo = hologram(img, 1.18, this.tint, 96);
      c.holo.mat.uniforms.uTintMix.value = 0.25;
      c.root.add(c.holo.group);
    });
    this.title = holoText([{ text: this.o.win ? "VICTOIRE" : "DÉFAITE", font: "900", size: 230, spacing: 40 }], 4.4, this.tint);
    this.title.mesh.position.set(0, 3.95, -0.2);
    this.mvpText = holoText([{ text: "MVP", font: "900", size: 260, spacing: 30 }], 1.3, GOLD);
    this.stamp = holoText([{ text: "BOULET", font: "900", size: 250, spacing: 20 }], 1.7, RED);
    const boulet = this.o.players.find((p) => p.boulet)?.name ?? "";
    this.gage = holoText([{ text: `${boulet} ${this.o.gage}`.trim(), font: "700", size: 120, spacing: 6 }], 4.2, RED);
    this.gage.mesh.position.set(0, 3.38, -0.2);
    this.scene.add(this.title.mesh, this.mvpText.mesh, this.stamp.mesh, this.gage.mesh);
    this.resize();
  }

  protected layout() {
    this.bolts.setResolution(this.w, this.h);
    const n = this.cards.length;
    this.dist = this.fit(0.1, 4.4, ((n - 1) / 2) * 1.42 + 0.8);
    this.cards.forEach((c) => c.holo && (c.holo.mat.uniforms.uScale.value = this.pointScale));
  }

  protected update(t: number, out: number, fade: number) {
    const T_TITLE = 0.3, T_CARDS = 1.0, STEP = 0.32;
    const n = this.cards.length;
    const T_MVP = T_CARDS + n * STEP + 1.0, T_BOULET = T_MVP + 1.2, T_GAGE = T_BOULET + 1.1;
    this.once("whoosh", () => sfx.whoosh());
    const power = smooth(0, 0.8, t) * fade;
    this.floor.mat.uniforms.uTime.value = t;
    this.floor.mat.uniforms.uPower.value = power * 0.6;
    const mvpT = t - T_MVP, boT = t - T_BOULET, gT = t - T_GAGE;
    this.floor.mat.uniforms.uWave.value = mvpT >= 0 ? Math.min(1, mvpT / 1.6) : -1;
    const g0 = this.glitch(t, T_GAGE + 1) + (out > 0 && out < 0.3 ? 1 : 0);
    let flash = 0;

    this.cards.forEach((c, i) => {
      const built = t - (T_CARDS + i * STEP);
      if (built >= 0) this.once(`flip${i}`, () => { sfx.flip(); this.bolts.strike(V(c.home.x, 0.05, c.home.z), V(c.home.x + (Math.random() - 0.5) * 0.6, c.home.y + 1 + Math.random(), c.home.z), t, 0.14, 0.8); });
      const isMvp = !!c.p.mvp && mvpT >= 0, isBoulet = !!c.p.boulet && boT >= 0;
      // MVP lifts toward the camera and turns gold; the boulet glitches red.
      const lift = isMvp ? smooth(0, 0.7, mvpT) : 0;
      c.root.position.set(c.home.x, c.home.y + lift * 0.3, c.home.z + lift * 0.95);
      c.root.scale.setScalar(1 + lift * 0.12);
      c.root.rotation.y = c.rot * (1 - lift);
      let glitch = g0;
      if (isBoulet) glitch += boT < 0.5 ? 1.2 : Math.sin(t * 9) > 0.93 ? 0.8 : 0;
      if (c.holo) {
        driveHolo(c.holo, t, built, glitch, out, fade);
        const col = c.holo.mat.uniforms.uTint.value as THREE.Color;
        if (isMvp) {
          col.copy(lerpColor(this.tint, GOLD, smooth(0, 0.6, mvpT)));
          c.holo.mat.uniforms.uTintMix.value = 0.25 + smooth(0, 0.6, mvpT) * 0.3;
        }
        if (isBoulet) {
          col.copy(lerpColor(this.tint, RED, smooth(0, 0.3, boT)));
          c.holo.mat.uniforms.uTintMix.value = 0.25 + smooth(0, 0.3, boT) * 0.45;
        }
      }
      (c.beam.mat.uniforms.uTint.value as THREE.Color).copy(isMvp ? GOLD : isBoulet ? RED : this.tint);
      c.beam.mat.uniforms.uTime.value = t;
      c.beam.mat.uniforms.uPower.value = (built >= 0 ? 1.4 : 0.25) * fade * (isMvp ? 1.6 : 1);
      c.beam.mat.uniforms.uFlash.value = built >= 0 ? Math.exp(-built * 6) * 0.6 : 0;
      c.label.mesh.position.set(c.root.position.x, 0.4 + lift * 0.1, c.root.position.z + 0.45);
      driveText(c.label, t, built - 0.5, glitch * 0.5, 0.9 * fade, 0.45);
      if (isMvp && this.mvpText) {
        this.mvpText.mesh.position.set(c.root.position.x, c.root.position.y + (c.holo?.height ?? 2.1) * c.root.scale.y + 0.3, c.root.position.z + 0.1);
        driveText(this.mvpText, t, mvpT - 0.25, g0, 1.1 * fade, 0.35);
        this.shock.mesh.position.set(c.root.position.x, 0.05, c.root.position.z);
        this.shock.mat.uniforms.uP.value = mvpT / 1.1;
        this.shock.mesh.scale.setScalar(0.4 + mvpT * 4);
        flash = Math.max(flash, Math.exp(-mvpT * 6) * 0.5);
        if (out === 0 && mvpT < 2.5 && t >= this.nextBolt) {
          const y = c.root.position.y + Math.random() * 2.4;
          this.bolts.strike(V(c.root.position.x - 0.75, y, c.root.position.z + 0.1), V(c.root.position.x - 0.75 + (Math.random() - 0.5) * 0.4, y + 0.5, c.root.position.z + 0.1), t, 0.1, 1.2);
          this.bolts.strike(V(c.root.position.x + 0.75, y, c.root.position.z + 0.1), V(c.root.position.x + 0.75 + (Math.random() - 0.5) * 0.4, y + 0.5, c.root.position.z + 0.1), t, 0.1, 1.2);
          this.nextBolt = t + 0.18;
        }
      }
      if (isBoulet && this.stamp) {
        const s = boT < 0.25 ? 1.9 - (boT / 0.25) * 0.9 : 1;
        this.stamp.mesh.position.set(c.root.position.x, c.root.position.y + (c.holo?.height ?? 2.1) * 0.5, c.root.position.z + 0.35);
        this.stamp.mesh.rotation.z = -0.18;
        this.stamp.mesh.scale.setScalar(s);
        driveText(this.stamp, t, boT, glitch, 1.3 * fade, 0.12);
      }
    });
    if (mvpT >= 0) this.once("mvp", () => { sfx.crown(); this.bolts.setTint(GOLD); });
    if (boT >= 0) this.once("boulet", () => { sfx.stamp(); this.bolts.setTint(RED); });
    if (gT >= 0) this.once("gage", () => sfx.slam());
    if (this.title) driveText(this.title, t, t - T_TITLE, g0, 1.0 * fade, 0.7);
    if (this.gage) driveText(this.gage, t, gT, g0, 1.0 * fade, 0.6);
    this.bolts.update(t, fade);

    const intro = 1 - smooth(0, 2.4, t);
    const d = this.dist * (1 + intro * 0.25);
    const ang = Math.sin(t * 0.18) * 0.12;
    this.camera.position.set(Math.sin(ang) * d, 2.5 + intro * 0.5, Math.cos(ang) * d);
    this.camera.lookAt(0, 2.2, 0);
    this.raysFrom(V(0, 3.5, 0), flash * 0.6 * fade);
    this.final.uniforms.uFlash.value = flash * 0.2;
    (this.final.uniforms.uFlashColor.value as THREE.Color).set(1.0, 0.85, 0.5);
    this.final.uniforms.uCA.value = flash * 0.02 + g0 * 0.006;
  }
}

/* ------------------------------------------------------------------ */
/* 4. Trophy ceremony                                                   */
/* ------------------------------------------------------------------ */

export type Trophy = { label: string; winner: string; champ: string; votes: string };
const SEG = 8;

class CeremonyStage extends Stage {
  private rig: Rig = rig(GOLD, new THREE.Color(0.22, 0.12, 0.02));
  private bolts = new Bolts(8, GOLD);
  private shock = shock(GOLD);
  private confetti = confetti(200);
  private holos: (Holo | undefined)[] = [];
  private hud?: ReturnType<typeof hud>;
  private label?: Text;
  private reel?: Text;
  private votes?: Text;
  private shown = -1;
  private reelIdx = 0;
  private nextTick = 0;
  private dist = 9;
  private textScale = 1;
  private nextBolt = 0;

  constructor(canvas: HTMLCanvasElement, private o: { trophies: Trophy[]; names: string[] }, opts: StageOpts) {
    super(canvas, { autoExit: o.trophies.length * SEG, ...opts });
    this.rig.crystal.group.scale.setScalar(1.25);
    this.rig.rings.mat.uniforms.uShowPips.value = 0;
    const key = new THREE.DirectionalLight(0xfff0d0, 1.4);
    key.position.set(2, 6, 5);
    this.scene.add(this.rig.group, this.bolts.group, this.shock.mesh, this.confetti.mesh, key);
    this.track(this.bolts);
    this.load();
    this.start();
  }

  private async load() {
    const [imgs] = await Promise.all([Promise.all(this.o.trophies.map((x) => loadImage(holoArt(x.champ)))), loadFonts()]);
    if (this.disposed) return;
    this.holos = imgs.map((img) => {
      if (!img) return undefined;
      const h = hologram(img, 5.2, GOLD);
      h.mat.uniforms.uTintMix.value = 0.32;
      h.group.position.y = 1.2;
      h.refl.position.y = -1.2;
      h.group.visible = h.refl.visible = false;
      this.scene.add(h.group, h.refl);
      return h;
    });
    const H = this.holos.find(Boolean)?.height ?? 3.07;
    this.hud = hud(5.2, H, GOLD);
    this.hud.mesh.position.set(0, 1.2 + H / 2, -0.7);
    this.label = holoText([{ text: " ", font: "800", size: 150, spacing: 20 }], 4.6, GOLD);
    this.label.mesh.position.set(0, 1.2 + H + 0.35, 0.3);
    this.reel = holoText([{ text: " ", font: "900", size: 220, spacing: 18 }], 5.0, CYAN);
    this.reel.mesh.position.set(0, 2.15, 1.2);
    this.votes = holoText([{ text: " ", font: "500", size: 90, spacing: 6, color: "#ffe6b0" }], 3.4, GOLD);
    this.votes.mesh.position.set(0, 1.6, 1.2);
    this.scene.add(this.hud.mesh, this.label.mesh, this.reel.mesh, this.votes.mesh);
    this.resize();
  }

  /** Tap: jump to the next trophy, or close after the last one. */
  exit() {
    const t = this.now();
    const k = Math.floor(t / SEG);
    if (k < this.o.trophies.length - 1) this.offset += (k + 1) * SEG - t;
    else super.exit();
  }

  protected layout() {
    this.bolts.setResolution(this.w, this.h);
    this.dist = this.fit(0, 5.0, this.camera.aspect < 1 ? 2.1 : 2.8);
    const halfW = (this.dist - 1.2) * this.halfV * this.camera.aspect;
    this.textScale = Math.min(1, (halfW * 2 * 0.92) / 5.0);
    this.votes?.mesh.scale.setScalar(Math.min(1, (halfW * 2 * 0.95) / 3.4));
    this.label?.mesh.scale.setScalar(Math.min(1, (halfW * 2 * 0.95) / 4.6));
    this.rig.dust.mat.uniforms.uScale.value = this.pointScale;
    this.holos.forEach((h) => h && (h.mat.uniforms.uScale.value = this.pointScale));
  }

  protected update(t: number, out: number, fade: number) {
    const n = this.o.trophies.length;
    const k = Math.min(n - 1, Math.floor(t / SEG));
    const lt = t - k * SEG;
    const tr = this.o.trophies[k];
    const T_REEL_END = 3.4, T_WIN = 3.6, T_DISSOLVE = SEG - 0.8;
    const names = this.o.names.length ? this.o.names : [tr.winner];

    if (this.shown !== k && this.label && this.reel && this.votes) {
      this.shown = k;
      this.label.set([{ text: tr.label.toUpperCase(), font: "800", size: 150, spacing: 20 }]);
      this.votes.set([{ text: tr.votes, font: "500", size: 90, spacing: 6, color: "#ffe6b0" }]);
      this.holos.forEach((h, i) => h && (h.group.visible = h.refl.visible = i === k));
      this.reelIdx = Math.floor(Math.random() * names.length);
      this.nextTick = 0;
      sfx.whoosh();
    }

    // The name reel spins fast then slows down before landing on the winner.
    const win = lt - T_WIN;
    if (this.reel) {
      if (lt < T_REEL_END && lt >= this.nextTick) {
        this.reelIdx = (this.reelIdx + 1) % names.length;
        const name = names[this.reelIdx] === tr.winner && lt < T_REEL_END - 0.6 ? names[(this.reelIdx + 1) % names.length] : names[this.reelIdx];
        this.reel.set([{ text: name.toUpperCase(), font: "900", size: 220, spacing: 18 }]);
        this.nextTick = lt + 0.05 + Math.pow(lt / T_REEL_END, 3) * 0.45;
        sfx.tick();
      }
      if (lt >= T_REEL_END) this.once(`final${k}`, () => this.reel!.set([{ text: tr.winner.toUpperCase(), font: "900", size: 220, spacing: 18, color: "#ffd98a" }]));
      const ru = this.reel.mat.uniforms;
      ru.uReveal.value = smooth(0.2, 0.5, lt);
      ru.uTime.value = t;
      ru.uGlitch.value = lt < T_REEL_END ? 0.45 : win >= 0 && win < 0.25 ? 1 : 0;
      ru.uGain.value = (lt < T_REEL_END ? 0.75 : 1.15) * fade * (1 - smooth(T_DISSOLVE, SEG - 0.1, lt));
      (ru.uTint.value as THREE.Color).copy(win >= 0 ? GOLD : CYAN);
      this.reel.mesh.scale.setScalar((1 + (win >= 0 ? Math.exp(-win * 9) * 0.3 : 0)) * this.textScale);
    }
    if (win >= 0) this.once(`win${k}`, () => { sfx.fanfare(); this.confetti.burst(t, V(0, 4.2, 0)); });
    const flash = win >= 0 ? Math.exp(-win * 6) * 0.75 : 0;

    const leave = Math.max(0, lt - T_DISSOLVE);
    const glitch = this.glitch(t, 6) * (win > 1 ? 1 : 0) + (out > 0 && out < 0.3 ? 1 : 0);
    const h = this.holos[k];
    if (h) {
      driveHolo(h, t, win, glitch, k < n - 1 ? leave : out, fade * (k < n - 1 ? 1 - smooth(0.2, 0.8, leave) : 1));
      h.group.rotation.y = h.refl.rotation.y = Math.sin(t * 0.35) * 0.07;
    }
    if (this.hud) {
      this.hud.mat.uniforms.uTime.value = t;
      this.hud.mat.uniforms.uOn.value = smooth(0, 0.6, lt) * fade * (1 - smooth(T_DISSOLVE, SEG, lt));
    }
    if (this.label) driveText(this.label, t, lt - 0.1, glitch, 0.95 * fade * (1 - smooth(T_DISSOLVE, SEG - 0.1, lt)), 0.6);
    if (this.votes) driveText(this.votes, t, win - 0.6, glitch, 0.9 * fade * (1 - smooth(T_DISSOLVE, SEG - 0.1, lt)), 0.5);

    const power = smooth(0, 0.8, t) * fade * (0.7 + (lt < T_REEL_END ? smooth(0, T_REEL_END, lt) * 0.6 : 0.3));
    this.rig.update(t, power, flash, (win >= 0 ? 1 : 0.35) * fade, 1 + (lt < T_REEL_END ? lt / T_REEL_END : 0) * 2);
    this.rig.floor.mat.uniforms.uWave.value = win >= 0 ? Math.min(1, win / 1.6) : -1;
    this.rig.light.intensity *= fade;
    this.confetti.update(t);

    const C = this.rig.crystalPos;
    if (out === 0) {
      if (lt < T_REEL_END && lt > 0.6 && t >= this.nextBolt) {
        const a = Math.random() * Math.PI * 2, r = 1 + Math.random() * 1.2;
        this.bolts.strike(C, V(Math.cos(a) * r, 0.21, Math.sin(a) * r), t, 0.1, 0.9);
        this.nextBolt = t + 0.25 - (lt / T_REEL_END) * 0.17;
      }
      if (win >= 0 && win < 0.5 && t >= this.nextBolt) {
        for (let i = 0; i < 2; i++) this.bolts.strike(C, V((Math.random() - 0.5) * 5, 1.4 + Math.random() * 3, (Math.random() - 0.5) * 0.5), t, 0.12, 0.7);
        this.nextBolt = t + 0.05;
      }
    }
    this.bolts.update(t, fade);
    this.shock.mat.uniforms.uP.value = win >= 0 ? win / 1.0 : -1;
    this.shock.mesh.scale.setScalar(0.3 + Math.max(0, win) * 8);

    const d = this.dist;
    const ang = Math.sin(t * 0.17) * 0.2;
    const shake = flash * 0.1;
    this.camera.position.set(Math.sin(ang) * d + (Math.random() - 0.5) * shake, 2.75 + (Math.random() - 0.5) * shake, Math.cos(ang) * d);
    this.camera.lookAt(0, 2.6, 0);
    this.raysFrom(V(0, 0.9, 0), (power * 0.12 + flash * 1.0) * fade);
    this.final.uniforms.uFlash.value = flash * 0.3;
    (this.final.uniforms.uFlashColor.value as THREE.Color).set(1.0, 0.85, 0.5);
    this.final.uniforms.uCA.value = flash * 0.02 + glitch * 0.006;
    this.bloom.strength = 0.7 + flash * 1.0;
  }
}

/* ------------------------------------------------------------------ */
/* 6. Reactive crystal (inline)                                          */
/* ------------------------------------------------------------------ */

export type CrystalMood = "calm" | "sync" | "streak" | "lose";
const MOODS: Record<CrystalMood, { tint: THREE.Color; deep: THREE.Color; power: number; spin: number; bolts: number; rise: number; beam: number }> = {
  calm: { tint: CYAN, deep: new THREE.Color(0.02, 0.18, 0.32), power: 0.55, spin: 0.6, bolts: 0, rise: 0.6, beam: 0.25 },
  sync: { tint: new THREE.Color(0.45, 0.98, 1.0), deep: new THREE.Color(0.03, 0.22, 0.36), power: 0.8, spin: 3, bolts: 6, rise: 2, beam: 0.8 },
  streak: { tint: GOLD, deep: new THREE.Color(0.22, 0.12, 0.02), power: 0.75, spin: 1.4, bolts: 2.5, rise: 3, beam: 0.45 },
  lose: { tint: RED, deep: new THREE.Color(0.2, 0.02, 0.03), power: 0.45, spin: 0.25, bolts: 0.6, rise: 0.2, beam: 0.15 },
};

class CrystalStage extends Stage {
  private rig: Rig = rig();
  private bolts = new Bolts(6);
  private mood: CrystalMood = "calm";
  private cur = { ...MOODS.calm, tint: CYAN.clone(), deep: MOODS.calm.deep.clone() };
  private nextBolt = 0;
  private wave = -1;
  private last = 0;

  constructor(canvas: HTMLCanvasElement, mood: CrystalMood) {
    super(canvas, {});
    this.mood = mood;
    this.rig.beam.mesh.scale.set(0.55, 0.6, 0.55);
    this.rig.beam.mesh.position.y = 0.22 + (4.3 * 0.6) / 2;
    this.scene.add(this.rig.group, this.bolts.group);
    this.track(this.bolts);
    this.start();
  }

  setMood(m: CrystalMood) {
    if (m === this.mood) return;
    this.mood = m;
    this.wave = this.now();
    this.bolts.setTint(MOODS[m].tint);
  }

  protected layout() {
    this.bolts.setResolution(this.w, this.h);
    this.rig.dust.mat.uniforms.uScale.value = this.pointScale;
  }

  protected update(t: number) {
    const dt = Math.min(0.1, Math.max(0, t - this.last));
    this.last = t;
    const m = MOODS[this.mood], c = this.cur, k = 1 - Math.exp(-dt * 3);
    c.tint.lerp(m.tint, k);
    c.deep.lerp(m.deep, k);
    for (const key of ["power", "spin", "bolts", "rise", "beam"] as const) c[key] += (m[key] - c[key]) * k;
    this.rig.setTint(c.tint, c.deep);
    const flick = this.mood === "lose" ? (Math.sin(t * 23) * Math.sin(t * 7.3) > 0.7 ? 0.45 : 1) : 1;
    const pulse = this.mood === "sync" ? 0.15 * Math.sin(t * 8) : 0;
    const since = this.wave >= 0 ? t - this.wave : 99;
    const flash = since < 1 ? Math.exp(-since * 5) * 0.5 : 0;
    this.rig.update(t, (c.power + pulse) * flick * smooth(0, 0.8, t), flash, c.beam * flick, c.spin);
    this.rig.dust.mat.uniforms.uRise.value = c.rise;
    this.rig.rings.mat.uniforms.uShowPips.value = 0;
    // Sync sends a wave every 1.5 s; a mood change sends one too.
    const w = this.mood === "sync" ? (t % 1.5) / 1.5 : since < 1.6 ? since / 1.6 : -1;
    this.rig.floor.mat.uniforms.uWave.value = w;
    if (c.bolts > 0.1 && t >= this.nextBolt) {
      const a = Math.random() * Math.PI * 2, r = 1 + Math.random() * 1.2;
      this.bolts.strike(this.rig.crystalPos, this.mood === "streak" ? V(Math.cos(a) * 0.8, 1.6 + Math.random(), Math.sin(a) * 0.8) : V(Math.cos(a) * r, 0.21, Math.sin(a) * r), t, 0.1 + Math.random() * 0.08, 0.9);
      this.nextBolt = t + (0.6 + Math.random()) / c.bolts;
    }
    this.bolts.update(t, 1);
    const a = t * 0.25;
    const d = this.camera.aspect < 1 ? 6.2 : 4.6;
    this.camera.position.set(Math.sin(a) * d, 1.7, Math.cos(a) * d);
    this.camera.lookAt(0, 0.85, 0);
    this.raysFrom(V(0, 0.8, 0), (0.08 + c.power * 0.1 + flash) * flick);
    this.final.uniforms.uFlash.value = flash * 0.15;
    (this.final.uniforms.uFlashColor.value as THREE.Color).copy(c.tint);
    this.final.uniforms.uVignette.value = 0.6;
    this.bloom.strength = 0.75 + c.power * 0.25;
  }
}

/* ------------------------------------------------------------------ */
/* React wrappers                                                       */
/* ------------------------------------------------------------------ */

function Overlay({ make, label, onClose, hint = "Touche pour fermer" }: { make: (c: HTMLCanvasElement, opts: StageOpts) => Stage; label: string; onClose: () => void; hint?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<Stage>(undefined);
  const done = useRef(onClose);
  done.current = onClose;
  useEffect(() => {
    const s = make(canvas.current!, { onDone: () => done.current() });
    stage.current = s;
    return () => s.dispose();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="holo-stage" role="dialog" aria-label={label} onClick={() => stage.current?.exit()}>
      <canvas ref={canvas} />
      <div className="fx-hint">{hint}</div>
    </div>,
    document.body,
  );
}

export function HoloPentakill({ champ, champName, player, onClose }: { champ: string; champName: string; player: string; onClose: () => void }) {
  return <Overlay label={`Pentakill de ${player} avec ${champName}`} onClose={onClose} make={(c, o) => new PentaStage(c, { champ, champName, player }, o)} />;
}

export function HoloCoronation({ champ, name, kda, onClose }: { champ: string; name: string; kda: string; onClose: () => void }) {
  return <Overlay label={`${name} est couronné roi de la villa`} onClose={onClose} make={(c, o) => new CrownStage(c, { champ, name, kda }, o)} />;
}

export function HoloReveal({ players, win, gage, onClose }: { players: RevealPlayer[]; win: boolean; gage: string; onClose: () => void }) {
  return <Overlay label={win ? "Victoire" : "Défaite"} onClose={onClose} make={(c, o) => new RevealStage(c, { players, win, gage }, o)} />;
}

export function HoloCeremony({ trophies, names, onClose }: { trophies: Trophy[]; names: string[]; onClose: () => void }) {
  return <Overlay label="Cérémonie des trophées" hint="Touche pour passer au trophée suivant" onClose={onClose} make={(c, o) => new CeremonyStage(c, { trophies, names }, o)} />;
}

export function HoloCrystal({ mood }: { mood: CrystalMood }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<CrystalStage>(undefined);
  useEffect(() => {
    const s = new CrystalStage(canvas.current!, mood);
    stage.current = s;
    return () => s.dispose();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => stage.current?.setMood(mood), [mood]);
  return <canvas ref={canvas} className="holo-inline" aria-label="Cristal hextech" role="img" />;
}
