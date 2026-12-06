/**
 * Villa map: a procedural, hand-tuned landscape (coast, hills, forests, a river, mountains)
 * with the road the players climb as they level up. Pure data: no DOM here.
 * Everything is seeded, so every phone draws exactly the same world.
 */

export const WORLD = { w: 1600, h: 1000 };
/** Height grid (one cell = CELL world px). Upsampled with a bicubic filter in the shader. */
export const CELL = 2;
export const GRID = { w: WORLD.w / CELL, h: WORLD.h / CELL };
/** Height 1.0 = this many world px of elevation (relief exaggeration for the shading). */
export const RELIEF = 420;

export type Pt = [number, number];

/* ------------------------------------------------------------------ */
/* Seeded simplex noise                                                */
/* ------------------------------------------------------------------ */

function mulberry32(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const F2 = 0.5 * (Math.sqrt(3) - 1);
const G2 = (3 - Math.sqrt(3)) / 6;
const GR = [1, 1, -1, 1, 1, -1, -1, -1, 1, 0, -1, 0, 0, 1, 0, -1];

function makeNoise(seed: number) {
  const rnd = mulberry32(seed);
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [p[i], p[j]] = [p[j], p[i]];
  }
  const perm = new Uint8Array(512);
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  return (xin: number, yin: number) => {
    const s = (xin + yin) * F2;
    const i = Math.floor(xin + s);
    const j = Math.floor(yin + s);
    const t = (i + j) * G2;
    const x0 = xin - (i - t);
    const y0 = yin - (j - t);
    const i1 = x0 > y0 ? 1 : 0;
    const j1 = 1 - i1;
    const x1 = x0 - i1 + G2;
    const y1 = y0 - j1 + G2;
    const x2 = x0 - 1 + 2 * G2;
    const y2 = y0 - 1 + 2 * G2;
    const ii = i & 255;
    const jj = j & 255;
    let n = 0;
    let c = 0.5 - x0 * x0 - y0 * y0;
    if (c > 0) {
      const g = (perm[ii + perm[jj]] & 7) * 2;
      c *= c;
      n += c * c * (GR[g] * x0 + GR[g + 1] * y0);
    }
    c = 0.5 - x1 * x1 - y1 * y1;
    if (c > 0) {
      const g = (perm[ii + i1 + perm[jj + j1]] & 7) * 2;
      c *= c;
      n += c * c * (GR[g] * x1 + GR[g + 1] * y1);
    }
    c = 0.5 - x2 * x2 - y2 * y2;
    if (c > 0) {
      const g = (perm[ii + 1 + perm[jj + 1]] & 7) * 2;
      c *= c;
      n += c * c * (GR[g] * x2 + GR[g + 1] * y2);
    }
    return 70 * n; // about -1..1
  };
}

const noise = makeNoise(5);
const noise2 = makeNoise(17);

function fbm(x: number, y: number, oct = 6, n = noise) {
  let a = 0.5, f = 1, s = 0;
  for (let i = 0; i < oct; i++) {
    s += a * n(x * f, y * f);
    f *= 2.02;
    a *= 0.5;
  }
  return s;
}

function ridged(x: number, y: number, oct = 6) {
  let a = 0.5, f = 1, s = 0, w = 1;
  for (let i = 0; i < oct; i++) {
    let r = 1 - Math.abs(noise2(x * f, y * f));
    r *= r;
    r *= w;
    w = Math.min(1, Math.max(0, r * 1.6));
    s += a * r;
    f *= 2.07;
    a *= 0.5;
  }
  return s; // about 0..1
}

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/* ------------------------------------------------------------------ */
/* Paths                                                               */
/* ------------------------------------------------------------------ */

/** Catmull-Rom through the control points, resampled every `step` px, with cumulative length. */
function spline(ctrl: Pt[], step = 3) {
  const raw: Pt[] = [];
  for (let i = 0; i < ctrl.length - 1; i++) {
    const p0 = ctrl[Math.max(0, i - 1)], p1 = ctrl[i], p2 = ctrl[i + 1], p3 = ctrl[Math.min(ctrl.length - 1, i + 2)];
    for (let k = 0; k < 40; k++) {
      const t = k / 40, t2 = t * t, t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      raw.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  raw.push(ctrl[ctrl.length - 1]);
  // resample at equal distances
  const pts: Pt[] = [raw[0]];
  const len: number[] = [0];
  let acc = 0, carry = 0;
  for (let i = 1; i < raw.length; i++) {
    const [ax, ay] = raw[i - 1], [bx, by] = raw[i];
    const d = Math.hypot(bx - ax, by - ay);
    let u = step - carry;
    while (u <= d) {
      const r = u / d;
      pts.push([ax + (bx - ax) * r, ay + (by - ay) * r]);
      acc += step;
      len.push(acc);
      u += step;
    }
    carry = d - (u - step);
  }
  return { pts, len, total: acc };
}

/** The road, from the villa (level 1) to the summit (max level). */
export const ROUTE_CTRL: Pt[] = [
  [205, 792], [300, 770], [380, 712], [440, 648], [540, 626], [650, 668], [760, 668], [850, 610],
  [880, 528], [830, 452], [868, 380], [960, 344], [1070, 330], [1160, 384], [1250, 392], [1312, 318],
  [1318, 236], [1380, 178], [1432, 150],
];
export const route = spline(ROUTE_CTRL, 2);

/** The river, from a mountain spring to the sea. */
const RIVER_CTRL: Pt[] = [
  [1188, 64], [1120, 140], [1066, 222], [1012, 300], [990, 386], [1006, 470], [1060, 560], [1030, 660],
  [952, 742], [822, 806], [690, 870], [606, 950], [570, 1040],
];
export const river = spline(RIVER_CTRL, 2);
const riverWidth = (t: number) => 1.6 + 5.5 * t;

/** Point on the road at fraction t (0..1), with the road direction. */
export function routeAt(t: number) {
  const target = clamp(t) * route.total;
  let lo = 0, hi = route.len.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (route.len[mid] < target) lo = mid + 1;
    else hi = mid;
  }
  const i = Math.max(1, lo);
  const a = route.pts[i - 1], b = route.pts[i];
  const seg = route.len[i] - route.len[i - 1] || 1;
  const r = clamp((target - route.len[i - 1]) / seg);
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const d = Math.hypot(dx, dy) || 1;
  return { x: a[0] + dx * r, y: a[1] + dy * r, nx: -dy / d, ny: dx / d };
}

/** Where the road crosses the river (the bridge), as a road fraction. */
export const bridge = (() => {
  let best = { t: 0.5, d: 1e9, x: 0, y: 0 };
  for (let i = 0; i < route.pts.length; i += 2) {
    const [x, y] = route.pts[i];
    for (let j = 0; j < river.pts.length; j += 2) {
      const d = Math.hypot(river.pts[j][0] - x, river.pts[j][1] - y);
      if (d < best.d) best = { t: route.len[i] / route.total, d, x, y };
    }
  }
  return best;
})();

/* ------------------------------------------------------------------ */
/* Places                                                              */
/* ------------------------------------------------------------------ */

export const VILLA: Pt = [168, 812];

/**
 * Regions of Runeterra (fan nods, original shapes). `biome` indexes the shader's biome table.
 * The road climbs Bilgewater -> Ionia -> Demacia -> Noxus -> Piltover -> Mont Targon.
 */
export const REGIONS: { id: string; name: string; x: number; y: number; biome: number; label?: Pt }[] = [
  { id: "bilgewater", name: "Bilgewater", x: 300, y: 885, biome: 0, label: [360, 930] },
  { id: "ionia", name: "Ionia", x: 400, y: 560, biome: 1 },
  { id: "demacia", name: "Demacia", x: 640, y: 790, biome: 2 },
  { id: "noxus", name: "Noxus", x: 800, y: 440, biome: 3 },
  { id: "piltover", name: "Piltover", x: 1150, y: 480, biome: 4 },
  { id: "targon", name: "Mont Targon", x: 1470, y: 270, biome: 5, label: [1480, 330] },
  { id: "freljord", name: "Freljord", x: 640, y: 140, biome: 6 },
  { id: "shurima", name: "Shurima", x: 1390, y: 790, biome: 7 },
  { id: "ixtal", name: "Ixtal", x: 1030, y: 860, biome: 8 },
  { id: "shadow", name: "Îles Obscures", x: 80, y: 965, biome: 9 },
  { id: "void", name: "Le Néant", x: 150, y: 170, biome: 10 },
];
/** Monument sites: the ground is levelled into a terrace under each one. [x, y, radius] */
export const SITES: [number, number, number][] = [
  [610, 735, 62], [740, 410, 48], [1135, 505, 72], [470, 600, 26], [620, 160, 52], [1330, 820, 78], [1070, 880, 48],
];
export const BARON_PIT: Pt = [1118, 600];
export const DRAGON_PIT: Pt = [948, 610];
const bowl = (x: number, y: number, cx: number, cy: number, r: number) => {
  const d = Math.hypot(x - cx, y - cy) / r;
  return d < 1 ? (1 - d * d) ** 2 : 0;
};
/** Where the hamlet sits along the road. */
export const HAMLET_T = 0.2;
export const BEACONS: Pt[] = [[600, 470], [1218, 618], [1500, 470]];

/* ------------------------------------------------------------------ */
/* Height field                                                        */
/* ------------------------------------------------------------------ */

/** Distance from every grid cell to a polyline (only near it), and the fraction along it. */
function distanceField(path: { pts: Pt[]; len: number[]; total: number }, reach: number) {
  const dist = new Float32Array(GRID.w * GRID.h).fill(1e6);
  const along = new Float32Array(GRID.w * GRID.h);
  const rc = Math.ceil(reach / CELL);
  for (let k = 0; k < path.pts.length - 1; k++) {
    const [ax, ay] = path.pts[k], [bx, by] = path.pts[k + 1];
    const vx = bx - ax, vy = by - ay;
    const l2 = vx * vx + vy * vy || 1;
    const gx0 = Math.max(0, Math.floor(Math.min(ax, bx) / CELL) - rc), gx1 = Math.min(GRID.w - 1, Math.ceil(Math.max(ax, bx) / CELL) + rc);
    const gy0 = Math.max(0, Math.floor(Math.min(ay, by) / CELL) - rc), gy1 = Math.min(GRID.h - 1, Math.ceil(Math.max(ay, by) / CELL) + rc);
    for (let gy = gy0; gy <= gy1; gy++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        const px = (gx + 0.5) * CELL, py = (gy + 0.5) * CELL;
        const u = clamp(((px - ax) * vx + (py - ay) * vy) / l2);
        const d = Math.hypot(px - ax - vx * u, py - ay - vy * u);
        const i = gy * GRID.w + gx;
        if (d < dist[i]) {
          dist[i] = d;
          along[i] = (path.len[k] + u * (path.len[k + 1] - path.len[k])) / path.total;
        }
      }
    }
  }
  return { dist, along };
}

function rawHeight(x: number, y: number) {
  // Land rises from the south-west coast to the north-east mountains.
  const coast = ((WORLD.h - y) * 0.9 + x * 0.45 - 262) / 700 + fbm(x / 300 + 11, y / 300, 4) * 0.13;
  const wx = x + 70 * fbm(x / 520 + 3.1, y / 520 + 1.7, 3);
  const wy = y + 70 * fbm(x / 520 - 4.2, y / 520 + 8.3, 3);
  const hills = fbm(wx / 300, wy / 300, 6);
  const mount = smooth(0.62, 1.3, coast);
  const r = ridged(wx / 300, wy / 300, 5);
  let h: number;
  if (coast < 0) h = coast * 0.5 + hills * 0.03;
  else h = coast * 0.36 + hills * 0.085 * (0.45 + coast) + r * 0.5 * mount + mount * 0.05;
  // the summit
  const ds = Math.hypot(x - 1432, y - 150);
  h += 0.14 * Math.exp(-(ds * ds) / (2 * 110 * 110));
  // Shurima: a wide, flat desert with long dunes
  const desert = smooth(330, 160, Math.hypot((x - 1390) * 0.85, y - 800));
  if (desert > 0) h += (0.13 + 0.012 * Math.sin((x * 0.6 + y) / 26 + fbm(x / 200, y / 200, 2) * 5) + fbm(x / 160, y / 160, 3) * 0.03 - h) * desert * 0.85;
  // The Shadow Isles: a dark island off the coast
  const isle = Math.hypot((x - 80) * 0.85, y - 965);
  if (isle < 160) h = Math.min(h, -0.03 * smooth(160, 100, isle) + h * (1 - smooth(160, 100, isle)));
  if (isle < 85) h = Math.max(h, (0.07 + fbm(x / 60, y / 60, 4) * 0.05) * smooth(85, 35, isle) - 0.01);
  // The Void: a scarred crater
  h -= 0.13 * bowl(x, y, 150, 170, 120);
  h += 0.03 * bowl(x, y, 150, 170, 40);
  // The Rift's pits by the river
  h -= 0.035 * bowl(x, y, BARON_PIT[0], BARON_PIT[1], 30);
  h -= 0.035 * bowl(x, y, DRAGON_PIT[0], DRAGON_PIT[1], 30);
  return h;
}

export interface Terrain {
  height: Float32Array; // GRID, sea level = 0
  /** R: road distance, G: river signed distance to its bank, B: fields, A: clearings (no trees). */
  masks: Uint8Array;
  roadY: Float32Array;
}

let cached: Terrain | undefined;

export function buildTerrain(): Terrain {
  if (cached) return cached;
  const { w, h } = GRID;
  const height = new Float32Array(w * h);
  for (let gy = 0; gy < h; gy++) for (let gx = 0; gx < w; gx++) height[gy * w + gx] = rawHeight((gx + 0.5) * CELL, (gy + 0.5) * CELL);

  const sample = (x: number, y: number) => {
    const gx = clamp(Math.round(x / CELL - 0.5), 0, w - 1), gy = clamp(Math.round(y / CELL - 0.5), 0, h - 1);
    return height[gy * w + gx];
  };

  // River: carve a valley and keep its bed going downhill.
  const rv = distanceField(river, 70);
  const bed = river.pts.map(([x, y]) => sample(x, y));
  for (let i = 1; i < bed.length; i++) bed[i] = Math.min(bed[i], bed[i - 1] - 0.0002);
  const bedLow = (t: number) => bed[Math.min(bed.length - 1, Math.round(t * (bed.length - 1)))];
  for (let i = 0; i < w * h; i++) {
    const d = rv.dist[i];
    if (d > 70) continue;
    const t = rv.along[i];
    const target = Math.max(bedLow(t) - 0.012, -0.03);
    const k = Math.exp(-((d / (riverWidth(t) * 3.2)) ** 2));
    const valley = Math.exp(-((d / 60) ** 2)) * 0.35;
    height[i] = height[i] + (target - height[i]) * Math.max(k, valley * (height[i] > target ? 1 : 0));
  }

  // Road: a smoothed profile, the terrain eases into it.
  const rd = distanceField(route, 40);
  const prof = route.pts.map(([x, y]) => sample(x, y));
  const win = 30;
  const smoothProf = prof.map((_, i) => {
    let s = 0, n = 0;
    for (let k = Math.max(0, i - win); k <= Math.min(prof.length - 1, i + win); k++) { s += prof[k]; n++; }
    return s / n;
  });
  const roadH = (t: number) => Math.max(0.018 + t * 0.02, smoothProf[Math.min(smoothProf.length - 1, Math.round(t * (smoothProf.length - 1)))]);
  for (let i = 0; i < w * h; i++) {
    const d = rd.dist[i];
    if (d > 40) continue;
    const k = smooth(38, 7, d) * 0.92;
    height[i] = height[i] + (roadH(rd.along[i]) - height[i]) * k;
  }
  // The villa sits on a flat terrace by the sea.
  for (let gy = 0; gy < h; gy++) for (let gx = 0; gx < w; gx++) {
    const x = (gx + 0.5) * CELL, y = (gy + 0.5) * CELL;
    const d = Math.hypot(x - VILLA[0], y - VILLA[1]);
    if (d < 90) {
      const i = gy * w + gx;
      height[i] += (0.022 - height[i]) * smooth(90, 40, d);
    }
  }

  // Terraces under the monuments: level to the mean height, ease out around.
  for (const [sx, sy, sr] of SITES) {
    let sum = 0, n = 0;
    for (let gy = Math.floor((sy - sr) / CELL); gy <= (sy + sr) / CELL; gy++) for (let gx = Math.floor((sx - sr) / CELL); gx <= (sx + sr) / CELL; gx++) {
      if (gx < 0 || gy < 0 || gx >= w || gy >= h) continue;
      if (Math.hypot((gx + 0.5) * CELL - sx, (gy + 0.5) * CELL - sy) < sr) { sum += height[gy * w + gx]; n++; }
    }
    const level = n ? sum / n : 0;
    const R = sr * 1.9;
    for (let gy = Math.floor((sy - R) / CELL); gy <= (sy + R) / CELL; gy++) for (let gx = Math.floor((sx - R) / CELL); gx <= (sx + R) / CELL; gx++) {
      if (gx < 0 || gy < 0 || gx >= w || gy >= h) continue;
      const d = Math.hypot((gx + 0.5) * CELL - sx, (gy + 0.5) * CELL - sy);
      const k = smooth(R, sr, d);
      const i = gy * w + gx;
      height[i] += (level - height[i]) * k;
    }
  }

  // Masks
  const masks = new Uint8Array(w * h * 4);
  const hamlet = routeAt(HAMLET_T);
  for (let gy = 0; gy < h; gy++) for (let gx = 0; gx < w; gx++) {
    const i = gy * w + gx;
    const x = (gx + 0.5) * CELL, y = (gy + 0.5) * CELL;
    const t = rv.along[i];
    masks[i * 4] = Math.round(clamp(rd.dist[i] / 32) * 255);
    masks[i * 4 + 1] = Math.round(clamp((rv.dist[i] - riverWidth(t) + 8) / 32) * 255);
    const dv = Math.hypot(x - VILLA[0] - 120, y - VILLA[1] + 40);
    const dh = Math.hypot(x - hamlet.x, y - hamlet.y);
    const dd = Math.hypot(x - 600, y - 800);
    const fields = Math.max(smooth(190, 90, dv), smooth(150, 60, dh), smooth(190, 90, dd)) * smooth(0.14, 0.05, height[i]);
    masks[i * 4 + 2] = Math.round(clamp(fields + fbm(x / 90, y / 90, 3) * 0.3) * 255);
    const clear = Math.max(smooth(110, 60, Math.hypot(x - VILLA[0], y - VILLA[1])), smooth(70, 30, dh));
    masks[i * 4 + 3] = Math.round(clamp(clear) * 255);
  }

  const roadY = new Float32Array(route.pts.length);
  cached = { height, masks, roadY };
  return cached;
}

/** Terrain height (sea = 0) at a world point. */
export function heightAt(t: Terrain, x: number, y: number) {
  const gx = clamp(Math.round(x / CELL - 0.5), 0, GRID.w - 1), gy = clamp(Math.round(y / CELL - 0.5), 0, GRID.h - 1);
  return t.height[gy * GRID.w + gx];
}
