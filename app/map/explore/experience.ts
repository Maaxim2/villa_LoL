import * as THREE from "three";
import { CELL, GRID, PAD, type Terrain } from "../terrain";
import { lands } from "../trail";
import { lanternsIn, travellerLighting } from "../lanterns";
import { buildSurfaces, type Surfaces } from "./surfaces";
import { createMovement, GLIDE_HEIGHT, nearestLand, type Movement, type Pose } from "./movement";
import { followCamera } from "./camera";
import { horizon } from "./sky";
import { summoning } from "./summoning";
import { traveller } from "./traveller";
import { sceneryVisibility } from "./visibility";
import { reef, seabed } from "./seabed";
import { marineLife } from "./marineLife";
import { doorModels, findDoors, nearestDoor, type Door } from "./doorways";
import { interior } from "./rooms";
import { lift, liftStation } from "./lift";
import { undercity } from "./zaun";
import { approach, locateResidents, nearby, occupied, type Neighbour, type Resident } from "./residents";
import { inhabitants } from "./inhabitants";

export type Exploration = Pick<Movement, "pose" | "input" | "look" | "zoom" | "stop"> & {
  arrive(region: string): void;
  visit(door:Door):void;
  meet(resident:Resident):void;
  interact():void;
  readonly neighbour?:Neighbour;
  speaker?:Neighbour;
  readonly landmarks:Door[];
  readonly door?:Door;
  readonly inside?:Door;
  region(): typeof lands[number]["id"];
  suspended: boolean;
  onFrame?: (pose: Pose) => void;
};

/** Created on first invocation only. The original orbit camera, zoom and
 * target remain untouched for the return to the relief map. */
export function createExploration(terrain: Terrain, scene: THREE.Scene, effects: THREE.Scene, small: boolean, galleon: THREE.Group) {
  const outside = buildSurfaces(terrain,scene,galleon);
  const doors=findDoors(scene,outside), entrances=doorModels(doors);
  doors.push(lift);
  entrances.add(liftStation());
  const panels=buildSurfaces(-Infinity,entrances);
  scene.add(entrances);
  let room:ReturnType<typeof interior | typeof undercity> | undefined;
  let inside:Door | undefined;
  let bed:ReturnType<typeof seabed> | undefined;
  let life:ReturnType<typeof marineLife> | undefined;
  let submerged=false;
  const archipelago:Surfaces = (x,z,head,radius,wet) => {
    const s = outside(x,z,head,radius,wet);
    const extra = (wet && bed ? bed.obstacles : panels)(x,z,head,radius);
    s.ceiling = Math.min(s.ceiling,extra.ceiling);
    s.floor = Math.max(s.floor,extra.floor);
    return s;
  };
  const locals=locateResidents(false,archipelago);
  let people=locals;
  const street=occupied(archipelago,locals);
  let current=street;
  const surface:Surfaces = (...args) => current(...args);
  const scenery = sceneryVisibility(scene,small);
  const movement = createMovement(surface), rig = followCamera(surface);
  const sky = horizon(), hero = traveller(surface), spell = summoning(surface);
  const lamps=lanternsIn(scene), lighting=travellerLighting(hero.body,hero.group,small);
  const group = new THREE.Group(), actors=inhabitants();
  group.add(sky.dome,hero.group,spell.group,actors.group);
  let speaker:Neighbour | undefined;
  effects.add(group);
  function submerge(wet:boolean) {
    if (wet===submerged) return;
    submerged=wet;
    if (wet) {
      bed ??= seabed(terrain,small);
      life ??= marineLife(terrain);
      scene.add(bed.group);
      life.effects.add(hero.group);
    } else {
      scene.remove(bed!.group);
      group.add(hero.group);
    }
  }
  let reset = true, resized = false, previous = 0, clock = 0;
  let settled = false, suspended = false;
  function closeRoom() {
    if (!room) return;
    group.add(hero.group,spell.group,actors.group);
    room.dispose();
    inside=room=undefined;
    people=locals;
    current=street;
  }
  function enter(door:Door) {
    submerge(false);
    inside=door;
    room=door.lift ? undercity(small) : interior(door);
    people=door.lift ? locateResidents(true,room.surface) : [];
    current=occupied(room.surface,people);
    room.effects.add(hero.group,spell.group,actors.group);
    const {x,y,z}=room.spawn;
    movement.place(x,z,0,door.lift ? .12 : .063,"room",y);
    restart();
  }
  function restart() {
    reset=true;
    player.speaker=undefined;
    player.suspended=false;
  }
  const player: Exploration = {
    pose:movement.pose, input:movement.input,
    look(yaw,pitch) { movement.look(yaw,pitch); settled = false; },
    zoom(factor) { movement.zoom(factor); settled = false; },
    stop() { movement.stop(); settled = false; },
    get suspended() { return suspended; },
    set suspended(value) {
      suspended = value;
      previous = 0;
      settled = false;
    },
    region() {
      if (inside) return inside.region;
      const {x,z} = movement.pose;
      const i = Math.round((z+PAD)/CELL)*GRID.w + Math.round((x+PAD)/CELL);
      // Outlying islands belong to their own region, even when a different
      // capital is closer. On a bridge or a pier use the nearest capital.
      return terrain.height[i] > 0 ? lands[terrain.zone[i]].id : nearestLand(x,z).id;
    },
    arrive(region) {
      closeRoom();
      if (region==="zaun") return enter(lift);
      if (region==="reef") {
        submerge(true);
        movement.place(reef.x,reef.z,reef.yaw,reef.pitch,"sea",reef.y);
      } else {
        submerge(false);
        movement.summon(region);
      }
      restart();
    },
    landmarks:doors.filter(d=>d.principal),
    get door() { return nearestDoor(doors,movement.pose); },
    get inside() { return inside; },
    get neighbour() { return nearby(people,movement.pose,room?.surface??archipelago); },
    get speaker() { return speaker; },
    set speaker(value) {
      if (speaker===value) return;
      speaker=value;
      player.stop();
      hero.group.visible=spell.group.visible=!value;
      reset=true;
    },
    meet(resident) {
      if (room && (!inside?.lift || !resident.underground)) closeRoom();
      submerge(false);
      if (resident.underground && !room) enter(lift);
      const n=people.find(p=>p.id===resident.id)!;
      const {x,z,yaw}=approach(n);
      const y=current(x,z,n.head,1.15).floor;
      movement.place(x,z,yaw,.044,room ? "room" : "shore",y);
      movement.pose.facing=Math.atan2(n.x-x,z-n.z);
      movement.pose.distance=n.id==="Urgot" ? 21 : 18;
      restart();
    },
    visit(door) {
      closeRoom();
      submerge(false);
      const {x,y,z}=door.approach;
      movement.place(x,z,-door.angle,.04,"shore",y);
      movement.pose.distance=19;
      restart();
    },
    interact() {
      if (inside) {
        player.visit(inside);
        return;
      }
      const door=player.door;
      if (!door) return;
      enter(door);
    },
  };
  // Avoid running the cloth simulation, camera sweep and collision queries
  // between ambient frames, especially when reduced motion is enabled.
  function idle(time: number, animate: boolean) {
    const i = movement.input;
    if (reset || resized || !settled || i.forward || i.right || i.jump || i.held || i.turn || i.tilt || i.descend || i.dive) return false;
    if (!animate) previous = time;
    return true;
  }
  function update(time: number, animate: boolean, night: boolean, tracing:boolean) {
    const dt = previous && !player.suspended ? Math.max(0, Math.min(.15,(time-previous)/1000)) : 0;
    previous = time;
    const p = movement.pose;
    const moving = !speaker && !!(p.speed || p.vy || p.landing > .001 || Math.abs(p.bank) > .001);
    const {canDive,blockedAbove}=p;
    if (animate) clock += dt;
    if (room && "descend" in room) room.descend(p,animate);
    if (!speaker) movement.advance(dt);
    let changed = rig.update(p,dt,animate,reset,speaker);
    const wet = p.swimming && rig.camera.position.y<0;
    changed ||= wet!==submerged;
    submerge(wet);
    if (!room && (changed || resized)) {
      scenery.update(rig.camera,speaker ? {...p,x:speaker.x,z:speaker.z,bodyY:speaker.y} : p);
      if (submerged) bed!.update(rig.camera,p);
    }
    resized = false;
    const posing = hero.animate(p,dt,clock,rig.camera,animate);
    lighting.update(tracing && !submerged ? room?.lamps ?? lamps : undefined, room ? .55 : night ? 1 : .065);
    if (submerged) life!.update(p,clock,night);
    else {
      spell.update(p,clock,animate && !inside?.lift);
      actors.update(people,p,room?.surface??archipelago,clock,animate && !reset ? dt : 0,speaker,rig.bearing);
      if (room) room.update(clock,night,scene.environment);
      else sky.update(rig.camera,night,clock);
    }
    if (changed || moving || canDive!==p.canDive || blockedAbove!==p.blockedAbove) player.onFrame?.(p);
    reset = false;
    settled = (p.grounded || (p.water && p.y<=GLIDE_HEIGHT)) && !changed && !moving && !posing && !p.vx && !p.vz && !p.vy;
    return { changed, moving: moving || posing };
  }
  function hide() {
    player.speaker=undefined;
    closeRoom();
    entrances.visible=false;
    submerge(false);
    group.visible = false;
    player.stop();
    player.onFrame = undefined;
    scenery.restore();
  }
  function show(region: string) {
    entrances.visible=true;
    group.visible = true;
    player.arrive(region);
    return player;
  }
  return {
    player, show, hide, idle, update, camera: rig.camera,
    get lighting() { return speaker ? undefined : lighting; },
    get submerged() { return submerged; },
    get world() { return room?.world ?? scene; },
    get sun() { return room?.sun; },
    get effects() { return room?.effects ?? (submerged ? life!.effects : effects); },
    resize(w:number,h:number) { rig.resize(w,h); resized = true; },
    dispose() {
      closeRoom();
      submerge(false);
      sky.dispose();
      hero.dispose();
      bed?.dispose();
      for (const layer of [bed?.group,life?.effects]) layer?.traverse(o=>{
        if (o instanceof THREE.Mesh || o instanceof THREE.Points) {
          o.geometry.dispose();
          o.material.dispose();
          if (o instanceof THREE.InstancedMesh) o.dispose();
        }
      });
    },
  };
}
