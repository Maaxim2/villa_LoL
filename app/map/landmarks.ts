/**
 * Region landmarks (small hand-built models, all original shapes) and the hidden easter eggs.
 * Every egg gets an invisible, generous hit sphere so it is easy to tap once found.
 */
import * as THREE from "three";
import { ELO_SUMMIT } from "../../lib/elo";
import { lands, position, WORLD } from "./trail";
import { mat } from "./materials";
import { addLantern } from "./lanterns";
import { observatory } from "./piltover";
import { alpineTown, demacia, districts, harbour, ionia, noxus } from "./cities";
import type { Terrain } from "./terrain";
import { secrets } from "./secrets";

export interface Egg { id: string; title: string; text: string; x: number; y: number }

export const EGGS: Egg[] = Object.entries(secrets).map(([id, e]) => ({ id, ...e }));

type Place = (o: THREE.Object3D, x: number, y: number, rot?: number) => THREE.Object3D;

const M = mat;
const box = (w: number, h: number, d: number, m: THREE.Material) => { const g = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); g.position.y = h / 2; return g; };
const cyl = (r1: number, r2: number, h: number, m: THREE.Material, seg = 16) => { const g = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg), m); g.position.y = h / 2; return g; };
const at = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number) => { o.position.x += x; o.position.y += y; o.position.z += z; return o; };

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
export interface Landmarks { hits: THREE.Mesh[]; nightLights: THREE.Mesh[]; galleon:THREE.Group }

export function addLandmarks(scene: THREE.Scene, placeRaw: Place, terrain: Terrain): Landmarks {
  // The models and the region labels use the same anchors.
  function capital(g: THREE.Group, id: string, scale: number, turn: number) {
    const { x, y } = lands.find(l => l.id === id)!;
    g.scale.setScalar(scale);
    placeRaw(g,x,y,turn);
  }
  const nightLights: THREE.Mesh[] = [];
  const paints = new Map<number, THREE.MeshStandardMaterial>();
  const lam = (color:number) => {
    if (!paints.has(color)) paints.set(color,new THREE.MeshStandardMaterial({color,roughness:.8}));
    return paints.get(color)!;
  };
  const starlight = new THREE.MeshStandardMaterial({ color:0xffebad, emissive:0xffebad, emissiveIntensity:.9 });

  const white = M("whiteStone"), gold = M("gold"), dark = M("darkStone"), crimson = M("crimson");
  const stone = M("stone"), wood = M("wood");
  const violet = new THREE.MeshStandardMaterial({ color:0x8a46c0, emissive:0x2a0c3a, roughness:.15, metalness:.1 });

  capital(demacia(nightLights), "demacia", 1.08, -.22);
  capital(noxus(nightLights), "noxus", 1.12, -.18);
  capital(observatory(nightLights), "piltover", 1.1, -.21);
  const lower = districts(terrain,nightLights);
  lower.position.set(-WORLD.w/2,0,-WORLD.h/2);
  scene.add(lower);
  capital(ionia(nightLights), "ionia", 1, .27);
  capital(harbour(terrain,nightLights), "bilgewater", 1, 0);
  capital(alpineTown(terrain,nightLights), "targon", 1, 0);
  {
    const r = position(1100);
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
    gate.scale.setScalar(2.1);
    placeRaw(gate, r.x, r.y, 1.24);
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
    for(const angle of [0,Math.PI/2,Math.PI/4,-Math.PI/4]) {
      const point = new THREE.Mesh(new THREE.OctahedronGeometry(1.4),starlight);
      point.scale.y = angle === 0 || angle === Math.PI/2 ? 11 : 6;
      point.rotation.set(-.65,0,angle);
      point.position.copy(star.position);
      g.add(point);
    }
    nightLights.push(star);
    const r = position(ELO_SUMMIT);
    g.scale.setScalar(1.6);
    placeRaw(g, r.x, r.y);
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
    // Taper the hull below the waterline and raise the stern.
    const planks = new THREE.BoxGeometry(41,8,12,16,2,2);
    const p = planks.attributes.position;
    for(let i=0; i<p.count; i++) {
      const u = p.getX(i)/20.5, v = (p.getY(i)+4)/8;
      p.setY(i,p.getY(i)+Math.pow(u,4)*2.1*v);
      p.setZ(i,p.getZ(i)*(.62+.38*v)*(1-Math.pow(u,4)*(u>0 ? .98 : .4)));
    }
    planks.computeVertexNormals();
      const hull = at(new THREE.Mesh(planks,wood),0,1.1,0);
      hull.name = "deck";
      g.add(hull);
    const lines:number[]=[];
    for(const sign of [-1,1]){
      for(const x of [-7,6]) {
        const top=x<0?31:26;
        for(const offset of [-4,0,4]) lines.push(x,top,0,x+offset,4.8,sign*5.45);
        lines.push(x,top-2,0,x<0?-19:26,x<0?7:9,0);
      }
      for(const height of [3.8,5.1]){
        const trim=[];
        for(let i=0;i<=20;i++){
          const u=i/10-1, a=u**4;
          trim.push(new THREE.Vector3(u*20.5,height+a*2.1,sign*6.03*(1-(5.1-height)*.047)*(1-a*(u>0?.98:.4))));
        }
        g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(trim),24,.17,4),gold));
      }
    }
    lines.push(-7,31,0,6,26,0);
    const cords=new THREE.BufferGeometry();
    cords.setAttribute("position",new THREE.Float32BufferAttribute(lines,3));
    g.add(new THREE.LineSegments(cords,new THREE.LineBasicMaterial({color:0x49332b,transparent:true,opacity:.84})));
    const bowsprit=at(cyl(.19,.32,11,wood,6),21,1.7,0);
    bowsprit.rotation.z=-1.24;
    g.add(bowsprit);
      const cabin = at(box(7,3,8,wood),-14,4.7,0);
      cabin.name = "deck";
      g.add(cabin);
    g.add(windows(nightLights,3,1.1,6.1,4.1,6).translateX(-14));
    const canvas = lam(0xe4cfa1);
    canvas.side = THREE.DoubleSide;
    for (const x of [-7,6]) {
      const tall = x<0 ? 1 : .82;
        const mast = at(cyl(.35,.65,28*tall,wood,6),x,4,0);
        mast.name = "deck";
        g.add(mast);
      for(const row of [0,1]) {
        const w = 12.4-row*2, h = 9*tall;
        const cloth = new THREE.PlaneGeometry(w,h,9,7);
        const pos = cloth.attributes.position;
        for(let i=0; i<pos.count; i++) {
          const u = pos.getX(i)*2/w, v = pos.getY(i)*2/h;
          pos.setZ(i,(1-v*v)*2.2 + (1-u*u)*.8);
          pos.setX(i,pos.getX(i)*(1-v*.13));
          pos.setY(i,pos.getY(i)-(1-u*u)*.66);
        }
        cloth.computeVertexNormals();
        const sail = new THREE.Mesh(cloth,canvas);
        sail.position.set(x,5+(10.6+10*row)*tall,.4);
        sail.rotation.y = -.22;
        g.add(sail);
        const yard = box(w+.55,.45,.5,wood);
        yard.rotation.y = sail.rotation.y;
        g.add(at(yard,x,sail.position.y+h*.5,.4));
      }
    }
    g.add(at(box(5,2,.22,crimson),-9.5,30,0));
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
  // Sun disc on the northern reef
  {
    const g = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.TorusGeometry(14, 1.6, 8, 32), new THREE.MeshStandardMaterial({ color: 0xf0c45a, emissive: 0x4a3608 }));
    ring.position.set(0, 20, 0);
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
    addLantern(l,0,0,0,l.material.emissive);
    eggObj.lantern = g;
  }

  const hits: THREE.Mesh[] = [];
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  for (const e of EGGS) {
    const o = eggObj[e.id];
    if (!o) continue;
    o.scale.setScalar(e.id === "ship" ? 2.3 : e.id === "dragon" || e.id === "baron" ? .68 : 1.55);
    placeRaw(o, e.x, e.y, e.id === "ship" ? .43 : 0);
    const hit = new THREE.Mesh(new THREE.SphereGeometry(e.id === "ship" ? 46 : 26, 8, 6), hitMat);
    hit.position.copy(o.position);
    hit.position.y += e.id === "disc" ? 30 : 10;
    hit.userData.egg = e.id;
    scene.add(hit);
    hits.push(hit);
  }
  return { hits, nightLights, galleon:eggObj.ship as THREE.Group };
}
