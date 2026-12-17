/** Heights in atlas pixels. Positive heights are dry, depth drives reef colour. */
import { anchors, lands, WORLD } from "./trail";
import { riverBed, streams } from "./headwaters";

export const CELL = 4;
// Extra water and the far side of the northern peak are visible when orbiting.
export const PAD = 144;
export const SPAN = { w: WORLD.w + PAD*2, h: WORLD.h + PAD*2 };
export const GRID = { w: SPAN.w / CELL + 1, h: SPAN.h / CELL + 1 };
export const BEACONS = [[365, 117], [780, 891], [1310, 758]];
// The rendered viaducts, their clear approaches and the traveller's arrival
// points all share the same centre lines.
export const bridges = {
  demacia: [363,692,588,604,5],
  piltover: [885,573,1126,532,5],
  targon: [989,281,1149,247,4],
} as const;
export type Terrain = { height: Float32Array; zone: Uint8Array };

export function mulberry32(a: number) {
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

export const noise = makeNoise(5);

type Shelf = [x: number, y: number, radiusX: number, radiusY: number, elevation: number];
// Each capital sits on a level terrace. The smaller shelves trace the bays,
// peninsulas and outlying rocks in the illustration, in the same order as lands.
const shores: [number, number, number, ...Shelf[]][] = [
  [178,86,33, [118,761,104,144,52], [154,656,96,59,64], [318,700,110,66,42],
    [185,871,76,45,29], [313,921,114,42,18], [487,956,44,28,21], [450,933,24,22,18],
    [565,782,56,33,36], [634,845,61,44,31], [62,539,39,23,29], [165,573,31,20,22]],
  [146,91,57, [243,404,138,76,38], [391,302,81,91,73], [491,388,90,54,46], [505,332,26,34,32],
    [282,483,80,40,30], [510,460,55,26,21], [83,284,64,33,29],
    [155,187,64,21,32], [365,105,107,34,26], [281,42,65,21,39]],
  [199,117,65, [503,578,114,53,37], [652,652,101,63,39], [741,694,125,66,56],
    [942,618,72,74,40], [924,438,60,50,45], [915,765,92,55,29],
    [1084,714,43,23,24], [796,897,67,26,31], [1035,943,52,29,25]],
  [239,119,53, [603,175,102,42,33], [686,232,112,48,35], [724,291,82,42,29],
    [891,283,150,62,43], [910,144,125,77,47], [670,93,64,28,34], [1045,270,24,24,39]],
  [184,116,50, [1122,538,85,76,27], [1408,533,83,98,36], [1294,608,107,54,47],
    [1433,399,48,29,30], [1237,706,37,22,28], [1301,762,54,31,34], [1184,852,69,32,39]],
  [191,117,74, [1138,229,67,51,43], [1209,270,77,39,42], [1434,218,87,56,45],
    [1482,323,44,30,26], [1171,82,54,27,42], [1315,54,104,121,59]],
];

// The last field is the crater radius, if any.
export const peaks = [
  [106,693,60,92], [337,677,49,60], [369,260,68,124], [432,315,40,73],
  [643,578,52,37], [915,438,32,70], [564,172,55,92], [650,245,65,81],
  [707,158,66,118,10], [927,164,92,158,15], [1006,182,53,75],
  [1173,88,36,55], [1212,209,71,84], [1406,169,83,115], [1463,215,58,75],
  [1277,138,88,102], [1357,92,55,72], [1315,22,82,151],
];

/** The local waterfront curves east from Bilgewater's centre. */
export const harbourFront = (x:number) => 87-Math.max(0,x-66)*.6;

export function buildTerrain(): Terrain {
  const size = GRID.w * GRID.h;
  const height = new Float32Array(size).fill(-72);
  const zone = new Uint8Array(size);
  const coast = new Float32Array(size);
  // One noise field shared between adjoining shelves keeps seams continuous.
  for (let i = 0; i < size; i++) {
    const x = (i % GRID.w) * CELL - PAD, y = Math.floor(i / GRID.w) * CELL - PAD;
    coast[i] = noise(x / 65, y / 65) * 11 + noise(x / 22, y / 22) * 6 + noise(x / 9, y / 9) * 3;
  }
  shores.forEach(([w, h, top, ...satellites], z) => {
    const { x, y } = lands[z];
    const shelves: Shelf[] = [[x,y,w,h,top], ...satellites];
    for (const [cx, cy, rx, ry, level] of shelves) {
      const margin = 94;
      for (let row = Math.max(0, Math.floor((cy-ry-margin+PAD)/CELL)); row < GRID.h && row*CELL < cy+ry+margin+PAD; row++) {
        for (let col = Math.max(0, Math.floor((cx-rx-margin+PAD)/CELL)); col < GRID.w && col*CELL < cx+rx+margin+PAD; col++) {
          const i = row*GRID.w + col;
          const dx = col*CELL-PAD-cx, dy = row*CELL-PAD-cy;
          const radius = Math.hypot(dx/rx, dy/ry);
          const edge = radius < 1 ? Math.min(rx, ry) : Math.hypot(dx,dy)/radius;
          const d = (1-radius)*edge + coast[i];
          // Gentle scree at the water's edge, steep faces and a rounded lip on top.
          const slope = 1.65 + .44 * noise(col / 24, row / 24);
          const rise = d * slope, top = level + coast[i]*.29;
          const lip = Math.max(0, 1 - Math.abs(top-rise)/14);
          const value = d < 0 ? d : Math.min(top, rise) - lip*lip*3.5;
          if (value > height[i]) { height[i] = value; zone[i] = z; }
        }
      }
    }
  });
  for (const [cx, cy, r, h, crater = 0] of peaks) {
    for (let row = 0; row < GRID.h; row++) {
      if (Math.abs(row*CELL-PAD-cy) > r) continue;
      for (let col = 0; col < GRID.w; col++) {
        const i = row*GRID.w + col;
        const x = col*CELL-PAD-cx, y = row*CELL-PAD-cy;
        const d = Math.hypot(x, y);
        if (d >= r || height[i] <= 0) continue;
        const angle = Math.atan2(y,x);
        const ridge = Math.sin(7*angle + d*.025)*.11 + Math.cos(13*angle)*.07
          + Math.abs(noise(x/18,y/23))*.13 - .055;
        const t = Math.max(0,(d-crater)/(r-crater));
        height[i] += (1-t) * (h*(1+ridge*Math.min(1,t*5)) + coast[i]);
      }
    }
  }
  // Carve the inlet and the two slipways below the harbour. The same
  // elevation field drives the mesh, the vegetation and the surf.
  for (let row=0; row<GRID.h; row++) {
    const z=row*CELL-PAD-lands[0].y;
    if(z<19 || z>180) continue;
    for(let col=0; col<GRID.w; col++){
      const x=col*CELL-PAD-lands[0].x;
      const weight=Math.max(0,Math.min(1,(x+13)/31,(154-x)/34,(180-z)/38));
      const i=row*GRID.w+col;
      const ramp=harbourFront(x)-z;
      const bank=Math.max(-36,Math.min(4+ramp*.72,ramp*1.72));
      height[i]+=weight*(Math.min(height[i],bank)-height[i]);
    }
  }
  // Sand banks and basalt ridges in the deep channels. Keep the shoreline
  // intact and share the relief with the swimmer, the surf and the seabed.
  for (let i=0; i<size; i++) {
    if (height[i] >= -26) continue;
    const x = (i%GRID.w)*CELL-PAD, z = Math.floor(i/GRID.w)*CELL-PAD;
    const bank = Math.min(1,(-height[i]-26)/42);
    height[i] += bank*bank * (11 + noise(x/69,z/58)*10 + noise(x/19,z/28)*3.2);
  }
  for(const s of streams) {
    for(let j=Math.floor((s.z-s.radius-12+PAD)/CELL); j*CELL-PAD<=s.z+s.lip+s.reach+8; j++) {
      for(let i=Math.floor((s.x-s.radius-24+PAD)/CELL); i*CELL-PAD<=s.x+s.radius+24; i++) {
        const k=j*GRID.w+i;
        height[k]=riverBed(s,i*CELL-PAD,j*CELL-PAD,height[k]);
      }
    }
  }
  return { height, zone };
}

export function groundY({ height }: Terrain, x: number, y: number) {
  const u = Math.min(GRID.w-1.001, Math.max(0, (x+PAD)/CELL));
  const v = Math.min(GRID.h-1.001, Math.max(0, (y+PAD)/CELL));
  const i = Math.floor(v)*GRID.w + Math.floor(u);
  const a = u % 1, b = v % 1;
  return Math.max(0,
    (height[i]*(1-a) + height[i+1]*a)*(1-b) +
    (height[i+GRID.w]*(1-a) + height[i+GRID.w+1]*a)*b);
}

export function bridgeDeck(t: Terrain, x:number, z:number, endX:number, endZ:number) {
  return Math.max(38,groundY(t,x,z),groundY(t,endX,endZ)) + 4;
}

// Between mapped stops the dotted line floats smoothly above the coast.
// Pins and route use the same height, even midway through a walk animation.
export function routeElevation(terrain: Terrain) {
  const keys = anchors.map(([elo,x,y]) => ({ elo, h: groundY(terrain,x,y) }));
  return (elo: number) => {
    const i = keys.findIndex(k => k.elo >= elo);
    if (i <= 0) return keys[i === 0 ? 0 : keys.length-1].h;
    const a = keys[i-1], b = keys[i];
    const t = (elo-a.elo)/(b.elo-a.elo);
    return a.h + (b.h-a.h)*t*t*(3-2*t);
  };
}
