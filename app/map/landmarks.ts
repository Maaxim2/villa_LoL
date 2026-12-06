/**
 * Region landmarks (small hand-built models, all original shapes) and the hidden easter eggs.
 * Every egg gets an invisible, generous hit sphere so it is easy to tap once found.
 */
import * as THREE from "three";
import { BARON_PIT, DRAGON_PIT, routeAt, type Pt } from "./terrain";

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

const lam = (c: number, emissive = 0) => new THREE.MeshLambertMaterial({ color: c, emissive });
const box = (w: number, h: number, d: number, m: THREE.Material) => { const g = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); g.position.y = h / 2; return g; };
const cyl = (r1: number, r2: number, h: number, m: THREE.Material, seg = 10) => { const g = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg), m); g.position.y = h / 2; return g; };
const at = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number) => { o.position.x += x; o.position.y += y; o.position.z += z; return o; };

export interface Landmarks { hits: THREE.Mesh[]; nightLights: THREE.Mesh[] }

export function addLandmarks(scene: THREE.Scene, place: Place): Landmarks {
  const nightLights: THREE.Mesh[] = [];
  const glow = (c: number) => { const m = new THREE.MeshBasicMaterial({ color: c }); return m; };

  const white = lam(0xece6d8), blueRoof = lam(0x3d5f9c), gold = lam(0xd8b25a), dark = lam(0x2a2628), crimson = lam(0x8e1f22);
  const brass = lam(0xb98a4a), stone = lam(0xb9ae9a), sandstone = lam(0xd9bb84), jade = lam(0x6f8f78), wood = lam(0x6b4a33);
  const ice = new THREE.MeshLambertMaterial({ color: 0xbfe3f2, transparent: true, opacity: 0.92 }), red = lam(0xb2392e), violet = lam(0x7a3fa0, 0x2a0c3a);

  /* Demacia: white keep, blue cone roofs, a ring of walls */
  {
    const g = new THREE.Group();
    g.add(box(22, 22, 22, white));
    g.add(at(new THREE.Mesh(new THREE.ConeGeometry(17, 14, 4), blueRoof), 0, 29, 0));
    for (const [x, z] of [[-26, -26], [26, -26], [-26, 26], [26, 26]]) {
      g.add(at(cyl(5, 5.6, 18, white), x, 0, z));
      g.add(at(new THREE.Mesh(new THREE.ConeGeometry(6.6, 11, 10), blueRoof), x, 23.5, z));
    }
    for (const [x, z, w, d] of [[0, -26, 52, 3], [0, 26, 52, 3], [-26, 0, 3, 52], [26, 0, 3, 52]]) g.add(at(box(w, 9, d, white), x, 0, z));
    g.add(at(box(0.8, 10, 0.8, gold), 0, 36, 0));
    g.add(at(box(6, 3.5, 0.4, lam(0x2b4c8a)), 3, 42, 0));
    const win = new THREE.Mesh(new THREE.PlaneGeometry(4, 5), glow(0xffd28a)); win.position.set(0, 12, 11.1); g.add(win); nightLights.push(win);
    place(g, 610, 735, 0.2);
  }

  /* Noxus: a black fortress with crimson banners and spikes */
  {
    const g = new THREE.Group();
    g.add(box(30, 16, 30, dark));
    g.add(at(box(16, 30, 16, dark), 0, 16, 0));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const sp = new THREE.Mesh(new THREE.ConeGeometry(2.4, 16, 6), dark);
      sp.position.set(Math.cos(a) * 18, 22, Math.sin(a) * 18);
      g.add(sp);
    }
    for (const x of [-9, 9]) g.add(at(box(5, 14, 0.6, crimson), x, 18, 15.4));
    const fire = new THREE.Mesh(new THREE.SphereGeometry(2.6, 10, 8), glow(0xff6a3a)); fire.position.set(0, 48, 0); g.add(fire); nightLights.push(fire);
    g.add(at(cyl(1, 1.6, 2, dark), 0, 46, 0));
    place(g, 740, 410, -0.3);
  }

  /* Piltover: brass towers topped with hextech crystals */
  {
    const g = new THREE.Group();
    const crystal = new THREE.MeshLambertMaterial({ color: 0x7fe0ee, emissive: 0x1f6a78 });
    const towers: [number, number, number][] = [[0, 0, 46], [16, 8, 32], [-14, 10, 28], [6, -16, 24], [-8, -12, 36]];
    for (const [x, z, h] of towers) {
      g.add(at(cyl(4.5, 5.5, h, brass, 12), x, 0, z));
      g.add(at(cyl(5.8, 5.8, 2, gold, 12), x, h - 6, z));
      const c = new THREE.Mesh(new THREE.OctahedronGeometry(3.4), crystal);
      c.position.set(x, h + 4, z);
      g.add(c);
      nightLights.push(c);
    }
    g.add(box(42, 4, 42, stone));
    // a cog on the big tower
    const cog = new THREE.Mesh(new THREE.TorusGeometry(6.5, 1.1, 6, 12), gold);
    cog.position.set(0, 30, 5.6);
    g.add(cog);
    place(g, 1135, 505, 0.4);
  }

  /* Ionia: a pagoda and a red gate on the road */
  {
    const g = new THREE.Group();
    let y = 0;
    for (let i = 0; i < 4; i++) {
      const w = 15 - i * 2.6;
      g.add(at(box(w * 0.7, 5, w * 0.7, lam(0xe8dcc6)), 0, y, 0));
      const roof = new THREE.Mesh(new THREE.ConeGeometry(w * 0.85, 3.6, 4, 1, true), red);
      roof.rotation.y = Math.PI / 4;
      roof.position.y = y + 6.4;
      g.add(roof);
      y += 6.6;
    }
    g.add(at(box(0.6, 6, 0.6, gold), 0, y, 0));
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(1.4, 8, 6), glow(0xffb36b)); lamp.position.set(5, 3, 5); g.add(lamp); nightLights.push(lamp);
    place(g, 470, 600, 0.3);
    const r = routeAt(0.26);
    const gate = new THREE.Group();
    for (const s of [-7, 7]) gate.add(at(cyl(0.8, 0.8, 14, red, 8), s, 0, 0));
    gate.add(at(box(22, 1.4, 2.2, dark), 0, 14, 0));
    gate.add(at(box(17, 1.1, 1.6, red), 0, 10.5, 0));
    place(gate, r.x, r.y, Math.atan2(r.nx, r.ny));
  }

  /* Targon: the summit's star altar */
  {
    const g = new THREE.Group();
    g.add(cyl(10, 12, 3, stone, 8));
    g.add(at(cyl(1.4, 2.8, 24, gold, 4), 0, 3, 0));
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(4.5, 0), new THREE.MeshLambertMaterial({ color: 0xfff1c4, emissive: 0x6b5a2a }));
    star.position.y = 36;
    star.scale.set(1, 1.6, 1);
    g.add(star);
    nightLights.push(star);
    const r = routeAt(1);
    place(g, r.x, r.y);
  }

  /* Freljord: ice spikes and a frozen hall */
  {
    const g = new THREE.Group();
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4, rr = 8 + (i % 3) * 9, hh = 14 + (i * 7) % 20;
      const sp = new THREE.Mesh(new THREE.ConeGeometry(3 + (i % 2) * 1.5, hh, 5), ice);
      sp.position.set(Math.cos(a) * rr, hh / 2 - 1, Math.sin(a) * rr);
      sp.rotation.z = (Math.cos(a * 3) * 0.25);
      g.add(sp);
    }
    g.add(box(16, 9, 12, lam(0x8a7660)));
    const roof = new THREE.Mesh(new THREE.ConeGeometry(12, 8, 4), lam(0xe6eef2)); roof.rotation.y = Math.PI / 4; roof.position.y = 13; roof.scale.z = 0.7; g.add(roof);
    place(g, 620, 160);
  }

  /* Shurima: a pyramid */
  {
    const g = new THREE.Group();
    const pyr = new THREE.Mesh(new THREE.ConeGeometry(40, 36, 4), sandstone);
    pyr.rotation.y = Math.PI / 4; pyr.position.y = 18;
    g.add(pyr);
    for (const s of [-1, 1]) g.add(at(box(6, 18, 6, sandstone), s * 46, 0, 30));
    place(g, 1330, 820, 0.1);
  }

  /* Ixtal: a stepped jungle temple */
  {
    const g = new THREE.Group();
    for (let i = 0; i < 5; i++) g.add(at(box(34 - i * 6, 5, 34 - i * 6, jade), 0, i * 5, 0));
    g.add(at(box(6, 6, 6, lam(0x4f6c58)), 0, 25, 0));
    place(g, 1070, 880, 0.5);
  }

  /* Shadow Isles: ruined black spires */
  {
    const g = new THREE.Group();
    const ruin = lam(0x2c3330);
    for (const [x, z, h] of [[0, 0, 34], [12, 6, 22], [-10, 8, 18], [4, -12, 14]] as const) {
      const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 4.4, h, 5), ruin);
      sp.position.set(x, h / 2, z); sp.rotation.z = (x % 7) * 0.02;
      g.add(sp);
    }
    place(g, 66, 972);
  }

  /* Bilgewater: wooden docks by the villa */
  {
    const g = new THREE.Group();
    g.add(at(box(60, 1.2, 7, wood), 0, 0.6, 0));
    for (const x of [-20, 0, 20]) g.add(at(box(5, 1.2, 26, wood), x, 0.6, 14));
    for (const x of [-28, -10, 10, 28]) g.add(at(cyl(0.8, 0.8, 5, wood, 6), x, -2, 3.5));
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
    const fur = lam(0xf4f1ec);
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
    const eye = new THREE.Mesh(new THREE.SphereGeometry(1.6, 10, 8), new THREE.MeshLambertMaterial({ color: 0xff4f8b, emissive: 0x6a1030 })); eye.position.y = 5; g.add(eye); nightLights.push(eye);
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
    const ring = new THREE.Mesh(new THREE.TorusGeometry(14, 1.6, 8, 32), new THREE.MeshLambertMaterial({ color: 0xf0c45a, emissive: 0x4a3608 }));
    ring.position.set(-60, 70, 30);
    g.add(ring);
    const core = new THREE.Mesh(new THREE.CircleGeometry(9, 24), new THREE.MeshLambertMaterial({ color: 0xffe08a, emissive: 0x6b4c10, side: THREE.DoubleSide }));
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
    const l = new THREE.Mesh(new THREE.OctahedronGeometry(1.8), new THREE.MeshLambertMaterial({ color: 0x6dffb0, emissive: 0x1a7a4a })); l.position.y = 9; g.add(l); nightLights.push(l);
    eggObj.lantern = g;
  }

  const hits: THREE.Mesh[] = [];
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  for (const e of EGGS) {
    const o = eggObj[e.id];
    if (!o) continue;
    const off: Record<string, Pt> = { disc: [0, 0] };
    place(o, e.x + (off[e.id]?.[0] ?? 0), e.y + (off[e.id]?.[1] ?? 0), e.id === "ship" ? 2.2 : 0);
    const hit = new THREE.Mesh(new THREE.SphereGeometry(e.id === "disc" ? 30 : 20, 8, 6), hitMat);
    hit.position.copy(o.position);
    hit.position.y += e.id === "disc" ? 70 : 6;
    if (e.id === "disc") hit.position.x -= 60, hit.position.z += 30;
    hit.userData.egg = e.id;
    scene.add(hit);
    hits.push(hit);
  }
  return { hits, nightLights };
}
