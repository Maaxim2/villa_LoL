import * as THREE from "three";
import { model } from "../model";
import { bridges } from "../terrain";
import { WORLD } from "../trail";
import type { Door } from "./doorways";
import type { Pose } from "./movement";
import type { Surfaces } from "./surfaces";

// The north side of the aqueduct, level with its brass deck.
const [, , landingX, landingZ] = bridges.industrial;
export const lift:Door = {
  region:"piltover", principal:false, lift:true, title:"Bas-fonds de Zaun",
  x:landingX+27, y:65.6, z:landingZ-9, angle:0, approach:{x:landingX+27,y:65.6,z:landingZ},
};

const bronze=0xa96030, edge=0xf5c270, dark=0x203535, iron=0x394843, glass=0x93ff84;

// Bent light tubes. Both ends of the lift carry the same foundry lettering.
export function zaunSign() {
  const panel=model(), tubes=model();
  panel.beam(bronze,0,0,0,14.4,4.92,1);
  panel.beam(dark,0,0,.26,14.02,4.53,.81);
  for (const s of [-1,1]) {
    panel.beam(edge,0,s*2.08,.67,13.6,.12,.1);
    panel.beam(edge,s*6.79,0,.67,.12,4.17,.1);
  }
  const lines=[
    [[0,3],[2.25,3],[0,0],[2.25,0]],
    [[0,0],[1.13,3],[2.28,0]],[[.44,1],[1.87,1]],
    [[0,3],[0,.5],[.5,0],[1.75,0],[2.25,.5],[2.25,3]],
    [[0,0],[0,3],[2.25,0],[2.25,3]],
  ];
  for (const [i,line] of lines.entries()) {
    const x=-5.94+[0,3.2,3.2,6.42,9.63][i];
    for (let j=1;j<line.length;j++) {
      const [a,b]=line[j-1], [c,d]=line[j];
      tubes.beam(glass,x+(a+c)/2,(b+d)/2-1.5,.75,Math.hypot(c-a,d-b)+.15,.25,.2,Math.atan2(d-b,c-a));
    }
  }
  const group=new THREE.Group();
  group.add(panel.finish(),tubes.finish(new THREE.MeshBasicMaterial({vertexColors:true})));
  return group;
}

/** A recessed cage, with a matching return station at the bottom of the shaft. */
export function liftStation(below=false) {
  const group=new THREE.Group(), frame=model(), light=model();
  const glow=below ? 0x67fff7 : glass;
  const metal=new THREE.MeshStandardMaterial({vertexColors:true,metalness:.48,roughness:.43});
  const base=new THREE.Mesh(new THREE.BoxGeometry(15,35,12),new THREE.MeshStandardMaterial({color:iron}));
  base.position.set(0,-17.5,-5);
  group.add(base);
  frame.beam(dark,0,8,-5.7,14,16,10.6);
  frame.beam(iron,0,16.5,-5.4,15.2,1.3,11.8);
  for (let i=-5;i<=5;i++) frame.beam(0x0d1e23,i,6.8,-.25,.85,13.4,.51);
  for(const s of [-1,1]) {
    for(const z of [-.35,-10.65]) {
      frame.beam(bronze,s*6.9,10,z,1.58,20,1.58);
      frame.beam(edge,s*6.9,10,z+.82,.4,20,.14);
      for(const y of [.93,13.5,18.86]) frame.beam(iron,s*6.9,y,z,2.1,1.35,2.1);
    }
    frame.beam(bronze,s*5.2,6.8,.22,.59,13.6,.68);
    light.beam(glow,s*5.17,6.73,.63,.24,13.37,.14);
    for(const z of [-2,-4,-6,-8]) light.beam(glow,s*7.07,8.2,z,.24,11.7,.45);
    for (let j=0;j<5;j++) {
      for(const dir of [-1,1]) frame.beam(bronze,s*2.39,1.57+j*2.57,.14,5.25,.2,.2,dir*.51);
      frame.add(new THREE.IcosahedronGeometry(.25),edge,s*2.39,1.57+j*2.57,.23);
    }
    for (const y of [5.1,7.9]) light.beam(glow,s*1.14,y,.57,2.93,.55,.3,(below?-1:1)*s*.66);
    const pulley=new THREE.CylinderGeometry(3.2,3.2,.95,24).rotateX(Math.PI/2);
    frame.add(pulley,bronze,s*3.6,19,-4.76);
    frame.add(new THREE.TorusGeometry(2.49,.22,6,24),edge,s*3.6,19,-4.18);
    frame.add(new THREE.CylinderGeometry(.8,.8,1.8,12).rotateX(Math.PI/2),dark,s*3.6,19,-4.5);
    for(let i=0;i<4;i++) frame.beam(iron,s*3.6,19,-4.16,4.82,.38,.28,i*Math.PI/4);
  }
  frame.beam(bronze,0,13.63,.32,13.89,.92,.78);
  const sign=zaunSign();
  sign.position.set(0,16.29,.34);
  group.add(frame.finish(metal),light.finish(new THREE.MeshBasicMaterial({vertexColors:true})),sign);
  if (!below) group.position.set(lift.x-WORLD.w/2,lift.y,lift.z-WORLD.h/2);
  return group;
}

/** The last stretch of the freight lift, just above the market stairs.
 * The animated deck and its collision surface use the same height. */
export function freightLift(street:Surfaces,landing:number) {
  const deck=model(), gates=model(), group=new THREE.Group();
  const base=landing+.21, x0=WORLD.w/2, z0=WORLD.h/2+73;
  deck.beam(dark,0,-.82,0,20,1.4,22);
  for(let i=0;i<11;i++) {
    deck.beam(i%2?0x5d4938:0x765739,0,-.12,i*2-10,19.74,.24,1.97);
  }
  for (const s of [-1,1]) {
    for (const x of [6.9,9.3]) {
      deck.beam(iron,s*x,.033,0,.54,.11,22);
      for (let k=-4;k<=4;k++) deck.beam(edge,s*x,.098,k*2.5,.16,.07,.2);
    }
    for (const z of [-10.54,10.54]) {
      const x=s*9.39;
      deck.beam(iron,x,2.1,z,.88,4.62,.88);
      deck.beam(bronze,x,4.46,z,1.11,.48,1.11);
      deck.beam(dark,x,35,z,.29,63,.29);
      for(let j=0;j<3;j++) deck.beam(edge,x,.62+j*1.16,z,.97,.16,.97);
    }
    for (let i=-3;i<=3;i++) {
      gates.beam(iron,s*9.48,2,3*i,.2,4.17,.23);
      gates.beam(iron,2.66*i,2,s*10.54,.23,4.17,.2);
    }
    for(const y of [1.71,4.03]){
      gates.beam(bronze,0,y,s*10.54,19,.28,.32);
      gates.beam(bronze,s*9.48,y,0,.31,.28,21.14);
    }
  }
  const bars=gates.finish();
  bars.visible=false;
  group.add(deck.finish(),bars);
  group.position.set(0,base,73);
  let arrived=false;
  function descend(p:Pose,motion:boolean) {
    if (arrived) return;
    const aboard=Math.abs(p.x-x0)<=10 && Math.abs(p.z-z0)<=11;
    const t=motion && aboard ? THREE.MathUtils.smootherstep(p.age,0,1.54) : 1;
    const y=base+(1-t)*27;
    if (aboard && p.grounded && p.y<=group.position.y+.1) p.floor=p.bodyY=p.y=y;
    group.position.y=y;
    bars.position.y=-4.5*THREE.MathUtils.smoothstep(t,.87,1);
    arrived=t===1;
    bars.visible=!arrived;
  }
  const surface:Surfaces=(x,z,head,radius=0)=>{
    const floor=street(x,z,head,radius);
    const inset=Math.min(10-Math.abs(x-x0),11-Math.abs(z-z0));
    if (inset>=-radius) {
      const gate=bars.visible && inset<=radius+.6 ? 4.17+bars.position.y : 0;
      const post=Math.hypot(Math.abs(x-x0)-9.39,Math.abs(z-z0)-10.54)<.51+radius;
      floor.floor=Math.max(floor.floor,group.position.y+(post ? 4.7 : Math.max(0,gate)));
    }
    return floor;
  };
  return {group,descend,surface};
}
