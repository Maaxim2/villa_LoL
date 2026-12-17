import * as THREE from "three";
import { DANCE_RANGE, MOTION_INTERVAL, type Companion, type Explorer, type Gesture, type Signal, type VoyagePose } from "@/lib/voyage";
import { model } from "../model";
import { WORLD } from "../trail";
import type { Door } from "./doorways";
import { createMovement, directionDelta, HEIGHT, limits, type Pose } from "./movement";
import type { Surfaces } from "./surfaces";
import type { Textures } from "./textures";
import { traveller } from "./traveller";

export type PartyMember = Companion & { profile: Explorer };

/** Match only known profiles. Keep a stable order even if the storage
 * backend reorders its rows, so co-located avatars keep their positions. */
export function partyMembers(id: string | undefined, choices: Explorer[], peers: Companion[],
  dismissed: Record<string, string>): PartyMember[] {
  if (!id) return [];
  const online = new Map(peers.map(peer => [peer.puuid, peer]));
  return choices.flatMap(profile => {
    const peer = online.get(profile.puuid);
    if (!peer || peer.puuid === id) return [];
    const hidden = peer.signal?.kind === "invite" && dismissed[peer.puuid] === peer.signal.id;
    return [{ ...peer, profile, signal: hidden ? undefined : peer.signal }];
  });
}

export const doorSpace = (door: Door) => door.lift ? "zaun" : `door-${Math.round(door.x * 10)}-${Math.round(door.z * 10)}`;
export const gestureOf = (signal?: Signal): Gesture | undefined =>
  signal?.kind === "wave" || signal?.kind === "cheer" || signal?.kind === "dance" ? signal.kind : undefined;
type Spot = Pick<VoyagePose, "x" | "y" | "z">;
const overlaps = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z, a.y - b.y) < 3.6;

/** Search beside the target, at the same level. Do not summon a walker on
 * the roof above a street or in the water beneath an elevated walkway. */
export function beside(target: VoyagePose, surface: Surfaces, occupied: Spot[] = []) {
  const wet = target.stance === "swim", ground = target.stance === "ground";
  // Favour a clear diagonal. A purely lateral offset behind the quay's
  // bollards would hide a companion from the arrival camera.
  for (const radius of [5.4, 8, 3.8]) for (const n of [-1, -4, 0, 1, 2, -2, 3, -3, 4, 5, -5, 6]) {
    const a = target.facing + 1.3 + n * Math.PI / 6;
    const x = target.x + radius * Math.sin(a), z = target.z - radius * Math.cos(a);
    if (x < limits.west || x > limits.east || z < limits.north || z > limits.south) continue;
    const { floor, ceiling } = surface(x, z, target.y + HEIGHT, 1.16, wet);
    const y = ground ? floor : target.y;
    if (occupied.some(p => overlaps(p, { x, y, z }))) continue;
    if (!Number.isFinite(y) || (ground && (floor <= 0 || Math.abs(target.y - y) > 2.2))
      || y < floor || y + HEIGHT > ceiling) continue;
    // Both positions must be on the same side of any wall.
    let open = true;
    for (let i = 1; i < 5; i++) {
      const h = target.y + 4 + (y - target.y) * i / 5;
      const s = surface(target.x + (x - target.x) * i / 5, target.z + (z - target.z) * i / 5, h, .3, wet);
      if (s.floor > h || s.ceiling < h) { open = false; break; }
    }
    if (open) return { x, y, z };
  }
}

function danceCircle() {
  const m = model();
  for (let i = 0; i < 24; i++) {
    const a = i * Math.PI / 12;
    const height = i % 3 ? .23 : .59;
    m.add(new THREE.OctahedronGeometry(1).scale(.18, height, .18), i % 2 ? 0x7affef : 0xffd385,
      Math.cos(a) * 3.6, height + .16, Math.sin(a) * 3.6);
  }
  m.add(new THREE.TorusGeometry(3.55, .045, 4, 48).rotateX(Math.PI / 2), 0x74ffeb, 0, .13, 0);
  const ring = m.finish(new THREE.MeshBasicMaterial({ vertexColors: true }));
  ring.name = "duo";
  return ring;
}

type Actor = {
  rig: ReturnType<typeof traveller>; pose: Pose; space: string; circle: THREE.Mesh;
  destination?: Spot; remaining: number;
};
const { damp } = THREE.MathUtils;

/** Remote poses are interpolated in the effects pass, between network
 * samples. No remote client can move the local character or block a door. */
export function companions(surface: Surfaces, textures: Textures, refresh: () => void) {
  const layer = new THREE.Group(), point = new THREE.Vector3();
  const actors = new Map<string, Actor>();
  const circle = danceCircle();
  circle.visible = false;
  layer.add(circle);
  let members: PartyMember[] = [], version = "";
  let changed = false;
  function remove(id: string, a: Actor) {
    a.rig.dispose();
    a.circle.removeFromParent();
    actors.delete(id);
    changed = true;
  }
  function sync(next: PartyMember[], dd: string) {
    members = next;
    version = dd;
    for (const [id, a] of actors) if (!next.some(m => m.puuid === id)) remove(id, a);
  }
  function update(p: Pose, space: string, camera: THREE.Camera, dt: number, time: number,
    motion: boolean, speaking: boolean, gesture?: Gesture) {
    layer.visible = !speaking;
    let moving = changed, duo = false;
    changed = false;
    const placed: Spot[] = [p];
    for (const { puuid, pose: to, signal, profile } of members) {
      const distance = Math.hypot(p.x - to.x, p.y - to.y, p.z - to.z);
      let a = actors.get(puuid);
      if (to.space !== space || distance > 185) {
        if (a) {
          moving ||= a.rig.group.visible;
          a.rig.group.visible = a.circle.visible = false;
        }
        continue;
      }
      if (!a) {
        const rig = traveller(surface, textures, refresh);
        rig.group.name = "companion-" + puuid;
        a = { rig, pose: createMovement(surface).pose, space: "", circle: circle.clone(), remaining: 0 };
        actors.set(puuid, a);
        layer.add(rig.group, a.circle);
      }
      a.rig.customise(profile, version);
      const q = a.pose;
      // Fast travel puts everyone at exactly the same coordinates. Fan out
      // co-located silhouettes without changing anybody's network position.
      const spot = placed.some(pos => overlaps(pos, to)) ? beside(to, surface, placed) ?? to : to;
      placed.push(spot);
      const gap = Math.hypot(q.x - spot.x, q.z - spot.z, q.y - spot.y);
      const snap = !a.rig.group.visible || a.space !== space || gap > 55;
      const angle = directionDelta(q.facing, to.facing);
      // Distribute a step evenly over one network interval. Exponential
      // easing of each sample makes a walker sprint and stop repeatedly.
      const dest = a.destination;
      if (!dest || spot.x !== dest.x || spot.z !== dest.z || spot.y !== dest.y) {
        a.destination = spot;
        a.remaining = MOTION_INTERVAL / 1000;
      }
      const step = snap || gap < .01 || dt >= a.remaining ? 1 : dt / a.remaining;
      a.remaining = step === 1 ? 0 : a.remaining - dt;
      const travel = snap ? 0 : step * Math.hypot(q.x - spot.x, q.z - spot.z);
      q.vy = snap || !dt ? 0 : (spot.y - q.y) * step / dt;
      q.x += (spot.x - q.x) * step;
      q.z += (spot.z - q.z) * step;
      q.bodyY = q.y += (spot.y - q.y) * step;
      q.facing += snap || Math.abs(angle) < .002 ? angle : angle * damp(0, 1, 13, dt);
      if (snap) q.speed = 0;
      else if (dt) q.speed = damp(q.speed, Math.min(42, travel / dt), 22, dt);
      if (q.speed < .04) q.speed = 0;
      q.grounded = to.stance === "ground";
      q.flying = to.stance === "flight";
      q.swimming = to.stance === "swim";
      q.age = snap ? 0 : q.age + dt;
      q.stride += q.swimming ? dt * 2 + travel * .12 : travel * .55;
      a.space = space;
      a.rig.group.visible = true;
      const reaction = gestureOf(signal);
      const posing = a.rig.animate(q, dt, time, camera, motion, reaction);
      moving ||= snap || gap > .001 || q.speed > 0 || Math.abs(angle) > .001 || posing;
      const pair = gesture === "dance" && reaction === "dance" && distance < DANCE_RANGE && q.grounded && p.grounded;
      if (a.circle.visible !== pair) moving = true;
      a.circle.visible = pair;
      if (pair) {
        a.circle.position.copy(a.rig.body.position);
        a.circle.rotation.y = -time;
        duo = true;
      }
    }
    if (circle.visible !== duo) moving = true;
    circle.visible = duo;
    if (duo) {
      circle.position.set(p.x - WORLD.w / 2, p.bodyY, p.z - WORLD.h / 2);
      circle.rotation.y = time;
    }
    return moving;
  }
  return {
    layer, sync, update,
    marker(id: string, camera: THREE.Camera) {
      const a = actors.get(id);
      if (!layer.visible || !a?.rig.group.visible) return;
      point.copy(a.rig.body.position);
      point.y += HEIGHT + 2.6;
      if (point.distanceToSquared(camera.position) > 150 ** 2) return;
      point.project(camera);
      if (point.z > 1 || point.z < -1 || Math.abs(point.x) > .98 || Math.abs(point.y) > .96) return;
      const { x, y, z, swimming } = a.pose;
      const eye = camera.position;
      for (let j = 1; j < 12; j++) {
        const t = j / 12, h = eye.y * (1 - t) + (y + HEIGHT) * t;
        const s = surface((eye.x + WORLD.w / 2) * (1 - t) + x * t, (eye.z + WORLD.h / 2) * (1 - t) + z * t, h, 0, swimming);
        if (s.floor > h || s.ceiling < h) return;
      }
      return { x: (point.x + 1) / 2, y: (1 - point.y) / 2, duo: a.circle.visible };
    },
    dispose() {
      sync([], "");
      layer.removeFromParent();
      circle.material.dispose();
      circle.geometry.dispose();
    },
  };
}
