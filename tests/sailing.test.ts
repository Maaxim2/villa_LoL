import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { MAX_ASTERN, MAX_KNOTS, parseVisit } from "../lib/voyage";
import { beamAt, HELM, SHIP_SCALE } from "../lib/deck";
import { buildGalleon } from "../app/map/galleon";
import { clearWater, navigate, sailing, type Navigation } from "../app/map/explore/sailing";
import { createMovement, limits } from "../app/map/explore/movement";
import { buildSurfaces, type Surfaces } from "../app/map/explore/surfaces";
import type { PartyMember } from "../app/map/explore/companions";

const sea:Surfaces=()=>({land:-15,floor:-15,ceiling:Infinity});
const start=():Navigation=>({x:400,z:500,heading:0,knots:0,rudder:0,blocked:false});
const controls=()=>createMovement(sea).input;
function run(ship:Navigation,input:ReturnType<typeof controls>,seconds:number,fps=60,coast=sea) {
  for(let i=0;i<seconds*fps;i++) navigate(ship,input,1/fps,coast);
}

function vessel() {
  const model=buildGalleon([]);
  model.scale.setScalar(SHIP_SCALE);
  const surface=buildSurfaces(0,new THREE.Scene(),model);
  const walk=createMovement(surface);
  const ship=sailing(model,sea,walk);
  ship.board();
  function member(puuid:string):PartyMember {
    const {x,y,z,facing}=walk.pose;
    return {puuid,profile:{puuid,name:puuid},pose:{x,y,z,facing,space:"land",region:"bilgewater",stance:"ground",...ship.position()}};
  }
  return {ship,model,walk,member};
}

describe("galleon navigation",()=>{
  it("accelerates under sail, coasts, brakes, then backs up with reversed rudder",()=>{
    const boat=start(), input=controls();
    input.forward=1;
    run(boat,input,1);
    expect(boat.knots).toBeCloseTo(8.6);
    run(boat,input,2);
    expect(boat.knots).toBe(21);
    input.sprint=true;
    run(boat,input,2);
    expect(boat.knots).toBe(MAX_KNOTS);
    const z=boat.z;
    input.forward=0;
    run(boat,input,.5);
    expect(boat.z).toBeLessThan(z);
    expect(boat.knots).toBeGreaterThan(25);
    input.held=true;
    run(boat,input,1);
    expect(boat.knots).toBe(0);
    input.held=false;
    input.forward=-1;
    input.right=1;
    run(boat,input,1.2);
    expect(boat.knots).toBe(-MAX_ASTERN);
    expect(boat.heading).toBeLessThan(0);
    expect(boat.x).toBeGreaterThan(400);
  });

  it("sweeps the hull consistently across slow frames and never skips shallow water",()=>{
    const a=start(),b=start(),input=controls();
    input.forward=1;
    input.right=.45;
    run(a,input,3,10);
    run(b,input,3,60);
    expect(a.x).toBeCloseTo(b.x,5);
    expect(a.z).toBeCloseTo(b.z,5);
    const shoal:Surfaces=(x,z)=>z<398 ? {...sea(x,z,0),floor:-2} : sea(x,z,0);
    const boat=start();
    input.right=0;
    input.sprint=true;
    run(boat,input,7,10,shoal);
    expect(boat.blocked).toBe(true);
    expect(boat.knots).toBe(0);
    expect(boat.z).toBeGreaterThanOrEqual(398+20.5*SHIP_SCALE);
    expect(boat.z).toBeLessThan(447);
    input.forward=-1;
    run(boat,input,1,10,shoal);
    expect(boat.blocked).toBe(false);
    expect(boat.z).toBeGreaterThan(450);
    expect(clearWater(sea,limits.east-15,200,Math.PI/2)).toBe(false);
    expect(clearWater(sea,400,limits.north+40,0)).toBe(false);
  });

  it("keeps the wheel and passengers attached through heave, steering and a handover",()=>{
    const a=vessel(), b=vessel();
    expect(a.ship.action()).toBe("steer");
    a.ship.steer();
    b.ship.sync("B",[a.member("A")]);
    b.ship.board();
    const seat=b.ship.position().deck!;
    expect(b.ship.action()).toBe("disembark");
    b.ship.steer();
    expect(b.ship.piloting).toBe(false);
    a.walk.input.forward=1;
    a.walk.input.right=.64;
    const originalLamps=a.ship.lights.map(light=>light.position.clone());
    expect(originalLamps).toHaveLength(6);
    for(let i=1;i<=180;i++) {
      a.ship.update(1/30,i/30);
      if(i%9===1) b.ship.sync("B",[a.member("A")]);
      if(i===90) b.walk.input.jump=true;
      b.ship.update(1/30,i/30+.3);
      if(i===94) expect(b.walk.pose.grounded).toBe(false);
    }
    const captain=a.member("A");
    expect(parseVisit({me:"A",session:"active-pilot-1",seq:1,pose:captain.pose})).toBeDefined();
    expect(captain.pose.deck?.x).toBeCloseTo(HELM);
    expect(a.model.getObjectByName("wheel")!.rotation.x).toBeGreaterThan(.8);
    expect(originalLamps.every((position,i)=>position.distanceTo(a.ship.lights[i].position)>45)).toBe(true);
    expect(b.ship.position().deck?.x).toBeCloseTo(seat.x,3);
    expect(b.ship.position().deck?.z).toBeCloseTo(seat.z,3);
    expect(b.ship.position().ship).toBeUndefined();
    expect(Math.hypot(b.ship.boat.x-454,b.ship.boat.z-785)).toBeGreaterThan(80);
    a.ship.moor();
    b.ship.sync("B",[a.member("A")]);
    for(let i=1;i<=12;i++) b.ship.update(1/30,6+i/30);
    expect(b.ship.boat.x).toBeCloseTo(a.ship.boat.x);
    expect(b.ship.action()).toBe("steer");
    b.ship.steer();
    a.ship.sync("A",[b.member("B")]);
    expect(a.ship.action()).toBe("disembark");
    expect(a.ship.skipper).toBe("B");
    a.ship.disembark();
    expect(a.walk.pose.flying).toBe(true);
    expect(a.ship.position().deck).toBeUndefined();
    b.ship.reset();
    expect(b.ship.position().ship).toBeUndefined();
  });

  it("resolves simultaneous helm claims consistently, even with no throttle",()=>{
    const a=vessel(),b=vessel();
    a.ship.steer();
    b.ship.steer();
    const first=a.member("A"),second=b.member("B");
    a.ship.sync("A",[second]);
    b.ship.sync("B",[first]);
    expect(a.ship.piloting).toBe(true);
    expect(b.ship.piloting).toBe(false);
    expect(b.ship.skipper).toBe("A");
    b.ship.sync("B",[]);
    expect(b.ship.action()).toBe("steer");
    expect(b.ship.position().ship).toMatchObject({x:b.ship.boat.x,z:b.ship.boat.z});
    expect(b.ship.position().ship?.knots).toBeUndefined();
  });

  it("keeps the active helm valid across a full-speed turn and the north bearing wrap",()=>{
    const {ship,walk,member}=vessel();
    ship.steer();
    walk.input.forward=walk.input.right=1;
    walk.input.sprint=true;
    for(let i=1;i<=360;i++) {
      ship.update(1/30,i/30);
      const {pose}=member("A");
      expect(parseVisit({me:"A",session:"full-turn-123",seq:i,pose})).toBeDefined();
    }
    expect(ship.boat.knots).toBe(MAX_KNOTS);
  });

  it("stops a runner at the rail but lets a jump clear it",()=>{
    const {ship,walk}=vessel();
    const at=ship.onDeck({x:0,z:0,facing:Math.PI/2});
    walk.place(at.x,at.z,at.facing,0,"shore",at.y);
    walk.input.forward=1;
    walk.input.sprint=true;
    for(let i=1;i<=30;i++) ship.update(1/30,i/30);
    const edge=ship.position().deck!;
    expect(edge.z).toBeGreaterThan(5);
    expect(edge.z).toBeLessThan(beamAt(edge.x));
    walk.input.jump=true;
    for(let i=31;i<=55;i++) ship.update(1/30,i/30);
    expect(ship.position().deck).toBeUndefined();
    expect(walk.pose.flying).toBe(true);
  });

  it("carries a passenger standing on a barrel and replicates the height above the deck",()=>{
    const {ship,walk,member}=vessel();
    const x=-17,z=beamAt(x)-.94;
    const at=ship.onDeck({x,z,facing:0,lift:1.4});
    walk.place(at.x,at.z,at.facing,0,"shore",at.y);
    for(let i=1;i<=90;i++) ship.update(1/30,i/30);
    const passenger=member("B");
    expect(passenger.pose.deck?.x).toBeCloseTo(x,4);
    expect(passenger.pose.deck?.z).toBeCloseTo(z,4);
    expect(passenger.pose.deck?.lift).toBeCloseTo(1.4,4);
    expect(parseVisit({me:"B",session:"guest-aboard-1",seq:1,pose:passenger.pose})?.pose).toEqual(passenger.pose);
  });

  it("keeps the gangway free for other passengers and ignores a ship reported on land",()=>{
    const a=vessel(), b=vessel(),c=vessel();
    a.ship.steer();
    const captain=a.member("A");
    b.ship.sync("B",[captain]);
    b.ship.board();
    c.ship.sync("C",[captain,b.member("B")]);
    c.ship.board();
    expect(c.ship.position().deck!.z).not.toBeCloseTo(b.ship.position().deck!.z);
    const land=buildSurfaces(50,new THREE.Scene());
    const observer=sailing(c.model,land,c.walk);
    observer.sync("C",[captain]);
    expect(observer.skipper).toBeUndefined();
  });
});
