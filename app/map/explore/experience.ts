import * as THREE from "three";
import { TREASURE_IDS, TREASURE_SITES, inReach, type TreasureId, type TreasureVisit } from "@/lib/treasures";
import { canHighFive, type Explorer, type Gesture, type VoyagePose } from "@/lib/voyage";
import { CELL, GRID, PAD, type Terrain } from "../terrain";
import { lands, WORLD } from "../trail";
import { gullCount } from "../traffic";
import { lanternsIn, travellerLighting } from "../lanterns";
import { buildSurfaces, skyline, type Surfaces } from "./surfaces";
import { createMovement, directionDelta, GLIDE_HEIGHT, nearestLand, type Movement, type Pose } from "./movement";
import { followCamera } from "./camera";
import { horizon } from "./sky";
import { summoning } from "./summoning";
import { traveller, travellerModels } from "./traveller";
import { primeOrnaments } from "./summoner";
import { sceneryVisibility } from "./visibility";
import { terrainOcclusion } from "./occlusion";
import { streetShadows } from "./sunlight";
import { motionStep } from "./renderBudget";
import { reef, seabed } from "./seabed";
import { marineLife } from "./marineLife";
import { doorModels, findDoors, nearestDoor, type Door } from "./doorways";
import { interior } from "./rooms";
import { lift, liftStation } from "./lift";
import { undercity } from "./zaun";
import { approach, locateResidents, nearby, occupied, residents, type Neighbour, type Resident } from "./residents";
import { inhabitants } from "./inhabitants";
import { explorationTextures } from "./textures";
import { sceneryFinishes } from "./finishes";
import { quayside } from "./quayside";
import { undergrowth } from "./undergrowth";
import { seabirds } from "./wildlife";
import { treasureModels, treasureSolids } from "./treasureModels";
import { beside, companions, doorSpace, unobstructed, type PartyMember } from "./companions";
import { sailing, type Sailing } from "./sailing";
import { airship as createAirship, type Airship } from "./airship";
import { nauticalChart } from "./chart";
import { immersionAt, waveHeight } from "../swell";
import { ambience } from "./ambience";

export type Exploration = Pick<Movement, "pose" | "input" | "look" | "zoom" | "stop"> & {
  arrive(region: string): void;
  visit(door:Door):void;
  meet(resident:Resident):void;
  interact():void;
  readonly ship:Sailing;
  readonly airship:Airship;
  readonly vehicle?:Sailing | Airship;
  readonly sound:Pick<ReturnType<typeof ambience>,"supported"|"volume"|"setVolume">;
  drawChart(canvas:HTMLCanvasElement):void;
  disembark():void;
  readonly neighbour?:Neighbour;
  readonly treasure?:TreasureId;
  visitPosition(night:boolean):TreasureVisit;
  setTreasures(ids:readonly TreasureId[]):void;
  location(): VoyagePose;
  entrance(target: VoyagePose): Door | undefined;
  join(target: VoyagePose): boolean;
  canTap(target: VoyagePose): boolean;
  setParty(me: Explorer | undefined, members: PartyMember[], version: string, gesture?: Gesture, partner?:string): void;
  marker(id: string): { x: number; y: number; duo: boolean } | undefined;
  portrait(): void;
  readonly posing: boolean;
  speaker?:Neighbour;
  readonly landmarks:Door[];
  readonly door?:Door;
  readonly inside?:Door;
  district(): typeof lands[number]["id"] | undefined;
  region(): typeof lands[number]["id"];
  suspended: boolean;
  onFrame?: (pose: Pose) => void;
  onTravel?: () => void;
};

// At altitude a narrow channel belongs to the nearest island. Measure
// from the actual position, so crossing a grid line can't flip the name.
function nearbyCoast(t:Terrain,x:number,y:number,z:number) {
  const u=(x+PAD)/CELL,v=(z+PAD)/CELL,r=Math.min(96,y*.5)/CELL;
  const left=Math.max(0,Math.ceil(u-r)),right=Math.min(GRID.w-1,Math.floor(u+r));
  const top=Math.max(0,Math.ceil(v-r)),bottom=Math.min(GRID.h-1,Math.floor(v+r));
  let best=r*r,zone:number|undefined;
  for(let row=top;row<=bottom;row++) {
    const dz=(v-row)**2;
    for(let col=left;col<=right;col++) {
      const i=row*GRID.w+col;
      if(t.height[i]<=0) continue;
      const d=(u-col)**2+dz;
      if(d<best) { best=d; zone=t.zone[i]; }
    }
  }
  if(zone!==undefined) return lands[zone].id;
}

/** Created on first invocation only. The original orbit camera, zoom and
 * target remain untouched for the return to the relief map. */
export function createExploration(terrain: Terrain, scene: THREE.Scene, effects: THREE.Scene, small: boolean, galleon: THREE.Group,
  refresh:(geometryChanged:boolean)=>void=()=>{},vessels=galleon) {
  const textures=explorationTextures(small,refresh);
  const sound=ambience(terrain);
  const shadows=streetShadows(small);
  const finishes=sceneryFinishes(textures,shadows.apply);
  let restoreWorld:(()=>void) | undefined, restoreRoom:(()=>void) | undefined;
  const roofs=skyline(terrain);
  const outside = buildSurfaces(terrain,scene,galleon,roofs);
  const buildings=terrainOcclusion(terrain,scene);
  const doors=findDoors(scene,outside), entrances=doorModels(doors);
  doors.push(lift);
  const doorsBySpace = new Map(doors.map(d => [doorSpace(d), d]));
  entrances.add(liftStation());
  const panels=buildSurfaces(-Infinity,entrances);
  const portals=sceneryVisibility(entrances,small,small?290:480);
  const verges=undergrowth(terrain,textures,small);
  verges.group.children.forEach(o=>{if(o instanceof THREE.Mesh) shadows.apply(o.material);});
  entrances.add(quayside(),verges.group);
  scene.add(entrances);
  let room:ReturnType<typeof interior | typeof undercity> | undefined;
  let inside:Door | undefined;
  // Create the reef once, while loading the explorer. The near floor
  // supplies the surface refraction as well as submerged collisions.
  const bed=seabed(terrain,small), life=marineLife(terrain,textures);
  const restoreBed=finishes.dress(bed.group);
  let submerged=false, immersion=0, previousDepth=-Infinity;
  const archipelago:Surfaces = (x,z,head,radius,wet) => {
    const s = outside(x,z,head,radius,wet);
    const extra = (wet ? bed.obstacles : panels)(x,z,head,radius);
    s.ceiling = Math.min(s.ceiling,extra.ceiling);
    s.floor = Math.max(s.floor,extra.floor);
    return s;
  };
  const locals=locateResidents(false,archipelago);
  let people=locals;
  const street=occupied(archipelago,[...locals,...treasureSolids("coast"),...treasureSolids("reef")]);
  let current=street;
  const surface:Surfaces = (...args) => current(...args);
  const scenery = sceneryVisibility(scene,small);
  const movement = createMovement(surface), rig = followCamera(surface,outside);
  const ship=sailing(galleon,outside,movement);
  const airship=createAirship(movement,roofs.bake());
  const cell=()=>Math.round((movement.pose.z+PAD)/CELL)*GRID.w+Math.round((movement.pose.x+PAD)/CELL);
  function leaveVehicles() {
    ship.moor();
    airship.release();
  }
  const stepTime=motionStep();
  const redraw = () => refresh(false);
  const models=travellerModels(textures);
  const sky = horizon(textures), hero = traveller(surface,textures,models,redraw), spell = summoning(surface);
  const crew = companions(surface,textures,models,redraw,ship.onDeck,hero);
  let gesture: Gesture | undefined, partyChanged = false;
  let savedView: Pick<Pose,"yaw"|"pitch"|"distance"> | undefined;
  const group = new THREE.Group(), actors=inhabitants(textures);
  const treasures=treasureModels(finishes.dress);
  let found:readonly TreasureId[]=[];
  function area() {
    if (inside) return inside.lift ? "zaun" : inside.principal ? inside.region : "annex";
    return submerged ? "reef" : "coast";
  }
  function showTreasures() {
    const parent = room?.effects ?? (submerged ? life.effects : group);
    treasures.show(area(), parent);
    if (crew.layer.parent !== parent) parent.add(crew.layer);
  }
  const space = () => inside ? doorSpace(inside) : movement.pose.swimming ? "sea" : "land";
  const flock=seabirds(textures,gullCount);
  const lamps=[...lanternsIn(scene),...ship.lights], nearbyLights=new THREE.Group();
  const lighting=travellerLighting(hero.body,nearbyLights,small,actors.casters);
  const pools=Array.from({length:small?3:5},()=>new THREE.PointLight(0xffffff,0,35,2));
  const streetLights=new THREE.Group();
  streetLights.add(...pools);
  scene.add(streetLights);
  group.add(sky.dome,hero.group,spell.group,actors.group,nearbyLights,flock.mesh);
  let speaker:Neighbour | undefined;
  effects.add(group);
  function submerge(wet:boolean) {
    immersion=Number(wet);
    if (wet===submerged) return;
    submerged=wet;
    (wet ? life.effects : group).add(hero.group);
    showTreasures();
  }
  // Reuse the posed skeletons in both halves of a split view. Moving
  // them for a draw never changes the active area or the simulation.
  function reefPass(draw:(layer:THREE.Scene)=>void) {
    const body=hero.group.parent, party=crew.layer.parent;
    life.effects.add(hero.group,crew.layer);
    try { draw(life.effects); }
    finally {
      body?.add(hero.group);
      party?.add(crew.layer);
    }
  }
  let reset = true, resized = false, previous = 0, clock = 0;
  let settled = false, suspended = false;
  function closeRoom() {
    if (!room) return;
    treasures.detach();
    crew.layer.removeFromParent();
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
    current=occupied(room.surface,[...people,...treasureSolids(area())]);
    room.effects.add(hero.group,spell.group,actors.group,nearbyLights);
    const {x,y,z}=room.spawn;
    movement.place(x,z,0,door.lift ? .12 : .063,"room",y);
    restart();
  }
  function restart() {
    reset=true;
    savedView=undefined;
    if(airship.piloting) movement.pose.water=terrain.height[cell()]<=0;
    showTreasures();
    player.speaker=undefined;
    hero.group.visible=!airship.piloting;
    player.suspended=false;
    actors.prefetch(people,movement.pose);
    // Replace the previous location and prompts before the first draw
    // at a fast-travel destination, which can include a texture upload.
    player.onFrame?.(movement.pose);
    player.onTravel?.();
  }
  const player: Exploration = {
    pose:movement.pose, input:movement.input, ship, airship, sound, drawChart:nauticalChart(terrain,doors),
    get vehicle() { return airship.piloting ? airship : ship.piloting ? ship : undefined; },
    look(yaw,pitch) { (player.vehicle??movement).look(yaw,pitch); settled = false; },
    zoom(factor) { (player.vehicle??movement).zoom(factor); settled = false; },
    stop() { movement.stop(); settled = false; },
    get suspended() { return suspended; },
    set suspended(value) {
      suspended = value;
      previous = 0;
      settled = false;
    },
    district() {
      if (inside) return inside.region;
      const {x,y,z,water,flying,swimming} = movement.pose;
      if(swimming) return;
      const i = cell();
      // Outlying islands belong to their own region, even when a different
      // capital is closer. On a bridge or a pier use the nearest capital.
      if(terrain.height[i]>0) return lands[terrain.zone[i]].id;
      if(!water) return nearestLand(x,z).id;
      if(flying) return nearbyCoast(terrain,x,y,z);
    },
    region() {
      return player.district() ?? nearestLand(movement.pose.x,movement.pose.z).id;
    },
    arrive(region) {
      leaveVehicles();
      closeRoom();
      if (region==="zaun") return enter(lift);
      if (region==="reef") {
        submerge(true);
        movement.place(reef.x,reef.z,reef.yaw,reef.pitch,"sea",reef.y);
      } else {
        submerge(false);
        if(region==="galleon") ship.board();
        else if(region==="airship") airship.board();
        else movement.summon(region);
      }
      restart();
    },
    landmarks:doors.filter(d=>d.principal),
    get door() { return player.vehicle ? undefined : nearestDoor(doors,movement.pose); },
    get inside() { return inside; },
    get neighbour() { return player.vehicle ? undefined : nearby(people,movement.pose,room?.surface??archipelago); },
    location() {
      const {x,y,z,facing,grounded,swimming,flying}=movement.pose;
      return { x, y, z, facing: Math.atan2(Math.sin(facing), Math.cos(facing)), region: player.region(), space: space(), ...ship.position(),
        stance: swimming ? "swim" : flying ? "flight" : grounded ? "ground" : "air" };
    },
    entrance(target) { return doorsBySpace.get(target.space); },
    canTap(target) {
      const peer=target.deck ? {...target,...ship.onDeck(target.deck)} : target;
      return canHighFive(player.location(),peer) && unobstructed(movement.pose,peer,surface);
    },
    join(target) {
      if(target.deck) {
        if(!ship.piloting) player.arrive("galleon");
        return true;
      }
      const wet = target.space==="sea";
      const building = !wet && target.space!=="land";
      const door = player.entrance(target);
      if (building && !door) return false;
      if (door) {
        const w = door.lift ? 70 : door.principal ? 37 : 25, d = door.lift ? 114 : door.principal ? 54 : 38;
        if (Math.abs(target.x-WORLD.w/2)>w || Math.abs(target.z-WORLD.h/2)>d) return false;
      }
      leaveVehicles();
      if (inside!==door) {
        closeRoom();
        if (door) {
          enter(door);
          if (room && "descend" in room) room.descend(movement.pose,false);
        }
      }
      submerge(wet);
      const spot = beside(target,surface) ?? target;
      const yaw = Math.atan2(target.x-spot.x,spot.z-target.z);
      movement.place(spot.x,spot.z,yaw-.64,.12,wet ? "sea" : door ? "room" : "shore",spot.y);
      const p=movement.pose;
      p.distance = 20;
      p.facing = yaw;
      if (target.stance==="flight" || target.stance==="air") {
        p.flying = target.stance==="flight";
        p.grounded = false;
      }
      restart();
      return true;
    },
    setParty(me,members,version,reaction,partner) {
      hero.customise(me,version);
      const driving=ship.piloting;
      ship.sync(me?.puuid,members);
      if(driving!==ship.piloting) reset=true;
      crew.sync(members,version,partner);
      gesture=reaction;
      settled=false;
      partyChanged=true;
    },
    marker(id) { return crew.marker(id,rig.camera); },
    get posing() { return !!savedView; },
    portrait() {
      if(player.vehicle) {
        player.vehicle.switchView();
        reset=true;
        return;
      }
      const p=movement.pose;
      if (savedView) {
        Object.assign(p,savedView);
        savedView=undefined;
      } else {
        movement.stop();
        savedView={yaw:p.yaw,pitch:p.pitch,distance:p.distance};
        movement.look(directionDelta(p.yaw,p.facing+Math.PI),.035-p.pitch);
        p.distance=14;
      }
      reset=true;
    },
    visitPosition(night) {
      const {x,y,z}=movement.pose;
      return { area:area(), x:inside ? x-WORLD.w/2 : x, y, z:inside ? z-WORLD.h/2 : z, night };
    },
    get treasure() {
      const p=movement.pose;
      if (player.vehicle || (!p.grounded && !p.swimming) || submerged!==p.swimming) return;
      const pos=player.visitPosition(false);
      return TREASURE_IDS.find(id=>{
        if (found.includes(id) || !inReach(id,pos)) return false;
        const site=TREASURE_SITES[id];
        // Check the line of sight from eye height to the object, so the
        // throne and the underside of a bridge cannot be searched through.
        for(let i=1;i<6;i++) {
          const x=p.x+(site.x-pos.x)*i/6, z=p.z+(site.z-pos.z)*i/6;
          const y=p.y+5+(site.y-p.y-2)*i/6;
          const s=(room?.surface??archipelago)(x,z,y,0,p.swimming);
          if(s.floor>y || s.ceiling<y) return false;
        }
        return true;
      });
    },
    setTreasures(ids) {
      if (found.length===ids.length && ids.every(id=>found.includes(id))) return;
      found=ids;
      refresh(false);
      player.onFrame?.(movement.pose);
    },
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
      leaveVehicles();
      if (room && (!inside?.lift || !resident.underground)) closeRoom();
      submerge(false);
      if (resident.underground && !room) enter(lift);
      const n=people.find(p=>p.id===resident.id)!;
      const {x,z,yaw}=approach(n);
      const y=current(x,z,n.head,1.15).floor;
      // The foundry's approach is offset to reveal the gun past the
      // traveller. Look further towards the centre on a narrow phone.
      const mech=n.id==="Urgot";
      const portrait=mech ? 1-THREE.MathUtils.smoothstep(rig.camera.aspect,.44,.88) : 0;
      movement.place(x,z,yaw+.419*portrait,mech ? .185+.064*portrait : .044,room ? "room" : "shore",y);
      movement.pose.facing=Math.atan2(n.x-x,z-n.z);
      movement.pose.distance=mech ? 21 : 18;
      restart();
    },
    visit(door) {
      leaveVehicles();
      closeRoom();
      submerge(false);
      const {x,y,z}=door.approach;
      movement.place(x,z,-door.angle,.04,"shore",y);
      movement.pose.distance=19;
      restart();
    },
    disembark() {
      if(airship.piloting) {
        airship.jump();
        restart();
        return;
      }
      if(!ship.action() || ship.action()==="board") return;
      ship.disembark();
      restart();
    },
    interact() {
      if(airship.piloting) return player.disembark();
      if(airship.near()) return player.arrive("airship");
      const action=ship.action();
      if(action) {
        if(savedView) player.portrait();
        if(action==="board") ship.board();
        if(action==="steer") ship.steer();
        if(action==="release") ship.moor();
        if(action==="disembark") ship.disembark();
        restart();
        return;
      }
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
    if (reset || resized || !settled || ship.moving || airship.moving || i.forward || i.right || i.jump || i.held || i.turn || i.tilt || i.descend || i.dive) return false;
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
    const i = movement.input;
    if (savedView && (i.forward || i.right || i.jump || i.dive || i.descend)) player.portrait();
    const moving = !speaker && !!(p.speed || p.vy || p.landing > .001 || Math.abs(p.bank) > .001);
    const {canDive,blockedAbove,swimming}=p;
    if (animate) clock += dt;
    if (room && "descend" in room) room.descend(p,animate);
    let sailing=false;
    if (!speaker) {
      if(room) movement.advance(dt);
      else {
        sailing=ship.update(dt,clock,airship.piloting);
        airship.update(dt,clock,animate);
        if(airship.piloting) p.water=terrain.height[cell()]<=0;
      }
    }
    let changed = rig.update(p,dt,animate,reset,speaker,player.vehicle);
    const fraction=p.swimming ? immersionAt(rig.camera.position,clock) : 0;
    const wet=fraction===1;
    const depth=swimming || p.swimming ? waveHeight(p.x-WORLD.w/2,p.z-WORLD.h/2,clock)-p.bodyY : -Infinity;
    // The leading shoulder enters before the centre of the body.
    // Distinct thresholds keep passing ripples from repeating a splash.
    const entering=previousDepth<2.6 && depth>=2.6 && p.vy<0;
    const emerging=previousDepth>=5.2 && depth<5.2 && p.vy>0;
    const splash=reset ? 0 : entering ? 1 : emerging ? .64 : 0;
    previousDepth=depth;
    if(splash && animate) life.splash(p,clock,splash);
    changed ||= wet!==submerged;
    submerge(wet);
    immersion=fraction;
    sound.update(p,immersion,inside?.lift ? "zaun" : inside ? "room" : "coast",ship.boat,night,splash,airship.piloting);
    shadows.update(p,rig.camera);
    if (!room && (changed || resized)) {
      portals.update(rig.camera,p);
      flock.focus(rig.camera);
      bed.group.visible=rig.camera.position.y<180;
      if(bed.group.visible) bed.update(rig.camera,p);
      if(!submerged) verges.update(rig.camera);
    }
    resized = false;
    const posing = !airship.piloting && hero.animate(p,dt,clock,rig.camera,animate,gesture,ship.piloting);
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
    if (immersion>0) life.update(p,clock,night,rig.camera);
    if(!submerged) {
      spell.update(p,clock,animate && !inside?.lift && !player.vehicle);
      spell.group.visible=!p.swimming && !speaker && !airship.piloting;
      actors.update(people,p,room?.surface??archipelago,clock,animate && !reset ? dt : 0,speaker,rig.bearing);
      if (room) room.update(clock,night,scene.environment,!!speaker);
      else sky.update(rig.camera,night,clock);
    }
    treasures.update(p,rig.camera,clock,found,!!speaker || player.posing,night);
    const social = crew.update(p,space(),rig.camera,dt,clock,animate,!!speaker,gesture) || partyChanged;
    partyChanged=false;
    if (changed || social || sailing || moving || airship.piloting || canDive!==p.canDive || blockedAbove!==p.blockedAbove) player.onFrame?.(p);
    reset = false;
    settled = (airship.piloting || p.grounded || (p.water && p.y<=GLIDE_HEIGHT)) && !changed && !moving && !posing && !social && !p.vx && !p.vz && !p.vy;
    return { changed, moving: moving || posing || social || sailing || airship.moving, splash:animate ? splash : 0 };
  }
  function hide() {
    sound.close();
    player.speaker=undefined;
    player.setParty(undefined,[], "");
    ship.reset();
    airship.reset(clock);
    closeRoom();
    entrances.visible=false;
    submerge(false);
    bed.group.removeFromParent();
    restoreWorld?.();
    restoreWorld=undefined;
    streetLights.visible=false;
    group.visible = false;
    player.stop();
    player.onFrame = undefined;
    scenery.restore();
    portals.restore();
    buildings.restore();
  }
  function show(destination: string) {
    sound.open();
    // The overview also animates this hull, at the secret's map position.
    // Restore its sailing transform before resolving a direct deck arrival.
    ship.reset();
    if(!restoreWorld) {
      const restore=finishes.dress(scene), ship=finishes.dress(vessels);
      restoreWorld=()=>{ship();restore();};
    }
    streetLights.visible=true;
    scene.add(bed.group);
    entrances.visible=true;
    group.visible = true;
    const resident=residents.find(n=>n.id===destination);
    if(resident) player.meet(resident);
    else player.arrive(destination);
    return player;
  }
  return {
    player, show, hide, idle, update, reefPass, camera: rig.camera, skyPhoto:sky.photo, flock, shadowFocus:shadows.focus,
    prime(renderer:THREE.WebGLRenderer) {
      const ready=primeOrnaments();
      return textures.prime(renderer) && ready;
    },
    prepareScenery(shadowPass:boolean) {
      const p=movement.pose;
      buildings.update(rig.camera,shadowPass,submerged);
      scenery.update(rig.camera,speaker ? {...p,x:speaker.x,z:speaker.z,bodyY:speaker.y} : p,shadowPass);
    },
    get lighting() { return speaker ? undefined : lighting; },
    get submerged() { return submerged; },
    get immersion() { return immersion; },
    get seconds() { return clock; },
    get world() { return room?.world ?? scene; },
    get sun() { return room?.sun; },
    get effects() { return room?.effects ?? (submerged ? life.effects : effects); },
    resize(w:number,h:number) { rig.resize(w,h); resized = true; },
    dispose() {
      sound.close();
      player.speaker=undefined;
      closeRoom();
      submerge(false);
      treasures.dispose();
      crew.dispose();
      restoreWorld?.();
      bed.group.removeFromParent();
      restoreBed();
      buildings.restore();
      scenery.dispose();
      portals.dispose();
      scene.remove(streetLights);
      finishes.dispose();
      textures.dispose();
      sky.dispose();
      hero.dispose();
      models.dispose();
      bed.dispose();
      for (const layer of [bed.group,life.effects]) layer.traverse(o=>{
        if (o instanceof THREE.Mesh || o instanceof THREE.Points) {
          o.geometry.dispose();
          o.material.dispose();
          if (o instanceof THREE.InstancedMesh) o.dispose();
        }
      });
    },
  };
}
