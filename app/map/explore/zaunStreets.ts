import * as THREE from "three";
import { atelier, type Atelier, type Finish } from "../architecture";
import { mulberry32 } from "../terrain";
import { acid, black, brass, iron, ironwork, mint, rust, violet, warm, type Ironwork } from "./ironwork";
import { liftStation, zaunSign } from "./lift";
import { gutters, merchant, workshop } from "./zaunDetails";

export const pavement=6, landing=20;
export const canal={north:-30,south:-12,level:2};
const west=-31, east=31, walk=24;

/** The market and the pump house are connected at street level and again
 * one storey up. Every tread is part of the same mesh used for collisions. */
function crossings({put}:Atelier, kit:Ironwork) {
  const {box,pipe,drum,lamp}=kit;
  // The toe boards are solid, with open brass handrails above them.
  // Leave the ends of the bridges and the canal steps free.
  function guard(x:number,y:number,z:number,dx:number,dz:number) {
    put("wall","iron",x+dx/2,y-.1,z+dz/2,Math.abs(dx)||1,2.38,Math.abs(dz)||1);
    kit.railing(x,y,z,dx,dz);
  }
  put("wall","slate",0,0,50,94,pavement,124);
  put("wall","slate",0,0,-70,94,pavement,80);
  put("wall","slate",0,pavement,87,94,landing-pavement,50);
  put("wall","timber",0,landing-.61,86,39,.63,48);
  for(let i=0;i<16;i++) {
    const y=pavement+(i+1)*(landing-pavement)/16, z=31+2*i;
    put("wall","stone",0,pavement-1,z,42,y-pavement+1,2);
    box(i%4?iron:brass,0,y+.016,z-.93,42,.083,.15);
  }
  for(const s of [-1,1]) {
    const x=s*21;
    put("wall","slate",s*34,6,46,26,14,32);
    guard(s*22,20,30,20*s,0);
    guard(s*22,20,30,0,31);
    pipe(brass,.31,[x,10.2,30],[x,24.2,62]);
    for(let i=0;i<=4;i++) {
      const z=30+8*i, y=6+i*3.5;
      drum(iron,x,y,z,.47,4.35);
      if (i%2===0) lamp(x,y+5.73,z,i?warm:mint);
    }
    // Returning up the stairs, the brass rails lead back to the cage.
    for(const z of [69,91]) {
      put("wall","iron",s*19,20,z,2.1,10,2.1);
      lamp(s*19,31,z,mint);
    }
    for(const z of [-30,-12]) {
      guard(9.5*s,pavement,z,6*s,0);
      guard(36.5*s,pavement,z,6*s,0);
      // The shallow channel has steps on both banks.
      for(let j=0;j<3;j++) {
        const h=3+j;
        put("wall","stone",s*20,0,z+(z===-30?1:-1)*(5-j*2),9,h,2);
      }
    }
  }

  for(const x of [west,0,east]) {
    const w=x?11:19;
    put("wall","timber",x,4.2,-21,w,1.8,18);
    for(let i=0;i<=9;i++) box(black,x,6.025,-30+2*i,w,.08,.14);
    for(const s of [-1,1]) {
      const edge=x+s*w*.5;
      if (x!==west || s>0) guard(edge,6,-30,0,18);
      if(!x) for(const z of [-30,-12]) {
        drum(iron,edge,5,z,.86,6);
        lamp(edge,12.41,z,acid);
      }
    }
  }

  // Opposite flights up to the suspended crossing, above the canal.
  for(const [x,start,tread] of [[east,25,-2],[west,-80.8,1.6]]) {
    const end=start+tread*18;
    for(let i=0;i<18;i++) {
      const y=pavement+1+i, z=start+tread*(i+.5);
      put("wall","timber",x,y-1.6,z,11,1.6,Math.abs(tread)+.05);
      box(brass,x,y+.015,z,11,.05,.22);
      for (const edge of [x-5.45,x+5.45]) {
        put("wall","iron",edge,y-.61,z,1,2.96,Math.abs(tread)+.025);
        if (i%3===0) drum(iron,edge,y,z,.22,4.27);
      }
    }
    for (const edge of [x-5.45,x+5.45]) {
      pipe(iron,.74,[edge,4.5,start],[edge,22.64,end]);
      pipe(brass,.23,[edge,10.63,start],[edge,28.63,end]);
    }
  }
  put("wall","timber",east,walk-1.5,-25,11,1.5,28);
  put("wall","timber",0,walk-1.5,-45.5,73,1.5,13);
  for(const s of [-1,1]) {
    const dx=s*5.45;
    guard(east+dx,walk,-39,0,28);
    for (let i=0;i<7;i++) {
      const x=-30+i*10;
      kit.conduit(black,.17,[x,23,-45.5+s*6.28],[x,62,-45.5+s*6.28]);
      box(iron,x,23.2,-45.5,1.35,2.1,14.4);
    }
  }
  guard(-36,walk,-39,61,0);
  guard(-25,walk,-52,61,0);
  for(const x of [-36,36]) guard(x,walk,-52,0,13);
  for (const x of [-23,23]) {
    drum(iron,x,walk,-39,.42,4.62);
    lamp(x,walk+5.91,-39,warm);
  }
}

function tenements(town:Atelier, kit:Ironwork) {
  const {put}=town, {box,pipe,drum,railing,lamp,conduit}=kit;
  const rand=mulberry32(486), patches=mulberry32(704);
  const walls:Finish[]=["slate","stone","timber","slate","jade"];
  for(const side of [-1,1]) {
    const inward=-side;
    put("wall","slate",side*63,0,0,22,148,234);
    for (let bay=-4;bay<=4;bay++) {
      const z=bay*24+1, front=side*(42+rand()*5);
      const base=z>28?20:6;
      const stories=4+Math.floor(rand()*3);
      put("wall","slate",front+side*7,0,z,14,base+7,24);
      for(let j=0;j<stories;j++) {
        const y=base+16*j;
        const x=front+inward*(j===0?0:rand()*4);
        const wall=walls[Math.floor(rand()*walls.length)];
        put("wall",wall,x+side*8,y,z,16,16,23.94);
        box(black,x,y+14.82,z,1.7,1.35,24);
        box(brass,x+inward*.4,y+15.36,z,1.85,.29,24);
        for (const k of [-1,0,1]) {
          const Z=z+k*7.33, pane=rand()>.42 ? (rand()>.25?warm:mint) : black;
          box(iron,x,y+7.86,Z,1.06,9.73,5.54);
          box(pane,x+inward*.61,y+8.07,Z,.27,8.82,4.84,pane!==black);
          for(const d of [-1.4,1.4]) box(black,x+inward*.89,y+8.21,Z+d,.24,9,.21);
          for(const h of [6.9,10.72]) box(black,x+inward*.89,y+h,Z,.26,.23,5.2);
          box(rust,x+inward*.72,y+3.45,Z,1.65,.77,5.87);
          if (pane===black && patches()<.38) {
            for(let i=0;i<3;i++) box(i===1?rust:0x80563b,x+inward*1.17,y+5+i*2.52,Z,
              .27,1.42,6.21,false,0,0,(patches()-.5)*.81);
          } else if (pane!==black && patches()<.46) {
            const drop=1+patches()*3.32;
            box([0x283c42,0x793d30,0x616338][(k+j+4)%3],x+inward*1.11,y+12.48-drop*.5,Z,.27,drop,5.41);
            box(iron,x+inward*1.19,y+12.49-drop,Z,.39,.27,5.56);
          }
        }
        if(j && rand()>.44) {
          const rail=x+inward*4.85;
          box(iron,x+inward*2.37,y+.52,z,5.6,1.06,22);
          railing(rail,y+1,z-10.7,0,21.4);
          for(const s of [-1,1]) {
            railing(rail,y+1,z+10.7*s,side*4.85,0);
            pipe(rust,.29,[rail,y,z+9*s],[x,y-4.9,z+9*s]);
          }
        }
      }
      const top=base+stories*16;
      put("roof",bay%2?"iron":"plum",front+side*7,top,z,23,9+rand()*8,28);
      for(let j=0;j<3;j++) {
        const x=front+side*(4+j*4),Z=z+j*3, h=12+rand()*21;
        drum(iron,x,top,Z,1.19,h);
        drum(rust,x,top+h-1.57,Z,1.48,1.71);
      }
      const bend=front+inward*3.24;
      conduit(bay%2?rust:iron,1.12,[bend,1,z-10],[bend,top-12,z-10],[bend,top-9,z-7],[bend,top-9,z+10]);
      if (bay%2===0) {
        const x=front+inward*9;
        pipe(black,.27,[front,base+13,z],[x,base+13,z]);
        lamp(x,base+11,z,bay===0?violet:warm);
      }
    }
    // Reclaimed lengths of pipe, with branch lines to the upper flats.
    for(let i=0;i<3;i++) {
      const x=side*(34+i*2.7), y=49+i*3.1;
      conduit(i===1?rust:iron,1.45,[x,2,83],[x,y-4,83],[x,y,79],[x,y,-91],[x,y-5,-96],[x,3,-96]);
    }
  }
  // Old railway arches and the distant foundations of the upper city.
  for(const z of [-79,-7,79]) {
    put("arch","slate",0,44,z,96,38,10);
    for(const s of [-1,1]) {
      put("rib","brass",0,63.4,z+s*5.1,75,14.9,128);
      railing(-46,82,z+s*4.45,92,0);
    }
    for(let j=-3;j<=3;j++) {
      put("arch","slate",j*13,82,z,13,28,8);
      box(j%3?warm:acid,j*13,93,z,9,16,.47,true);
    }
    for(const x of [-29,-13,13,29]) lamp(x,86,z+4.4);
  }
  for(const s of [-1,1]) {
    put("wall","slate",0,0,s*115,118,154,10);
    for(let i=-2;i<=2;i++) {
      put("arch","stone",i*21,48,s*106,21,80,7);
      box(iron,i*21,85,s*105.36,17,1.2,5);
      for(let k=0;k<5;k++) box(k%2?warm:acid,i*21,55+k*11,s*108,9,6,.83,true);
    }
  }
  put("wall","iron",0,144,0,128,5,238);
}

function market(town:Atelier,kit:Ironwork) {
  const {put,drum}=town,{box,pipe,orb,conduit}=kit;
  const rng=mulberry32(98);
  // A cloth awning, a counter and a rack of lit glass vials.
  put("wall","timber",-40,3.8,-21,9,2.2,18);
  for (const z of [-29,-21,-13]) drum("iron",-36.3,1,z,.65,3.1);
  for(const [x,z,y,color] of [[-34,6,6,violet],[34,47,20,warm],[-38.5,-21,6,mint],[33,-76,6,acid],[-34,73,20,warm]]) {
    const s=Math.sign(x);
    put("wall","timber",x,y,z,6,4.63,16);
    put("wall","brass",x,y+4.58,z,6.4,.31,16.3);
    put("wall","timber",x+7*s,y,z,2,15,17);
    for(const d of [-1,1]) {
      drum("timber",x-3.1*s,y,z+d*8,.42,14);
      pipe(iron,.31,[x-4*s,y+13,z+d*8],[x+8*s,y+17,z+d*8]);
      kit.lamp(x-3.12*s,y+10.9,z+d*8,color);
    }
    for(let j=-4;j<=4;j++) {
      const cloth=j%2 ? (color===violet?0x932968:0x147578) : 0xb18252;
      box(cloth,x+1.57*s,y+15,z+j*2.1,14.5,.36,2.1,false,0,.32*s);
      box(cloth,x-5.15*s,y+11.95,z+j*2.1,.42,2.14+rng(),2.12);
    }
    const staffed=color===violet || color===acid || z===47;
    if(staffed) merchant(kit,x,y,z,color);
    for(let level=0;level<3;level++) {
      const h=y+4.94+level*3.3, X=level?x+5.73*s:x;
      if(level) box(brass,X,h-.36,z,2.94,.53,16);
      for(let i=-4;i<=4;i++) {
        const r=.35+rng()*.46,Z=z+1.56*i;
        const paint=rng()<.72?color:warm;
        if (staffed && !level && Math.abs(i)<2) continue;
        kit.vial(paint,X,h-.06,Z,r);
      }
    }
  }
  for (const [x,z,y] of [[22,83,20],[-34,39,20],[15,17,6],[-35,24,6],[-20,-61,6],[25,-59,6],[-17,-83,6]]) {
    for(let i=0;i<3;i++) {
      const X=x+(i%2)*5.7,Y=y+(i===2?5:0);
      put("wall","timber",X,Y,z,5.48,5,5.8);
      for(const u of [-2,2]) {
        box(iron,X+u,Y+2.5,z,.42,5.15,5.88);
        box(brass,X,Y+2.5+u,z,5.59,.41,5.96);
      }
      for (const dir of [-1,1]) {
        const Z=z+dir*2.97;
        box(i===1?rust:0x92512c,X,Y+2.55,Z,5.29,.49,.21,false,0,dir*.68);
        for(const v of [-2,2]) for(const u of [-2,2]) box(black,X+u,Y+2.5+v,Z+dir*.06,.24,.24,.26);
        if(i!==1) {
          box(0xe4c081,X-.94,Y+2.97,Z+dir*.17,1.35,1.14,.11,false,0,-.08);
          for(let j=0;j<3;j++) box(black,X-.98,Y+2.68+j*.27,Z+dir*.24,.92-j*.17,.104,.051,false,0,-.08);
        }
      }
    }
  }
  // Slack cables, drying linens and strings of bulbs at different depths.
  for (const [z,y,sag] of [[61,53,8],[26,47,12],[12,37,8],[-36,53,11],[-64,39,7],[-87,52,15]]) {
    const point=(i:number):[number,number,number]=>[-43+i*4.3,y-sag*Math.sin(Math.PI*i/20),z+i*.36];
    for(let i=1;i<=20;i++) {
      const a=point(i-1),b=point(i);
      pipe(black,.124,a,b);
      if (z===26 || z===-64) {
        if(i>2 && i<18 && (i<7||i>13) && rng()>.25) {
          const h=3+rng()*4;
          box([0x6f2540,0x356260,0x9c884d][i%3],b[0],b[1]-h/2,b[2],3.7,h,.15,false,-.14,.11*(rng()-.5),-.11);
        }
      } else {
        kit.drum(black,b[0],b[1]-.65,b[2],.24,.75);
        orb(i%5?warm:mint,b[0],b[1]-.89,b[2],.44,true,.59);
      }
    }
  }
  for(const s of [-1,1]) conduit(rust,1.32,[s*29,12,56],[s*29,43,56],[s*25,47,56],[0,47,56]);
  for(const s of [-1,1]) pipe(brass,.23,[s*6,39,56],[s*6,47,56]);
}

function pumps({put,drum}:Atelier,kit:Ironwork) {
  const {box,conduit,ring,pipe}=kit;
  put("wall","slate",0,2,-105,92,65,11);
  for(const s of [-1,1]) {
    const x=27*s;
    // Reinforced cylinders on either side of the great exhaust fan.
    drum("iron",x,1,-94,8,66);
    kit.drum(acid,x,12,-94,8.4,42,true);
    for(const y of [8,12,22,44,54,60,65]) kit.drum(y===12||y===54?brass:iron,x,y,-94,9.16,1.61);
    for(let i=0;i<12;i++) kit.drum(iron,x+8.56*Math.cos(i*.524),11,-94+8.56*Math.sin(i*.524),.45,46);
    kit.orb(iron,x,66,-94,8.8,false,5);
    conduit(rust,2.2,[x,65,-94],[x,78,-94],[x-5*s,83,-94],[0,83,-94]);
    for(let j=0;j<3;j++) {
      const X=s*(13+j*3.78);
      conduit(j===1?brass:iron,1.27,[X,2,-88],[X,12,-88],[X+6*s,18,-88],[s*41,18,-88]);
    }
    for(const x of [13,17]) {
      pipe(iron,.28,[s*x,7,-96],[s*x,64,-96]);
      kit.lamp(s*x,15,-94,mint);
    }
  }
  pipe(black,19.5,[0,35,-101],[0,35,-97]);
  pipe(mint,17.4,[0,35,-98],[0,35,-96.8],true);
  for(const r of [18.8,16.7,15.9]) ring(r===16.7?brass:iron,0,35,-94.5,r);
  for(let i=0;i<24;i++) {
    const a=i*Math.PI/12;
    box(brass,18.86*Math.cos(a),35+18.86*Math.sin(a),-93.4,.91,.91,.68,false,0,a);
  }
  put("wall","iron",0,6,-98,21,11,5);
  for(let i=-5;i<=5;i++) box(acid,i*1.75,11,-95.42,.84,7,.35,true);
}

export function streets() {
  const town=atelier([]),kit=ironwork();
  crossings(town,kit);
  tenements(town,kit);
  market(town,kit);
  pumps(town,kit);
  workshop(kit);
  gutters(kit);
  const shell=town.finish(), decorations=kit.finish();
  for (const mesh of shell.children) {
    if(mesh.userData.finish==="slate") mesh.userData.finish="cobbles";
  }
  const exit=liftStation(true);
  exit.position.set(0,landing,104);
  exit.rotation.y=Math.PI;
  shell.add(exit);
  const sign=zaunSign();
  sign.scale.setScalar(1.16);
  sign.position.set(0,38.67,56);
  decorations.add(sign);
  return {shell,decorations,dispose:kit.dispose};
}
