"use client";

/**
 * Holographic scenes rendered in WebGL (three.js): a hextech projector on a dark floor
 * casts a volumetric beam, and the champion's splash art is rebuilt as a 3D point cloud
 * hologram, with bloom, chromatic aberration and film grain on top.
 */
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { FXAAPass } from "three/examples/jsm/postprocessing/FXAAPass.js";
import { Line2 } from "three/examples/jsm/lines/Line2.js";
import { LineGeometry } from "three/examples/jsm/lines/LineGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { sfx } from "./fx";

/** Same-origin art, so WebGL can read the pixels. */
export const holoArt = (champ: string, kind: "splash" | "loading" = "splash") => `/api/art?kind=${kind}&id=${encodeURIComponent(champ)}`;

export function webglOk() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

const CYAN = new THREE.Color(0.35, 0.92, 1.0);
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const HASH = /* glsl */ `
  float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
`;

/* ------------------------------------------------------------------ */
/* Scene pieces                                                         */
/* ------------------------------------------------------------------ */

function floor() {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: { value: 0 }, uWave: { value: -1 }, uPower: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vP;
      void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uWave, uPower;
      varying vec2 vP;
      float hexDist(vec2 p){ p = abs(p); return max(dot(p, normalize(vec2(1.0, 1.7320508))), p.x); }
      void main(){
        vec2 uv = vP * 1.6;
        vec2 r = vec2(1.0, 1.7320508), h = r * 0.5;
        vec2 a = mod(uv, r) - h, b = mod(uv - h, r) - h;
        vec2 g = dot(a, a) < dot(b, b) ? a : b;
        float edge = 0.5 - hexDist(g);
        float line = smoothstep(0.035, 0.0, edge);
        float d = length(vP);
        float fade = exp(-d * 0.32);
        float wave = uWave < 0.0 ? 0.0 : exp(-pow((d - uWave * 9.0) * 2.2, 2.0)) * (1.0 - smoothstep(0.4, 1.0, uWave));
        float glow = exp(-d * 1.6) * uPower;
        vec3 col = vec3(0.10, 0.55, 0.75) * line * (0.35 * fade + wave * 1.3 + glow * 1.2);
        col += vec3(0.25, 0.8, 1.0) * glow * 0.18;
        gl_FragColor = vec4(col, (line * 0.9 + 0.1) * (fade + wave));
      }`,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), mat);
  m.rotation.x = -Math.PI / 2;
  return { mesh: m, mat };
}

/** Rotating rune rings on the floor around the projector, with the 5 kill pips. */
function rings() {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uPower: { value: 0 }, uPips: { value: 0 }, uFlash: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vP;
      void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uPower, uPips, uFlash;
      varying vec2 vP;
      #define PI 3.14159265
      float ring(float r, float c, float w){ return smoothstep(w, 0.0, abs(r - c)); }
      void main(){
        float r = length(vP);
        float a = atan(vP.y, vP.x);
        float t = uTime;
        float v = 0.0;
        // thin rings
        v += ring(r, 1.05, 0.012) * 0.9;
        v += ring(r, 1.55, 0.008) * 0.6;
        v += ring(r, 2.35, 0.006) * 0.35;
        // segmented arcs, counter-rotating
        float s1 = step(0.35, fract((a + t * 0.6) / (2.0 * PI) * 12.0));
        v += ring(r, 1.25, 0.03) * s1 * 0.8;
        float s2 = step(0.8, fract((a - t * 0.35) / (2.0 * PI) * 48.0));
        v += ring(r, 1.8, 0.05) * s2 * 0.7;
        float s3 = step(0.6, fract((a + t * 0.18) / (2.0 * PI) * 3.0));
        v += ring(r, 2.1, 0.015) * s3 * 0.6;
        // ticks
        float tick = step(0.92, fract((a - t * 0.1) / (2.0 * PI) * 90.0));
        v += smoothstep(0.08, 0.0, abs(r - 2.0)) * tick * 0.5;
        // 5 kill pips around the base
        vec3 col = vec3(0.3, 0.9, 1.0) * v * uPower;
        for (int i = 0; i < 5; i++) {
          float pa = -PI * 0.5 + (float(i) - 2.0) * 0.34;
          vec2 pc = vec2(cos(pa), sin(pa)) * 1.42;
          float d = length(vP - pc);
          float on = step(float(i) + 0.5, uPips);
          float pip = smoothstep(0.09, 0.06, d) * (0.25 + on * 1.75) + smoothstep(0.2, 0.0, d) * on * 0.5;
          col += mix(vec3(0.2, 0.6, 0.8), vec3(1.0, 0.8, 0.45), on) * pip * min(1.0, uPower * 2.0);
        }
        col += vec3(0.5, 0.95, 1.0) * uFlash * exp(-r * 0.9) * 2.5;
        float fade = smoothstep(2.6, 2.2, r);
        gl_FragColor = vec4(col * fade, 1.0);
      }`,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 5.4), mat);
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.205;
  return { mesh: m, mat };
}

/** Hexagonal metal pedestal with a gold rim. */
function pedestal() {
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x1b2532, metalness: 0.92, roughness: 0.32 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.15, 0.2, 6), metal);
  base.position.y = 0.1;
  base.rotation.y = Math.PI / 6;
  const gold = new THREE.MeshStandardMaterial({ color: 0xc89b3c, metalness: 1, roughness: 0.25, emissive: 0x3a2808 });
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.97, 0.97, 0.035, 6, 1, true), gold);
  rim.position.y = 0.19;
  rim.rotation.y = Math.PI / 6;
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.03, 48), new THREE.MeshStandardMaterial({ color: 0x0a2c3a, emissive: 0x2fd8ff, emissiveIntensity: 0.4, metalness: 0.2, roughness: 0.1 }));
  lens.position.y = 0.205;
  g.add(base, rim, lens);
  return { group: g, lens: lens.material as THREE.MeshStandardMaterial };
}

/** Faceted hextech crystal with orbiting shards. */
function crystal() {
  const g = new THREE.Group();
  const mat = new THREE.ShaderMaterial({
    uniforms: { uPower: { value: 0 }, uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main(){
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vN = normalize(mat3(modelMatrix) * normal);
        vV = normalize(cameraPosition - wp.xyz);
        vP = position;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uPower, uTime;
      varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main(){
        float f = pow(1.0 - abs(dot(normalize(vN), vV)), 2.2);
        float facet = 0.5 + 0.5 * dot(normalize(vN), normalize(vec3(0.4, 0.8, 0.3)));
        float core = exp(-length(vP.xz) * 4.0);
        vec3 deep = vec3(0.02, 0.18, 0.32);
        vec3 col = deep * (0.6 + facet) + vec3(0.4, 0.95, 1.0) * f * (0.8 + uPower * 2.2);
        col += vec3(0.7, 1.0, 1.0) * core * uPower * (1.2 + 0.3 * sin(uTime * 7.0));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const geo = new THREE.OctahedronGeometry(0.26, 0);
  geo.scale(1, 1.75, 1);
  const c = new THREE.Mesh(geo, mat);
  g.add(c);
  const shards: THREE.Mesh[] = [];
  const sg = new THREE.TetrahedronGeometry(0.055, 0);
  for (let i = 0; i < 6; i++) {
    const s = new THREE.Mesh(sg, mat);
    shards.push(s);
    g.add(s);
  }
  g.position.y = 0.72;
  g.scale.setScalar(0.85);
  return { group: g, mat, core: c, shards };
}

/** Volumetric projection beam. */
function beam() {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uPower: { value: 0 }, uFlash: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying float vF;
      void main(){
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vec3 n = normalize(mat3(modelMatrix) * normal);
        vec3 v = normalize(cameraPosition - wp.xyz);
        vF = abs(dot(n, v));
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uPower, uFlash;
      varying vec2 vUv; varying float vF;
      ${HASH}
      void main(){
        float y = vUv.y; // 0 bottom, 1 top
        float vert = pow(1.0 - y, 1.6) * smoothstep(0.0, 0.04, y);
        float soft = pow(vF, 2.5);
        float streak = 0.55 + 0.45 * sin(vUv.x * 80.0 + sin(vUv.x * 13.0) * 3.0);
        float bands = 0.75 + 0.25 * sin(y * 30.0 - uTime * 3.0);
        float n = hash(vec2(floor(vUv.x * 120.0), floor(y * 60.0 - uTime * 20.0)));
        float a = vert * soft * streak * bands * (0.85 + 0.15 * n);
        vec3 col = vec3(0.25, 0.85, 1.0) * a * (0.055 * uPower + uFlash * 0.5);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const geo = new THREE.CylinderGeometry(2.7, 0.36, 4.3, 96, 1, true);
  const m = new THREE.Mesh(geo, mat);
  m.position.y = 0.22 + 4.3 / 2;
  return { mesh: m, mat };
}

/** Dust rising in the beam. */
function dust() {
  const N = 700;
  const pos = new Float32Array(N * 3), rnd = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const y = Math.random() * 4.3;
    const r = (0.3 + (y / 4.3) * 2.3) * Math.sqrt(Math.random());
    const a = Math.random() * Math.PI * 2;
    pos.set([Math.cos(a) * r, y + 0.2, Math.sin(a) * r], i * 3);
    rnd[i] = Math.random();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("aR", new THREE.BufferAttribute(rnd, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uPower: { value: 0 }, uScale: { value: 1 } },
    vertexShader: /* glsl */ `
      uniform float uTime, uScale; attribute float aR; varying float vA;
      void main(){
        vec3 p = position;
        p.y = 0.2 + mod(p.y + uTime * (0.12 + aR * 0.25), 4.3);
        p.x += sin(uTime * 0.7 + aR * 30.0) * 0.06;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = uScale * (0.012 + aR * 0.02) / -mv.z;
        vA = (1.0 - (p.y - 0.2) / 4.3) * (0.4 + 0.6 * sin(uTime * 3.0 + aR * 50.0) * 0.5 + 0.3);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uPower; varying float vA;
      void main(){ float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vec3(0.5, 0.95, 1.0) * smoothstep(0.5, 0.0, d) * vA * uPower, 1.0); }`,
  });
  return { points: new THREE.Points(geo, mat), mat };
}

/** The champion as a 3D point cloud hologram, plus a faint solid layer behind it. */
function hologram(img: HTMLImageElement, width: number) {
  const SW = 320;
  const SH = Math.round((SW * img.naturalHeight) / img.naturalWidth);
  const cv = document.createElement("canvas");
  cv.width = SW;
  cv.height = SH;
  const cx = cv.getContext("2d", { willReadFrequently: true })!;
  cx.drawImage(img, 0, 0, SW, SH);
  const data = cx.getImageData(0, 0, SW, SH).data;
  const height = (width * SH) / SW;

  const pos: number[] = [], col: number[] = [], rnd: number[] = [];
  for (let y = 0; y < SH; y++) {
    for (let x = 0; x < SW; x++) {
      const i = (y * SW + x) * 4;
      const r = data[i] / 255, g = data[i + 1] / 255, b = data[i + 2] / 255;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      const sat = mx > 0 ? (mx - mn) / mx : 0;
      const u = x / (SW - 1), v = y / (SH - 1);
      const ex = (u - 0.5) * 2, ey = (v - 0.5) * 2;
      const mask = smooth(1.0, 0.62, Math.sqrt(ex * ex * 0.85 + ey * ey * 1.15));
      const alpha = mask * (0.04 + 0.96 * smooth(0.1, 0.62, lum));
      if (alpha < 0.03) continue;
      const bump = Math.exp(-(ex * ex * 1.6 + ey * ey * 0.8)) * 0.45;
      const z = (lum * 0.5 + sat * 0.3 - 0.35) * 0.9 + bump;
      pos.push((u - 0.5) * width, (1 - v) * height, z);
      col.push(r, g, b);
      rnd.push(Math.random(), Math.random(), Math.random(), alpha);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("aColor", new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute("aRnd", new THREE.Float32BufferAttribute(rnd, 4));
  const uniforms = {
    uTime: { value: 0 }, uBuild: { value: 0 }, uDissolve: { value: 0 }, uGlitch: { value: 0 },
    uScale: { value: 1 }, uSweep: { value: -1 }, uSettle: { value: 0 }, uH: { value: height }, uSpacing: { value: width / SW },
  };
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms,
    vertexShader: /* glsl */ `
      uniform float uTime, uBuild, uDissolve, uGlitch, uScale, uH, uSpacing, uSettle;
      attribute vec3 aColor; attribute vec4 aRnd;
      varying vec3 vColor; varying float vA; varying float vY;
      ${HASH}
      void main(){
        vec3 p = position;
        float yn = p.y / uH;
        float delay = aRnd.x * 0.35 + yn * 0.45;
        float k = clamp((uBuild - delay) / 0.55, 0.0, 1.0);
        k = k * k * (3.0 - 2.0 * k);
        // Particles fly out of the projector lens on a spiral, then lock in place.
        vec3 start = vec3((aRnd.y - 0.5) * 0.5, -p.y - 0.2, (aRnd.z - 0.5) * 0.5);
        vec3 q = mix(start, vec3(0.0), k) + p;
        float ang = aRnd.y * 6.2831 + (1.0 - k) * 5.0;
        q.xz += vec2(cos(ang), sin(ang)) * (1.0 - k) * (0.4 + aRnd.x * 0.9);
        // Glitch: random horizontal slices jump sideways.
        float row = floor(yn * 26.0);
        float band = step(0.82, hash(vec2(row, floor(uTime * 16.0))));
        q.x += band * uGlitch * (hash(vec2(row, 3.1)) - 0.5) * 0.7;
        // Breathing wave through the depth.
        q.z += sin(yn * 9.0 - uTime * 2.2) * 0.025;
        // Dissolve: drift up and scatter.
        float d = clamp((uDissolve - aRnd.x * 0.5) / 0.5, 0.0, 1.0);
        q += vec3((aRnd.y - 0.5) * 1.6, 0.6 + aRnd.z * 1.8, (aRnd.z - 0.5) * 1.6) * d * d;
        vec4 mv = modelViewMatrix * vec4(q, 1.0);
        gl_Position = projectionMatrix * mv;
        float flight = 1.0 + (1.0 - k) * 1.5;
        gl_PointSize = uScale * uSpacing * (1.55 - uSettle * 0.5) * flight * (0.7 + aRnd.z * 0.6) / -mv.z;
        vColor = aColor;
        vY = yn;
        vA = aRnd.w * smoothstep(0.0, 0.25, k) * (1.0 - d) * (1.0 - uSettle * 0.75);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uSweep;
      varying vec3 vColor; varying float vA; varying float vY;
      void main(){
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.1, d);
        float lum = dot(vColor, vec3(0.299, 0.587, 0.114));
        vec3 tint = vec3(0.35, 0.9, 1.0);
        vec3 col = mix(vColor * 1.1, tint * (lum * 1.3 + 0.1), 0.3);
        float scan = 0.62 + 0.38 * smoothstep(-0.3, 1.0, sin(vY * 260.0 - uTime * 5.0));
        float sweep = exp(-pow((vY - uSweep) * 9.0, 2.0));
        col = col * scan + tint * sweep * 0.9;
        gl_FragColor = vec4(pow(col, vec3(0.85)) * a * vA * 0.34, 1.0);
      }`,
  });
  const points = new THREE.Points(geo, mat);

  // Full-resolution relief layer: the splash art itself, pushed into 3D by its brightness.
  const tex = new THREE.Texture(img);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.needsUpdate = true;
  const fillMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { map: { value: tex }, uTime: uniforms.uTime, uOn: { value: 0 }, uReveal: { value: 0 }, uGlitch: uniforms.uGlitch, uRefl: { value: 0 } },
    vertexShader: /* glsl */ `
      uniform sampler2D map;
      varying vec2 vUv;
      void main(){
        vUv = uv;
        vec3 c = textureLod(map, uv, 3.5).rgb;
        float lum = dot(c, vec3(0.299, 0.587, 0.114));
        float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b));
        float sat = mx > 0.0 ? (mx - mn) / mx : 0.0;
        vec2 e = (uv - 0.5) * 2.0;
        float bump = exp(-(e.x * e.x * 1.6 + e.y * e.y * 0.8)) * 0.45;
        vec3 p = position;
        p.z += (lum * 0.5 + sat * 0.3 - 0.35) * 0.9 + bump - 0.04;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D map; uniform float uTime, uOn, uReveal, uGlitch, uRefl; varying vec2 vUv;
      ${HASH}
      void main(){
        vec2 uv = vUv;
        float row = floor(uv.y * 26.0);
        uv.x += step(0.82, hash(vec2(row, floor(uTime * 16.0)))) * uGlitch * (hash(vec2(row, 3.1)) - 0.5) * 0.12;
        float ca = 0.0009 + uGlitch * 0.006;
        vec3 c = vec3(texture2D(map, uv + vec2(ca, 0.0)).r, texture2D(map, uv).g, texture2D(map, uv - vec2(ca, 0.0)).b);
        float lum = dot(c, vec3(0.299, 0.587, 0.114));
        vec2 e = (vUv - 0.5) * 2.0;
        float mask = smoothstep(1.0, 0.62, sqrt(e.x * e.x * 0.85 + e.y * e.y * 1.15));
        vec3 tint = vec3(0.35, 0.9, 1.0);
        vec3 col = mix(c, tint * lum * 1.4, 0.15);
        col = pow(col, vec3(0.85)) * 1.05;
        float scan = 0.84 + 0.16 * sin(gl_FragCoord.y * 2.1);
        float band = 0.92 + 0.08 * sin(vUv.y * 14.0 - uTime * 2.5);
        float edge = uReveal * 1.1 - 0.05;
        float shown = smoothstep(edge, edge - 0.02, vUv.y);
        float lead = exp(-pow((vUv.y - edge) * 70.0, 2.0)) * (1.0 - step(1.0, uReveal)) * step(0.001, uReveal);
        float a = mask * smoothstep(0.02, 0.32, lum);
        gl_FragColor = vec4((col * scan * band * a * shown + tint * lead * mask * 1.6) * uOn * mix(1.0, pow(1.0 - vUv.y, 5.0) * 0.3, uRefl), 1.0);
      }`,
  });
  const fill = new THREE.Mesh(new THREE.PlaneGeometry(width, height, 240, 142), fillMat);
  fill.position.set(0, height / 2, 0);

  const g = new THREE.Group();
  g.add(fill, points);

  // Mirror image on the glossy floor.
  const reflMat = fillMat.clone();
  reflMat.uniforms = { ...fillMat.uniforms, uRefl: { value: 1 } };
  reflMat.side = THREE.DoubleSide;
  const refl = new THREE.Group();
  const rm = new THREE.Mesh(fill.geometry, reflMat);
  rm.position.set(0, height / 2, 0);
  refl.add(rm);
  refl.scale.y = -1;
  return { group: g, refl, mat, fillMat, reflMat, height, tex };
}

/** A line of holographic text, drawn on a canvas and revealed by a scan line. */
function holoText(lines: { text: string; font: string; size: number; spacing?: number; color?: string }[], width: number) {
  const W = 2048;
  const H = Math.round(lines.reduce((s, l) => s + l.size * 1.35, 0) + 40);
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const cx = cv.getContext("2d")!;
  cx.textAlign = "center";
  cx.textBaseline = "middle";
  let y = 20;
  for (const l of lines) {
    cx.font = `${l.font} ${l.size}px ${l.font.includes("900") || l.font.includes("800") ? "Orbitron" : "'Exo 2'"}, sans-serif`;
    (cx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${l.spacing ?? 0}px`;
    cx.fillStyle = l.color ?? "#fff";
    cx.fillText(l.text, W / 2, y + (l.size * 1.35) / 2);
    y += l.size * 1.35;
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { map: { value: tex }, uReveal: { value: 0 }, uTime: { value: 0 }, uGlitch: { value: 0 }, uGain: { value: 1.6 } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D map; uniform float uReveal, uTime, uGlitch, uGain; varying vec2 vUv;
      ${HASH}
      void main(){
        vec2 uv = vUv;
        float row = floor(uv.y * 18.0);
        uv.x += step(0.8, hash(vec2(row, floor(uTime * 18.0)))) * uGlitch * (hash(vec2(row, 7.0)) - 0.5) * 0.06;
        float ca = 0.0025 + uGlitch * 0.01;
        vec4 t = texture2D(map, uv);
        float r = texture2D(map, uv + vec2(ca, 0.0)).a, b = texture2D(map, uv - vec2(ca, 0.0)).a;
        float edge = uReveal * 1.15 - 0.05;
        float shown = smoothstep(edge, edge - 0.03, uv.x);
        float lead = exp(-pow((uv.x - edge) * 40.0, 2.0)) * (1.0 - step(1.0, uReveal)) * smoothstep(0.0, 0.05, uReveal);
        float scan = 0.72 + 0.28 * sin(vUv.y * 420.0 - uTime * 9.0);
        float flick = 0.9 + 0.1 * sin(uTime * 53.0) * sin(uTime * 17.0);
        vec3 base = t.rgb * t.a;
        vec3 col = vec3(r * 0.55, t.a * 0.9, b) * vec3(0.45, 0.95, 1.0) * 0.6 + base * vec3(0.7, 1.0, 1.0) * 0.6;
        col = col * scan * flick * shown * uGain;
        col += vec3(0.6, 1.0, 1.0) * lead * 1.2 * smoothstep(0.1, 0.5, vUv.y) * smoothstep(0.9, 0.5, vUv.y);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const height = (width * H) / W;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
  return { mesh, mat, tex, height };
}

/* Hextech lightning: jagged fat lines that re-strike every few frames. */
const BOLT_SEG = 22;
class Bolts {
  items: { core: Line2; glow: Line2; geo: LineGeometry; a: THREE.Vector3; b: THREE.Vector3; jag: number; until: number; next: number }[] = [];
  group = new THREE.Group();
  private mats: LineMaterial[] = [];
  constructor(n: number) {
    const core = new LineMaterial({ color: 0xd8fbff, linewidth: 2.2, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const glow = new LineMaterial({ color: 0x2bc8ff, linewidth: 9, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending });
    core.color.multiplyScalar(2.2);
    glow.color.multiplyScalar(1.6);
    this.mats = [core, glow];
    for (let i = 0; i < n; i++) {
      const geo = new LineGeometry();
      geo.setPositions(new Float32Array((BOLT_SEG + 1) * 3));
      const c = new Line2(geo, core), g = new Line2(geo, glow);
      c.frustumCulled = g.frustumCulled = false;
      c.visible = g.visible = false;
      this.group.add(g, c);
      this.items.push({ core: c, glow: g, geo, a: new THREE.Vector3(), b: new THREE.Vector3(), jag: 1, until: 0, next: 0 });
    }
  }
  setResolution(w: number, h: number) { this.mats.forEach((m) => m.resolution.set(w, h)); }
  strike(a: THREE.Vector3, b: THREE.Vector3, now: number, life = 0.15, jag = 1) {
    const it = this.items.find((x) => x.until <= now) ?? this.items[Math.floor(Math.random() * this.items.length)];
    it.a.copy(a); it.b.copy(b); it.jag = jag; it.until = now + life; it.next = 0;
  }
  private shape(it: Bolts["items"][number]) {
    const dir = it.b.clone().sub(it.a), len = dir.length();
    const p1 = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0.3, 1, 0.1)).normalize();
    const p2 = new THREE.Vector3().crossVectors(dir, p1).normalize();
    const arr = (it.geo.attributes.instanceStart as THREE.InterleavedBufferAttribute).data;
    const out = arr.array as Float32Array;
    let o1 = 0, o2 = 0;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= BOLT_SEG; i++) {
      const u = i / BOLT_SEG, env = Math.sin(Math.PI * u);
      o1 += (Math.random() - 0.5) * len * 0.16 * it.jag;
      o2 += (Math.random() - 0.5) * len * 0.16 * it.jag;
      pts.push(it.a.clone().addScaledVector(dir, u).addScaledVector(p1, o1 * env).addScaledVector(p2, o2 * env));
    }
    for (let i = 0; i < BOLT_SEG; i++) {
      out.set([pts[i].x, pts[i].y, pts[i].z, pts[i + 1].x, pts[i + 1].y, pts[i + 1].z], i * 6);
    }
    arr.needsUpdate = true;
  }
  update(now: number, fade: number) {
    for (const it of this.items) {
      const on = now < it.until && fade > 0;
      it.core.visible = it.glow.visible = on;
      if (!on) continue;
      if (now >= it.next) { this.shape(it); it.next = now + 0.045; }
    }
    this.mats[0].opacity = fade;
    this.mats[1].opacity = 0.35 * fade;
  }
  dispose() { this.items.forEach((i) => i.geo.dispose()); this.mats.forEach((m) => m.dispose()); }
}

let glowTex: THREE.Texture | undefined;
function glowSprite() {
  if (!glowTex) {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const x = c.getContext("2d")!;
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.15, "rgba(255,255,255,0.8)");
    g.addColorStop(0.4, "rgba(255,255,255,0.18)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 128);
    glowTex = new THREE.CanvasTexture(c);
  }
  return new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
}

/** Five energy orbs, one per kill, flying from the floor pips into the crystal. */
function orbs() {
  const g = new THREE.Group();
  const list = Array.from({ length: 5 }, () => {
    const trail = Array.from({ length: 6 }, (_, k) => {
      const s = new THREE.Sprite(glowSprite());
      s.material.color.setRGB(1.6, 1.15, 0.55).multiplyScalar(1 - k * 0.14);
      g.add(s);
      return s;
    });
    return { trail, t0: -1 };
  });
  return { group: g, list };
}

/** Flat shockwave rings on impact. */
function shock() {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uP: { value: -1 } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uP; varying vec2 vUv;
      void main(){
        if (uP < 0.0 || uP > 1.0) discard;
        float r = length(vUv - 0.5) * 2.0;
        float ring = exp(-pow((r - 0.92) * 22.0, 2.0)) + exp(-pow((r - 0.8) * 60.0, 2.0)) * 0.5;
        float a = pow(1.0 - uP, 2.0);
        gl_FragColor = vec4(vec3(0.45, 0.95, 1.0) * ring * a * 3.0, 1.0);
      }`,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.75;
  return { mesh: m, mat };
}

/** Holographic HUD behind the image: rotating rings, ticks and corner brackets. */
function hud(w: number, h: number) {
  const size = Math.max(w, h) * 1.35;
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uOn: { value: 0 }, uHalf: { value: new THREE.Vector2(w / size + 0.02, h / size + 0.03) } },
    vertexShader: /* glsl */ `varying vec2 vP; void main(){ vP = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uOn; uniform vec2 uHalf; varying vec2 vP;
      #define PI 3.14159265
      float ring(float r, float c, float w){ return smoothstep(w, 0.0, abs(r - c)); }
      void main(){
        float r = length(vP), a = atan(vP.y, vP.x), t = uTime;
        float v = 0.0;
        v += ring(r, 0.93, 0.0025) * 0.25;
        v += ring(r, 0.965, 0.004) * step(0.55, fract((a + t * 0.12) / (2.0 * PI) * 6.0)) * 0.35;
        v += ring(r, 0.9, 0.01) * step(0.85, fract((a - t * 0.2) / (2.0 * PI) * 120.0)) * 0.22;
        v += ring(r, 0.99, 0.0025) * step(0.3, fract((a - t * 0.05) / (2.0 * PI) * 2.0)) * 0.2;
        // corner brackets around the image
        vec2 q = abs(vP) - uHalf;
        float bx = smoothstep(0.006, 0.0, abs(q.x)) * step(-0.09, q.y) * step(q.y, 0.0);
        float by = smoothstep(0.006, 0.0, abs(q.y)) * step(-0.09, q.x) * step(q.x, 0.0);
        v += (bx + by) * 1.4;
        float fade = smoothstep(1.0, 0.85, r) + (bx + by);
        gl_FragColor = vec4(vec3(0.3, 0.85, 1.0) * v * min(fade, 1.0) * uOn * 0.9, 1.0);
      }`,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
  return { mesh: m, mat };
}

const GODRAYS = {
  uniforms: { tDiffuse: { value: null }, uLight: { value: new THREE.Vector2(0.5, 0.2) }, uStrength: { value: 0 } },
  vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform vec2 uLight; uniform float uStrength; varying vec2 vUv;
    void main(){
      vec4 base = texture2D(tDiffuse, vUv);
      if (uStrength <= 0.001) { gl_FragColor = base; return; }
      vec2 d = (vUv - uLight) * (0.9 / 32.0);
      vec2 uv = vUv; float decay = 1.0; vec3 acc = vec3(0.0);
      for (int i = 0; i < 32; i++) {
        uv -= d;
        acc += max(texture2D(tDiffuse, uv).rgb - 0.7, 0.0) * decay;
        decay *= 0.94;
      }
      gl_FragColor = vec4(base.rgb + acc * uStrength * 0.09, base.a);
    }`,
};

const FINAL = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uCA: { value: 0 }, uFlash: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) } },
  vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uTime, uCA, uFlash; uniform vec2 uRes; varying vec2 vUv;
    ${HASH}
    void main(){
      vec2 d = vUv - 0.5;
      float r2 = dot(d, d);
      vec2 off = d * (0.006 + uCA) * (0.4 + r2 * 3.0);
      vec3 c;
      c.r = texture2D(tDiffuse, vUv + off).r;
      c.g = texture2D(tDiffuse, vUv).g;
      c.b = texture2D(tDiffuse, vUv - off).b;
      c *= 1.0 - smoothstep(0.18, 0.75, r2 * 1.5) * 0.85;
      c += vec3(0.55, 0.95, 1.0) * uFlash;
      c += (hash(vUv * uRes + fract(uTime) * 100.0) - 0.5) * 0.035;
      c *= 0.96 + 0.04 * sin(vUv.y * uRes.y * 1.5);
      gl_FragColor = vec4(c, 1.0);
    }`,
};

/* ------------------------------------------------------------------ */
/* Stage                                                                */
/* ------------------------------------------------------------------ */

const FOV = 38;

type PentaOpts = { champ: string; champName: string; player: string; onDone: () => void };

class PentaStage {
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private final: ShaderPass;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);
  private raf = 0;
  private t0 = 0;
  private ro: ResizeObserver;
  private env: THREE.Texture;
  private floor = floor();
  private rings = rings();
  private ped = pedestal();
  private crystal = crystal();
  private beam = beam();
  private dust = dust();
  private holo?: ReturnType<typeof hologram>;
  private title?: ReturnType<typeof holoText>;
  private sub?: ReturnType<typeof holoText>;
  private light = new THREE.PointLight(0x5fe6ff, 0, 8, 1.6);
  private bolts = new Bolts(10);
  private orbs = orbs();
  private shock = shock();
  private shock2 = shock();
  private hud?: ReturnType<typeof hud>;
  private rays!: ShaderPass;
  private fxaa!: FXAAPass;
  private nextBolt = 0;
  private tmp = new THREE.Vector3();
  private fired = new Set<string>();
  private dist = 9;
  private exitAt = Infinity;
  private glitchUntil = 0;
  private nextGlitch = 4;
  private disposed = false;
  private H = 3.1;
  private textScale = 1;

  constructor(private canvas: HTMLCanvasElement, private o: PentaOpts) {
    const r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
    r.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    r.setClearColor(0x02070c, 1);
    this.renderer = r;
    const pm = new THREE.PMREMGenerator(r);
    this.env = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
    this.scene.environment = this.env;
    this.scene.fog = new THREE.FogExp2(0x02070c, 0.06);

    this.scene.add(this.floor.mesh, this.ped.group, this.rings.mesh, this.crystal.group, this.beam.mesh, this.dust.points, this.light, this.bolts.group, this.orbs.group, this.shock.mesh, this.shock2.mesh);
    this.light.position.set(0, 0.9, 0.2);
    const rim = new THREE.DirectionalLight(0xffd08a, 0.6);
    rim.position.set(-3, 4, -2);
    const fill = new THREE.HemisphereLight(0x3a6a88, 0x020408, 0.25);
    this.scene.add(rim, fill);

    this.composer = new EffectComposer(r);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.rays = new ShaderPass(GODRAYS);
    this.composer.addPass(this.rays);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.7, 0.5, 0.55);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.fxaa = new FXAAPass();
    this.composer.addPass(this.fxaa);
    this.final = new ShaderPass(FINAL);
    this.composer.addPass(this.final);

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas);
    this.resize();
    this.load();
    this.t0 = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  private async load() {
    const fonts = document.fonts?.load ? Promise.all([document.fonts.load("900 120px Orbitron"), document.fonts.load("700 80px 'Exo 2'")]).catch(() => {}) : Promise.resolve();
    const img = new Image();
    img.decoding = "async";
    const ok = await new Promise<boolean>((res) => {
      img.onload = () => res(true);
      img.onerror = () => res(false);
      img.src = holoArt(this.o.champ);
    });
    await fonts;
    if (this.disposed) return;
    if (ok) {
      this.holo = hologram(img, 5.9);
      this.H = this.holo.height;
      this.holo.group.position.y = 1.2;
      this.holo.refl.position.y = -1.2;
      this.scene.add(this.holo.group, this.holo.refl);
      this.hud = hud(5.9, this.H);
      this.hud.mesh.position.set(0, 1.2 + this.H / 2, -0.7);
      this.scene.add(this.hud.mesh);
    }
    this.title = holoText([{ text: "PENTAKILL", font: "900", size: 230, spacing: 34 }], 5.0);
    this.title.mesh.position.set(0, 2.3, 1.2);
    this.sub = holoText([
      { text: this.o.player.toUpperCase(), font: "700", size: 120, spacing: 18 },
      { text: `${this.o.champName}  ·  5 éliminations d'affilée`, font: "500", size: 70, spacing: 6, color: "#bfefff" },
    ], 3.4);
    this.sub.mesh.position.set(0, 1.68, 1.2);
    this.sub.mat.uniforms.uGain.value = 1.1;
    this.scene.add(this.title.mesh, this.sub.mesh);
    this.resize();
  }

  private resize() {
    const w = this.canvas.clientWidth || window.innerWidth, h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.bloom.resolution.set(w / 2, h / 2);
    this.bolts.setResolution(w, h);
    this.camera.aspect = w / h;
    // Keep the whole hologram in frame on portrait phones.
    const halfV = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const portrait = this.camera.aspect < 1;
    const needW = (portrait ? 2.3 : 3.0) / (halfV * this.camera.aspect), needH = 2.5 / halfV;
    this.dist = Math.max(needW, needH);
    // Shrink the text so it always fits the screen width.
    const halfW = (this.dist - 1.2) * halfV * this.camera.aspect;
    this.textScale = Math.min(1, (halfW * 2 * 0.92) / 5.0);
    this.sub?.mesh.scale.setScalar(Math.min(1, (halfW * 2 * 0.95) / 3.4));
    this.camera.updateProjectionMatrix();
    const pr = this.renderer.getPixelRatio();
    const scale = (h * pr) / (2 * halfV);
    this.dust.mat.uniforms.uScale.value = scale;
    if (this.holo) this.holo.mat.uniforms.uScale.value = scale;
    (this.final.uniforms.uRes.value as THREE.Vector2).set(w * pr, h * pr);
  }

  private once(k: string, f: () => void) {
    if (!this.fired.has(k)) { this.fired.add(k); f(); }
  }

  /** Start the outro now (e.g. on tap). */
  exit() {
    const t = (performance.now() - this.t0) / 1000;
    this.exitAt = Math.min(this.exitAt, t);
  }

  private frame = (now: number) => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.frame);
    const ov = (window as unknown as { __holoT?: number }).__holoT;
    const t = typeof ov === "number" ? ov : Math.max(0, (now - this.t0) / 1000);
    const T_IMPACT = 1.75, T_TITLE = 3.4, AUTO_EXIT = 9.5;
    if (t > AUTO_EXIT) this.exitAt = Math.min(this.exitAt, AUTO_EXIT);
    const out = Math.max(0, t - this.exitAt);
    if (out > 1.3) { this.disposed = true; this.o.onDone(); return; }
    const fadeOut = 1 - smooth(0.4, 1.3, out);

    // Ignition + kill pips
    const power = smooth(0.0, 0.9, t) * fadeOut;
    const pips = Math.min(5, Math.max(0, Math.floor((t - 0.55) / 0.2) + 1));
    for (let i = 1; i <= pips; i++) this.once(`pip${i}`, () => sfx.pip(i));
    this.once("charge", () => sfx.charge());

    // Impact
    const since = t - T_IMPACT;
    if (since >= 0) this.once("impact", () => sfx.impact());
    const flash = since >= 0 ? Math.exp(-since * 7) * 0.8 : 0;
    const built = this.holo ? since : -1;

    // Uniforms
    const time = t;
    this.floor.mat.uniforms.uTime.value = time;
    this.floor.mat.uniforms.uPower.value = power;
    this.floor.mat.uniforms.uWave.value = since >= 0 ? Math.min(1, since / 1.6) : -1;
    const rU = this.rings.mat.uniforms;
    rU.uTime.value = time * (1 + flash * 3);
    rU.uPower.value = power * (1 + flash * 1.5);
    rU.uPips.value = since >= 0 ? 5 : pips;
    rU.uFlash.value = flash;
    this.crystal.mat.uniforms.uPower.value = power * (0.6 + smooth(0, 1.6, t) * 0.4) + flash * 2;
    this.crystal.mat.uniforms.uTime.value = time;
    this.crystal.group.rotation.y = time * (0.6 + flash * 6);
    this.crystal.core.position.y = Math.sin(time * 1.4) * 0.04;
    this.crystal.shards.forEach((s, i) => {
      const a = time * 1.3 + (i / 6) * Math.PI * 2;
      s.position.set(Math.cos(a) * 0.48, Math.sin(time * 2 + i) * 0.12, Math.sin(a) * 0.48);
      s.rotation.set(time * 2 + i, time * 3, 0);
    });
    this.ped.lens.emissiveIntensity = 0.4 + power * 1.2 + flash * 6;
    this.light.intensity = (power * 6 + flash * 40) * fadeOut;
    this.beam.mat.uniforms.uTime.value = time;
    this.beam.mat.uniforms.uPower.value = (since >= 0 ? 1 : smooth(0.3, 1.6, t) * 0.25) * fadeOut;
    this.beam.mat.uniforms.uFlash.value = flash;
    this.dust.mat.uniforms.uTime.value = time;
    this.dust.mat.uniforms.uPower.value = (since >= 0 ? 1 : 0.3) * power;

    // Glitches: one on impact, then random small ones
    if (t > this.nextGlitch && since > 2) {
      this.glitchUntil = t + 0.1 + Math.random() * 0.12;
      this.nextGlitch = t + 1.4 + Math.random() * 2.2;
    }
    const glitch = (t < this.glitchUntil ? 0.7 : 0) + (since >= 0 && since < 0.35 ? 1 : 0) + (out > 0 && out < 0.3 ? 1 : 0);

    if (this.holo) {
      const u = this.holo.mat.uniforms;
      u.uTime.value = time;
      u.uBuild.value = built >= 0 ? built / 1.35 : 0;
      u.uGlitch.value = glitch;
      u.uDissolve.value = out > 0 ? out / 1.0 : 0;
      u.uSweep.value = built >= 0 ? ((built * 0.55) % 1.6) - 0.2 : -1;
      this.holo.fillMat.uniforms.uOn.value = fadeOut * (t < this.glitchUntil ? 0.6 : 1);
      this.holo.fillMat.uniforms.uReveal.value = built >= 0 ? smooth(0.5, 1.9, built) : 0;
      u.uSettle.value = smooth(1.4, 2.4, built);
      this.holo.group.rotation.y = Math.sin(time * 0.35) * 0.08;
      this.holo.refl.rotation.y = this.holo.group.rotation.y;
    }
    const titleT = t - T_TITLE;
    if (this.title && this.sub) {
      if (titleT >= 0) this.once("title", () => { for (let i = 0; i < 5; i++) setTimeout(() => !this.disposed && sfx.slam(), i * 70); });
      const tu = this.title.mat.uniforms;
      tu.uReveal.value = titleT >= 0 ? Math.min(1, titleT / 0.55) : 0;
      tu.uTime.value = time;
      tu.uGlitch.value = glitch + (titleT >= 0 && titleT < 0.2 ? 1 : 0);
      tu.uGain.value = 1.05 * fadeOut;
      const su = this.sub.mat.uniforms;
      su.uReveal.value = titleT >= 0.5 ? Math.min(1, (titleT - 0.5) / 0.5) : 0;
      su.uTime.value = time;
      su.uGlitch.value = glitch * 0.6;
      su.uGain.value = 0.95 * fadeOut;
      const s = 1 + (titleT >= 0 ? Math.exp(-titleT * 9) * 0.25 : 0);
      this.title.mesh.scale.setScalar(s * this.textScale);
    }

    // Lightning, orbs, shockwaves, HUD
    const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    const CRYSTAL = V(0, 0.72, 0);
    const pipPos = (i: number) => { const pa = -Math.PI / 2 + (i - 2) * 0.34; return V(Math.cos(pa) * 1.42, 0.22, -Math.sin(pa) * 1.42); };
    if (out === 0) {
      if (t > 0.3 && since < 0 && t >= this.nextBolt) {
        const a = Math.random() * Math.PI * 2, r = 1 + Math.random() * 1.2;
        this.bolts.strike(CRYSTAL, V(Math.cos(a) * r, 0.21, Math.sin(a) * r), t, 0.1 + Math.random() * 0.08, 0.9);
        this.nextBolt = t + 0.07 + Math.random() * 0.1;
      }
      if (since >= 0 && since < 0.6 && t >= this.nextBolt) {
        for (let k = 0; k < 2; k++) this.bolts.strike(CRYSTAL, V((Math.random() - 0.5) * 5.4, 1.4 + Math.random() * 3, (Math.random() - 0.5) * 0.6), t, 0.12, 0.7);
        this.nextBolt = t + 0.04;
      }
      if (since >= 2 && t >= this.nextBolt) {
        const side = Math.random() < 0.5 ? -1 : 1, y0 = 1.4 + Math.random() * (this.H - 0.4);
        this.bolts.strike(V(side * 2.9, y0, 0), V(side * 2.6, y0 + 0.4 + Math.random() * 0.8, 0.2), t, 0.12, 1.3);
        this.nextBolt = t + 0.7 + Math.random() * 1.4;
      }
    }
    for (let i = 0; i < 5; i++) {
      const o = this.orbs.list[i];
      const tStart = 0.55 + i * 0.2;
      if (t >= tStart && o.t0 < 0) { o.t0 = tStart; this.bolts.strike(pipPos(i), CRYSTAL, t, 0.22, 0.6); }
      o.trail.forEach((s, k) => {
        const u = (t - tStart - k * 0.035) / 0.42;
        s.visible = u >= 0 && u <= 1 && out === 0;
        if (!s.visible) return;
        const e = u * u * (3 - 2 * u);
        const a = pipPos(i), c = CRYSTAL;
        const ctrl = V(a.x * 0.6, 1.6, a.z * 0.6);
        const p = a.clone().multiplyScalar((1 - e) * (1 - e)).addScaledVector(ctrl, 2 * (1 - e) * e).addScaledVector(c, e * e);
        s.position.copy(p);
        s.scale.setScalar((0.34 - k * 0.04) * (1 - u * 0.4));
      });
    }
    this.bolts.update(t, fadeOut);
    this.shock.mat.uniforms.uP.value = since >= 0 ? since / 0.9 : -1;
    this.shock.mesh.scale.setScalar(0.3 + Math.max(0, since) * 9);
    this.shock2.mat.uniforms.uP.value = since >= 0.08 ? (since - 0.08) / 1.3 : -1;
    this.shock2.mesh.scale.setScalar(0.3 + Math.max(0, since - 0.08) * 5);
    if (this.hud) {
      this.hud.mat.uniforms.uTime.value = time;
      this.hud.mat.uniforms.uOn.value = smooth(1.2, 2.2, built) * fadeOut * (t < this.glitchUntil ? 0.4 : 1);
      this.hud.mesh.rotation.y = this.holo ? this.holo.group.rotation.y : 0;
    }

    // Camera: slow dolly-in and orbit, shake on impact.
    const intro = 1 - smooth(0, 2.6, t);
    const d = this.dist * (1 + intro * 0.35);
    const ang = Math.sin(time * 0.22) * 0.2 - intro * 0.35;
    const shake = flash * 0.12;
    const lookY = 2.5;
    this.camera.position.set(Math.sin(ang) * d + (Math.random() - 0.5) * shake, lookY + 0.15 + intro * 0.6 + (Math.random() - 0.5) * shake, Math.cos(ang) * d);
    this.camera.lookAt(0, lookY, 0);
    const punch = since >= 0 ? Math.exp(-since * 3.5) * Math.min(1, since * 30) : 0;
    this.camera.fov = FOV - punch * 6;
    this.camera.updateProjectionMatrix();
    this.tmp.set(0, 0.85, 0).project(this.camera);
    (this.rays.uniforms.uLight.value as THREE.Vector2).set(this.tmp.x * 0.5 + 0.5, this.tmp.y * 0.5 + 0.5);
    this.rays.uniforms.uStrength.value = (power * 0.12 + flash * 0.9) * fadeOut;

    this.final.uniforms.uTime.value = time;
    this.final.uniforms.uFlash.value = flash * 0.3 + (out > 0 ? smooth(0.9, 1.3, out) * 0 : 0);
    this.final.uniforms.uCA.value = flash * 0.03 + glitch * 0.006;
    this.bloom.strength = 0.7 + flash * 1.2;
    this.renderer.domElement.style.opacity = String(fadeOut < 1 ? Math.max(0, smooth(0, 1, fadeOut * 1.3)) : 1);

    this.composer.render();
  };

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
      mats.forEach((x) => {
        Object.values((x as THREE.ShaderMaterial).uniforms ?? {}).forEach((u) => (u.value as THREE.Texture)?.isTexture && (u.value as THREE.Texture).dispose());
        x.dispose();
      });
    });
    this.bolts.dispose();
    this.env.dispose();
    this.composer.dispose();
    this.renderer.dispose();
  }
}

/** Full-screen holographic pentakill. Tap to end early. */
export default function HoloPentakill({ champ, champName, player, onClose }: { champ: string; champName: string; player: string; onClose: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<PentaStage>(undefined);
  const done = useRef(onClose);
  done.current = onClose;

  useEffect(() => {
    const s = new PentaStage(canvas.current!, { champ, champName, player, onDone: () => done.current() });
    stage.current = s;
    return () => s.dispose();
  }, [champ, champName, player]);

  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="holo-stage" role="dialog" aria-label={`Pentakill de ${player} avec ${champName}`} onClick={() => stage.current?.exit()}>
      <canvas ref={canvas} />
      <div className="fx-hint">Touche pour fermer</div>
    </div>,
    document.body,
  );
}
