/**
 * Paints the villa map once with WebGL2 (relief shading, cast shadows, water, forests,
 * fields, road), then hands back a plain 2D canvas and frees the GPU context.
 * Nothing animates here: the picture is static, so there is no flicker and no cost after load.
 */
import { buildTerrain, CELL, GRID, REGIONS, RELIEF, WORLD } from "./terrain";

const VS = `#version 300 es
in vec2 aPos; out vec2 vUv;
void main(){ vUv = aPos * 0.5 + 0.5; vUv.y = 1.0 - vUv.y; gl_Position = vec4(aPos, 0.0, 1.0); }`;

const FS = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D uH;   // R32F heights
uniform sampler2D uM;   // masks
uniform vec2 uGrid;
uniform vec2 uWorld;
uniform float uCell;
uniform float uRelief;
uniform float uNight;
uniform float uPx;      // world px per screen px
in vec2 vUv;
out vec4 o;

float H0(ivec2 p){ p = clamp(p, ivec2(0), ivec2(uGrid) - 1); return texelFetch(uH, p, 0).r; }
vec4 cr(float t){ float t2=t*t, t3=t2*t; return vec4(-0.5*t3+t2-0.5*t, 1.5*t3-2.5*t2+1.0, -1.5*t3+2.0*t2+0.5*t, 0.5*t3-0.5*t2); }
float hBic(vec2 p){
  vec2 g = p / uCell - 0.5; vec2 i = floor(g); vec2 f = g - i;
  vec4 wx = cr(f.x), wy = cr(f.y); ivec2 b = ivec2(i) - 1; float s = 0.0;
  for (int y = 0; y < 4; y++) {
    float r = H0(b+ivec2(0,y))*wx.x + H0(b+ivec2(1,y))*wx.y + H0(b+ivec2(2,y))*wx.z + H0(b+ivec2(3,y))*wx.w;
    s += r * wy[y];
  }
  return s;
}
float hLin(vec2 p){
  vec2 g = p / uCell - 0.5; vec2 i = floor(g); vec2 f = g - i; ivec2 b = ivec2(i);
  return mix(mix(H0(b), H0(b+ivec2(1,0)), f.x), mix(H0(b+ivec2(0,1)), H0(b+ivec2(1,1)), f.x), f.y);
}
vec4 M(vec2 p){ return texture(uM, p / uWorld); }

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec2 hash2(vec2 p){ return vec2(hash(p), hash(p + 19.19)); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0-2.0*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), u.x), mix(hash(i+vec2(0,1)), hash(i+1.0), u.x), u.y); }
float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ s += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }

// Tree canopies: jittered cells, returns (offset to the tree centre / radius, presence)
float treeId;
vec3 tree(vec2 p, float size){
  vec2 g = p / size; vec2 i = floor(g); vec2 f = fract(g);
  vec3 best = vec3(0.0, 0.0, 9.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 c = vec2(x, y); vec2 h = hash2(i + c);
    vec2 d = c + 0.15 + 0.7 * h - f;
    float r = 0.52 + 0.28 * hash(i + c + 3.7);
    float q = length(d) / r;
    if (q < best.z) { best = vec3(-d / r, q); treeId = hash(i + c + 11.3); }
  }
  return best;
}


// ---------------- Biomes (one per region of Runeterra) ----------------
uniform vec3 uReg[11];   // x, y, biome
struct B { vec3 grass; vec3 dry; vec3 leafA; vec3 leafB; float forest; float snow; float sand; float bloom; float dead; float voidv; };
B biome(int i){
  B b = B(vec3(0.47,0.57,0.31), vec3(0.63,0.61,0.42), vec3(0.17,0.27,0.15), vec3(0.24,0.33,0.17), 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
  if (i == 0) { b.grass = vec3(0.50,0.57,0.33); b.dry = vec3(0.70,0.62,0.42); b.forest = -0.06; }                       // Bilgewater
  else if (i == 1) { b.grass = vec3(0.44,0.63,0.33); b.dry = vec3(0.58,0.66,0.38); b.leafA = vec3(0.90,0.58,0.70); b.leafB = vec3(0.97,0.80,0.86); b.bloom = 0.6; b.forest = 0.02; } // Ionia
  else if (i == 2) { b.grass = vec3(0.52,0.66,0.33); b.dry = vec3(0.80,0.70,0.40); b.forest = -0.08; }                    // Demacia
  else if (i == 3) { b.grass = vec3(0.56,0.44,0.31); b.dry = vec3(0.62,0.34,0.24); b.leafA = vec3(0.22,0.18,0.14); b.leafB = vec3(0.30,0.22,0.16); b.forest = -0.12; } // Noxus
  else if (i == 4) { b.grass = vec3(0.50,0.56,0.36); b.dry = vec3(0.66,0.60,0.44); }                                     // Piltover
  else if (i == 5) { b.grass = vec3(0.47,0.47,0.40); b.dry = vec3(0.60,0.56,0.48); b.forest = -0.1; b.snow = 0.35; }      // Targon
  else if (i == 6) { b.grass = vec3(0.62,0.68,0.70); b.dry = vec3(0.80,0.84,0.88); b.leafA = vec3(0.14,0.22,0.20); b.leafB = vec3(0.18,0.27,0.24); b.snow = 1.0; } // Freljord
  else if (i == 7) { b.grass = vec3(0.80,0.70,0.53); b.dry = vec3(0.86,0.77,0.60); b.sand = 1.0; b.forest = -1.0; }        // Shurima
  else if (i == 8) { b.grass = vec3(0.32,0.47,0.25); b.dry = vec3(0.40,0.52,0.28); b.leafA = vec3(0.11,0.24,0.12); b.leafB = vec3(0.19,0.33,0.15); b.forest = 0.14; } // Ixtal
  else if (i == 9) { b.grass = vec3(0.30,0.34,0.31); b.dry = vec3(0.38,0.40,0.36); b.leafA = vec3(0.26,0.27,0.25); b.leafB = vec3(0.33,0.33,0.30); b.forest = 0.12; b.dead = 1.0; } // Shadow Isles
  else if (i == 10) { b.grass = vec3(0.34,0.30,0.37); b.dry = vec3(0.42,0.37,0.45); b.leafA = vec3(0.30,0.20,0.36); b.leafB = vec3(0.38,0.26,0.42); b.forest = -0.2; b.voidv = 1.0; } // Void
  return b;
}
B mixB(B a, B b, float t){
  return B(mix(a.grass,b.grass,t), mix(a.dry,b.dry,t), mix(a.leafA,b.leafA,t), mix(a.leafB,b.leafB,t), mix(a.forest,b.forest,t),
           mix(a.snow,b.snow,t), mix(a.sand,b.sand,t), mix(a.bloom,b.bloom,t), mix(a.dead,b.dead,t), mix(a.voidv,b.voidv,t));
}

void main(){
  vec2 p = vUv * uWorld;

  // which region: nearest two centres, with organic, noisy borders
  vec2 wp = p + (vec2(fbm(p / 160.0), fbm(p / 160.0 + 7.0)) - 0.5) * 150.0;
  float d1 = 1e9, d2 = 1e9; int r1 = 0, r2 = 0;
  for (int i = 0; i < 11; i++) {
    float d = length(wp - uReg[i].xy);
    if (d < d1) { d2 = d1; r2 = r1; d1 = d; r1 = int(uReg[i].z); }
    else if (d < d2) { d2 = d; r2 = int(uReg[i].z); }
  }
  B bio = mixB(biome(r2), biome(r1), smoothstep(0.0, 150.0, d2 - d1) * 0.5 + 0.5);

  float e = 1.0;
  float h = hBic(p);
  float hx = hBic(p + vec2(e, 0.0)) - hBic(p - vec2(e, 0.0));
  float hy = hBic(p + vec2(0.0, e)) - hBic(p - vec2(0.0, e));
  float detx = (fbm((p + vec2(1.0, 0.0)) / 9.0) - fbm((p - vec2(1.0, 0.0)) / 9.0)) * 0.0028;
  float dety = (fbm((p + vec2(0.0, 1.0)) / 9.0) - fbm((p - vec2(0.0, 1.0)) / 9.0)) * 0.0028;
  float land = smoothstep(-0.002, 0.006, h);
  hx += detx * land * 1.5; hy += dety * land * 1.5;
  // dune ripples in the desert
  if (bio.sand > 0.01) {
    vec2 dd = normalize(vec2(0.8, 0.6));
    float ph = dot(p, dd) / 7.0 + fbm(p / 50.0) * 9.0;
    float g = cos(ph) * 0.0016 * bio.sand * land;
    hx += g * dd.x; hy += g * dd.y;
  }
  float k = uRelief / (2.0 * e);
  vec3 n = normalize(vec3(-hx * k, -hy * k, 1.0));
  float slope = 1.0 - n.z;

  vec4 m = M(p);
  float roadD = m.r * 32.0;
  float rivD = m.g * 32.0 - 8.0;
  float fields = m.b;
  float clearing = m.a;

  // Golden hour sun from the west by day; a cold moon by night.
  vec3 L = normalize(mix(vec3(-0.78, -0.38, 0.46), vec3(0.55, -0.62, 0.56), uNight));
  vec2 Ld = normalize(L.xy);
  float rise = L.z / length(L.xy) / uRelief;
  float sh = 1.0; float s = 2.0;
  for (int i = 0; i < 30; i++) {
    vec2 q = p + Ld * s;
    float hr = h + s * rise;
    float hs = hLin(q);
    sh = min(sh, clamp(1.0 - (hs - hr) * uRelief / (0.06 * s + 1.0), 0.0, 1.0));
    s *= 1.16; s += 1.0;
  }
  float ao = 0.0;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.785398;
    vec2 d = vec2(cos(a), sin(a));
    ao += hLin(p + d * 16.0) + hLin(p + d * 44.0) * 0.6;
  }
  ao = ao / (8.0 * 1.6) - h;
  float occl = clamp(1.0 - ao * 7.0, 0.55, 1.08);

  // ---------- Land ----------
  float nz = fbm(p / 70.0);
  float nz2 = fbm(p / 18.0 + 4.0);
  vec3 sand = vec3(0.86, 0.79, 0.62);
  vec3 rock = mix(vec3(0.52, 0.48, 0.43), vec3(0.45, 0.33, 0.30), bio.voidv * 0.6 + (bio.dead) * 0.1);
  vec3 rockDark = vec3(0.34, 0.32, 0.31);
  vec3 snow = vec3(0.95, 0.96, 0.99);

  vec3 col = mix(bio.grass, bio.dry, smoothstep(0.45, 0.75, nz) * 0.6 + smoothstep(0.55, 0.8, nz2) * 0.3);
  col *= 0.94 + 0.12 * fbm(p / 6.0);
  col = mix(col, col * vec3(0.92, 0.95, 0.9), smoothstep(0.25, 0.5, h));
  col = mix(col, sand, (1.0 - smoothstep(0.004, 0.016 + nz * 0.01, h)) * (1.0 - bio.snow));
  float rocky = clamp(smoothstep(0.42, 0.7, h + nz * 0.08) + smoothstep(0.3, 0.55, slope) * 0.9, 0.0, 1.0) * (1.0 - bio.sand * 0.8);
  vec3 rockC = mix(rockDark, rock, smoothstep(0.3, 0.7, nz2));
  rockC *= 0.9 + 0.2 * fbm(p / 4.0);
  col = mix(col, rockC, rocky);
  float snowLine = mix(0.7, 0.03, bio.snow);
  float snowy = smoothstep(snowLine - 0.04, snowLine + 0.06, h + (nz2 - 0.5) * 0.12) * (1.0 - smoothstep(0.35, 0.6, slope - bio.snow * 0.15));
  col = mix(col, snow * (0.94 + 0.06 * nz2), snowy * land);
  // Void: glowing violet veins (matte)
  if (bio.voidv > 0.01) {
    float vein = 1.0 - abs(fbm(p / 30.0) * 2.0 - 1.0);
    vein = smoothstep(0.92, 0.985, vein) * bio.voidv * land;
    col = mix(col, vec3(0.62, 0.36, 0.78), vein * 0.5);
  }

  // Fields
  float fieldOn = smoothstep(0.45, 0.6, fields) * (1.0 - smoothstep(0.12, 0.22, slope)) * land * (1.0 - bio.sand) * (1.0 - bio.snow);
  if (fieldOn > 0.0) {
    float an = 0.35 + 0.4 * vnoise(floor(p / 160.0));
    mat2 R = mat2(cos(an), -sin(an), sin(an), cos(an));
    vec2 fp = R * p;
    vec2 cell = vec2(46.0, 26.0);
    vec2 fi = floor(fp / cell); vec2 ff = fract(fp / cell);
    float id = hash(fi);
    vec3 crop = id < 0.25 ? vec3(0.84, 0.72, 0.40) : id < 0.5 ? vec3(0.56, 0.66, 0.32) : id < 0.75 ? vec3(0.70, 0.56, 0.36) : vec3(0.76, 0.72, 0.44);
    crop = mix(crop, vec3(0.42, 0.62, 0.42), bio.bloom * 0.5 * step(0.5, id)); // Ionian rice paddies
    float rows = 0.94 + 0.06 * sin((fp.x + fp.y * 0.2) * 1.4 + id * 20.0);
    crop *= rows * (0.92 + 0.1 * fbm(fp / 6.0));
    float edge = min(min(ff.x, 1.0 - ff.x) * cell.x, min(ff.y, 1.0 - ff.y) * cell.y);
    float hedge = 1.0 - smoothstep(0.3, 1.1, edge);
    crop = mix(crop, vec3(0.27, 0.36, 0.2), hedge * 0.7);
    col = mix(col, crop, fieldOn);
  }

  // Forests
  float fN = fbm(p / 150.0 + 30.0) + 0.35 * fbm(p / 38.0) + bio.forest;
  float forest = smoothstep(0.62, 0.7, fN) * smoothstep(0.006, 0.03, h) * (1.0 - smoothstep(0.45 + bio.snow * 0.1, 0.6, h))
               * (1.0 - smoothstep(0.35, 0.5, slope)) * smoothstep(10.0, 18.0, roadD) * smoothstep(4.0, 10.0, rivD)
               * (1.0 - fieldOn) * (1.0 - clearing);
  vec3 tr = tree(p, mix(6.5, 8.5, step(7.5, float(r1)) * step(float(r1), 8.5)));
  float lone = step(0.93, treeId) * smoothstep(0.01, 0.03, h) * (1.0 - smoothstep(0.4, 0.55, h))
             * smoothstep(8.0, 12.0, roadD) * smoothstep(3.0, 6.0, rivD) * (1.0 - smoothstep(0.3, 0.45, slope)) * (1.0 - clearing * 0.7)
             * (1.0 - bio.sand);
  // ragged crowns, dark gaps under the canopy
  float rag = fbm(p / 1.6 + treeId * 13.0) * 0.45;
  float canopy = 1.0 - smoothstep(0.62, 0.95, tr.z + rag - 0.18);
  col = mix(col, col * 0.45, forest * (1.0 - canopy) * 0.8);
  float trees = max(forest * mix(0.55, 1.0, canopy), lone * canopy * 0.95);
  vec3 treeN = vec3(0.0);
  if (trees > 0.0) {
    float q = clamp(tr.z, 0.0, 1.0);
    treeN = normalize(vec3(tr.xy * 0.8 + (vec2(fbm(p / 1.3), fbm(p / 1.3 + 5.0)) - 0.5) * 1.1, sqrt(max(0.0, 1.0 - q * q)) + 0.45));
    vec3 leaf = mix(bio.leafA, bio.leafB, treeId);
    // blossom: a mix of pink canopies and green ones
    vec3 green = mix(vec3(0.17, 0.30, 0.15), vec3(0.24, 0.36, 0.17), treeId);
    leaf = mix(leaf, green, bio.bloom * step(0.55, fract(treeId * 7.3)));
    leaf = mix(leaf, vec3(0.19, 0.25, 0.20), smoothstep(0.3, 0.5, h) * (1.0 - bio.dead));
    // snow on conifers
    leaf = mix(leaf, vec3(0.85, 0.88, 0.92), bio.snow * smoothstep(0.4, 0.9, tr.y * 0.5 + 0.5) * 0.7);
    leaf *= 0.82 + 0.32 * fbm(p / 1.1 + 3.0);
    col = mix(col, leaf, trees * (1.0 - bio.dead * 0.25 * canopy));
  }
  vec3 nn = normalize(mix(n, treeN, trees * canopy * 0.6));

  float road = 1.0 - smoothstep(3.0, 4.2, roadD);
  float verge = (1.0 - smoothstep(4.2, 6.5, roadD)) * (1.0 - road);
  vec3 dirt = mix(vec3(0.74, 0.65, 0.49), vec3(0.80, 0.78, 0.74), bio.snow * 0.6) * (0.9 + 0.12 * fbm(p / 3.0));
  // paved in Demacia and Piltover
  float pave = max(float(r1 == 2), float(r1 == 4)) ;
  dirt = mix(dirt, vec3(0.78, 0.76, 0.72) * (0.92 + 0.08 * step(0.5, fract(p.x / 3.0 + floor(p.y / 3.0) * 0.5))), pave * 0.7);
  col = mix(col, col * 0.78, verge * 0.6);

  // ---------- Lighting ----------
  float diff = max(dot(nn, L), 0.0);
  float shade = mix(0.32, 1.0, sh);
  vec3 sun = mix(vec3(1.14, 0.98, 0.80), vec3(0.62, 0.72, 0.95), uNight);
  vec3 sky = mix(vec3(0.44, 0.50, 0.64), vec3(0.16, 0.21, 0.32), uNight);
  vec3 lit = col * (sun * diff * shade * 1.15 + sky * 0.55 * occl);
  lit = mix(lit, col * (sun * 0.75 + sky * 0.25), 0.16);
  vec3 roadLit = dirt * (sun * max(dot(n, L), 0.0) * mix(0.45, 1.0, sh) + sky * 0.6);
  lit = mix(lit, roadLit, road);

  // ---------- Water ----------
  float sea = 1.0 - smoothstep(-0.0015, 0.0005, h);
  float riv = (1.0 - smoothstep(-0.6, 0.6, rivD)) * (1.0 - road);
  float water = max(sea, riv);
  if (water > 0.0) {
    float depth = max(-h, 0.0) + riv * 0.03;
    vec3 shallow = mix(vec3(0.26, 0.60, 0.62), vec3(0.22, 0.36, 0.32), bio.dead);
    vec3 deep = mix(vec3(0.07, 0.21, 0.34), vec3(0.05, 0.13, 0.12), bio.dead);
    shallow = mix(shallow, vec3(0.72, 0.84, 0.88), bio.snow * 0.5);
    vec3 wc = mix(shallow, deep, smoothstep(0.0, 0.09, depth));
    wc = mix(wc, lit * vec3(0.8, 0.95, 1.0), (1.0 - smoothstep(0.0, 0.018, depth)) * 0.45 * sea);
    vec2 wq = p / vec2(7.0, 4.0);
    float wv = fbm(wq + vec2(fbm(p / 60.0) * 4.0)) - 0.5;
    vec3 wn = normalize(vec3(wv * 0.5, (fbm(wq + 9.0) - 0.5) * 0.5, 1.0));
    float spec = pow(max(dot(reflect(-L, wn), vec3(0.0, 0.0, 1.0)), 0.0), 60.0);
    float fres = 0.12 + 0.1 * wv;
    vec3 wl = wc * (sun * 0.7 + sky * 0.5) + sky * fres + sun * spec * mix(0.4, 0.2, uNight);
    float shore = (1.0 - smoothstep(0.0, 0.004, depth)) * sea;
    float foam = shore * smoothstep(0.55, 0.7, fbm(p / 5.0 + vec2(0.0, h * 900.0)));
    wl = mix(wl, vec3(0.92, 0.95, 0.95) * (sun * 0.8 + sky * 0.3), foam * 0.5);
    wl = mix(wl, wl * vec3(0.78, 0.86, 0.82), riv);
    wl *= mix(1.0, 0.8, riv * smoothstep(-2.0, 0.0, rivD));
    lit = mix(lit, wl, water);
  }

  // Shadow Isles: a low black-green mist
  float mist = bio.dead * (0.25 + 0.35 * fbm(p / 40.0));
  lit = mix(lit, vec3(0.16, 0.26, 0.22) * mix(1.0, 0.6, uNight), mist);

  vec3 nightC = lit * vec3(0.6, 0.68, 0.84) * 0.9;
  lit = mix(lit, nightC, uNight);
  float haze = smoothstep(0.4, 1.0, h) * 0.08;
  lit = mix(lit, sky * 1.2, haze);
  // warm heroic grade by day
  lit = mix(lit, lit * vec3(1.05, 1.0, 0.92), 1.0 - uNight);
  lit = pow(max(lit, 0.0), vec3(0.95));
  o = vec4(lit, 1.0);
}`;

function compile(gl: WebGL2RenderingContext, type: number, src: string) {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || "shader");
  return s;
}

/** Paints the terrain at `width` px (height follows the world ratio). Returns undefined without WebGL2. */
const painted = new Map<string, HTMLCanvasElement>();

/** Paints once per size and light, then reuses the picture (switching tabs costs nothing). */
export function paintTerrain(width: number, night: boolean): HTMLCanvasElement | undefined {
  const key = `${Math.round(width)}:${night ? 1 : 0}`;
  const hit = painted.get(key);
  if (hit) return hit;
  const out = paintOnce(width, night);
  if (out) painted.set(key, out);
  return out;
}

function paintOnce(width: number, night: boolean): HTMLCanvasElement | undefined {
  const t = buildTerrain();
  const w = Math.round(width);
  const h = Math.round((width * WORLD.h) / WORLD.w);
  const glc = document.createElement("canvas");
  glc.width = w;
  glc.height = h;
  const gl = glc.getContext("webgl2", { antialias: false, preserveDrawingBuffer: true });
  if (!gl) return undefined;
  try {
    const prog = gl.createProgram()!;
    gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) || "link");
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "aPos");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const th = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, th);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, GRID.w, GRID.h, 0, gl.RED, gl.FLOAT, t.height);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);

    const tm = gl.createTexture();
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, tm);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, GRID.w, GRID.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, t.masks);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    const u = (n: string) => gl.getUniformLocation(prog, n);
    gl.uniform1i(u("uH"), 0);
    gl.uniform1i(u("uM"), 1);
    gl.uniform2f(u("uGrid"), GRID.w, GRID.h);
    gl.uniform2f(u("uWorld"), WORLD.w, WORLD.h);
    gl.uniform1f(u("uCell"), CELL);
    gl.uniform1f(u("uRelief"), RELIEF);
    gl.uniform1f(u("uNight"), night ? 1 : 0);
    gl.uniform1f(u("uPx"), WORLD.w / w);
    gl.uniform3fv(u("uReg"), new Float32Array(REGIONS.flatMap((r) => [r.x, r.y, r.biome])));
    gl.viewport(0, 0, w, h);

    // Paint in horizontal bands so a slow phone GPU never stalls on one huge draw.
    gl.enable(gl.SCISSOR_TEST);
    const band = 256;
    for (let y = 0; y < h; y += band) {
      gl.scissor(0, y, w, Math.min(band, h - y));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.finish();

    const out = document.createElement("canvas");
    out.width = w;
    out.height = h;
    out.getContext("2d")!.drawImage(glc, 0, 0);
    return out;
  } finally {
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
