import * as THREE from "three";
import { TREASURE_IDS, TREASURE_SITES, type TreasureId } from "@/lib/treasures";
import { model } from "../model";
import { WORLD } from "../trail";
import type { sceneryFinishes } from "./finishes";
import type { Pose } from "./movement";

const gold = 0xffc159, brass = 0xa65a28, blue = 0x134566, wood = 0x6b3225, aqua = 0x6ffff3;
const tau = 2 * Math.PI;
const hoop = (r: number, tube: number) => new THREE.TorusGeometry(r, tube, 6, 24);
const sphere = (x: number, y: number, z: number) => new THREE.SphereGeometry(1, 16, 10).scale(x, y, z);
const lathe = (...profile: number[][]) => new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), 20);
const sparkle = (w: number, h: number) => new THREE.OctahedronGeometry(1).scale(w, h, w * .46);
type Dress = ReturnType<typeof sceneryFinishes>["dress"];

// Only the solid part blocks the traveller. They can swim beneath the
// tethered chest, walk under the vial's bridge and fly over the star.
const extents: Record<TreasureId, [radius: number, height: number]> = {
  bottle: [1.35, 5.2], wreck: [3.65, 5.2], bell: [3, 8.3], duck: [2.25, 6],
  ember: [2.4, 6], clock: [2.6, 7.5], vial: [1.95, 6.1], star: [2.6, 7],
};

function locationOf(id: TreasureId) {
  const { x, y, z, area } = TREASURE_SITES[id];
  const local = area !== "coast" && area !== "reef";
  return { x: local ? x + WORLD.w / 2 : x, y, z: local ? z + WORLD.h / 2 : z };
}

export function treasureSolids(area: string) {
  return TREASURE_IDS.filter(id => TREASURE_SITES[id].area === area).map(id => {
    const [radius, height] = extents[id];
    return { ...locationOf(id), radius, height, submerged: area === "reef" };
  });
}

/** Bake the fixed body, moving part and luminous inlays separately so
 * discoveries change the actual object without rebuilding its geometry. */
function sculpt(id: TreasureId, dress: Dress) {
  const body = model(), light = model(), moving = model();
  const pivot = new THREE.Group();
  const ring = (r: number, y: number, t = .1, part = body) => part.add(hoop(r, t).rotateX(Math.PI / 2), gold, 0, y, 0);
  const plinth = (r: number) => {
    const foot = id === "star" ? -2.2 : 0;
    body.add(lathe([0, foot], [r, foot], [r, .34], [r * .73, .68], [r * .88, .92], [0, .92]), blue, 0, 0, 0);
    ring(r, .22);
    ring(r * .86, .9);
  };
  if (id === "bottle" || id === "vial") {
    const potion = id === "vial";
    const color = potion ? 0xdf91ff : aqua;
    if (potion) plinth(1.95);
    const y = potion ? .9 : 0;
    body.add(lathe([0, 0], [1, 0], [1.32, .35], [potion ? 1.77 : 1.32, 1.64], [1.28, 2.45],
      [.56, 3.16], [.56, 4], [.74, 4.12], [.74, 4.47], [.48, 4.47], [.48, 3.9], [0, 3.9]), potion ? 0x69368b : 0x0e8895, 0, y, 0);
    moving.add(new THREE.CylinderGeometry(.52, .43, .76, 12), wood, 0, y + 4.72, 0);
    ring(1.27, y + .44);
    ring(.62, y + 3.55, .16);
    ring(.73, y + 4.36);
    if (potion) {
      light.add(sphere(1.82, 1.06, 1.82), color, 0, y + 1.6, 0);
      for (const s of [-1, 1]) body.add(hoop(.97, .15), brass, s * .87, y + 2.62, 0);
    } else {
      body.add(new THREE.CylinderGeometry(1.36, 1.36, 1.36, 20).rotateZ(-.035), 0xffe7ae, 0, 1.61, 0);
      body.add(sphere(.53, .53, .19), 0xad2329, 0, 1.56, 1.32);
      light.add(sparkle(.22, .39), gold, 0, 1.57, 1.49);
    }
    light.add(hoop(.59, .08).rotateX(Math.PI / 2), color, 0, y + 3.8, 0);
  } else if (id === "wreck") {
    // Two floats keep the old cargo tethered above the deep sand bank.
    pivot.position.set(0, 2.9, -2.2);
    body.beam(wood, 0, 1.45, 0, 7, 2.9, 4.4);
    moving.add(new THREE.CylinderGeometry(2.2, 2.2, 7, 18, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), blue, 0, 2.9, 0);
    moving.beam(brass, 0, 2.9, 0, 7, .14, 4.4);
    // The inside of the lid faces the swimmer once the chest opens.
    moving.beam(blue, 0, 2.81, 0, 6.62, .06, 3.94);
    moving.add(hoop(1.38, .065).rotateX(Math.PI / 2), gold, 0, 2.76, 0);
    for (let i = 0; i < 4; i++) {
      moving.add(sparkle(.27, i % 2 ? .93 : 1.6).rotateZ(i * Math.PI / 4).rotateX(Math.PI / 2),
        i % 2 ? brass : gold, 0, 2.72, 0);
    }
    for (let i = 0; i < 7; i++) {
      const a = i * Math.PI / 6;
      moving.add(new THREE.BoxGeometry(7.06, .08, .08).rotateX(a), brass, 0, 2.9 + 2.2 * Math.sin(a), 2.2 * Math.cos(a));
    }
    for (let i = 0; i < 26; i++) {
      const a = i * 2.4, r = Math.sqrt(i / 26);
      body.add(new THREE.CylinderGeometry(.56, .56, .29, 10).rotateX(.26 * Math.sin(a)),
        i % 2 ? gold : 0xffe189, 2.85 * r * Math.cos(a), 3.02 + .63 * (1 - r), 1.44 * r * Math.sin(a));
    }
    for (const y of [1.12, 1.94]) body.beam(0x371c1c, 0, y, 0, 7.04, .07, 4.46);
    for (const y of [.23, 2.83]) body.beam(gold, 0, y, 0, 7.3, .32, 4.68);
    for (const s of [-1, 1]) {
      body.beam(brass, s * 2.38, 1.48, 0, .62, 3.04, 4.62);
      moving.add(new THREE.TorusGeometry(2.21, .22, 6, 18, Math.PI).rotateY(Math.PI / 2), gold, s * 2.38, 2.9, 0);
      body.add(sphere(.89, 1.53, .89), 0xf67738, s * 3.94, 2.5, 0);
      light.add(hoop(.9, .12).rotateX(Math.PI / 2), aqua, s * 3.94, 2.5, 0);
      body.beam(brass, s * 2.38, -18, 0, .13, 36, .13);
      for (const h of [.59, 2.34]) body.add(sphere(.15, .15, .15), gold, s * 2.38, h, 2.36);
    }
    body.beam(gold, 0, 2.38, 2.42, 1.51, 1.51, .28, Math.PI / 4);
    light.add(sparkle(.57, .81), aqua, 0, 2.38, 2.63);
  } else if (id === "bell") {
    pivot.position.y = 6.5;
    for (const s of [-1, 1]) {
      body.beam(0xb22d29, s * 2.68, 3.82, 0, .56, 7.64, .62);
      body.beam(blue, s * 2.68, .47, 0, 1, .94, 1.74);
      body.beam(gold, s * 2.68, 6.62, 0, .77, .25, .79);
      body.beam(blue, s * 2.09, 7.74, 0, 4.32, .41, 1.63, s * .11);
    }
    body.beam(wood, 0, 7.24, 0, 7.7, .57, 1.18);
    body.add(hoop(.55, .15), brass, 0, 6.5, 0);
    moving.add(lathe([1.98, 1.95], [2, 2.24], [1.57, 2.73], [1.18, 5.17], [.85, 5.8], [0, 6.17]), gold, 0, 0, 0);
    for (const [r, y] of [[1.94, 2.25], [1.55, 2.92], [1.25, 4.98]]) ring(r, y, .12, moving);
    moving.add(sphere(.55, .71, .55), brass, 0, 1.89, 0);
    light.add(sparkle(.52, .85), 0xffb3bc, 0, 3.94, 1.5);
  } else if (id === "duck") {
    const yellow = 0xffce36;
    body.add(sphere(2.12, 1.42, 2.22), yellow, 0, 1.35, 0);
    body.add(sphere(1.57, 1.56, 1.57), yellow, 0, 3.29, 1);
    body.add(sphere(1.09, .41, .96), 0xff7121, 0, 3.06, 2.46);
    for (const s of [-1, 1]) {
      body.add(sphere(.57, .82, 1.43), 0xffa52f, s * 1.76, 1.41, -.18);
      body.add(sphere(.22, .27, .23), 0x130c27, s * .78, 3.71, 2.27);
      light.add(sphere(.066, .066, .066), 0xffffff, s * .78, 3.8, 2.48);
    }
    pivot.position.set(0, 4.81, 1);
    moving.add(new THREE.CylinderGeometry(.99, .85, .58, 12), brass, 0, 4.81, 1);
    for (let i = 0; i < 6; i++) {
      const a = i * tau / 6;
      moving.add(new THREE.ConeGeometry(.51, .93, 4), gold, .83 * Math.cos(a), 5.44, 1 + .83 * Math.sin(a));
    }
    moving.add(sparkle(.25, .38), aqua, 0, 4.91, 2.01);
  } else if (id === "ember") {
    plinth(2.44);
    pivot.position.y = .92;
    moving.add(lathe([0, .85], [1.49, 1.17], [2.03, 2.35], [1.91, 3.6], [1.35, 4.91], [.68, 5.74], [0, 5.99]), 0x862121, 0, 0, 0);
    ring(2, 2.43, .1, moving);
    ring(1.95, 3.48, .1, moving);
    for (let i = 0; i < 10; i++) {
      const a = tau * i / 10;
      light.add(sparkle(.44, .7).rotateY(a), 0xff9f33, 2 * Math.sin(a), 2.96, 2 * Math.cos(a));
    }
    light.add(hoop(1.36, .09).rotateX(Math.PI / 2), gold, 0, 4.86, 0);
  } else if (id === "clock") {
    plinth(2.37);
    body.beam(brass, 0, 2.6, -.36, 1.11, 3.7, .82);
    body.add(new THREE.CylinderGeometry(2.72, 2.72, .73, 24).rotateX(Math.PI / 2), blue, 0, 4.41, 0);
    body.add(hoop(2.7, .19), gold, 0, 4.41, .36);
    body.add(hoop(1.7, .04), brass, 0, 4.41, .38);
    for (let i = 0; i < 12; i++) {
      const a = tau * i / 12;
      light.beam(gold, 2.18 * Math.sin(a), 4.41 + 2.18 * Math.cos(a), .39, .16, i % 3 ? .35 : .7, .12, -a);
    }
    pivot.position.y = 4.41;
    moving.beam(aqua, 0, 5.24, .52, .19, 2.26, .13);
    moving.add(sparkle(.29, .45), aqua, 0, 6.05, .52);
    body.add(sphere(.37, .37, .18), gold, 0, 4.41, .65);
  } else {
    plinth(2.07);
    body.add(hoop(2.74, .13), gold, 0, 4.1, 0);
    pivot.position.y = 4.1;
    moving.add(hoop(2.57, .09).rotateX(.96), brass, 0, 4.1, 0);
    for (let i = 0; i < 4; i++) {
      light.add(sparkle(.61, i % 2 ? 1.61 : 2.4).rotateZ(i * Math.PI / 4), i % 2 ? 0x70deff : 0xffea99, 0, 4.1, 0);
    }
  }
  const solid = body.finish(), inlays = light.finish(new THREE.MeshBasicMaterial({ vertexColors: true }));
  const part = moving.finish(id === "clock" ? new THREE.MeshBasicMaterial({ vertexColors: true }) : undefined);
  pivot.add(part);
  part.position.copy(pivot.position).negate();
  const glint = model();
  for (const angle of [0, Math.PI / 2]) {
    glint.add(sparkle(.38, angle ? 1.28 : 1.87).rotateZ(angle), 0xffde81, 0, 0, 0);
    glint.add(sparkle(.18, angle ? .86 : 1.33).rotateZ(angle), 0xfffce5, 0, 0, .18);
  }
  for (const s of [-1, 1]) glint.add(sparkle(.13, .32), gold, s * 1.32, s * .71, 0);
  const spark = glint.finish(new THREE.MeshBasicMaterial({ vertexColors: true }));
  const group = new THREE.Group();
  group.name = "treasure-" + id;
  group.add(solid, pivot, spark);
  if (id === "bell" || id === "ember") {
    pivot.add(inlays);
    inlays.position.copy(part.position);
  } else group.add(inlays);
  const { x, y, z } = locationOf(id);
  group.position.set(x - WORLD.w / 2, y, z - WORLD.h / 2);
  solid.userData.finish = id === "wreck" || id === "bell" ? "carving" : id === "duck" ? "produce" : "chased";
  part.userData.finish = id === "bottle" || id === "vial" ? "carving" : "chased";
  const restore = dress(group);
  return { id, group, inlays, spark, height: extents[id][1], solid, part, pivot, restore };
}

/** Only the current room's props are attached. A return visit reuses the
 * baked geometry, which is detached before the old room is disposed. */
export function treasureModels(dress: Dress) {
  const cache = new Map<TreasureId, ReturnType<typeof sculpt>>();
  const layer = new THREE.Group();
  let area: string | undefined;
  let active: ReturnType<typeof sculpt>[] = [];
  function show(next: string, parent: THREE.Object3D) {
    if (parent !== layer.parent) parent.add(layer);
    if (area === next) return;
    area = next;
    layer.clear();
    active = TREASURE_IDS.filter(id => TREASURE_SITES[id].area === area).map(id => {
      const prop = cache.get(id) ?? sculpt(id, dress);
      cache.set(id, prop);
      layer.add(prop.group);
      return prop;
    });
  }
  return {
    show,
    detach() { layer.removeFromParent(); },
    update(p: Pose, camera: THREE.Camera, time: number, found: readonly TreasureId[], talking: boolean, night: boolean) {
      layer.visible = !talking;
      for (const { id, group, inlays, spark, height, pivot } of active) {
        group.visible = (p.x - WORLD.w / 2 - group.position.x) ** 2 + (p.z - WORLD.h / 2 - group.position.z) ** 2 < 155 ** 2;
        if (!group.visible) continue;
        const done = found.includes(id);
        spark.visible = !done;
        if (!done) {
          spark.quaternion.copy(camera.quaternion);
          spark.position.y = height + 2.3 + .42 * Math.sin(time * 2.2);
          spark.scale.setScalar(1 + .12 * Math.sin(time * 3.1));
        }
        if (inlays.material instanceof THREE.MeshBasicMaterial) {
          inlays.material.color.setScalar(done ? .22 : id === "star" && !night ? .36 : 1);
        }
        switch (id) {
          case "bottle":
          case "vial": pivot.visible = !done; break;
          case "wreck":
            group.position.y = TREASURE_SITES.wreck.y + .3 * Math.sin(time * 1.1);
            pivot.rotation.x = done ? -1.62 : 0;
            break;
          case "bell": pivot.rotation.x = done ? .24 * Math.sin(time * 3.2) : 0; break;
          case "duck": pivot.rotation.z = done ? -.24 : 0; break;
          case "ember": pivot.scale.setScalar(done ? .53 : 1); break;
          case "clock": pivot.rotation.z = done ? -5 * tau / 12 : 0; break;
          case "star": pivot.rotation.y = night && !done ? time * .58 : 0; break;
        }
      }
    },
    dispose() {
      layer.removeFromParent();
      for (const { solid, inlays, spark, part, restore } of cache.values()) {
        restore(); // release the shared finishes back to the scenery library
        for (const mesh of [solid, inlays, spark, part]) {
          mesh.geometry.dispose();
          mesh.material.dispose();
        }
      }
      cache.clear();
    },
  };
}
