/**
 * Holographic scenes rendered in WebGL (three.js): a hextech projector on a dark floor
 * casts a volumetric beam, and the champion's splash art is rebuilt as a 3D point cloud
 * hologram, with bloom, chromatic aberration and film grain on top.
 */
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

export const CYAN = new THREE.Color(0.35, 0.92, 1.0);
export const GOLD = new THREE.Color(1.0, 0.7, 0.28);
export const RED = new THREE.Color(1.0, 0.22, 0.2);
export const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export const HASH = /* glsl */ `
  float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
`;

/* ------------------------------------------------------------------ */
/* Scene pieces                                                         */
/* ------------------------------------------------------------------ */

export function floor(tint = CYAN) {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: { value: 0 }, uWave: { value: -1 }, uPower: { value: 0 }, uTint: { value: tint.clone() } },
    vertexShader: /* glsl */ `
      varying vec2 vP;
      void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uWave, uPower; uniform vec3 uTint;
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
        vec3 col = uTint * 0.6 * line * (0.35 * fade + wave * 1.3 + glow * 1.2);
        col += uTint * glow * 0.18;
        gl_FragColor = vec4(col, (line * 0.9 + 0.1) * (fade + wave));
      }`,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), mat);
  m.rotation.x = -Math.PI / 2;
  return { mesh: m, mat };
}

/** Rotating rune rings on the floor around the projector, with the 5 kill pips. */
export function rings(tint = CYAN) {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uPower: { value: 0 }, uPips: { value: 0 }, uFlash: { value: 0 }, uShowPips: { value: 1 }, uTint: { value: tint.clone() } },
    vertexShader: /* glsl */ `
      varying vec2 vP;
      void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uPower, uPips, uFlash, uShowPips; uniform vec3 uTint;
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
        vec3 col = uTint * v * uPower;
        for (int i = 0; i < 5; i++) {
          float pa = -PI * 0.5 + (float(i) - 2.0) * 0.34;
          vec2 pc = vec2(cos(pa), sin(pa)) * 1.42;
          float d = length(vP - pc);
          float on = step(float(i) + 0.5, uPips);
          float pip = smoothstep(0.09, 0.06, d) * (0.25 + on * 1.75) + smoothstep(0.2, 0.0, d) * on * 0.5;
          col += mix(vec3(0.2, 0.6, 0.8), vec3(1.0, 0.8, 0.45), on) * pip * min(1.0, uPower * 2.0) * uShowPips;
        }
        col += mix(uTint, vec3(1.0), 0.4) * uFlash * exp(-r * 0.9) * 2.5;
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
export function pedestal(tint = CYAN) {
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x1b2532, metalness: 0.92, roughness: 0.32 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.15, 0.2, 6), metal);
  base.position.y = 0.1;
  base.rotation.y = Math.PI / 6;
  const gold = new THREE.MeshStandardMaterial({ color: 0xc89b3c, metalness: 1, roughness: 0.25, emissive: 0x3a2808 });
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.97, 0.97, 0.035, 6, 1, true), gold);
  rim.position.y = 0.19;
  rim.rotation.y = Math.PI / 6;
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.03, 48), new THREE.MeshStandardMaterial({ color: 0x0a2c3a, emissive: tint.clone().multiplyScalar(0.85), emissiveIntensity: 0.4, metalness: 0.2, roughness: 0.1 }));
  lens.position.y = 0.205;
  g.add(base, rim, lens);
  return { group: g, lens: lens.material as THREE.MeshStandardMaterial };
}

/** Faceted hextech crystal with orbiting shards. */
export function crystal(tint = CYAN, deep = new THREE.Color(0.02, 0.18, 0.32)) {
  const g = new THREE.Group();
  const mat = new THREE.ShaderMaterial({
    uniforms: { uPower: { value: 0 }, uTime: { value: 0 }, uTint: { value: tint.clone() }, uDeep: { value: deep } },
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
      uniform float uPower, uTime; uniform vec3 uTint, uDeep;
      varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main(){
        float f = pow(1.0 - abs(dot(normalize(vN), vV)), 2.2);
        float facet = 0.5 + 0.5 * dot(normalize(vN), normalize(vec3(0.4, 0.8, 0.3)));
        float core = exp(-length(vP.xz) * 4.0);
        vec3 deep = uDeep;
        vec3 col = deep * (0.6 + facet) + uTint * f * (0.8 + uPower * 2.2);
        col += mix(uTint, vec3(1.0), 0.6) * core * uPower * (1.2 + 0.3 * sin(uTime * 7.0));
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
export function beam(tint = CYAN, top = 2.7, height = 4.3, bottom = 0.36) {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uPower: { value: 0 }, uFlash: { value: 0 }, uTint: { value: tint.clone() } },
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
      uniform float uTime, uPower, uFlash; uniform vec3 uTint;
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
        vec3 col = uTint * a * (0.055 * uPower + uFlash * 0.5);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const geo = new THREE.CylinderGeometry(top, bottom, height, 96, 1, true);
  const m = new THREE.Mesh(geo, mat);
  m.position.y = 0.22 + height / 2;
  return { mesh: m, mat };
}

/** Dust rising in the beam. */
export function dust(tint = CYAN) {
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
    uniforms: { uTime: { value: 0 }, uPower: { value: 0 }, uScale: { value: 1 }, uRise: { value: 1 }, uTint: { value: tint.clone() } },
    vertexShader: /* glsl */ `
      uniform float uTime, uScale, uRise; attribute float aR; varying float vA;
      void main(){
        vec3 p = position;
        p.y = 0.2 + mod(p.y + uTime * uRise * (0.12 + aR * 0.25), 4.3);
        p.x += sin(uTime * 0.7 + aR * 30.0) * 0.06;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = uScale * (0.012 + aR * 0.02) / -mv.z;
        vA = (1.0 - (p.y - 0.2) / 4.3) * (0.4 + 0.6 * sin(uTime * 0.8 + aR * 50.0) * 0.5 + 0.3);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uPower; uniform vec3 uTint; varying float vA;
      void main(){ float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(mix(uTint, vec3(1.0), 0.3) * smoothstep(0.5, 0.0, d) * vA * uPower, 1.0); }`,
  });
  return { points: new THREE.Points(geo, mat), mat };
}

/** The champion as a 3D point cloud hologram, plus a faint solid layer behind it. */
export function hologram(img: HTMLImageElement, width: number, tint = CYAN, SW = 320) {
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
    uScale: { value: 1 }, uSweep: { value: -1 }, uSettle: { value: 0 }, uTint: { value: tint.clone() }, uTintMix: { value: 0.3 }, uH: { value: height }, uSpacing: { value: width / SW },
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
        vA = aRnd.w * smoothstep(0.0, 0.25, k) * (1.0 - d) * (1.0 - uSettle);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uSweep, uTintMix; uniform vec3 uTint;
      varying vec3 vColor; varying float vA; varying float vY;
      void main(){
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.1, d);
        float lum = dot(vColor, vec3(0.299, 0.587, 0.114));
        vec3 tint = uTint;
        vec3 col = mix(vColor * 1.1, tint * (lum * 1.3 + 0.1), uTintMix);
        float scan = 0.8 + 0.2 * smoothstep(-0.3, 1.0, sin(vY * 260.0 - uTime * 1.5));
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
    uniforms: { map: { value: tex }, uTime: uniforms.uTime, uOn: { value: 0 }, uReveal: { value: 0 }, uGlitch: uniforms.uGlitch, uRefl: { value: 0 }, uTint: uniforms.uTint, uTintMix: uniforms.uTintMix },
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
      uniform sampler2D map; uniform float uTime, uOn, uReveal, uGlitch, uRefl, uTintMix; uniform vec3 uTint; varying vec2 vUv;
      ${HASH}
      void main(){
        vec2 uv = vUv;
        float row = floor(uv.y * 26.0);
        uv.x += step(0.82, hash(vec2(row, floor(uTime * 16.0)))) * uGlitch * (hash(vec2(row, 3.1)) - 0.5) * 0.12;
        float ca = 0.0004 + uGlitch * 0.006;
        vec3 c = vec3(texture2D(map, uv + vec2(ca, 0.0)).r, texture2D(map, uv).g, texture2D(map, uv - vec2(ca, 0.0)).b);
        // Unsharp mask: crisp, high-definition detail.
        vec2 px = 1.0 / vec2(textureSize(map, 0));
        vec3 blur = (texture2D(map, uv + vec2(px.x, 0.0)).rgb + texture2D(map, uv - vec2(px.x, 0.0)).rgb + texture2D(map, uv + vec2(0.0, px.y)).rgb + texture2D(map, uv - vec2(0.0, px.y)).rgb) * 0.25;
        c = max(c + (c - blur) * 0.9, 0.0);
        float lum = dot(c, vec3(0.299, 0.587, 0.114));
        vec2 e = (vUv - 0.5) * 2.0;
        float mask = smoothstep(1.0, 0.62, sqrt(e.x * e.x * 0.85 + e.y * e.y * 1.15));
        vec3 tint = uTint;
        vec3 col = mix(c, tint * lum * 1.4, uTintMix * 0.5);
        col = pow(col, vec3(0.8)) * 1.22;
        float scan = 0.95 + 0.05 * sin(gl_FragCoord.y * 2.1);
        float band = 0.97 + 0.03 * sin(vUv.y * 10.0 - uTime * 1.2);
        float edge = uReveal * 1.1 - 0.05;
        float shown = smoothstep(edge, edge - 0.02, vUv.y);
        float lead = exp(-pow((vUv.y - edge) * 70.0, 2.0)) * (1.0 - step(1.0, uReveal)) * step(0.001, uReveal);
        float a = mask * (0.18 + 0.82 * smoothstep(0.02, 0.26, lum));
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
export type TextLine = { text: string; font: string; size: number; spacing?: number; color?: string };
export function holoText(lines: TextLine[], width: number, tint = CYAN) {
  const W = 2048;
  const H = Math.round(lines.reduce((s, l) => s + l.size * 1.35, 0) + 40);
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const cx = cv.getContext("2d")!;
  const draw = (ls: TextLine[]) => {
    cx.clearRect(0, 0, W, H);
    cx.textAlign = "center";
    cx.textBaseline = "middle";
    let y = 20;
    for (const l of ls) {
      cx.font = `${l.font} ${l.size}px ${l.font.includes("900") || l.font.includes("800") ? "Orbitron" : "'Exo 2'"}, sans-serif`;
      (cx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${l.spacing ?? 0}px`;
      cx.fillStyle = l.color ?? "#fff";
      // Shrink lines that would overflow the canvas.
      const w = cx.measureText(l.text).width;
      if (w > W * 0.96) cx.font = `${l.font} ${Math.floor((l.size * W * 0.96) / w)}px ${l.font.includes("900") || l.font.includes("800") ? "Orbitron" : "'Exo 2'"}, sans-serif`;
      cx.fillText(l.text, W / 2, y + (l.size * 1.35) / 2);
      y += l.size * 1.35;
    }
  };
  draw(lines);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { map: { value: tex }, uReveal: { value: 0 }, uTime: { value: 0 }, uGlitch: { value: 0 }, uGain: { value: 1.6 }, uTint: { value: tint.clone() } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D map; uniform float uReveal, uTime, uGlitch, uGain; uniform vec3 uTint; varying vec2 vUv;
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
        float scan = 0.9 + 0.1 * sin(vUv.y * 420.0 - uTime * 1.5);
        float flick = 1.0;
        vec3 base = t.rgb * t.a;
        vec3 col = vec3(r * 0.55, t.a * 0.9, b) * uTint * 0.6 + base * mix(uTint, vec3(1.0), 0.6) * 0.6;
        col = col * scan * flick * shown * uGain;
        col += mix(uTint, vec3(1.0), 0.5) * lead * 1.2 * smoothstep(0.1, 0.5, vUv.y) * smoothstep(0.9, 0.5, vUv.y);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const height = (width * H) / W;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
  const set = (ls: TextLine[]) => { draw(ls); tex.needsUpdate = true; };
  return { mesh, mat, tex, height, set };
}

/* Hextech lightning: jagged fat lines that re-strike every few frames. */
const BOLT_SEG = 22;
export class Bolts {
  items: { core: Line2; glow: Line2; cm: LineMaterial; gm: LineMaterial; geo: LineGeometry; a: THREE.Vector3; b: THREE.Vector3; jag: number; from: number; until: number; next: number }[] = [];
  group = new THREE.Group();
  private color = CYAN.clone();
  constructor(n: number, tint = CYAN) {
    this.color.copy(tint);
    for (let i = 0; i < n; i++) {
      const geo = new LineGeometry();
      geo.setPositions(new Float32Array((BOLT_SEG + 1) * 3));
      const cm = new LineMaterial({ linewidth: 2, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
      const gm = new LineMaterial({ linewidth: 8, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
      const c = new Line2(geo, cm), g = new Line2(geo, gm);
      c.frustumCulled = g.frustumCulled = false;
      c.visible = g.visible = false;
      this.group.add(g, c);
      this.items.push({ core: c, glow: g, cm, gm, geo, a: new THREE.Vector3(), b: new THREE.Vector3(), jag: 1, from: 0, until: 0, next: 0 });
    }
    this.setTint(tint);
  }
  setTint(c: THREE.Color) {
    this.color.copy(c);
    this.items.forEach((i) => { i.cm.color.copy(c).lerp(new THREE.Color(1, 1, 1), 0.75).multiplyScalar(2); i.gm.color.copy(c).multiplyScalar(1.2); });
  }
  setResolution(w: number, h: number) { this.items.forEach((i) => { i.cm.resolution.set(w, h); i.gm.resolution.set(w, h); }); }
  strike(a: THREE.Vector3, b: THREE.Vector3, now: number, life = 0.15, jag = 1) {
    const it = this.items.find((x) => x.until <= now) ?? this.items[Math.floor(Math.random() * this.items.length)];
    it.a.copy(a); it.b.copy(b); it.jag = jag; it.from = now; it.until = now + Math.max(life, 0.3); it.next = 0;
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
      o1 += (Math.random() - 0.5) * len * 0.13 * it.jag;
      o2 += (Math.random() - 0.5) * len * 0.13 * it.jag;
      pts.push(it.a.clone().addScaledVector(dir, u).addScaledVector(p1, o1 * env).addScaledVector(p2, o2 * env));
    }
    for (let i = 0; i < BOLT_SEG; i++) out.set([pts[i].x, pts[i].y, pts[i].z, pts[i + 1].x, pts[i + 1].y, pts[i + 1].z], i * 6);
    arr.needsUpdate = true;
  }
  /** Bolts fade in and out smoothly and only re-shape a few times, so they glide instead of blinking. */
  update(now: number, fade: number) {
    for (const it of this.items) {
      const on = now < it.until && fade > 0;
      it.core.visible = it.glow.visible = on;
      if (!on) continue;
      if (now >= it.next) { this.shape(it); it.next = now + 0.16; }
      const u = (now - it.from) / (it.until - it.from);
      const a = Math.sin(Math.PI * Math.min(1, Math.max(0, u))) * fade;
      it.cm.opacity = a;
      it.gm.opacity = a * 0.35;
    }
  }
  dispose() { this.items.forEach((i) => { i.geo.dispose(); i.cm.dispose(); i.gm.dispose(); }); }
}

let glowTex: THREE.Texture | undefined;
export function glowSprite() {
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
export function orbs() {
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
export function shock(tint = CYAN) {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uP: { value: -1 }, uTint: { value: tint.clone() } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uP; uniform vec3 uTint; varying vec2 vUv;
      void main(){
        if (uP < 0.0 || uP > 1.0) discard;
        float r = length(vUv - 0.5) * 2.0;
        float ring = exp(-pow((r - 0.92) * 22.0, 2.0)) + exp(-pow((r - 0.8) * 60.0, 2.0)) * 0.5;
        float a = pow(1.0 - uP, 2.0);
        gl_FragColor = vec4(uTint * ring * a * 3.0, 1.0);
      }`,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.75;
  return { mesh: m, mat };
}

/** Holographic HUD behind the image: rotating rings, ticks and corner brackets. */
export function hud(w: number, h: number, tint = CYAN) {
  const size = Math.max(w, h) * 1.35;
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTint: { value: tint.clone() }, uTime: { value: 0 }, uOn: { value: 0 }, uHalf: { value: new THREE.Vector2(w / size + 0.02, h / size + 0.03) } },
    vertexShader: /* glsl */ `varying vec2 vP; void main(){ vP = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uOn; uniform vec2 uHalf; uniform vec3 uTint; varying vec2 vP;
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
        gl_FragColor = vec4(uTint * v * min(fade, 1.0) * uOn * 0.9, 1.0);
      }`,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
  return { mesh: m, mat };
}

export const GODRAYS = {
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
      gl_FragColor = vec4(base.rgb + acc * uStrength * 0.09 * exp(-length((vUv - uLight) * vec2(1.0, 0.8)) * 3.5), base.a);
    }`,
};

export const FINAL = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uCA: { value: 0 }, uFlash: { value: 0 }, uFlashColor: { value: new THREE.Color(0.55, 0.95, 1.0) }, uVignette: { value: 0.85 }, uRes: { value: new THREE.Vector2(1, 1) } },
  vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uTime, uCA, uFlash, uVignette; uniform vec3 uFlashColor; uniform vec2 uRes; varying vec2 vUv;
    ${HASH}
    void main(){
      vec2 d = vUv - 0.5;
      float r2 = dot(d, d);
      vec2 off = d * (0.0025 + uCA) * (0.4 + r2 * 3.0);
      vec3 c;
      c.r = texture2D(tDiffuse, vUv + off).r;
      c.g = texture2D(tDiffuse, vUv).g;
      c.b = texture2D(tDiffuse, vUv - off).b;
      c *= 1.0 - smoothstep(0.18, 0.75, r2 * 1.5) * uVignette;
      c += uFlashColor * uFlash;
      c += (hash(vUv * uRes + fract(uTime) * 100.0) - 0.5) * 0.015;
      gl_FragColor = vec4(c, 1.0);
    }`,
};

/* ------------------------------------------------------------------ */
/* Stage                                                                */
/* ------------------------------------------------------------------ */


/* ------------------------------------------------------------------ */
/* Helpers                                                              */
/* ------------------------------------------------------------------ */

export const FOV = 38;

export function loadImage(src: string) {
  return new Promise<HTMLImageElement | undefined>((res) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => res(img);
    img.onerror = () => res(undefined);
    img.src = src;
  });
}

export function loadFonts() {
  if (!document.fonts?.load) return Promise.resolve();
  return Promise.all([document.fonts.load("900 120px Orbitron"), document.fonts.load("700 80px 'Exo 2'"), document.fonts.load("500 80px 'Exo 2'")]).then(() => {}, () => {});
}

export const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Where holograms stand: their base sits this high above the floor. */
export const HOLO_Y = 1.8;

const RUNE_GLYPHS: number[][][] = [
  [[-0.3, 0.2, 0, -0.3, 0.3, 0.2]],
  [[-0.3, -0.2, 0.3, -0.2], [0, -0.2, 0, 0.3]],
  [[-0.25, 0.3, 0, -0.3, 0.25, 0.3], [-0.12, 0.05, 0.12, 0.05]],
  [[0, -0.3, 0.28, 0, 0, 0.3, -0.28, 0, 0, -0.3]],
  [[-0.3, 0, 0.3, 0], [0.1, -0.2, 0.3, 0, 0.1, 0.2]],
];
let runeTex: THREE.Texture[] | undefined;
function runeTextures() {
  if (runeTex) return runeTex;
  runeTex = RUNE_GLYPHS.map((g) => {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const x = c.getContext("2d")!;
    x.translate(64, 64);
    x.lineCap = x.lineJoin = "round";
    for (const [w, a] of [[10, 0.25], [5, 0.6], [2.4, 1]] as const) {
      x.strokeStyle = `rgba(255,255,255,${a})`;
      x.lineWidth = w;
      for (const line of g) {
        x.beginPath();
        for (let i = 0; i < line.length; i += 2) x.lineTo(line[i] * 150, line[i + 1] * 150);
        x.stroke();
      }
    }
    return new THREE.CanvasTexture(c);
  });
  return runeTex;
}

/** The app's hextech crystal, built for real: a glass icosahedron with gold edges,
 *  glowing runes on its faces, an energy core inside and two orbit rings. */
export function artifact(tint = CYAN) {
  const R = 0.42;
  const group = new THREE.Group();
  const spinner = new THREE.Group();
  group.add(spinner);

  const glass = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0.55, 0.85, 0.95), metalness: 0, roughness: 0.06, transmission: 1, thickness: 0.7, ior: 1.5,
    attenuationColor: tint.clone(), attenuationDistance: 0.9, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.6,
    specularIntensity: 1, flatShading: true,
  });
  const shellGeo = new THREE.IcosahedronGeometry(R, 0);
  spinner.add(new THREE.Mesh(shellGeo, glass));

  // Energy core
  const coreMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: tint.clone(), emissiveIntensity: 2.5, flatShading: true });
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(R * 0.36, 1), coreMat);
  spinner.add(core);
  const halo = new THREE.Sprite(glowSprite());
  halo.material.color.copy(tint);
  halo.scale.setScalar(R * 3.2);
  group.add(halo);

  // Gold edges and vertex caps
  const gold = new THREE.MeshStandardMaterial({ color: 0xd8ac5a, metalness: 1, roughness: 0.22 });
  const pos = shellGeo.getAttribute("position");
  const verts: THREE.Vector3[] = [];
  for (let i = 0; i < pos.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(pos, i);
    if (!verts.some((u) => u.distanceTo(v) < 1e-4)) verts.push(v);
  }
  const edgeLen = Math.min(...verts.slice(1).map((v) => v.distanceTo(verts[0])));
  const rod = new THREE.CylinderGeometry(0.011, 0.011, 1, 8, 1, true);
  const cap = new THREE.SphereGeometry(0.022, 12, 8);
  const up = new THREE.Vector3(0, 1, 0);
  verts.forEach((a, i) => {
    const c = new THREE.Mesh(cap, gold);
    c.position.copy(a);
    spinner.add(c);
    verts.forEach((b, j) => {
      if (j <= i || Math.abs(a.distanceTo(b) - edgeLen) > 1e-3) return;
      const m = new THREE.Mesh(rod, gold);
      m.position.copy(a).add(b).multiplyScalar(0.5);
      m.scale.y = edgeLen;
      m.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize());
      spinner.add(m);
    });
  });

  // Runes on every face
  const runeMats = runeTextures().map((map) => new THREE.MeshBasicMaterial({ map, color: tint.clone().multiplyScalar(2.2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  const runeGeo = new THREE.PlaneGeometry(R * 0.5, R * 0.5);
  for (let f = 0; f < pos.count / 3; f++) {
    const a = new THREE.Vector3().fromBufferAttribute(pos, f * 3), b = new THREE.Vector3().fromBufferAttribute(pos, f * 3 + 1), c = new THREE.Vector3().fromBufferAttribute(pos, f * 3 + 2);
    const ctr = a.add(b).add(c).divideScalar(3);
    const m = new THREE.Mesh(runeGeo, runeMats[f % runeMats.length]);
    m.position.copy(ctr).multiplyScalar(1.004);
    m.lookAt(ctr.clone().multiplyScalar(2));
    spinner.add(m);
  }

  // Orbit rings: one brass, one of light
  const ringGold = new THREE.Mesh(new THREE.TorusGeometry(R * 1.7, 0.012, 10, 160), gold);
  ringGold.rotation.x = Math.PI / 2 - 0.32;
  const ringLightMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTint: { value: tint.clone() }, uTime: { value: 0 }, uPower: { value: 1 } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uTint; uniform float uTime, uPower; varying vec2 vUv;
      void main(){
        float dash = smoothstep(0.0, 0.06, fract(vUv.x * 36.0 - uTime * 0.25)) * smoothstep(0.7, 0.62, fract(vUv.x * 36.0 - uTime * 0.25));
        gl_FragColor = vec4(uTint * dash * 1.6 * uPower, 1.0);
      }`,
  });
  const ringLight = new THREE.Mesh(new THREE.TorusGeometry(R * 1.95, 0.006, 6, 200), ringLightMat);
  ringLight.rotation.set(Math.PI / 2 + 0.28, 0.25, 0);
  group.add(ringGold, ringLight);

  const light = new THREE.PointLight(tint.clone(), 0, 6, 1.6);
  group.add(light);

  return {
    group, spinner, R, glass, light,
    setTint(c: THREE.Color) {
      glass.attenuationColor.copy(c);
      coreMat.emissive.copy(c);
      halo.material.color.copy(c);
      runeMats.forEach((m) => m.color.copy(c).multiplyScalar(2.2));
      (ringLightMat.uniforms.uTint.value as THREE.Color).copy(c);
      light.color.copy(c);
    },
    update(time: number, power: number, flash: number, spin = 1) {
      spinner.rotation.y = time * 0.35 * spin;
      spinner.rotation.x = 0.35 + Math.sin(time * 0.3) * 0.12;
      core.rotation.set(-time * 0.5, time * 0.8, 0);
      coreMat.emissiveIntensity = 1.6 + power * 2.2 + flash * 8;
      runeMats.forEach((m) => (m.opacity = 0.5 + power * 0.5));
      halo.material.opacity = 0.35 + power * 0.45 + flash;
      halo.scale.setScalar(R * (3 + power * 0.8 + flash * 3));
      ringGold.rotation.z = time * 0.25 * spin;
      ringLight.rotation.z = -time * 0.18 * spin;
      ringLightMat.uniforms.uTime.value = time * spin;
      ringLightMat.uniforms.uPower.value = 0.4 + power * 0.8;
      light.intensity = 2 + power * 5 + flash * 30;
      group.position.y = 0.95 + Math.sin(time * 0.9) * 0.03;
      group.scale.setScalar(1.2);
    },
  };
}

/** The projector: reflective floor, rune rings, plinth, the crystal artifact, its light fan and dust. */
export function rig(tint = CYAN, _deep?: THREE.Color) {
  void _deep;
  const art = artifact(tint);
  const fan = beam(tint, 2.7, 1.5, 0.16);
  fan.mesh.position.y = 1.2 + 1.5 / 2;
  const p = { floor: floor(tint), rings: rings(tint), ped: pedestal(tint), crystal: { group: art.group }, beam: fan, dust: dust(tint) };
  const mirror = new THREE.Mesh(new THREE.CircleGeometry(60, 96), new THREE.MeshStandardMaterial({ color: 0x03080d, metalness: 0.9, roughness: 0.28, envMapIntensity: 0.5 }));
  mirror.rotation.x = -Math.PI / 2;
  mirror.position.y = -0.002;
  const light = art.light;
  const group = new THREE.Group();
  group.add(mirror, p.floor.mesh, p.ped.group, p.rings.mesh, art.group, p.beam.mesh, p.dust.points);
  const tinted = [p.floor.mat, p.rings.mat, p.beam.mat, p.dust.mat];
  return {
    ...p,
    art,
    light,
    group,
    crystalPos: V(0, 0.95, 0),
    setTint(c: THREE.Color, _d?: THREE.Color) {
      void _d;
      tinted.forEach((m) => (m.uniforms.uTint.value as THREE.Color).copy(c));
      art.setTint(c);
      p.ped.lens.emissive.copy(c).multiplyScalar(0.85);
    },
    /** power 0..1 idle energy, flash 0..1 impact, beam 0..1 projection on. */
    update(time: number, power: number, flash: number, beamOn: number, spin = 1) {
      p.floor.mat.uniforms.uTime.value = time;
      p.floor.mat.uniforms.uPower.value = power * 0.6;
      const r = p.rings.mat.uniforms;
      r.uTime.value = time * spin * 0.5;
      r.uPower.value = power * 0.7 * (1 + flash);
      r.uFlash.value = flash * 0.5;
      art.update(time, power, flash, spin);
      p.ped.lens.emissiveIntensity = 0.3 + power * 0.8 + flash * 3;
      p.beam.mat.uniforms.uTime.value = time;
      p.beam.mat.uniforms.uPower.value = beamOn * 1.6;
      p.beam.mat.uniforms.uFlash.value = flash * 0.5;
      p.dust.mat.uniforms.uTime.value = time;
      p.dust.mat.uniforms.uPower.value = Math.max(0.3, beamOn) * power * 0.7;
    },
  };
}
export type Rig = ReturnType<typeof rig>;

/** A real gold crown with hextech gems. */
export function crown() {
  const g = new THREE.Group();
  const gold = new THREE.MeshStandardMaterial({ color: 0xffc865, metalness: 1, roughness: 0.2, emissive: 0x3a2200, emissiveIntensity: 0.12, side: THREE.DoubleSide });
  const gem = new THREE.MeshStandardMaterial({ color: 0x0a3040, emissive: 0x37e0ff, emissiveIntensity: 2.2, metalness: 0.3, roughness: 0.1 });
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.56, 0.26, 64, 1, true), gold);
  const top = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.035, 12, 64), gold);
  top.rotation.x = Math.PI / 2;
  top.position.y = 0.13;
  const bot = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.045, 12, 64), gold);
  bot.rotation.x = Math.PI / 2;
  bot.position.y = -0.13;
  g.add(band, top, bot);
  const spike = new THREE.ConeGeometry(0.1, 0.42, 4);
  const ball = new THREE.SphereGeometry(0.045, 16, 12);
  const stone = new THREE.OctahedronGeometry(0.065, 0);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const s = new THREE.Mesh(spike, gold);
    s.position.set(Math.cos(a) * 0.6, 0.34, Math.sin(a) * 0.6);
    s.rotation.y = -a;
    const b = new THREE.Mesh(ball, i % 2 ? gold : gem);
    b.position.set(Math.cos(a) * 0.6, 0.57, Math.sin(a) * 0.6);
    const st = new THREE.Mesh(stone, gem);
    const a2 = a + Math.PI / 8;
    st.position.set(Math.cos(a2) * 0.6, 0, Math.sin(a2) * 0.6);
    st.scale.set(1, 1.3, 0.5);
    st.lookAt(0, 0, 0);
    g.add(s, b, st);
  }
  return { group: g, gem };
}

/** Falling gold hex shards (instanced, metallic). */
export function confetti(n = 180, color = 0xffc865) {
  const geo = new THREE.TetrahedronGeometry(0.06, 0);
  const mat = new THREE.MeshStandardMaterial({ color, metalness: 1, roughness: 0.25, emissive: color, emissiveIntensity: 0.25 });
  const mesh = new THREE.InstancedMesh(geo, mat, n);
  mesh.frustumCulled = false;
  const parts = Array.from({ length: n }, () => ({
    p: V(0, 0, 0), v: V(0, 0, 0), r: V(Math.random() * 6, Math.random() * 6, Math.random() * 6), w: V((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12), s: 0.6 + Math.random() * 1.2,
  }));
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3();
  let t0 = -1;
  let origin = V(0, 2.5, 0);
  mesh.visible = false;
  return {
    mesh,
    burst(t: number, at = V(0, 2.5, 0)) {
      t0 = t;
      origin = at;
      parts.forEach((x) => {
        const a = Math.random() * Math.PI * 2, up = 2 + Math.random() * 5, out = 1 + Math.random() * 3.5;
        x.v.set(Math.cos(a) * out, up, Math.sin(a) * out * 0.6 + 0.8);
      });
      mesh.visible = true;
    },
    update(t: number) {
      if (t0 < 0) return;
      const dt = t - t0;
      if (dt > 4.5) { mesh.visible = false; return; }
      parts.forEach((x, i) => {
        const drag = Math.exp(-dt * 0.6);
        x.p.set(origin.x + x.v.x * (1 - drag) / 0.6, origin.y + x.v.y * (1 - drag) / 0.6 - 2.4 * dt * dt, origin.z + x.v.z * (1 - drag) / 0.6);
        if (x.p.y < 0.03) x.p.y = 0.03;
        e.set(x.r.x + x.w.x * dt, x.r.y + x.w.y * dt, x.r.z + x.w.z * dt);
        q.setFromEuler(e);
        sc.setScalar(x.s * (dt > 3.5 ? 1 - (dt - 3.5) : 1));
        m4.compose(x.p, q, sc);
        mesh.setMatrixAt(i, m4);
      });
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

/* ------------------------------------------------------------------ */
/* Stage: renderer, post-processing, loop, resize, exit                 */
/* ------------------------------------------------------------------ */

export type StageOpts = { onDone?: () => void; autoExit?: number; outro?: number };

export abstract class Stage {
  protected renderer: THREE.WebGLRenderer;
  protected composer: EffectComposer;
  protected bloom: UnrealBloomPass;
  protected rays: ShaderPass;
  protected final: ShaderPass;
  protected scene = new THREE.Scene();
  protected camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);
  protected env: THREE.Texture;
  protected disposed = false;
  protected w = 1;
  protected h = 1;
  protected halfV = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
  protected pointScale = 1;
  protected offset = 0;
  protected exitAt = Infinity;
  protected glitchUntil = 0;
  protected nextGlitch = Infinity;
  protected tmp = new THREE.Vector3();
  private fxaa: FXAAPass;
  private raf = 0;
  private t0 = 0;
  private ro?: ResizeObserver;
  private fired = new Set<string>();
  private extra: { dispose(): void }[] = [];

  constructor(protected canvas: HTMLCanvasElement, protected opts: StageOpts = {}) {
    const r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
    r.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    r.toneMapping = THREE.NeutralToneMapping;
    r.toneMappingExposure = 1.0;
    r.setClearColor(new THREE.Color(0x02070c).convertSRGBToLinear(), 1);
    this.renderer = r;
    const pm = new THREE.PMREMGenerator(r);
    this.env = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
    this.scene.environment = this.env;
    this.scene.fog = new THREE.FogExp2(0x02070c, 0.06);
    const rim = new THREE.DirectionalLight(0xffd08a, 0.6);
    rim.position.set(-3, 4, -2);
    this.scene.add(rim, new THREE.HemisphereLight(0x3a6a88, 0x020408, 0.25));

    this.composer = new EffectComposer(r);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.rays = new ShaderPass(GODRAYS);
    this.composer.addPass(this.rays);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.6, 0.45, 0.72);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.fxaa = new FXAAPass();
    this.composer.addPass(this.fxaa);
    this.final = new ShaderPass(FINAL);
    this.composer.addPass(this.final);
  }

  /** Subclasses call this at the end of their constructor. */
  protected start() {
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.canvas);
    this.resize();
    this.t0 = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  protected abstract update(t: number, out: number, fade: number): void;
  protected layout() {}
  protected track<T extends { dispose(): void }>(x: T) { this.extra.push(x); return x; }

  protected resize() {
    const w = this.canvas.clientWidth || window.innerWidth, h = this.canvas.clientHeight || window.innerHeight;
    this.w = w;
    this.h = h;
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.bloom.resolution.set(w / 2, h / 2);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const pr = this.renderer.getPixelRatio();
    this.pointScale = (h * pr) / (2 * this.halfV);
    (this.final.uniforms.uRes.value as THREE.Vector2).set(w * pr, h * pr);
    this.layout();
  }

  protected now() {
    const w = window as unknown as { __holoT?: number; __holoStage?: unknown };
    const ov = w.__holoT;
    if (typeof ov === "number") w.__holoStage = this;
    return (typeof ov === "number" ? ov : Math.max(0, (performance.now() - this.t0) / 1000)) + this.offset;
  }

  protected once(k: string, f: () => void) {
    if (!this.fired.has(k)) { this.fired.add(k); f(); }
  }

  /** Random short glitches once `from` is reached. Returns 0..1. */
  protected glitch(t: number, from: number) {
    void t;
    void from;
    return 0;
  }

  /** God rays from a world point. */
  protected raysFrom(p: THREE.Vector3, strength: number) {
    this.tmp.copy(p).project(this.camera);
    (this.rays.uniforms.uLight.value as THREE.Vector2).set(this.tmp.x * 0.5 + 0.5, this.tmp.y * 0.5 + 0.5);
    this.rays.uniforms.uStrength.value = strength;
  }

  /** Fit a vertical span [y0, y1] and a half width in view; returns the camera distance. */
  protected fit(y0: number, y1: number, halfW: number, margin = 1.08) {
    const needH = ((y1 - y0) / 2) * margin / this.halfV;
    const needW = (halfW * margin) / (this.halfV * this.camera.aspect);
    return Math.max(needH, needW);
  }

  /** Start the outro now (tap). */
  exit() {
    if (!this.opts.onDone) return;
    this.exitAt = Math.min(this.exitAt, this.now());
  }

  private frame = () => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.frame);
    const t = this.now();
    const auto = this.opts.autoExit ?? Infinity, outro = this.opts.outro ?? 1.3;
    if (t > auto) this.exitAt = Math.min(this.exitAt, auto);
    const out = Math.max(0, t - this.exitAt);
    if (out > outro && this.opts.onDone) { this.disposed = true; this.opts.onDone(); return; }
    const fade = 1 - smooth(outro * 0.3, outro, out);
    this.update(t, out, fade);
    this.final.uniforms.uTime.value = t;
    this.renderer.domElement.style.opacity = fade < 1 ? String(smooth(0, 1, fade * 1.3)) : "1";
    this.composer.render();
  };

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.ro?.disconnect();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
      mats.forEach((x) => {
        Object.values((x as THREE.ShaderMaterial).uniforms ?? {}).forEach((u) => (u.value as THREE.Texture)?.isTexture && u.value !== glowTex && (u.value as THREE.Texture).dispose());
        x.dispose();
      });
    });
    this.extra.forEach((x) => x.dispose());
    this.env.dispose();
    this.composer.dispose();
    this.renderer.dispose();
  }
}
