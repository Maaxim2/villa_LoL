/**
 * Region landmarks (small hand-built models, all original shapes) and the hidden easter eggs.
 * Every egg gets an invisible, generous hit sphere so it is easy to tap once found.
 */
import * as THREE from "three";
import { BARON_PIT, DRAGON_PIT, routeAt, type Pt } from "./terrain";
import { mat } from "./materials";

export interface Egg { id: string; title: string; text: string; x: number; y: number }

export const EGGS: Egg[] = [
  { id: "baron", title: "Le nid du Baron", text: "Un trou violet au bord de la rivière. Personne n'y va à quatre, promis.", x: BARON_PIT[0], y: BARON_PIT[1] },
  { id: "dragon", title: "L'antre du dragon", text: "Encore un drake des nuages. Celui dont personne ne veut.", x: DRAGON_PIT[0], y: DRAGON_PIT[1] },
  { id: "poros", title: "Une famille de poros", text: "Trois poros dans la neige du Freljord. Ne leur donnez pas tous les biscuits.", x: 700, y: 200 },
  { id: "mushrooms", title: "Des champignons suspects", text: "Un yordle est passé par là. Regarde bien où tu marches.", x: 520, y: 470 },
  { id: "ship", title: "Un galion de Bilgewater", text: "Il sent l'orange et la poudre à canon. Le capitaine n'est jamais loin.", x: 300, y: 960 },
  { id: "ward", title: "Une balise de contrôle", text: "Quelqu'un a enfin posé une ward. On ne saura jamais qui.", x: 760, y: 700 },
  { id: "sword", title: "Une épée dans la pierre", text: "Une grande épée demacienne plantée là. Son propriétaire tournait sur lui-même.", x: 700, y: 870 },
  { id: "disc", title: "Le disque solaire", text: "Shurima se relève. Le sable, lui, ne bouge pas.", x: 1390, y: 790 },
  { id: "void", title: "Une faille du Néant", text: "Des cristaux violets poussent ici. Évitez de les toucher, ils mordent.", x: 150, y: 170 },
  { id: "lantern", title: "Une lanterne verte", text: "Quelqu'un l'a oubliée sur les Îles Obscures. Ne clique pas dessus… trop tard.", x: 95, y: 955 },
];

type Place = (o: THREE.Object3D, x: number, y: number, rot?: number) => THREE.Object3D;

const lam = (c: number, emissive = 0) => new THREE.MeshStandardMaterial({ color: c, emissive, roughness: 0.8 });
const M = mat;
const box = (w: number, h: number, d: number, m: THREE.Material) => { const g = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); g.position.y = h / 2; return g; };
const cyl = (r1: number, r2: number, h: number, m: THREE.Material, seg = 16) => { const g = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg), m); g.position.y = h / 2; return g; };
const cone = (r: number, h: number, m: THREE.Material, seg = 16) => { const g = new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), m); g.position.y = h / 2; return g; };
const at = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number) => { o.position.x += x; o.position.y += y; o.position.z += z; return o; };

/** Crenellations along a segment (local x axis). */
function merlons(len: number, y: number, depth: number, m: THREE.Material, size = 2.2) {
  const g = new THREE.Group();
  const n = Math.max(2, Math.floor(len / (size * 2)));
  for (let i = 0; i < n; i++) g.add(at(box(size, size * 1.2, depth, m), -len / 2 + size / 2 + (i * (len - size)) / (n - 1), y, 0));
  return g;
}
/** Round tower with crenels or a cone roof. */
function tower(r: number, h: number, wall: THREE.Material, roof?: THREE.Material, roofH = r * 2.2) {
  const g = new THREE.Group();
  g.add(cyl(r, r * 1.08, h, wall, 20));
  g.add(at(cyl(r * 1.18, r * 1.18, 1.6, wall, 20), 0, h - 0.4, 0));
  if (roof) g.add(at(cone(r * 1.3, roofH, roof, 20), 0, h + 1.2, 0));
  else for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    g.add(at(box(1.6, 2, 1.6, wall), Math.cos(a) * r * 1.05, h + 1.2, Math.sin(a) * r * 1.05));
  }
  return g;
}
/** Window panes, lit at night. */
function windows(lights: THREE.Mesh[], n: number, w: number, y: number, z: number, span: number, color = 0xffc97a) {
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color: 0x1b1d22, emissive: color, emissiveIntensity: 0, roughness: 0.3 });
  for (let i = 0; i < n; i++) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 1.5), m);
    p.position.set(-span / 2 + (span * (i + 0.5)) / n, y, z);
    g.add(p);
  }
  lights.push(g.children[0] as THREE.Mesh);
  return g;
}
/** Four-sided roof with flared eaves (pagoda style). */
function flaredRoof(w: number, h: number, m: THREE.Material) {
  const geo = new THREE.ConeGeometry(w * 0.78, h, 4, 3, true);
  const p = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const t = 1 - (y + h / 2) / h; // 0 top, 1 bottom
    const k = 1 + t * t * 0.35;
    p.setX(i, p.getX(i) * k);
    p.setZ(i, p.getZ(i) * k);
    if (t > 0.9) p.setY(i, y + h * 0.18);
  }
  geo.computeVertexNormals();
  const r = new THREE.Mesh(geo, m);
  r.material.side = THREE.DoubleSide;
  r.rotation.y = Math.PI / 4;
  r.position.y = h / 2;
  return r;
}

export interface Landmarks { hits: THREE.Mesh[]; nightLights: THREE.Mesh[] }

export function addLandmarks(scene: THREE.Scene, placeRaw: Place): Landmarks {
  // Region monuments are shown larger than life, like on a game board.
  const place: Place = (o, x, y, r) => { o.scale.setScalar(1.45); return placeRaw(o, x, y, r); };
  const nightLights: THREE.Mesh[] = [];
  const glowM = (c: number) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.9 });

  const white = M("whiteStone"), blueRoof = M("roofBlue"), gold = M("gold"), dark = M("darkStone"), crimson = M("crimson");
  const brass = M("brass"), stone = M("stone"), sandstone = M("sandstone"), jade = M("jade"), wood = M("wood");
  const ice = M("ice"), red = M("roofRed"), violet = new THREE.MeshPhysicalMaterial({ color: 0x8a46c0, emissive: 0x2a0c3a, roughness: 0.15, clearcoat: 1, transmission: 0.2, thickness: 3 });

  /* Demacia: white keep, round towers with blue roofs, crenellated walls, gatehouse, banners */
  {
    const g = new THREE.Group();
    g.add(at(box(64, 10, 58, M("stone")), 0, -9.5, 0));
    g.add(box(24, 26, 20, white));
    const keepRoof = cone(17.5, 20, blueRoof, 4);
    keepRoof.rotation.y = Math.PI / 4;
    keepRoof.scale.z = 0.85;
    g.add(at(keepRoof, 0, 26, 0));
    g.add(at(tower(5, 36, white, blueRoof, 14), 8, 0, -6));
    g.add(windows(nightLights, 3, 2.2, 14, 10.05, 16));
    for (const [x, z] of [[-28, -24], [28, -24], [-28, 24], [28, 24]]) g.add(at(tower(5.5, 20, white, blueRoof, 12), x, 0, z));
    for (const [x, z, rot, len] of [[0, -24, 0, 50], [0, 24, 0, 50], [-28, 0, Math.PI / 2, 42], [28, 0, Math.PI / 2, 42]] as const) {
      const wall = new THREE.Group();
      wall.add(box(len, 11, 3, white));
      wall.add(merlons(len, 11, 3, white, 2));
      wall.rotation.y = rot;
      wall.position.set(x, 0, z);
      g.add(wall);
    }
    // gatehouse
    g.add(at(box(14, 15, 7, white), 0, 0, 24));
    g.add(at(merlons(14, 15, 7, white, 2), 0, 0, 24));
    g.add(at(box(5.5, 8, 0.6, lam(0x231a14)), 0, 0, 27.7));
    for (const x of [-11, 11]) g.add(at(box(4, 9, 0.3, M("cloth")), x, 3, 25.8));
    g.add(at(cyl(0.3, 0.3, 14, gold, 6), 8, 50, -6));
    g.add(at(box(7, 4, 0.3, lam(0x2d4f8e)), 11.6, 59, -6));
    place(g, 610, 735, 0.2);
  }

  /* Noxus: a black fortress, crimson banners, iron spikes, a brazier on top */
  {
    const g = new THREE.Group();
    g.add(at(box(40, 12, 40, dark), 0, -11.5, 0));
    g.add(box(34, 14, 34, dark));
    g.add(at(merlons(34, 14, 34, dark, 2.6), 0, 0, 0));
    g.add(at(box(18, 34, 18, dark), 0, 14, 0));
    g.add(at(cyl(5, 9, 10, dark, 6), 0, 48, 0));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const sp = new THREE.Mesh(new THREE.ConeGeometry(1.8, 18, 6), M("darkStone"));
      sp.position.set(Math.cos(a) * 20, 23, Math.sin(a) * 20);
      sp.rotation.z = Math.cos(a) * 0.25;
      sp.rotation.x = -Math.sin(a) * 0.25;
      g.add(sp);
    }
    for (const x of [-6, 6]) g.add(at(box(5, 22, 0.4, crimson), x, 20, 9.3));
    g.add(at(box(6, 20, 0.4, crimson), 0, 0, 17.3));
    const fire = new THREE.Mesh(new THREE.SphereGeometry(3, 12, 10), glowM(0xff6a3a)); fire.position.set(0, 60, 0); g.add(fire); nightLights.push(fire);
    g.add(windows(nightLights, 2, 2, 30, 9.05, 10, 0xff7a40));
    place(g, 740, 410, -0.3);
  }

  /* Piltover: brass towers with glass domes and hextech crystals, a great cog */
  {
    const g = new THREE.Group();
    const crystal = new THREE.MeshPhysicalMaterial({ color: 0x7fe0ee, emissive: 0x1f6a78, roughness: 0.05, transmission: 0.4, thickness: 2, clearcoat: 1 });
    const glass = new THREE.MeshPhysicalMaterial({ color: 0xbfe9f0, roughness: 0.05, metalness: 0.1, transmission: 0.6, thickness: 1, transparent: true, opacity: 0.8 });
    // a stepped stone plinth sunk into the ground
    g.add(at(box(56, 16, 56, M("stone")), 0, -14, 0));
    g.add(box(48, 4, 48, white));
    const towers: [number, number, number, number][] = [[0, 0, 52, 6], [17, 9, 34, 4.5], [-15, 11, 30, 4.5], [7, -17, 26, 4], [-10, -13, 40, 5]];
    for (const [x, z, h, r] of towers) {
      g.add(at(cyl(r, r * 1.15, h, white, 18), x, 4, z));
      for (const k of [0.35, 0.7, 0.98]) g.add(at(cyl(r * 1.12, r * 1.12, 1.2, brass, 18), x, 4 + h * k - 0.6, z));
      const dome = new THREE.Mesh(new THREE.SphereGeometry(r * 1.05, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), glass);
      dome.position.set(x, 4 + h, z);
      g.add(dome);
      const c = new THREE.Mesh(new THREE.OctahedronGeometry(r * 0.55), crystal);
      c.position.set(x, 4 + h + r * 0.6, z);
      c.scale.y = 1.6;
      g.add(c);
      nightLights.push(c);
      g.add(windows(nightLights, 2, 1.4, 4 + h * 0.55, 0, r * 1.2, 0x9fe8ff).translateX(x).translateZ(z + r + 0.1));
    }
    const cog = new THREE.Mesh(new THREE.TorusGeometry(7, 1.3, 8, 24), brass);
    cog.position.set(0, 38, 6.5);
    g.add(cog);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      g.add(at(box(1.6, 1.6, 1.4, brass), Math.cos(a) * 8.6, 37.2 + Math.sin(a) * 8.6, 6.5));
    }
    place(g, 1135, 505, 0.4);
  }

  /* Ionia: a five-tier pagoda with flared roofs, a red gate on the road */
  {
    const g = new THREE.Group();
    g.add(box(18, 2, 18, stone));
    let y = 2;
    for (let i = 0; i < 5; i++) {
      const w = 15 - i * 2.2;
      g.add(at(box(w * 0.62, 5, w * 0.62, M("stucco")), 0, y, 0));
      for (const [cx, cz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(at(cyl(0.35, 0.35, 5, red, 6), cx * w * 0.31, y, cz * w * 0.31));
      g.add(at(flaredRoof(w, 3.4, red), 0, y + 4.6, 0));
      y += 7.2;
    }
    g.add(at(cyl(0.25, 0.4, 8, gold, 8), 0, y, 0));
    for (let i = 0; i < 4; i++) g.add(at(new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.2, 6, 12), gold), 0, y + 2 + i * 1.4, 0));
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(1.3, 10, 8), glowM(0xffb36b)); lamp.position.set(7, 3.5, 7); g.add(lamp); nightLights.push(lamp);
    place(g, 470, 600, 0.3);
    const r = routeAt(0.26);
    const gate = new THREE.Group();
    const lacq = lam(0xb3261e);
    for (const sx of [-7, 7]) gate.add(at(cyl(0.9, 1, 14, lacq, 10), sx, 0, 0));
    const top = new THREE.Mesh(new THREE.BoxGeometry(24, 1.4, 2.4), lam(0x1c1716));
    top.position.y = 14.6;
    const tp = top.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < tp.count; i++) if (Math.abs(tp.getX(i)) > 11) tp.setY(i, tp.getY(i) + 1.2);
    top.geometry.computeVertexNormals();
    gate.add(top);
    gate.add(at(box(18, 1.1, 1.6, lacq), 0, 11, 0));
    place(gate, r.x, r.y, Math.atan2(r.nx, r.ny));
  }

  /* Targon: the star altar at the summit */
  {
    const g = new THREE.Group();
    g.add(cyl(11, 13, 2, stone, 8));
    g.add(at(cyl(8, 9, 2, stone, 8), 0, 2, 0));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      g.add(at(cyl(0.8, 1, 10, white, 8), Math.cos(a) * 8, 4, Math.sin(a) * 8));
    }
    g.add(at(cyl(1.2, 2.6, 26, gold, 4), 0, 4, 0));
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(4.2, 0), new THREE.MeshStandardMaterial({ color: 0xfff1c4, emissive: 0xffd88a, emissiveIntensity: 0.6, metalness: 0.4, roughness: 0.2 }));
    star.position.y = 39;
    star.scale.set(1, 1.7, 1);
    g.add(star);
    nightLights.push(star);
    const r = routeAt(1);
    place(g, r.x, r.y);
  }

  /* Freljord: ice spikes around a timber long hall */
  {
    const g = new THREE.Group();
    for (let i = 0; i < 11; i++) {
      const a = i * 2.4, rr = 12 + (i % 3) * 9, hh = 14 + (i * 7) % 22;
      const sp = new THREE.Mesh(new THREE.ConeGeometry(2.6 + (i % 2) * 1.6, hh, 6), ice);
      sp.position.set(Math.cos(a) * rr, hh / 2 - 1, Math.sin(a) * rr);
      sp.rotation.z = Math.cos(a * 3) * 0.22;
      g.add(sp);
    }
    g.add(box(20, 8, 11, wood));
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 8.5, 9, 4, 1), M("roofSlate"));
    roof.rotation.y = Math.PI / 4; roof.scale.set(1.45, 1, 0.75); roof.position.y = 12.5;
    g.add(roof);
    const door = new THREE.Mesh(new THREE.PlaneGeometry(3, 4.5), lam(0x201812)); door.position.set(0, 2.25, 5.55); g.add(door);
    g.add(windows(nightLights, 1, 1.4, 5, 5.56, 10, 0xffb86b));
    place(g, 620, 160);
  }

  /* Shurima: a great pyramid with obelisks */
  {
    const g = new THREE.Group();
    g.add(at(box(80, 10, 80, sandstone), 0, -9.5, 0));
    for (let i = 0; i < 9; i++) g.add(at(box(78 - i * 8.6, 4.4, 78 - i * 8.6, sandstone), 0, i * 4.4, 0));
    g.add(at(box(6, 4, 6, gold), 0, 39.6, 0));
    for (const sx of [-1, 1]) {
      g.add(at(cyl(1.6, 2.6, 24, sandstone, 4), sx * 50, 0, 34));
      g.add(at(cone(2, 3, gold, 4), sx * 50, 24, 34));
    }
    g.add(at(box(10, 12, 3, sandstone), 0, 0, 40));
    place(g, 1330, 820, 0.1);
  }

  /* Ixtal: a stepped jungle temple with a stair */
  {
    const g = new THREE.Group();
    g.add(at(box(40, 10, 40, jade), 0, -9.5, 0));
    for (let i = 0; i < 6; i++) g.add(at(box(38 - i * 6, 5, 38 - i * 6, jade), 0, i * 5, 0));
    g.add(at(box(8, 7, 8, jade), 0, 30, 0));
    g.add(at(cone(5.5, 5, M("roofSlate"), 4), 0, 37, 0));
    const stair = new THREE.Mesh(new THREE.BoxGeometry(7, 30, 26), stone);
    stair.rotation.x = 0.95; stair.position.set(0, 12, 16);
    g.add(stair);
    place(g, 1070, 880, 0.5);
  }

  /* Shadow Isles: ruined black spires */
  {
    const g = new THREE.Group();
    const ruin = M("darkStone");
    for (const [x, z, h] of [[0, 0, 36], [12, 6, 22], [-10, 8, 18], [4, -12, 14], [-6, -6, 10]] as const) {
      const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 4.4, h, 6), ruin);
      sp.position.set(x, h / 2, z); sp.rotation.z = (x % 7) * 0.03;
      g.add(sp);
    }
    g.add(at(box(20, 6, 3, ruin), 2, 0, 12));
    place(g, 66, 972);
  }

  /* Bilgewater: wooden docks with posts and crates */
  {
    const g = new THREE.Group();
    g.add(at(box(60, 1.2, 7, wood), 0, 0.6, 0));
    for (const x of [-20, 0, 20]) g.add(at(box(5, 1.2, 26, wood), x, 0.6, 14));
    for (const x of [-28, -10, 10, 28]) for (const z of [3.5, 26]) g.add(at(cyl(0.7, 0.7, 6, wood, 6), x * 0.71, -3, z));
    for (const [x, z] of [[-14, 0], [-11, 1.5], [12, -1]]) g.add(at(box(2.6, 2.6, 2.6, wood), x, 1.2, z));
    place(g, 238, 846, 0);
  }

  /* ---------------- Easter eggs ---------------- */
  const eggObj: Record<string, THREE.Object3D> = {};
  // Baron pit: purple crater stones + a tentacle-ish arc
  {
    const g = new THREE.Group();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      g.add(at(box(4, 3 + (i % 3), 4, lam(0x5b4a6a)), Math.cos(a) * 22, -1, Math.sin(a) * 22));
    }
    const arc = new THREE.Mesh(new THREE.TorusGeometry(8, 1.6, 6, 16, Math.PI), violet);
    arc.position.y = 2; arc.rotation.y = 0.7;
    g.add(arc);
    eggObj.baron = g;
  }
  // Dragon pit: stones + a small horned silhouette
  {
    const g = new THREE.Group();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      g.add(at(box(4, 3 + (i % 2), 4, lam(0x7a6a52)), Math.cos(a) * 22, -1, Math.sin(a) * 22));
    }
    const body = new THREE.Mesh(new THREE.SphereGeometry(4, 10, 8), lam(0x9ab0bc)); body.scale.set(1.6, 0.8, 1); body.position.y = 2.5; g.add(body);
    for (const s of [-1, 1]) { const w = new THREE.Mesh(new THREE.ConeGeometry(2, 8, 3), lam(0x9ab0bc)); w.rotation.z = s * 1.2; w.position.set(0, 5, s * 3); g.add(w); }
    eggObj.dragon = g;
  }
  // Poros
  {
    const g = new THREE.Group();
    const fur = new THREE.MeshStandardMaterial({ color: 0xf6f3ee, roughness: 1 });
    for (const [x, z, s] of [[0, 0, 1], [6, 3, 0.8], [-5, 4, 0.7]] as const) {
      const p = new THREE.Mesh(new THREE.SphereGeometry(2.4 * s, 12, 10), fur); p.position.set(x, 2.2 * s, z); g.add(p);
      for (const e of [-0.9, 0.9]) { const h = new THREE.Mesh(new THREE.ConeGeometry(0.5 * s, 1.6 * s, 6), lam(0xdcc9a8)); h.position.set(x + e * s, 4.4 * s, z); h.rotation.z = -e * 0.5; g.add(h); }
      const tongue = new THREE.Mesh(new THREE.SphereGeometry(0.6 * s, 6, 6), lam(0xe57a8a)); tongue.position.set(x, 1.6 * s, z + 2.2 * s); g.add(tongue);
    }
    eggObj.poros = g;
  }
  // Mushrooms
  {
    const g = new THREE.Group();
    for (const [x, z] of [[0, 0], [5, 2], [-3, 5], [2, -5], [-6, -2]]) {
      g.add(at(cyl(0.5, 0.6, 2.2, lam(0xefe6d4), 6), x, 0, z));
      const cap = new THREE.Mesh(new THREE.SphereGeometry(1.6, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), lam(0xc23a2e)); cap.position.set(x, 2.1, z); g.add(cap);
    }
    eggObj.mushrooms = g;
  }
  // Galleon
  {
    const g = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(34, 7, 11), wood); hull.position.y = 2; g.add(hull);
    const bow = new THREE.Mesh(new THREE.ConeGeometry(5.5, 10, 4), wood); bow.rotation.z = -Math.PI / 2; bow.rotation.x = Math.PI / 4; bow.position.set(21.5, 2.5, 0); g.add(bow);
    for (const x of [-8, 6]) {
      g.add(at(cyl(0.6, 0.7, 28, wood, 6), x, 4, 0));
      const sail = new THREE.Mesh(new THREE.PlaneGeometry(2, 15), lam(0xe9dfc8)); sail.material.side = THREE.DoubleSide; sail.scale.x = 7; sail.position.set(x, 20, 0); sail.rotation.y = Math.PI / 2; g.add(sail);
    }
    g.add(at(box(2, 3, 0.2, lam(0xe68a2e)), -8, 32, 0));
    eggObj.ship = g;
  }
  // Control ward
  {
    const g = new THREE.Group();
    g.add(cyl(0.6, 0.9, 4, dark, 6));
    const eye = new THREE.Mesh(new THREE.SphereGeometry(1.6, 10, 8), new THREE.MeshStandardMaterial({ color: 0xff4f8b, emissive: 0x6a1030 })); eye.position.y = 5; g.add(eye); nightLights.push(eye);
    eggObj.ward = g;
  }
  // Sword in the stone
  {
    const g = new THREE.Group();
    g.add(at(box(8, 4, 7, stone), 0, 0, 0));
    g.add(at(box(1.4, 16, 0.4, lam(0xd6dde4)), 0, 3, 0));
    g.add(at(box(7, 1, 1, gold), 0, 18, 0));
    g.add(at(cyl(0.6, 0.6, 4, wood, 6), 0, 18.5, 0));
    eggObj.sword = g;
  }
  // Sun disc floating over the pyramid
  {
    const g = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.TorusGeometry(14, 1.6, 8, 32), new THREE.MeshStandardMaterial({ color: 0xf0c45a, emissive: 0x4a3608 }));
    ring.position.set(-48, 62, 24);
    g.add(ring);
    const core = new THREE.Mesh(new THREE.CircleGeometry(9, 24), new THREE.MeshStandardMaterial({ color: 0xffe08a, emissive: 0x6b4c10, side: THREE.DoubleSide }));
    core.position.copy(ring.position);
    g.add(core);
    nightLights.push(core);
    eggObj.disc = g;
  }
  // Void crystals
  {
    const g = new THREE.Group();
    for (let i = 0; i < 7; i++) {
      const a = i * 0.9, rr = 6 + i * 3;
      const c = new THREE.Mesh(new THREE.OctahedronGeometry(3 + (i % 3) * 2), violet);
      c.scale.y = 2.4; c.position.set(Math.cos(a) * rr, 5 + (i % 3) * 2, Math.sin(a) * rr); c.rotation.z = Math.sin(a) * 0.5;
      g.add(c);
      nightLights.push(c);
    }
    eggObj.void = g;
  }
  // Green lantern on the Shadow Isles
  {
    const g = new THREE.Group();
    g.add(cyl(0.3, 0.3, 8, dark, 6));
    const l = new THREE.Mesh(new THREE.OctahedronGeometry(1.8), new THREE.MeshStandardMaterial({ color: 0x6dffb0, emissive: 0x1a7a4a })); l.position.y = 9; g.add(l); nightLights.push(l);
    eggObj.lantern = g;
  }

  const hits: THREE.Mesh[] = [];
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  for (const e of EGGS) {
    const o = eggObj[e.id];
    if (!o) continue;
    const off: Record<string, Pt> = { disc: [0, 0] };
    o.scale.setScalar(1.25);
    placeRaw(o, e.x + (off[e.id]?.[0] ?? 0), e.y + (off[e.id]?.[1] ?? 0), e.id === "ship" ? 2.2 : 0);
    const hit = new THREE.Mesh(new THREE.SphereGeometry(e.id === "disc" ? 30 : 20, 8, 6), hitMat);
    hit.position.copy(o.position);
    hit.position.y += e.id === "disc" ? 78 : 8;
    if (e.id === "disc") hit.position.x -= 60, hit.position.z += 30;
    hit.userData.egg = e.id;
    scene.add(hit);
    hits.push(hit);
  }
  return { hits, nightLights };
}
