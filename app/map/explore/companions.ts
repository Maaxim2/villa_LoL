import * as THREE from "three";
import { DANCE_RANGE, MOTION_INTERVAL, type Companion, type DeckPosition, type Explorer, type Gesture, type Signal, type VoyagePose } from "@/lib/voyage";
import { model } from "../model";
import { SHIP_SCALE } from "@/lib/deck";
import { WORLD } from "../trail";
import type { Door } from "./doorways";
import { createMovement, directionDelta, HEIGHT, limits, type Pose } from "./movement";
import type { Surfaces } from "./surfaces";
import type { Textures } from "./textures";
import { traveller, type TravellerModels } from "./traveller";

export type PartyMember = Companion & { profile: Explorer };

/** A server heartbeat need not rebuild the HUD or wake a stationary scene.
 * The server removes expired signals. Their countdown is not displayed. */
export function sameCompanions(previous:Companion[], next:Companion[]) {
  return previous.length===next.length && next.every(({puuid,pose:b,signal:s})=>{
    const before=previous.find(p=>p.puuid===puuid);
    if (!before) return false;
    const {pose:a,signal:r}=before;
    return a.x===b.x && a.y===b.y && a.z===b.z && a.facing===b.facing &&
      a.space===b.space && a.region===b.region && a.stance===b.stance &&
      a.ship?.x===b.ship?.x && a.ship?.z===b.ship?.z && a.ship?.heading===b.ship?.heading && a.ship?.knots===b.ship?.knots &&
      a.deck?.x===b.deck?.x && a.deck?.z===b.deck?.z && a.deck?.lift===b.deck?.lift && a.deck?.facing===b.deck?.facing &&
      r?.id===s?.id && r?.kind===s?.kind && r?.to===s?.to && r?.text===s?.text;
  });
}

/** Match only known profiles. Keep a stable order even if the storage
 * backend reorders its rows, so co-located avatars keep their positions. */
export function partyMembers(id: string | undefined, choices: Explorer[], peers: Companion[],
  dismissed: Record<string, string>): PartyMember[] {
  if (!id) return [];
  const online = new Map(peers.map(peer => [peer.puuid, peer]));
  return choices.flatMap(profile => {
    const peer = online.get(profile.puuid);
    if (!peer || peer.puuid === id) return [];
    const hidden = (peer.signal?.kind === "invite" || peer.signal?.kind === "highFive") && dismissed[peer.puuid] === peer.signal.id;
    return [{ ...peer, profile, signal: hidden ? undefined : peer.signal }];
  });
}

export const doorSpace = (door: Door) => door.lift ? "zaun" : `door-${Math.round(door.x * 10)}-${Math.round(door.z * 10)}`;
export const gestureOf = (signal?: Signal): Gesture | undefined =>
  signal?.kind === "wave" || signal?.kind === "cheer" || signal?.kind === "dance" || signal?.kind==="clap" ? signal.kind : undefined;
type Spot = Pick<VoyagePose, "x" | "y" | "z">;
const overlaps = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z, a.y - b.y) < 3.6;

export function unobstructed(a:Spot,b:Spot,surface:Surfaces,wet=false) {
  const steps=Math.max(5,Math.ceil(Math.hypot(a.x-b.x,a.z-b.z)/1.4));
  for(let i=1;i<steps;i++) {
    const t=i/steps,h=a.y+4+(b.y-a.y)*t;
    const s=surface(a.x+(b.x-a.x)*t,a.z+(b.z-a.z)*t,h,.3,wet);
    if(s.floor>h || s.ceiling<h) return false;
  }
  return true;
}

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
    if (unobstructed(target,{x,y,z},surface,wet)) return { x, y, z };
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

// Two streams leave the animated palms and meet halfway. Keep the effect
// in world space so it also follows two passengers on a turning ship.
function sparks() {
  const mesh=new THREE.InstancedMesh(new THREE.OctahedronGeometry(1),
    new THREE.MeshBasicMaterial({transparent:true,opacity:.93,depthWrite:false,blending:THREE.AdditiveBlending}),30);
  const a=new THREE.Vector3(),b=new THREE.Vector3(),spark=new THREE.Object3D();
  mesh.name="tope-la";
  mesh.frustumCulled=mesh.visible=false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  for(let i=0;i<mesh.count;i++) mesh.setColorAt(i,new THREE.Color(i%2 ? 0x6ffff7 : 0xffc367));
  function draw(left:Actor["rig"],right:Actor["rig"],time:number) {
    left.hand(a);
    right.hand(b);
    for(let i=0;i<mesh.count;i++) {
      const arc=i<18,phase=(time*(arc?1.14:.94)+(i>>1)*(arc?1/9:1/6))%1;
      const t=arc ? (i%2 ? 1-phase*.5 : phase*.5) : .5;
      const angle=i*2.4+time*.53, radius=arc ? .16 : 1.75*phase;
      const size=arc ? .095+.058*phase : .246*(1-phase);
      spark.position.lerpVectors(a,b,t);
      spark.position.x+=Math.cos(angle)*radius;
      spark.position.z+=Math.sin(angle)*radius;
      spark.position.y+=4*t*(1-t)*1.13+(arc ? .12*Math.sin(angle) : phase*(2.21+.89*Math.sin(i)));
      spark.rotation.set(.27*Math.cos(angle),angle,.44*Math.sin(angle));
      spark.scale.set(size,size*(arc?1.35:2.48),size);
      spark.updateMatrix();
      mesh.setMatrixAt(i,spark.matrix);
    }
    mesh.instanceMatrix.needsUpdate=true;
  }
  return {mesh,draw};
}

type Actor = {
  rig: ReturnType<typeof traveller>; pose: Pose; space: string; circle: THREE.Mesh;
  destination?: Spot; remaining: number;
  walk?:{at:DeckPosition; target:DeckPosition; remaining:number};
};
const { damp } = THREE.MathUtils;

// Interpolate footsteps in ship coordinates. The hull already smooths
// its own motion, so only movement relative to the boards drives the gait.
function deckStep(a:Actor,target:DeckPosition,dt:number) {
  if(!a.walk || a.space!=="land") {
    a.walk={at:{...target},target,remaining:0};
    return 0;
  }
  const walk=a.walk,{at}=walk;
  const dx=target.x-at.x,dz=target.z-at.z;
  const gap=Math.hypot(dx,dz)*SHIP_SCALE;
  if(walk.target.x!==target.x || walk.target.z!==target.z) {
    walk.remaining=MOTION_INTERVAL/1000;
    walk.target=target;
  }
  const step=gap<.01 || gap>25 || dt>=walk.remaining ? 1 : dt/walk.remaining;
  at.x+=dx*step;
  at.z+=dz*step;
  at.lift=target.lift;
  at.facing+=directionDelta(at.facing,target.facing)*damp(0,1,13,dt);
  walk.remaining=step===1 ? 0 : walk.remaining-dt;
  return gap>25 ? 0 : gap*step;
}

/** Remote poses are interpolated in the effects pass, between network
 * samples. No remote client can move the local character or block a door. */
export function companions(surface: Surfaces, textures: Textures, models: TravellerModels, refresh: () => void,
  onDeck?:(position:DeckPosition)=>Spot & {facing:number},hero?:Actor["rig"]) {
  const layer = new THREE.Group(), point = new THREE.Vector3();
  const frustum=new THREE.Frustum(), view=new THREE.Matrix4();
  const bounds=new THREE.Sphere(new THREE.Vector3(),HEIGHT+3);
  const actors = new Map<string, Actor>();
  const circle = danceCircle();
  circle.visible = false;
  const flash=sparks();
  layer.add(circle,flash.mesh);
  let members: PartyMember[] = [], version = "", partner:string|undefined;
  const origin=new THREE.Vector3();
  let placedIn="";
  let changed = false;
  function remove(id: string, a: Actor) {
    a.rig.dispose();
    a.circle.removeFromParent();
    actors.delete(id);
    changed = true;
  }
  function sync(next: PartyMember[], dd: string, paired?:string) {
    members = next;
    partner = paired;
    version = dd;
    placedIn="";
    for (const [id, a] of actors) {
      const peer=next.find(m=>m.puuid===id);
      if (peer) a.rig.customise(peer.profile,version);
      else remove(id,a);
    }
  }
  function update(p: Pose, space: string, camera: THREE.Camera, dt: number, time: number,
    motion: boolean, speaking: boolean, gesture?: Gesture) {
    layer.visible = !speaking;
    let moving = changed, duo = false, tapping=false;
    changed = false;
    if (members.length) frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    // Swivelling the camera does not change any of the spawn positions.
    const reflow=placedIn!==space || origin.x!==p.x || origin.y!==p.y || origin.z!==p.z ||
      members.some(m=>m.pose.deck && space==="land");
    const placed: Spot[] = reflow ? [p] : [];
    placedIn=space;
    origin.set(p.x,p.y,p.z);
    let spawned=false;
    for (const { puuid, pose, signal, profile } of members) {
      const riding=space==="land" && onDeck ? pose.deck : undefined;
      let a = actors.get(puuid);
      const deckTravel=riding && a ? deckStep(a,riding,dt) : 0;
      const to=riding && onDeck ? {...pose,...onDeck(a?.walk?.at??riding)} : pose;
      const distance = Math.hypot(p.x - to.x, p.y - to.y, p.z - to.z);
      if (to.space !== space || distance > 185) {
        if (a) {
          moving ||= a.rig.group.visible;
          a.rig.group.visible = a.circle.visible = false;
          a.space="";
        }
        continue;
      }
      if (!a) {
        // Spread simultaneous arrivals and their texture uploads across
        // frames. The party list and invitations are already live.
        if (spawned && motion) {
          placedIn="";
          moving=true;
          continue;
        }
        spawned=true;
        const rig = traveller(surface, textures, models, refresh);
        rig.customise(profile,version);
        rig.group.name = "companion-" + puuid;
        a = { rig, pose: createMovement(surface).pose, space: "", circle: circle.clone(), remaining: 0 };
        actors.set(puuid, a);
        layer.add(rig.group, a.circle);
      }
      const q = a.pose;
      if(!riding) a.walk=undefined;
      else if(!a.walk) deckStep(a,riding,dt);
      // Fast travel puts everyone at exactly the same coordinates. Fan out
      // co-located silhouettes without changing anybody's network position.
      const spot = !reflow && a.destination ? a.destination :
        placed.some(pos => overlaps(pos, to)) ? beside(to, surface, placed) ?? to : to;
      if (reflow) placed.push(spot);
      const gap = Math.hypot(q.x - spot.x, q.z - spot.z, q.y - spot.y);
      const snap = a.space !== space || gap > 55;
      const angle = directionDelta(q.facing, to.facing);
      // Distribute a step evenly over one network interval. Exponential
      // easing of each sample makes a walker sprint and stop repeatedly.
      const dest = a.destination;
      if (!dest || spot.x !== dest.x || spot.z !== dest.z || spot.y !== dest.y) {
        a.destination = spot;
        a.remaining = MOTION_INTERVAL / 1000;
      }
      const step = snap || riding || gap < .01 || dt >= a.remaining ? 1 : dt / a.remaining;
      a.remaining = step === 1 ? 0 : a.remaining - dt;
      const travel = riding ? deckTravel : snap ? 0 : step * Math.hypot(q.x - spot.x, q.z - spot.z);
      q.vy = snap || riding || !dt ? 0 : (spot.y - q.y) * step / dt;
      q.x += (spot.x - q.x) * step;
      q.z += (spot.z - q.z) * step;
      q.bodyY = q.y += (spot.y - q.y) * step;
      q.facing += snap || riding || Math.abs(angle) < .002 ? angle : angle * damp(0, 1, 13, dt);
      if (snap) q.speed = 0;
      else if (dt) q.speed = damp(q.speed, Math.min(42, travel / dt), 22, dt);
      if (q.speed < .04) q.speed = 0;
      q.grounded = to.stance === "ground";
      q.flying = to.stance === "flight";
      q.swimming = to.stance === "swim";
      q.age = snap ? 0 : q.age + dt;
      q.stride += q.swimming ? dt * 2 + travel * .12 : travel * .55;
      a.space = space;
      // Keep interpolating off screen. Skip the skeleton, foot probes and
      // cloth for walkers outside the view. Flyers also have long trails.
      bounds.center.set(q.x-WORLD.w/2,q.bodyY+HEIGHT/2,q.z-WORLD.h/2);
      const visible=!speaking && (!q.grounded || frustum.intersectsSphere(bounds));
      if (a.rig.group.visible!==visible) {
        // A landing or a change of slope may have happened off camera.
        if (visible && q.grounded) q.age=0;
        a.rig.group.visible=visible;
        moving=true;
      }
      const together=partner===puuid && gesture==="clap" && p.grounded && q.grounded && distance<=DANCE_RANGE &&
        Math.abs(p.y-q.y)<4 && pose.ship?.knots===undefined && unobstructed(p,q,surface);
      const reaction = together ? "clap" : gestureOf(signal);
      const posing = visible && a.rig.animate(q, dt, time, camera, motion, reaction,pose.ship?.knots!==undefined);
      if(together && visible && hero) {
        const facing=Math.atan2(q.x-p.x,p.z-q.z);
        hero.body.rotation.y=.3-facing;
        a.rig.body.rotation.y=.3-facing+Math.PI;
        flash.draw(hero,a.rig,time);
        tapping=true;
      }
      moving ||= snap || gap > .001 || q.speed > 0 || Math.abs(angle) > .001 || posing;
      const pair = gesture === "dance" && reaction === "dance" && distance < DANCE_RANGE && q.grounded && p.grounded;
      if (a.circle.visible !== (pair && visible)) moving = true;
      a.circle.visible = pair && visible;
      if (a.circle.visible) {
        a.circle.position.copy(a.rig.body.position);
        a.circle.rotation.y = -time;
      }
      duo ||= pair;
    }
    if (circle.visible !== duo || flash.mesh.visible!==tapping) moving = true;
    flash.mesh.visible=tapping;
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
      flash.mesh.material.dispose();
      flash.mesh.geometry.dispose();
      flash.mesh.dispose();
    },
  };
}
