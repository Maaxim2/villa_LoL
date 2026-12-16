/**
 * Procedural PBR materials for the map's buildings (no image files): stone blocks, roof tiles,
 * planks, stucco, sandstone, brass. Each texture is drawn once on a canvas and reused.
 * UVs are projected in world units (boxUV) so bricks keep their size on any wall.
 */
import * as THREE from "three";

const rnd = (() => { let s = 1234567; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
const cache = new Map<string, THREE.MeshStandardMaterial>();

function canvas(size = 256) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  return [c, c.getContext("2d")!] as const;
}
const hex = (n: number) => `#${n.toString(16).padStart(6, "0")}`;
function shadeHex(n: number, k: number) {
  const r = Math.min(255, Math.max(0, ((n >> 16) & 255) * k)), g = Math.min(255, Math.max(0, ((n >> 8) & 255) * k)), b = Math.min(255, Math.max(0, (n & 255) * k));
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}
function grain(g: CanvasRenderingContext2D, size: number, amount: number) {
  const img = g.getImageData(0, 0, size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (rnd() - 0.5) * amount;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
}
function tex(c: HTMLCanvasElement, srgb: boolean) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Courses of blocks with mortar joints. */
function blocks(base: number, rows: number, cols: number, mortar: number, vary = 0.14) {
  const S = 512;
  const [c, g] = canvas(S);
  const [bc, bg] = canvas(S);
  g.fillStyle = hex(mortar);
  g.fillRect(0, 0, S, S);
  bg.fillStyle = "#000";
  bg.fillRect(0, 0, S, S);
  const h = S / rows, w = S / cols, j = 1.65;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * w * 0.5;
    const cuts=Array.from({length:cols},()=>w*(rnd()-.5)*.23);
    const tones=cuts.map(()=>1-vary/2+rnd()*vary);
    for (let k = -1; k <= cols; k++) {
      const i=(k+cols)%cols;
      const x=k*w+off+cuts[i], y=r*h;
      const ww=w+cuts[(i+1)%cols]-cuts[i];
      const bevel=g.createLinearGradient(0,y,0,y+h);
      for (const [t,f] of [[0,1.26],[.085,1.06],[.39,1],[.89,.96],[1,.65]]) {
        bevel.addColorStop(t,shadeHex(base,tones[i]*f));
      }
      for (const ctx of [g,bg]) {
        ctx.fillStyle=ctx===g ? bevel : "#ababab";
        ctx.beginPath();
        ctx.roundRect(x+j,y+j,ww-j*2,h-j*2,4.2);
        ctx.fill();
      }
      bg.fillStyle="#dedede";
      bg.beginPath();
      bg.roundRect(x+j+3,y+j+3,ww-2*j-6,h-2*j-6,5);
      bg.fill();
      for(let fleck=0;fleck<68;fleck++) {
        const px=x+j+rnd()*(ww-2*j),py=y+j+rnd()*(h-2*j);
        g.fillStyle=rnd()>.48?"#ffffff12":"#210f0a14";
        g.fillRect(px,py,.7+rnd()*8,.56+rnd()*3);
      }
    }
  }
  grain(g, S, 22);
  grain(bg, S, 14);
  return [tex(c, true), tex(bc, false)] as const;
}

/** Overlapping rounded tiles in rows. */
function tiles(base: number) {
  const S = 512;
  const [c, g] = canvas(S);
  const [bc, bg] = canvas(S);
  g.fillStyle = shadeHex(base, 0.6);
  g.fillRect(0, 0, S, S);
  bg.fillStyle = "#000";
  bg.fillRect(0, 0, S, S);
  const rows = 8, cols = 10, h = S / rows, w = S / cols;
  for (let r = rows; r >= -1; r--) {
    for (let k = -1; k <= cols; k++) {
      const x = k * w + (r % 2) * w * 0.5, y = r * h;
      const gr = g.createLinearGradient(x, 0, x + w, 0);
      const col = shadeHex(base, 0.85 + rnd() * 0.3);
      gr.addColorStop(0, shadeHex(base, 0.62));
      gr.addColorStop(0.45, col);
      gr.addColorStop(1, shadeHex(base, 0.7));
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(x + 1, y);
      g.lineTo(x + w - 1, y);
      g.lineTo(x + w - 1, y + h * 1.1);
      g.quadraticCurveTo(x + w / 2, y + h * 1.45, x + 1, y + h * 1.1);
      g.fill();
      const bgr = bg.createLinearGradient(x, 0, x + w, 0);
      bgr.addColorStop(0, "#333"); bgr.addColorStop(0.45, "#fff"); bgr.addColorStop(1, "#444");
      bg.fillStyle = bgr;
      bg.beginPath();
      bg.moveTo(x + 1, y); bg.lineTo(x + w - 1, y); bg.lineTo(x + w - 1, y + h * 1.1);
      bg.quadraticCurveTo(x + w / 2, y + h * 1.45, x + 1, y + h * 1.1);
      bg.fill();
    }
  }
  grain(g, S, 18);
  return [tex(c, true), tex(bc, false)] as const;
}

function planks(base: number) {
  const S = 512;
  const [c, g] = canvas(S);
  const [bc, bg] = canvas(S);
  const n = 8, h = S / n;
  for (let i = 0; i < n; i++) {
    const knot = 44+rnd()*(S-88), cut=Math.floor(rnd()*(S-28))+14;
    g.fillStyle = shadeHex(base, 0.85 + rnd() * 0.3);
    g.fillRect(0, i * h, S, h);
    for (let k = 0; k < 47; k++) {
      g.strokeStyle = rnd()<.5 ? "#ffb36524" : "#1d080524";
      g.beginPath();
      const line=rnd()-.5, y=(i+.5+line)*h;
      for(let x=0;x<=S;x+=4) {
        const curve=Math.exp(-((x-knot)**2)/1790)*Math.sign(line)*8*Math.exp(-Math.abs(line)*7);
        g.lineTo(x,y+curve+Math.sin(k+x*Math.PI/64)*1.6);
      }
      g.stroke();
    }
    for (const r of [13,9,5]) {
      g.beginPath();
      g.ellipse(knot,(i+.5)*h,r,r*.39,0,0,Math.PI*2);
      g.fillStyle="#260d0435";
      g.fill();
    }
    g.fillStyle = "rgba(0,0,0,0.45)";
    g.fillRect(0, i * h, S, 2);
    bg.fillStyle = "#ddd";
    bg.fillRect(0, i * h + 2, S, h - 2);
    bg.fillStyle = "#222";
    bg.fillRect(0, i * h, S, 2);
    g.fillStyle="#fbd19d60";
    g.fillRect(0,i*h+3,S,1.5);
    for(const ctx of [g,bg]) {
      ctx.fillStyle="#321e18";
      ctx.fillRect(cut,i*h,2,h);
      for(const side of [-1,1]) for(const v of [.23,.77]) {
        ctx.beginPath();
        ctx.arc(cut+side*8,(i+v)*h,2.1,0,Math.PI*2);
        ctx.fill();
      }
    }
  }
  grain(g, S, 14);
  return [tex(c, true), tex(bc, false)] as const;
}

function plain(base: number, amount: number, streak = false) {
  const S = 256;
  const [c, g] = canvas(S);
  g.fillStyle = hex(base);
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 260; i++) {
    g.fillStyle = `rgba(${rnd() > 0.5 ? "255,255,255" : "0,0,0"},${rnd() * 0.06})`;
    const r = 4 + rnd() * 30;
    if (streak) g.fillRect(rnd() * S, rnd() * S, 1 + rnd() * 2, r * 3);
    else { g.beginPath(); g.arc(rnd() * S, rnd() * S, r, 0, Math.PI * 2); g.fill(); }
  }
  grain(g, S, amount);
  const t = tex(c, true);
  return [t, tex(c, false)] as const;
}

export type MatKind =
  | "stone" | "whiteStone" | "darkStone" | "sandstone" | "jade" | "ice"
  | "roofTerra" | "roofBlue" | "roofSlate" | "roofRed" | "stucco" | "wood" | "brass" | "gold" | "crimson" | "cloth";

/** Size in world units of one texture tile. */
const TILE: Partial<Record<MatKind, number>> = { stone: 14, whiteStone: 16, darkStone: 14, sandstone: 18, jade: 14, roofTerra: 12, roofBlue: 12, roofSlate: 12, roofRed: 10, wood: 12, stucco: 20 };
export const tileOf = (k: MatKind) => TILE[k] ?? 12;

export function mat(kind: MatKind): THREE.MeshStandardMaterial {
  const hit = cache.get(kind);
  if (hit) return hit;
  let m: THREE.MeshStandardMaterial;
  const std = (map: THREE.Texture, bump: THREE.Texture, rough: number, metal = 0, bumpScale = 1.2) =>
    new THREE.MeshStandardMaterial({ map, bumpMap: bump, bumpScale, roughness: rough, metalness: metal });
  switch (kind) {
    case "stone": { const [a, b] = blocks(0xa99d88, 6, 4, 0x6d6457); m = std(a, b, 0.9); break; }
    case "whiteStone": { const [a, b] = blocks(0xe7e0d0, 5, 3, 0xb7ae9c, 0.08); m = std(a, b, 0.85); break; }
    case "darkStone": { const [a, b] = blocks(0x3a3536, 5, 3, 0x1d1a1b, 0.2); m = std(a, b, 0.8, 0.1); break; }
    case "sandstone": { const [a, b] = blocks(0xd6b480, 4, 3, 0xae8d5f, 0.1); m = std(a, b, 0.95); break; }
    case "jade": { const [a, b] = blocks(0x7a9481, 4, 3, 0x4d6253, 0.18); m = std(a, b, 0.9); break; }
    case "roofTerra": { const [a, b] = tiles(0xb0553a); m = std(a, b, 0.75, 0, 1.6); break; }
    case "roofBlue": { const [a, b] = tiles(0x3e5f9a); m = std(a, b, 0.55, 0.1, 1.6); break; }
    case "roofSlate": { const [a, b] = tiles(0x4b525c); m = std(a, b, 0.6, 0, 1.6); break; }
    case "roofRed": { const [a, b] = tiles(0xa3332a); m = std(a, b, 0.55, 0, 1.6); break; }
    case "wood": { const [a, b] = planks(0x7a5638); m = std(a, b, 0.85, 0, 1); break; }
    case "stucco": { const [a, b] = plain(0xeee5d2, 16); m = std(a, b, 0.95, 0, 0.6); break; }
    case "brass": { const [a, b] = plain(0xb88a48, 10, true); m = std(a, b, 0.38, 0.85, 0.3); break; }
    case "gold": { const [a, b] = plain(0xd9b45e, 8, true); m = std(a, b, 0.3, 0.95, 0.2); break; }
    case "crimson": { const [a, b] = plain(0x8c1d22, 18, true); m = std(a, b, 0.9, 0, 0.4); m.side = THREE.DoubleSide; break; }
    case "cloth": { const [a, b] = plain(0xece3cc, 12, true); m = std(a, b, 0.95, 0, 0.3); m.side = THREE.DoubleSide; break; }
    case "ice": m = new THREE.MeshStandardMaterial({ color: 0xcfeef8, roughness: 0.1, metalness: 0.05, transparent: true, opacity: 0.9 }); break;
  }
  if (m.map) {
    m.bumpScale*=.24;
    m.onBeforeCompile=shader=>{
      shader.uniforms.courseSize={value:tileOf(kind)};
      shader.vertexShader="attribute vec4 courses;\nuniform float courseSize;\n"+shader.vertexShader
        .replace("#include <uv_vertex>",`
          #include <uv_vertex>
          #ifdef USE_INSTANCING
            vec3 size=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
            vec2 tile=vec2(dot(courses.xy,size.xz),dot(courses.zw,size.yz));
            ${kind==="wood" ? "if(size.y>max(size.x,size.z))tile=tile.yx;" : ""}
            vMapUv=tile/courseSize;
            vBumpMapUv=vMapUv;
          #endif
        `);
    };
    m.customProgramCacheKey=()=>kind==="wood" ? "timber" : "masonry";
  }
  m.name=kind;
  cache.set(kind, m);
  return m;
}

/** World-unit box projection of UVs so textures keep a constant scale. */
export function boxUV(geo: THREE.BufferGeometry, tile: number) {
  if (geo.userData.boxUV) return;
  geo.userData.boxUV = true;
  const pos = geo.attributes.position as THREE.BufferAttribute;
  if (!geo.attributes.normal) geo.computeVertexNormals();
  const nor = geo.attributes.normal as THREE.BufferAttribute;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const ax = Math.abs(nor.getX(i)), ay = Math.abs(nor.getY(i)), az = Math.abs(nor.getZ(i));
    let u: number, v: number;
    if (ay >= ax && ay >= az) { u = x; v = z; }
    else if (ax >= az) { u = z; v = y; }
    else { u = x; v = y; }
    uv[i * 2] = u / tile;
    uv[i * 2 + 1] = v / tile;
  }
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}

/** Sky for reflections: a soft gradient with the sun (or moon) glow. */
export function skyEnv(renderer: THREE.WebGLRenderer, night: boolean) {
  const W = 512, H = 256;
  const [c, g] = (() => { const c = document.createElement("canvas"); c.width = W; c.height = H; return [c, c.getContext("2d")!] as const; })();
  const gr = g.createLinearGradient(0, 0, 0, H);
  if (night) { gr.addColorStop(0, "#0b1224"); gr.addColorStop(0.5, "#1c2a44"); gr.addColorStop(0.52, "#1a2230"); gr.addColorStop(1, "#0d1016"); }
  else { gr.addColorStop(0, "#5f88c4"); gr.addColorStop(0.45, "#cfdbe6"); gr.addColorStop(0.5, "#f1dcb8"); gr.addColorStop(0.53, "#8d8a78"); gr.addColorStop(1, "#3c3a33"); }
  g.fillStyle = gr;
  g.fillRect(0, 0, W, H);
  const sx = night ? W * 0.62 : W * 0.25, sy = H * (night ? 0.22 : 0.33);
  const sun = g.createRadialGradient(sx, sy, 0, sx, sy, night ? 30 : 70);
  sun.addColorStop(0, night ? "rgba(220,230,255,0.9)" : "rgba(255,240,210,1)");
  sun.addColorStop(1, "rgba(255,240,210,0)");
  g.fillStyle = sun;
  g.fillRect(0, 0, W, H);
  const t = new THREE.CanvasTexture(c);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.SRGBColorSpace;
  const pm = new THREE.PMREMGenerator(renderer);
  const env = pm.fromEquirectangular(t).texture;
  t.dispose();
  pm.dispose();
  return env;
}
