import { MathUtils } from "three";
import { capitals, limits } from "@/lib/geography";
import { directionDelta, type Movement } from "./movement";

const {clamp,damp}=MathUtils;
const trim=.39, maximum=400, margin=36, fullSpeed=148;
const normal=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a));

/** The atlas and exploration follow the same patrol until a player
 * takes control. Heading is clockwise from north, just like the compass. */
export function patrol(time:number) {
  const turn=.093*time+2.32;
  return {
    x:capitals.piltover.x+149*Math.cos(turn),z:capitals.piltover.z+116*Math.sin(turn),
    y:215+5.4*Math.sin(.53*time),
    heading:Math.atan2(-149*Math.sin(turn),-116*Math.cos(turn)),
    roll:.075*Math.sin(turn*2),pitch:.034*Math.cos(time*.49),rotor:time*11,
  };
}

export type Flight=ReturnType<typeof patrol>;
export type Airship=ReturnType<typeof airship>;

export function airship(movement:Movement,skyline:(x:number,z:number)=>number) {
  const flight=patrol(0),{pose:p,input}=movement;
  let piloting=false,parked=false,cabin=false,lookTime=0;
  let speed=0,rudder=0,rise=0,edge=false;
  // The field already includes trees and roof peaks. Reserve room for
  // the tilted envelope, propeller, gondola and a safe glider exit.
  const minimum=(x:number,z:number)=>Math.max(96,skyline(x,z)+72);
  function near() {
    return !piloting && p.flying && !p.indoors &&
      Math.hypot(p.x-flight.x,p.z-flight.z,p.y+4-(flight.y-18))<33;
  }
  function board() {
    if(piloting) return;
    piloting=true;
    parked=false;
    cabin=edge=false;
    lookTime=0;
    flight.y=Math.max(minimum(flight.x,flight.z),flight.y);
    movement.place(flight.x,flight.z,flight.heading,trim,"shore",flight.y-21);
    p.grounded=false;
    p.flying=true;
    p.distance=112;
    p.yaw+=.76;
    p.age=2;
  }
  function release() {
    if(!piloting) return;
    piloting=cabin=edge=false;
    parked=true;
    speed=rise=rudder=flight.roll=flight.pitch=0;
  }
  function jump() {
    if(!piloting) return;
    release();
    movement.place(flight.x,flight.z,flight.heading,.22,"shore",flight.y-40);
    p.flying=true;
    p.grounded=false;
    p.age=2;
  }
  function look(yaw:number,pitch:number) {
    lookTime=2.5;
    p.yaw+=yaw;
    if(cabin) p.yaw=flight.heading+clamp(directionDelta(flight.heading,p.yaw),-1.42,1.42);
    p.pitch=clamp(p.pitch+pitch,cabin?-.31:-.16,1.34);
  }
  function switchView() {
    cabin=!cabin;
    p.yaw=flight.heading;
    p.pitch=cabin?.23:trim;
    lookTime=0;
  }
  function step(dt:number,vertical:number,animate:boolean) {
    const throttle=clamp(input.forward,-1,1);
    const target=throttle*(throttle<0 ? 46 : input.sprint ? fullSpeed : 84);
    speed=damp(speed,target,target*speed<0 ? 3 : target ? 1.15 : 2.2,dt);
    rudder=damp(rudder,clamp(input.right,-1,1),4.3,dt);
    rise=damp(rise,vertical*52,4.6,dt);
    if(Math.abs(speed)<.05) speed=0;
    if(Math.abs(rise)<.05) rise=0;
    if(Math.abs(rudder)<.001) rudder=0;
    const turn=rudder*(1.02-.36*Math.abs(speed)/fullSpeed)*dt;
    flight.heading=normal(flight.heading+turn);
    const x=flight.x+Math.sin(flight.heading)*speed*dt;
    const z=flight.z-Math.cos(flight.heading)*speed*dt;
    flight.x=clamp(x,limits.west+margin,limits.east-margin);
    flight.z=clamp(z,limits.north+margin,limits.south-margin);
    edge=x!==flight.x || z!==flight.z;
    const floor=minimum(flight.x,flight.z);
    const y=clamp(flight.y+rise*dt,floor,maximum);
    if(y===floor && rise<0 || y===maximum && rise>0) rise=0;
    flight.pitch=damp(flight.pitch,clamp((y-flight.y)/dt*.002,-.13,.13),4,dt);
    flight.roll=damp(flight.roll,-rudder*speed/fullSpeed*.26,3,dt);
    flight.y=y;
    if(animate) flight.rotor+=dt*(4+22*Math.abs(speed)/fullSpeed+Math.abs(rise)*.09);
    p.yaw+=turn;
    if(input.turn || input.tilt) look(input.turn*dt*2.3,input.tilt*dt*1.6);
    lookTime-=dt;
    if(lookTime<=0 && Math.abs(speed)>1) p.yaw+=directionDelta(p.yaw,flight.heading)*(1-Math.exp(-dt*2.35));
  }
  function update(seconds:number,time:number,animate=true) {
    if(!piloting) {
      if(!parked) Object.assign(flight,patrol(time));
      else if(animate) flight.rotor+=seconds*3;
      return;
    }
    const dt=clamp(seconds,0,.15),count=Math.ceil(dt*60);
    const vertical=Number(input.held || input.jump)-Number(input.descend || input.dive);
    for(let i=0;i<count;i++) step(dt/count,vertical,animate);
    if(count) input.jump=input.dive=false;
    p.age+=dt;
    p.speed=edge && dt ? Math.hypot(flight.x-p.x,flight.z-p.z)/dt : Math.abs(speed);
    p.x=flight.x;
    p.z=flight.z;
    p.bodyY=p.y=flight.y-21;
    p.facing=flight.heading;
    p.vy=rise;
  }
  function action():"chase"|"cabin"|"board"|undefined {
    if(piloting) return cabin ? "cabin" : "chase";
    if(near()) return "board";
  }
  return {
    flight,board,release,jump,near,action,update,look,switchView,skyline,
    get moving() { return piloting && !!(speed || rise || rudder || Math.abs(flight.roll)+Math.abs(flight.pitch)>.001); },
    reset(time:number) { release(); parked=false; Object.assign(flight,patrol(time)); },
    zoom(factor:number) { p.distance=clamp(p.distance*factor,76,205); },
    get piloting() { return piloting; },
    get cabin() { return cabin; },
    get edge() { return edge; },
    get defaultPitch() { return cabin?.23:trim; },
  };
}
