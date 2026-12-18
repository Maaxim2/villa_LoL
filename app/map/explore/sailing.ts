import * as THREE from "three";
import { MAX_ASTERN, MAX_KNOTS, MOTION_INTERVAL, type DeckPosition, type ShipFix, type VoyagePose } from "@/lib/voyage";
import { beamAt, deckAt, HALF_LENGTH, HELM, SHIP_SCALE, withinDeck } from "@/lib/deck";
import { trimSails } from "../galleon";
import { lanternsIn } from "../lanterns";
import { secrets } from "../secrets";
import { WORLD } from "../trail";
import { waveHeight } from "../swell";
import type { PartyMember } from "./companions";
import { directionDelta, limits, type Movement, type Pose } from "./movement";
import type { Surfaces } from "./surfaces";

const X=WORLD.w/2,Z=WORLD.h/2,home=secrets.ship;
const {clamp,damp,lerp}=THREE.MathUtils;
const normalise=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a));
const CHASE_PITCH=.34;
// Start just off the atlas berth, facing the broad passage between the
// two southern reefs. A straight departure reaches open water.
const initial=()=>({x:home.x+9,z:home.y+8,heading:2.44,knots:0,rudder:0,blocked:false});
export type Navigation=ReturnType<typeof initial>;
export type ShipAction="board"|"steer"|"release"|"disembark";
export type Sailing=ReturnType<typeof sailing>;

// Probe the hull's changing beam as well as both ends. Include the
// bowsprit for clearance under bridges, but it doesn't need draught.
const stations=Array.from({length:13},(_,i)=>{
  const x=HALF_LENGTH*(i/6-1);
  return {along:x*SHIP_SCALE,width:beamAt(x)*SHIP_SCALE};
});
export function clearWater(coast:Surfaces,x:number,z:number,heading:number) {
  const sin=Math.sin(heading),cos=Math.cos(heading);
  for(const {along,width} of stations) {
    for(let i=-2;i<=2;i++) {
      const offset=width*i/2;
      const u=x+sin*along+cos*offset, v=z-cos*along+sin*offset;
      if(u<limits.west || u>limits.east || v<limits.north || v>limits.south) return false;
      const depth=i===0 ? 3.4*SHIP_SCALE : Math.abs(i)===1 ? 2.45*SHIP_SCALE : .8;
      if(coast(u,v,98,2.1,true,true).floor> -depth) return false;
    }
  }
  return coast(x+sin*61,z-cos*61,28,1,true,true).floor<10;
}

/** Integrate in short, swept steps even on a slow phone. The rudder can
 * still turn the hull slowly at rest, making it possible to leave a cove. */
export function navigate(boat:Navigation,input:Movement["input"],seconds:number,coast:Surfaces) {
  const throttle=clamp(input.forward,-1,1), turn=clamp(input.right,-1,1);
  const brake=input.held || input.jump;
  const duration=clamp(seconds,0,.15), steps=Math.ceil(duration*60);
  const dt=duration/Math.max(1,steps);
  const target=brake ? 0 : throttle*(throttle<0 ? MAX_ASTERN : input.sprint ? MAX_KNOTS : 21);
  if(steps>0) input.jump=input.dive=false;
  for(let i=0;i<steps;i++) {
    const change=brake ? 35 : !target ? 4.3 : target*boat.knots<0 ? 21 : 8.6;
    boat.knots+=clamp(target-boat.knots,-change*dt,change*dt);
    boat.rudder=damp(boat.rudder,turn,6,dt);
    if(Math.abs(boat.rudder)<.001) boat.rudder=0;
    const velocity=boat.knots*2.058; // Four map units per metre.
    const yaw=boat.rudder*(velocity<-.01?-1:1)*(.46+.36*Math.min(1,Math.abs(velocity)/22))*dt;
    if(!yaw && !velocity) { boat.blocked=false; continue; }
    const angle=normalise(boat.heading+yaw);
    const x=boat.x+Math.sin(angle)*velocity*dt,z=boat.z-Math.cos(angle)*velocity*dt;
    boat.blocked=!clearWater(coast,x,z,angle);
    if(!boat.blocked) {
      boat.x=x; boat.z=z; boat.heading=angle;
    } else {
      // Separate the two components at contact. Keep a clear turn, or
      // back away from a wall even if a held rudder would swing into it.
      if(yaw && clearWater(coast,boat.x,boat.z,angle)) boat.heading=angle;
      else if(yaw && velocity && clearWater(coast,x,z,boat.heading)) {
        boat.x=x; boat.z=z; boat.blocked=false;
        continue;
      }
      boat.knots=0;
    }
  }
}

/** One vessel for the current exploration. All walking and steering use
 * its current world matrix, including heave and heel, before the next draw. */
export function sailing(group:THREE.Group,coast:Surfaces,movement:Movement) {
  const boat=initial(),p=movement.pose,tmp=new THREE.Vector3(),inverse=new THREE.Matrix4();
  const lights=lanternsIn(group);
  const sockets=lights.map(lamp=>group.worldToLocal(lamp.position.clone()));
  let piloting=false,keeper=false,skipper:string|undefined,remote:ShipFix|undefined;
  let passengers:DeckPosition[]=[];
  let remaining=0,lookTime=0,jumping=false,bowView=false;
  function placeShip(time:number) {
    const underway=Math.abs(boat.knots)/MAX_KNOTS;
    const x=boat.x-X,z=boat.z-Z,sin=Math.sin(boat.heading),cos=Math.cos(boat.heading);
    const heave=(along:number,across:number)=>waveHeight(x+along*sin+across*cos,z-along*cos+across*sin,time);
    const bow=heave(28,0), stern=heave(-28,0), port=heave(0,-9), starboard=heave(0,9);
    group.position.set(x,.46+(bow+stern+port+starboard)*.25,z);
    // The ballast damps short cross-waves. Limit heel so the helmsman
    // stays over the wheel even on a crest at full rudder.
    const roll=.033*Math.tanh((port-starboard)/.94);
    group.rotation.set(roll-boat.rudder*underway*.12,Math.PI/2-boat.heading,
      (bow-stern)/72+underway*.021,"YXZ");
    trimSails(group,time,boat.rudder);
    group.updateMatrixWorld(true);
    inverse.copy(group.matrixWorld).invert();
    lights.forEach((lamp,i)=>lamp.position.copy(sockets[i]).applyMatrix4(group.matrixWorld));
  }
  function local(at:Pose) {
    return tmp.set(at.x-X,at.y,at.z-Z).applyMatrix4(inverse);
  }
  function support(height:number):DeckPosition|undefined {
    const {x,y,z}=tmp.set(p.x-X,height,p.z-Z).applyMatrix4(inverse);
    const lift=y-deckAt(x);
    if(!withinDeck(x,z) || lift<-.03 || lift>3) return;
    const at:DeckPosition={x,z,facing:normalise(p.facing-boat.heading)};
    if(lift>.01) at.lift=lift;
    return at;
  }
  function deckPosition() {
    if(p.grounded && !p.indoors && !p.swimming && Math.abs(p.x-boat.x)<53 && Math.abs(p.z-boat.z)<53) return support(p.y);
  }
  function onDeck(at:DeckPosition) {
    const {x,y,z}=tmp.set(at.x,deckAt(at.x)+(at.lift??0),at.z).applyMatrix4(group.matrixWorld);
    return {x:x+X,y,z:z+Z,facing:normalise(boat.heading+at.facing)};
  }
  function action():ShipAction|undefined {
    if(piloting) return "release";
    if(p.indoors || p.swimming || Math.hypot(p.x-boat.x,p.z-boat.z)>60) return;
    if(deckPosition()) return skipper ? "disembark" : "steer";
    const {x,y,z}=local(p);
    if(Math.abs(x)<HALF_LENGTH+3 && Math.abs(z)<beamAt(clamp(x,-HALF_LENGTH,HALF_LENGTH))+4 &&
      y>=-.6 && y<=deckAt(x)+3) return "board";
  }
  function berth(leaving=false) {
    const spots=leaving ? [-2.35,2.35,0] : skipper ? [2.35,-2.35,0] : [0,2.35,-2.35];
    for(const x of [-16.9,-12.5,-8.6]) for(const z of spots) {
      if(passengers.every(d=>Math.hypot(d.x-x,d.z-z)>1.9)) return onDeck({x,z,facing:z*-.094});
    }
    return onDeck({x:1,z:0,facing:0});
  }
  function moor() {
    if(!piloting) return;
    piloting=false;
    bowView=false;
    boat.knots=boat.rudder=0;
    boat.blocked=false;
    // Step to port, leaving space at the wheel for the next captain.
    const at=berth(true);
    movement.place(at.x,at.z,at.facing,.18,"shore",at.y);
    p.distance=24;
    p.age=2;
  }
  function board() {
    moor();
    jumping=false;
    const at=berth();
    movement.place(at.x,at.z,skipper?at.facing:boat.heading+.45,.15,"shore",at.y);
    p.facing=boat.heading;
    p.distance=23;
  }
  function steer() {
    if(skipper || !deckPosition()) return;
    piloting=keeper=true;
    remote=undefined;
    remaining=0;
    lookTime=0;
    const at=onDeck({x:HELM,z:0,facing:0});
    movement.place(at.x,at.z,boat.heading,CHASE_PITCH,"shore",at.y);
    // Reveal the broadside at rest, then align with the course under way.
    p.yaw+=.61;
    p.distance=156;
  }
  function disembark() {
    if(!deckPosition()) return;
    moor();
    const side=local(p).z<0?-1:1;
    const {x,z}=tmp.set(0,0,9*side).applyMatrix4(group.matrixWorld);
    movement.place(x+X,z+Z,boat.heading+Math.PI/2*side,.17,"shore",15);
    p.grounded=false;
    p.flying=true;
    p.age=2;
  }
  function update(dt:number,time:number,detached=false) {
    const {input}=movement,oldHeading=boat.heading;
    let aboard=piloting?{x:HELM,z:0,facing:0}:deckPosition();
    // A short jump on a moving deck carries the ship's momentum. Opening
    // the glider or clearing a rail detaches the traveller completely.
    if(jumping && !p.grounded && !p.flying && !p.indoors) {
      // Project the feet onto the previous deck before undoing its roll.
      // Using the height of the jump here adds lateral drift on each frame.
      aboard=support(p.floor);
      if(!aboard) jumping=false;
    } else jumping=false;
    const drifting=remaining>0;
    if(piloting) {
      navigate(boat,input,dt,coast);
      if(input.turn || input.tilt) look(input.turn*dt*2.3,input.tilt*dt*1.6);
      lookTime-=dt;
      if(lookTime<=0 && Math.abs(boat.knots)>1) {
        p.yaw+=directionDelta(p.yaw,oldHeading)*(1-Math.exp(-dt*2.35));
      }
      p.age+=dt;
    } else if(remote && drifting) {
      const t=remaining<=.001 ? 1 : Math.min(1,dt/remaining);
      const yaw=directionDelta(boat.heading,remote.heading);
      boat.rudder=clamp(yaw/Math.max(.05,remaining)/.8,-1,1)*(boat.knots<0?-1:1);
      boat.x=lerp(boat.x,remote.x,t);
      boat.z=lerp(boat.z,remote.z,t);
      boat.heading=normalise(boat.heading+yaw*t);
      remaining=t===1 ? 0 : remaining-dt;
    } else {
      boat.rudder=0;
    }
    placeShip(time);
    if(aboard) {
      const next=onDeck(aboard);
      p.x=next.x; p.z=next.z;
      if(jumping) {
        p.y+=next.y-p.floor;
        p.bodyY+=next.y-p.floor;
      } else p.bodyY=p.y=next.y;
      p.floor=next.y;
      p.facing=next.facing;
      p.yaw+=directionDelta(oldHeading,boat.heading);
    }
    if(!piloting && !detached) {
      movement.advance(dt);
      jumping=!!aboard && !p.grounded && !p.flying && !p.swimming;
    }
    return drifting || piloting;
  }
  function look(yaw:number,pitch:number) {
    lookTime=2.4;
    p.yaw+=yaw;
    p.pitch=clamp(p.pitch+pitch,bowView?-.48:.01,1.31);
  }
  function switchView() {
    if(!piloting) return;
    bowView=!bowView;
    p.yaw=boat.heading;
    p.pitch=bowView ? .14 : CHASE_PITCH;
    lookTime=0;
  }
  function sync(id:string|undefined,members:PartyMember[]) {
    // Simultaneous claims converge in stable profile order on every
    // client. A passenger never takes the helm just by joining a party.
    passengers=members.flatMap(m=>m.pose.deck ? [m.pose.deck] : []);
    const fixes=members.filter(m=>{
      const s=m.pose.ship;
      return s && clearWater(coast,s.x,s.z,s.heading);
    }).sort((a,b)=>a.puuid<b.puuid?-1:1);
    const pilot=fixes.find(m=>m.pose.ship!.knots!==undefined);
    const owner=pilot ?? fixes[0];
    const localWins=keeper && id && owner && (piloting && !pilot || piloting===!!pilot && id<owner.puuid);
    if(!owner || localWins) {
      // When the captain disconnects, a remaining witness keeps publishing
      // the mooring for late arrivals. Nobody is made captain automatically.
      if(!owner && remote && id) keeper=true;
      remote=skipper=undefined;
      remaining=0;
      if(!piloting) boat.knots=0;
      return;
    }
    const fix=owner.pose.ship!;
    if(keeper) moor();
    keeper=false;
    skipper=pilot?.profile.name;
    boat.knots=fix.knots??0;
    if(remote && remote.x===fix.x && remote.z===fix.z && remote.heading===fix.heading) return;
    remote=fix;
    // After reconnecting, do not tow a passenger across entire islands.
    remaining=Math.hypot(fix.x-boat.x,fix.z-boat.z)>54 ? .001 : MOTION_INTERVAL/1000;
  }
  function position():Pick<VoyagePose,"ship"|"deck"> {
    const at:Pick<VoyagePose,"ship"|"deck">={};
    if(keeper) {
      const {x,z,heading,knots}=boat;
      at.ship={x,z,heading};
      if(piloting) at.ship.knots=knots;
    }
    const deck=deckPosition();
    if(deck) at.deck=deck;
    return at;
  }
  function reset() {
    moor();
    keeper=false;
    jumping=false;
    passengers=[];
    remote=skipper=undefined;
    remaining=0;
    Object.assign(boat,initial());
    placeShip(0);
  }
  reset();
  return {
    boat,lights,position,board,steer,moor,disembark,action,update,sync,reset,onDeck,look,switchView,
    zoom(factor:number) { p.distance=clamp(p.distance*factor,85,224); },
    get piloting() { return piloting; },
    get bowView() { return bowView; },
    get defaultPitch() { return bowView ? .14 : CHASE_PITCH; },
    get skipper() { return skipper; },
    get moving() { return remaining>0 || piloting && !!(boat.knots || boat.rudder); },
  };
}
