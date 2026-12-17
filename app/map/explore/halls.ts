import * as THREE from "three";
import { tau, type Atelier, type Finish } from "../architecture";
import type { Door } from "./doorways";
import { blossomTree, bookshelf, chains, gear, hangingLantern, helm, orrery, roundTable, starMap } from "./roomDecor";

type Hall = {
  town:Atelier; decor:THREE.Group; motion:THREE.Group;
  w:number; d:number; h:number; door:Door;
};

function barrel({drum}:Atelier,x:number,z:number) {
  drum("timber",x,0,z,2.52,6.6);
  for(const y of [.42,3.4,5.9]) drum("iron",x,y,z,2.62,.35);
  drum("brass",x,6.58,z,.42,.18);
}

function tavern({town,w,d,h,decor,door}:Hall) {
  const {put,drum}=town;
  const counter=door.principal?16:10;
  put("wall","timber",0,0,-d+14,counter*2,4.6,4.8);
  put("wall","brass",0,4.35,-d+14,counter*2+.6,.41,5.05);
  put("wall","timber",0,4.71,-d+14,counter*2+1,.63,5.42);
  for(let i=-2;i<=2;i++) {
    const x=i*(counter-1)/2;
    drum("brass",x,0,-d+19,1.43,.37);
    drum("iron",x,.34,-d+19,.31,2.6);
    drum("red",x,2.82,-d+19,1.57,.71);
    drum("ivory",x,5.38,-d+13,.62,1.54);
    drum("brass",x,6.72,-d+13,.68,.18);
    put("wall","brass",x,0,-d+16.48,.39,4.5,.18);
  }
  for(const s of [-1,1]) {
    bookshelf(town,s*(door.principal ? 16 : 9),-d+1,4);
    for(let i=0;i<3;i++) barrel(town,s*(w-4),-d+6+i*5.7);
    if(door.principal) {
      roundTable(town,s*17,-12,5.6);
      roundTable(town,s*16,13,5.2);
      roundTable(town,s*17,34,4.5);
    } else roundTable(town,s*12,6,4.12);
  }
  const wheel=helm();
  wheel.position.set(0,h*.53,-d+2.42);
  wheel.scale.setScalar(door.principal?1:.66);
  decor.add(wheel);
  for (const z of [-14,12]) {
    const r=door.principal?6:3.72;
    put("wheel","iron",0,h*.54-r,z,r*2,r*2,9,0,Math.PI/2);
    for(let i=0;i<8;i++){
      const a=i*tau/8;
      hangingLantern(town,r*Math.sin(a),h*.537,z+r*Math.cos(a),h,"amber");
    }
  }
  // Triangular pennants along the two rows of roof beams.
  for(const s of [-1,1]) for(let j=0;j<12;j++) {
    const z=(j-5.5)*d*.142;
    put("wall","brass",s*w*.49,h*.7,z,.14,.15,d*.15);
    put("spire",j%2?"red":"ivory",s*w*.49,h*.7-4.8,z,.3,4.8,4.1,0,Math.PI);
  }
}

function temple({town,w,d,door,decor}:Hall) {
  const {put,drum}=town;
  // A low circular pond with stepping stones around a flowering tree.
  const z=-d*.46;
  drum("jade",0,0,z,14.4,1.41);
  drum("gold",0,1.24,z,14.58,.29);
  drum("glass",0,1.44,z,13.71,.19);
  drum("stone",0,1.54,z,5.46,2.1);
  const tree=blossomTree();
  tree.position.set(0,3.54,z);
  tree.scale.setScalar(door.principal?1:.78);
  decor.add(tree);
  drum("timber",0,2,z,1.74,16);
  for(let i=0;i<13;i++) {
    const a=i*tau/13;
    drum("cypress",10*Math.sin(a),1.62,z+10*Math.cos(a),1.08,.12);
    put("jewel","plum",10*Math.sin(a),1.74,z+10*Math.cos(a),1.1,1.45,1.1);
  }
  for(const s of [-1,1]) {
    roundTable(town,s*(w*.52),11,4.6,true);
    if (door.principal) roundTable(town,s*(w*.52),32,4.78,true);
    for(let j=0;j<4;j++) {
      const x=s*(w-4),v=(j-1.5)*d*.43;
      put("taper","jade",x,0,v,4.1,4,4.1);
      for(let k=0;k<6;k++){
        const a=k*tau/6;
        put("spire","cypress",x+Math.cos(a),3,v+Math.sin(a),1.71,7+2*Math.cos(k*5),1.71,a,0,(k-3)*.153);
      }
    }
  }
  const y=door.principal?26:19;
  for (const s of [-1,1]) {
    drum("red",s*14.2,0,-1.34,1.39,y);
    drum("iron",s*14.2,0,-1.34,1.63,3.8);
    for(const level of [3.8,y-5.4,y-2.44]) drum("gold",s*14.2,level,-1.34,1.52,.62);
    for(let j=-2;j<3;j++){
      const X=s*w*.42,Z=j*d*.32;
      hangingLantern(town,X,y-9.14,Z,y+2,"fire");
      put("hoop","red",X,y-9.6,Z,3.74,4.41,12);
      drum("red",X,y-13.08,Z,.14,3.9);
    }
  }
  put("wall","red",0,y-4,-1.34,34,1.32,1.89);
  put("wall","red",0,y-1,-1.34,40,2,2.13);
  put("wall","iron",0,y+.87,-1.34,42,.61,3);
  put("wall","brass",0,y-5.3,-.03,3.1,5.82,.76);
  put("jewel","plum",0,y-4.83,.41,2.4,4.8,.73);
}

function throne({town,w,d,door}:Hall) {
  const {put,drum}=town;
  const z=-d+12;
  // Concentric steps leave a tread at the front of each level. Shifting
  // every slab forward as it narrows makes a single impassable riser.
  for(let j=0;j<5;j++) put("wall","limestone",0,1.16*j,z-1,29-j*2,1.17,27-j*2);
  put("wall","gold",0,5.77,z,11,.59,9);
  put("wall","navy",0,6.33,z,8,2.56,6);
  put("wall","gold",0,6.47,z-3,9,13,2);
  put("wall","navy",0,7,z-1.88,7,11,.52);
  put("jewel","gold",0,14,z-1.5,4,6,1);
  put("jewel","ice",0,15,z-1.16,2,4,.78);
  for(const s of [-1,1]) {
    const x=s*w*.55;
    put("wall","navy",x,6,-d+2,10,26,.42);
    for (const dx of [-4.6,4.6]) put("wall","gold",x+dx,6,-d+2.34,.31,26,.21);
    put("jewel","gold",x,12,-d+2.52,6,14,.91);
    put("jewel","navy",x,15,-d+3.1,3,8,.27);
    put("wall","gold",s*4,7,z,1.16,4,6.7);
    for(let i=0;i<4;i++) put("spire","gold",s*(4-i),18,z-3,1.74,2+i*1.61,1.74);
    for (let j=0;j<(door.principal?5:3);j++) {
      const x=s*(w*.49),Z=-d+39+j*11.31;
      put("wall","timber",x,2.1,Z,12,.73,3.1);
      put("wall","navy",x,2.63,Z+1.55,12,3,.6);
      for(const side of [-1,1]) put("wall","gold",x+side*5,0,Z,1.19,3.28,3.16);
    }
    drum("limestone",s*11,5.8,z+5,1.64,6);
    put("jewel","amber",s*11,11.76,z+5,2.73,5.6,2.73);
  }
}

function foundry({town,w,d,h,decor}:Hall) {
  decor.add(chains(w,h,d));
  const {put,drum}=town;
  for(const s of [-1,0,1]) {
    const x=s*(w*.62),z=-d+6;
    put("wall","iron",x,0,z,16,h,9);
    put("wall","fire",x,1,z+4.8,12.4,15,1);
    put("arch","slate",x,0,z+7,17,18,4);
    put("wall","iron",x,17.9,z+7,18,1.16,6);
    const cog=gear(6,15);
    cog.position.set(x,Math.min(h*.76,26),z+8);
    cog.scale.setScalar(s?.63:1);
    decor.add(cog);
    for(let k=-2;k<=2;k++) {
      put("wall","iron",x+k*2.39,0,z+6,.58,15,1);
      put("spire","amber",x+k*2.39,.9,z+8,2.57,5+Math.cos(k*8)*3,2.4);
    }
    if(!s) continue;
    for(let j=0;j<3;j++) {
      const Z=-d+25+j*19;
      drum("slate",x,0,Z,4.9,3.6);
      drum("brass",x,3.41,Z,5,.44);
      drum("fire",x,3.86,Z,4.25,.25);
      for(let i=0;i<7;i++) {
        const a=i*tau/7;
        put("jewel","iron",x+4.9*Math.sin(a),3,Z+4.9*Math.cos(a),1.7,3.3,1.4);
      }
    }
    put("wall","fire",s*9,0,0,.49,.1,d*1.78);
    for(const i of [-1,1]) put("wall","iron",s*9+i*.72,0,0,.64,.18,d*1.78);
  }
}

function armillary({town,w,d,h,motion,door}:Hall) {
  const {drum,put}=town;
  const z=-d*.35;
  const device=orrery();
  device.position.set(0,door.principal?16.1:12.61,z);
  device.scale.setScalar(door.principal?1:.74);
  motion.add(device);
  for(let j=0;j<4;j++) {
    drum("brick",0,1.2*j,z,13-j*2.25,1.21);
    drum("brass",0,1.2*j+1.11,z,13.22-j*2.25,.28);
  }
  drum("ice",0,4.92,z,3.8,.33);
  for(let i=0;i<16;i++) {
    const a=i*tau/16;
    put("wall","brass",15*Math.sin(a),0,z+15*Math.cos(a),1.48,.15,i%4?2:4,a);
  }
  for(const s of [-1,1]) {
    bookshelf(town,s*(w*.6),-d+2,door.principal ? 7 : 5);
    roundTable(town,s*w*.57,17,4.66);
    for(let j=0;j<3;j++) {
      const x=s*(w-5-j*2),Z=-d+10;
      drum("brass",x,0,Z,.91,18+j*4);
      for(const y of [2,8,16]) drum("iron",x,y,Z,1.06,1.2);
      const cog=gear(j===1?6.24:9,j===1?15:21);
      cog.position.set(s*(w-5.61),h*.64,(j-1)*16);
      cog.rotation.y=-s*Math.PI/2;
      cog.userData.rate=(j===1?.51:-.36)*s;
      motion.add(cog);
    }
  }
  for(const r of [12,16,19]){
    put("hoop","brass",0,h*.84-r,z,r*2,r*2,53,0,Math.PI/2);
    for (const side of [-1,1]) drum("brass",side*r,h*.84,z,.21,h*.16);
  }
}

function sanctuary({town,w,d,h,decor,door}:Hall) {
  const {put,drum}=town;
  const z=-d*.42;
  for(let j=0;j<4;j++) {
    drum("limestone",0,j*1.16,z,12-j*1.66,1.2);
    drum("ice",0,j*1.16+.86,z,12.17-j*1.66,.25);
  }
  for(let j=0;j<9;j++) {
    const a=j*tau/9;
    put("jewel","ice",6*Math.sin(a),4.63,z+6*Math.cos(a),2.6,7.2+Math.cos(a*4)*3.56,2.6,a,.31);
  }
  put("jewel","glass",0,4.6,z,7,19,7);
  const stars=starMap(w-1.6,h-3);
  stars.position.set(0,h/2,-d+1.77);
  decor.add(stars);
  const vault=stars.clone();
  vault.rotation.x=Math.PI/2;
  vault.position.set(0,h-2.66,0);
  vault.scale.y=(d*2-5)/(h-3);
  decor.add(vault);
  for(let i=0;i<24;i++) {
    const x=Math.sin(i*2.39)*(w-9), Z=(i/24-.5)*d*1.78;
    put("jewel",i%3?"ice":"glass",x,h-11+Math.sin(i)*3.1,Z,1.67,4.6,1.67);
  }
  for (const s of [-1,1]) {
    for(let k=0;k<4;k++) {
      const x=s*(w-6),Z=(k-1.5)*15;
      put("taper","limestone",x,0,Z,6,4,6);
      put("jewel","ice",x,3,Z,4,9+k*2,4.8);
    }
    if(!door.principal) roundTable(town,s*12,12,4,true);
  }
}

export function furnish(hall:Hall) {
  const {door,town,w,d,h}=hall;
  const {put}=town;
  const axis:Finish=door.region==="noxus" ? "iron" : door.region==="ionia" ? "red" : "brass";
  for(const side of [-1,1]) {
    for(let j=0;j<3;j++) put("wall",axis,side*(w-1.35),j*h*.44,0,1,.61,2*d);
  }
  const rooms={bilgewater:tavern,ionia:temple,demacia:throne,noxus:foundry,piltover:armillary,targon:sanctuary};
  rooms[door.region](hall);
}
