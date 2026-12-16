import * as THREE from "three";
import { CELL, GRID, PAD, type Terrain } from "../terrain";
import { lands } from "../trail";
import { gullCount } from "../traffic";
import { lanternsIn, travellerLighting } from "../lanterns";
import { buildSurfaces, type Surfaces } from "./surfaces";
import { createMovement, GLIDE_HEIGHT, nearestLand, type Movement, type Pose } from "./movement";
import { followCamera } from "./camera";
import { horizon } from "./sky";
import { summoning } from "./summoning";
import { traveller } from "./traveller";
import { sceneryVisibility } from "./visibility";
import { streetShadows } from "./sunlight";
import { motionStep } from "./renderBudget";
import { reef, seabed } from "./seabed";
import { marineLife } from "./marineLife";
import { doorModels, findDoors, nearestDoor, type Door } from "./doorways";
import { interior } from "./rooms";
import { lift, liftStation } from "./lift";
import { undercity } from "./zaun";
import { approach, locateResidents, nearby, occupied, type Neighbour, type Resident } from "./residents";
import { inhabitants } from "./inhabitants";
import { explorationTextures } from "./textures";
import { sceneryFinishes } from "./finishes";
import { quayside } from "./quayside";
import { undergrowth } from "./undergrowth";
import { seabirds } from "./wildlife";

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
export function createExploration(terrain: Terrain, scene: THREE.Scene, effects: THREE.Scene, small: boolean, galleon: THREE.Group,
  refresh:(geometryChanged:boolean)=>void=()=>{},vessels=galleon) {
  const textures=explorationTextures(small,refresh);
  const shadows=streetShadows(small);
  const finishes=sceneryFinishes(textures,shadows.apply);
  let restoreWorld:(()=>void) | undefined, restoreRoom:(()=>void) | undefined, restoreBed:(()=>void) | undefined;
  const outside = buildSurfaces(terrain,scene,galleon);
  const doors=findDoors(scene,outside), entrances=doorModels(doors);
  doors.push(lift);
  entrances.add(liftStation());
  const panels=buildSurfaces(-Infinity,entrances);
  const portals=sceneryVisibility(entrances,small,small?290:480);
  const verges=undergrowth(terrain,textures,small);
  verges.group.children.forEach(o=>{if(o instanceof THREE.Mesh) shadows.apply(o.material);});
  entrances.add(quayside(),verges.group);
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
  const stepTime=motionStep();
  const sky = horizon(textures), hero = traveller(surface,textures), spell = summoning(surface);
  const group = new THREE.Group(), actors=inhabitants(textures);
  const flock=seabirds(textures,gullCount);
  const lamps=lanternsIn(scene), nearbyLights=new THREE.Group();
  const lighting=travellerLighting(hero.body,nearbyLights,small,actors.casters);
  const pools=Array.from({length:small?3:5},()=>new THREE.PointLight(0xffffff,0,35,2));
  const streetLights=new THREE.Group();
  streetLights.add(...pools);
  scene.add(streetLights);
  group.add(sky.dome,hero.group,spell.group,actors.group,nearbyLights,flock.mesh);
  let speaker:Neighbour | undefined;
  effects.add(group);
  function submerge(wet:boolean) {
    if (wet===submerged) return;
    submerged=wet;
    if (wet) {
      bed ??= seabed(terrain,small);
      restoreBed ??= finishes.dress(bed.group);
      life ??= marineLife(terrain,textures);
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
    group.add(hero.group,spell.group,actors.group,nearbyLights);
    restoreRoom?.();
    restoreRoom=undefined;
    room.dispose();
    inside=room=undefined;
    people=locals;
    current=street;
  }
  function enter(door:Door) {
    submerge(false);
    inside=door;
    room=door.lift ? undercity(small) : interior(door);
    const walls=finishes.dress(room.world), fittings=finishes.dress(room.effects);
    restoreRoom=()=>{fittings();walls();};
    people=door.lift ? locateResidents(true,room.surface) : [];
    current=occupied(room.surface,people);
    room.effects.add(hero.group,spell.group,actors.group,nearbyLights);
    const {x,y,z}=room.spawn;
    movement.place(x,z,0,door.lift ? .12 : .063,"room",y);
    restart();
  }
  function restart() {
    reset=true;
    player.speaker=undefined;
    player.suspended=false;
    actors.prefetch(people,movement.pose);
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
      hero.group.visible=spell.group.visible=flock.mesh.visible=!value;
      // Include the horizon in the lens blur, including the boundaries of
      // the mountains. Outside dialogue it stays in the animated layer.
      if(value && !room) scene.add(sky.dome);
      else if(sky.dome.parent!==group) group.add(sky.dome);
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
    if (!animate) {
      previous = time;
      stepTime(0);
    }
    return true;
  }
  function update(time: number, animate: boolean, night: boolean, tracing:boolean) {
    const dt = stepTime(previous && !player.suspended ? (time-previous)/1000 : 0);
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
    shadows.update(p,rig.camera);
    if (!room && (changed || resized)) {
      portals.update(rig.camera,p);
      flock.focus(rig.camera);
      if (submerged) bed!.update(rig.camera,p);
      else verges.update(rig.camera);
    }
    resized = false;
    const posing = hero.animate(p,dt,clock,rig.camera,animate);
    lighting.update(!submerged ? room?.lamps ?? lamps : undefined, room ? .55 : night ? 1 : .065);
    if(!room && !submerged) {
      // Cast warm light onto the actual boards and masonry even with
      // screen-space reflections disabled. Reuse the sorted lamp list.
      pools.forEach((source,i)=>{
        const lamp=lighting.lamps[i];
        source.intensity=(tracing?54:108)*lighting.weight(i,pools.length);
        if(lamp) {
          source.position.copy(lamp.position);
          source.color.copy(lamp.color);
        }
      });
    }
    if (submerged) life!.update(p,clock,night,rig.camera);
    else {
      spell.update(p,clock,animate && !inside?.lift);
      actors.update(people,p,room?.surface??archipelago,clock,animate && !reset ? dt : 0,speaker,rig.bearing);
      if (room) room.update(clock,night,scene.environment,!!speaker);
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
    restoreWorld?.();
    restoreWorld=undefined;
    streetLights.visible=false;
    group.visible = false;
    player.stop();
    player.onFrame = undefined;
    scenery.restore();
    portals.restore();
  }
  function show(region: string) {
    if(!restoreWorld) {
      const restore=finishes.dress(scene), ship=finishes.dress(vessels);
      restoreWorld=()=>{ship();restore();};
    }
    streetLights.visible=true;
    entrances.visible=true;
    group.visible = true;
    player.arrive(region);
    return player;
  }
  return {
    player, show, hide, idle, update, camera: rig.camera, skyPhoto:sky.photo, flock, shadowFocus:shadows.focus,
    prime:textures.prime,
    prepareScenery(shadowPass:boolean) {
      const p=movement.pose;
      scenery.update(rig.camera,speaker ? {...p,x:speaker.x,z:speaker.z,bodyY:speaker.y} : p,shadowPass);
    },
    get lighting() { return speaker ? undefined : lighting; },
    get submerged() { return submerged; },
    get world() { return room?.world ?? scene; },
    get sun() { return room?.sun; },
    get effects() { return room?.effects ?? (submerged ? life!.effects : effects); },
    resize(w:number,h:number) { rig.resize(w,h); resized = true; },
    dispose() {
      player.speaker=undefined;
      closeRoom();
      submerge(false);
      restoreWorld?.();
      restoreBed?.();
      scenery.dispose();
      portals.dispose();
      scene.remove(streetLights);
      finishes.dispose();
      textures.dispose();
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
