/** Models under the projected encounter seals and at the special mode stops. */
import * as THREE from "three";
import { mat } from "./materials";

export interface Spot3D { id: string; x: number; y: number; kind: "champion" | "mode"; mode?: string; champ?: string }
type Place = (o: THREE.Object3D, x: number, y: number, rot?: number) => THREE.Object3D;

const std = (color: number, o: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...o });
const mesh = (g: THREE.BufferGeometry, m: THREE.Material, y = 0) => { const o = new THREE.Mesh(g, m); o.position.y = y; return o; };
const box = (w: number, h: number, d: number, m: THREE.Material, y = 0) => mesh(new THREE.BoxGeometry(w, h, d), m, y + h / 2);
const cyl = (r1: number, r2: number, h: number, m: THREE.Material, y = 0, seg = 16) => mesh(new THREE.CylinderGeometry(r1, r2, h, seg), m, y + h / 2);

/** Hexagonal stone pedestal with a brass band. */
function pedestal() {
  const g = new THREE.Group();
  g.add(cyl(9, 10, 3, mat("darkStone"), 0, 6));
  g.add(cyl(7.4, 8.2, 4, mat("stone"), 3, 6));
  g.add(cyl(7.7, 7.7, 0.8, mat("brass"), 6.2, 6));
  return g;
}

/** Paper lanterns on posts around a small shrine: "theme" (Ionia). */
function lanternShrine(lights: THREE.Mesh[]) {
  const g = new THREE.Group();
  g.add(box(14, 2, 14, mat("stone")));
  g.add(box(9, 8, 9, mat("crimson"), 2));
  const roof = mesh(new THREE.ConeGeometry(9.5, 6, 4), mat("roofRed"), 13);
  roof.rotation.y = Math.PI / 4;
  g.add(roof);
  const paper = std(0xffc778, { emissive: 0xff9a3a, emissiveIntensity: 0.5, roughness: 0.9 });
  for (const [x, z] of [[-10, -10], [10, -10], [-10, 10], [10, 10]]) {
    g.add(cyl(0.4, 0.5, 12, mat("wood"), 0, 6).translateX(x).translateZ(z));
    const l = mesh(new THREE.SphereGeometry(1.9, 12, 8), paper, 13);
    l.scale.y = 1.3;
    l.position.x = x;
    l.position.z = z;
    g.add(l);
    lights.push(l);
  }
  return g;
}

/** Two dark obelisks face to face, crossed blades between them: "draft" (Noxus arena). */
function arena(lights: THREE.Mesh[]) {
  const g = new THREE.Group();
  g.add(cyl(15, 16, 2, mat("darkStone"), 0, 24));
  g.add(cyl(12.5, 12.5, 0.4, std(0x5a1a1a, { roughness: 0.95 }), 2, 24));
  for (const s of [-1, 1]) {
    const ob = mesh(new THREE.CylinderGeometry(1.1, 2.6, 16, 4), mat("darkStone"), 10);
    ob.position.x = s * 10;
    ob.rotation.y = Math.PI / 4;
    g.add(ob);
    const cap = mesh(new THREE.OctahedronGeometry(1.8), std(0xd23a2a, { emissive: 0x7a1010, emissiveIntensity: 0.6 }), 19.5);
    cap.position.x = s * 10;
    g.add(cap);
    lights.push(cap);
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(4, 9), mat("crimson"));
    (banner.material as THREE.Material).side = THREE.DoubleSide;
    banner.position.set(s * 10, 12, 2.2);
    g.add(banner);
  }
  const steel = std(0xc9ced4, { metalness: 0.8, roughness: 0.35 });
  for (const s of [-1, 1]) {
    const blade = box(1, 14, 0.4, steel, 3);
    blade.rotation.z = s * 0.55;
    g.add(blade);
  }
  return g;
}

/** The smugglers' loot under a lantern (Bilgewater). */
function tavern(lights: THREE.Mesh[]) {
  const g = new THREE.Group();
  g.add(box(16, 1.2, 12, mat("wood")));
  g.add(box(12, 1, 7, mat("wood"), 6));
  for (const [x, z] of [[-5, -3], [5, -3], [-5, 3], [5, 3]]) g.add(box(0.8, 5, 0.8, mat("wood"), 1.2).translateX(x).translateZ(z));
  // Three uneven coin piles catch the lantern light.
  const metal = std(0xf8c45a, { metalness: 0.6, roughness: 0.38, emissive: 0x6a3607 });
  for (const [x, z, height] of [[-3, 0, 5], [-0.5, 1.5, 3], [0.6, -1.3, 7]]) {
    for (let i = 0; i < height; i++) {
      g.add(cyl(1.25, 1.25, 0.45, metal, 7 + i * 0.5).translateX(x + Math.sin(i) * 0.18).translateZ(z));
    }
  }
  g.add(box(4, 3, 3, mat("wood"), 7).translateX(-8).translateZ(-6));
  const lamp = mesh(new THREE.OctahedronGeometry(1.3), std(0xffc46a, { emissive: 0xff9a2a, emissiveIntensity: 0.7 }), 9);
  lamp.position.x = 4.5;
  g.add(lamp);
  lights.push(lamp);
  return g;
}

/** A hextech chest on an altar, its crystal glowing: "roulette" (chest for everyone, Targon). */
function chestAltar(lights: THREE.Mesh[]) {
  const g = new THREE.Group();
  g.add(cyl(11, 12, 3, mat("whiteStone"), 0, 8));
  g.add(box(12, 6, 8, std(0x3a3f4a, { metalness: 0.4, roughness: 0.5 }), 3));
  const lid = mesh(new THREE.CylinderGeometry(4, 4, 12, 12, 1, false, 0, Math.PI), mat("brass"), 9);
  lid.rotation.z = Math.PI / 2;
  lid.rotation.y = Math.PI / 2;
  g.add(lid);
  for (const x of [-5, 5]) g.add(box(1, 6.4, 8.4, mat("brass"), 3).translateX(x));
  const gem = mesh(new THREE.OctahedronGeometry(2.4), std(0x7fe3ee, { emissive: 0x2aa6b8, emissiveIntensity: 0.8, roughness: 0.2 }), 16);
  gem.scale.y = 1.5;
  g.add(gem);
  lights.push(gem);
  return g;
}

const MODE_MODELS: Record<string, (l: THREE.Mesh[]) => THREE.Group> = { theme: lanternShrine, draft: arena, heist: tavern, roulette: chestAltar };

export interface Spots { hits: THREE.Mesh[]; lights: THREE.Mesh[]; group: THREE.Group }

export function addSpots(scene: THREE.Scene, place: Place, list: Spot3D[]): Spots {
  const group = new THREE.Group();
  scene.add(group);
  const hits: THREE.Mesh[] = [];
  const lights: THREE.Mesh[] = [];
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const halo = std(0xe4d4a8, { emissive: 0xc9a560, emissiveIntensity: 0.5 });
  const gem = std(0xc9f9e1, {emissive:0x32d4ac,emissiveIntensity:1.4});
  for (const s of list) {
    let o: THREE.Group;
    if (s.kind === "champion") {
      o = pedestal();
      // Glowing ring so the statue reads from afar, without flicker.
      const ring = mesh(new THREE.TorusGeometry(8.6, 0.35, 6, 32), halo, 3.2);
      ring.rotation.x = Math.PI / 2;
      o.add(ring);
      lights.push(ring);
      const crystal = mesh(new THREE.OctahedronGeometry(3.2),gem,10.6);
      crystal.scale.y = 1.65;
      o.add(crystal);
    } else {
      o = (MODE_MODELS[s.mode ?? ""] ?? chestAltar)(lights);
    }
    o.scale.setScalar(1.3);
    place(o, s.x, s.y, 0);
    group.add(o);
    o.traverse((m) => { if ((m as THREE.Mesh).isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    const hit = new THREE.Mesh(new THREE.SphereGeometry(22, 8, 6), hitMat);
    hit.position.copy(o.position);
    hit.position.y += 14;
    hit.userData.egg = `spot:${s.id}`;
    group.add(hit);
    hits.push(hit);
  }
  return { hits, lights, group };
}
