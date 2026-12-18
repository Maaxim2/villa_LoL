import type * as THREE from "three";
import { atelier, tau, type Atelier } from "./architecture";
import { bridges, groundY, harbourFront, mulberry32, type Terrain } from "./terrain";
import { illustratedLands, lands, squares } from "./trail";
import { roofHeight, soffitHeight } from "./pagoda";
import { houses, refuges } from "./districts";

function palace({put,drum,arcade,cupola,building}:Atelier, x:number,z:number,r:number,h:number,spire:boolean) {
  building("demacia",x,17.6,z,r,{principal:!spire});
  drum("limestone",x,-8,z,r*1.14,18);
  drum("ivory",x,9,z,r,h*.58-9);
  drum("ivory",x,h*.92,z,r,h*.08);
  for (const f of [.31,.65,.82]) drum("gold",x,h*f,z,r*1.04,1);
  arcade(x,h*.58,z,r*.95,h*.34,"ivory","amber",spire ? 7 : 12);
  for(let i=0;i<8;i++){
    const a=tau*i/8;
    put("taper","limestone",x+r*Math.sin(a),1,z+r*Math.cos(a),r*.24,h*.88,r*.31,a);
  }
  drum("gold",x,h-2,z,r*1.17,2.4);
  if(spire) {
    put("spire","navy",x,h,z,r*2.35,r*3.1,r*2.35);
    put("spire","gold",x,h+2*r,z,r*.82,r*2.21,r*.82);
    drum("gold",x,h+3*r,z,r*.16,1.6*r);
  } else cupola(x,h,z,r*1.13,"navy");
}

export function demacia(lights:THREE.Mesh[]) {
  const town = atelier(lights);
  const { put, drum } = town;
  // Tiered loggias, their columns descending into the cliff.
  for(let i=-4;i<=4;i++) {
    put("arch","limestone",i*16,-28,49,16,45,11);
    put("arch","ivory",i*16,-28,55,16,45,2);
    put("arch","ivory",i*16,17,48,16,19,10);
    put("wall","gold",i*16,15,54,16,1.3,1.5);
    put("spire","gold",i*16-7,37,48,2,7,2);
  }
  put("wall","limestone",0,-13,-2,134,30,95);
  put("wall","ivory",0,16,0,139,1.6,100);
  put("wall","gold",0,36,48,145,1.2,12);
  for(let i=0; i<24;i++) {
    const h = 36-i*1.53;
    put("wall","limestone",-39,h-17,54+i*1.6,19,17,2);
    for(const s of [-1,1]) put("wall","ivory",-39+10*s,h-20,54+i*1.6,1.6,23,2);
  }
  // Descend from the parapet into the courtyard behind the colonnade.
  for(let i=1;i<=13;i++) {
    const h=37.2-1.5*i;
    put("wall","ivory",-39,17,42.85-i*1.65,12,h-17,1.68);
  }
  // Processional way at the foot of the staircase. Leave the central
  // lane open all the way to the loggia.
  for(let i=0;i<8;i++) {
    const z=94+i*4.5;
    put("wall","limestone",-39,-1,z,18,1.15,4.4);
    for (const side of [-1,1]) put("wall","gold",-39+side*8,.15,z,.26,.08,4.4);
  }
  for(const side of [-1,1]) for(const z of [98,120]) {
    const x=-39+side*12;
    drum("limestone",x,-8,z,2.4,11);
    drum("gold",x,3,z,1.7,.7);
    drum("ivory",x,3.7,z,.82,18);
    put("spire","gold",x,21.7,z,2.6,4.4,2.6);
    put("wall","gold",x+side*3.1,19,z,9,.52,.62);
    put("wall","navy",x+side*4.2,8,z,5.4,11,.42);
    put("wall","gold",x+side*4.2,8,z,5.5,.55,.49);
    put("jewel","gold",x+side*4.2,11,z+.25,2.7,6,.68);
  }
  for(const [x,z,r,h] of [[-60,-29,7,54],[-28,-28,12,93],[7,-29,10,122],[32,-14,8,83],
    [-46,2,8,75],[-13,0,9,90],[52,5,7,65],[-62,32,6,46],[62,33,6,54],[-21,18,5,53]]) {
    palace(town,x,z,r,h,true);
  }
  palace(town,12,11,23,63,false);
  for(const s of [-1,1]) {
    palace(town,81*s,36,4,36,true);
    for(let i=0;i<4;i++) {
      const z=24-15*i;
      put("arch","ivory",66*s,15,z,15,22,6,Math.PI/2);
      put("arch","ivory",-66*s,-12,z,15,27,6,Math.PI/2);
    }
    for(let j=0;j<7;j++) {
      const x = s*(75+j*6), z=30*Math.cos(j*.85);
      drum("stone",x,-15,z,3.8,18);
      put("spire","cypress",x,3,z,6,19+(j%3)*5,6);
    }
  }
  return town.finish();
}

export function noxus(lights:THREE.Mesh[]) {
  const { put, drum, arcade, lantern, building, finish } = atelier(lights);
  for(let i=0;i<15;i++) {
    const z=52+i*4;
    put("wall","slate",0,-1,z,19,1.17,3.91);
    if(i%5!==2) continue;
    for(const x of [-12,12]) {
      put("taper","slate",x,-4,z,6,10,6);
      drum("iron",x,5,z,2.85,1.2);
      put("flare","iron",x,6,z,6,1.8,6);
      lantern("fire",x,7.8,z,2.6,.6);
      for (let j=-1;j<2;j++) put("jewel","fire",x+j*1.6,8,z,1.8,j ? 3 : 5,2);
    }
  }
  for(const [x,z,r,h] of [[0,-16,16,125],[-20,-8,9,96],[19,-22,8,107],[0,9,18,81],
    [-45,-12,10,72],[46,-15,11,62],[-70,10,9,46],[69,10,10,59],[-25,27,9,54],[25,27,9,56]]) {
    building("noxus",x,0,z,r*1.22);
    put("taper","slate",x,-25,z,r*2.55,h*.62+25,r*2.55);
    drum("iron",x,h*.93,z,r,h*.07);
    for(const f of [.31,.65,.94]) drum("iron",x,h*f,z,r*1.17,2.4);
    arcade(x,h*.62,z,r*1.05,h*.31,"iron","fire",9);
    put("spire","iron",x,h,z,2.3*r,r*4.3,2.3*r);
    for (let j=0;j<7;j++) put("wall","fire",x+r*Math.sin(j*tau/7)*1.25,8,z+r*Math.cos(j*tau/7)*1.25,1.3,h*.43,1.3);
    for(let j=0;j<6;j++) {
      const a=j*tau/6, X=x+1.16*r*Math.cos(a), Z=z+1.16*r*Math.sin(a);
      put("taper","iron",X,-5,Z,r*.31,h*1.08,r*.31);
      put("spire","iron",X,h*.99,Z,r*.43,r*(1.9+(j%2)),r*.43);
    }
  }
  for(let j=-5;j<=5;j++) {
    const z=42-Math.abs(j)*3, h=47-Math.abs(j)*4;
    if (j%2===0) building("noxus",j*13,0,z-2,5.5,{halfDepth:1,principal:j===0});
    put("arch","slate",j*13,-11,z,13,h+11,16);
    put("arch","iron",j*13,-11,z+8,13,h+11,2);
    put("wall","fire",j*13,-9,z-2,11,h*.98,2);
    put("spire","iron",j*13-6,h-4,z+7,5,h*.65,5);
    put("wall","iron",j*13,h,z,13,3,18);
  }
  return finish();
}

function shrine(town:Atelier,x:number,y:number,z:number,size:number,count:number) {
  const {put,drum} = town;
  put("wall","stone",x,y-18,z,size*1.1,21,size*1.1);
  let base = y+3;
  for(let i=0;i<count;i++) {
    const w=size*(1-i*.16), h=w*.49, rise=h*.65, ridge=base+h;
    put("wall","timber",x,base,z,w*.65,h,w*.65);
    put("wall","red",x,base,z,w*.89,1.9,w*.89);
    for(let j=0;j<4;j++) {
      const a=j*Math.PI/2;
      for(let k=-2;k<=2;k++) {
        const X=x+Math.sin(a)*w*.345+Math.cos(a)*w*k*.15;
        const Z=z+Math.cos(a)*w*.345-Math.sin(a)*w*k*.15;
        drum("red",X,base,Z,w*.019,h);
        // Stepped bracket sets tie the column heads into the wide overhang.
        put("wall","red",X,ridge-h*.105,Z,w*.071,h*.105,w*.168,a);
        put("wall","timber",X,ridge-h*.057,Z,w*.115,h*.063,w*.286,a);
        if(k===2) continue;
        put("wall","amber",X+Math.cos(a)*w*.075,base+h*.18,Z-Math.sin(a)*w*.075,w*.117,h*.55,1,a);
        put("wall","timber",X+Math.cos(a)*w*.075,base+h*.44,Z-Math.sin(a)*w*.075,w*.12,.88,1.15,a);
      }
    }
    for(const dx of [-1,1]) for(const dz of [-1,1]) {
      const lx=x+dx*w*.44, lz=z+dz*w*.44, r=w*.037;
      const chainTop=ridge+rise*soffitHeight(.44/.625,.44/.625);
      drum("gold",lx,base+h*.81,lz,w*.009,chainTop-(base+h*.81)+.13);
      town.lantern("fire",lx,base+h*.6,lz,r,h*.23);
      for (const f of [.59,.81]) drum("timber",lx,base+h*f,lz,r*1.04,h*.032);
      for (const f of [.65,.76]) drum("gold",lx,base+h*f,lz,r*1.01,h*.01);
      drum("red",lx,base+h*.49,lz,r*.14,h*.12);
      put("jewel","gold",lx,base+h*.46,lz,r*.65,r,r*.65);
      const tip=ridge+rise*roofHeight(1,1), px=x+dx*w*.625, pz=z+dz*w*.625;
      drum("gold",px,tip-rise*.098,pz,w*.019,rise*.14);
      put("spire","gold",px,tip,pz,w*.038,h*.27,w*.038);
    }
    put("wall","red",x,ridge-h*.044,z,w*.808,h*.048,w*.808);
    put("eaves",i%2?"red":"plum",x,ridge,z,w*1.25,rise,w*1.25);
    put("roofTrim","gold",x,ridge,z,w*1.25,rise,w*1.25);
    base=ridge+rise;
    // The veranda sits on beams over the crown, with no floating storey.
    const cap=i===count-1 ? .55 : .77;
    put("wall","timber",x,base-.46,z,w*cap,.72,w*cap);
    put("wall","gold",x,base+.24,z,w*cap,.24,w*cap);
    base+=.47;
  }
  for(const [k,f] of [.29,.22,.15].entries()) {
    put("wall","plum",x,base+k*size*.044,z,size*f,size*.046,size*f);
  }
  drum("gold",x,base+size*.13,z,size*.048,size*.13);
  put("spire","gold",x,base+size*.24,z,size*.074,size*.46,size*.074);
}
export function ionia(lights:THREE.Mesh[]) {
  const town = atelier(lights);
  town.building("ionia",0,3,0,20.5,{halfDepth:20.5,principal:true});
  // The old northern site buried the pavilion and its roof in the peak.
  // Share the gallery's sill and extend the porch over the falling ground.
  town.building("ionia",84,6.8,20,11,{halfDepth:11});
  shrine(town,0,0,0,59,3);
  shrine(town,84,3.8,20,32,1);
  town.put("wall","stone",84,-17,40,18,23.8,13);
  town.put("wall","red",84,6.8,40,18,1.3,13);
  // Turn inland at the porch. Straight ahead is the drop between the
  // springs, so the steps descend west to the grassy bank instead.
  for(let k=0;k<8;k++) town.put("wall","stone",74-k*1.95,-12,39,2,19-k*1.1,8.5);
  for(const x of [75.4,79.7,84,88.3,92.6]) {
    town.drum("red",x,8,46,.37,3.8);
    town.drum("gold",x,11.5,46,.47,.47);
  }
  for(const y of [9.4,11.1]) {
    town.put("wall","timber",84,y,46,18,.48,.58);
    town.put("wall","timber",92.6,y,41.5,.58,.48,9);
  }
  for(let k=0;k<7;k++) town.put("wall","stone",0,-1.7-k*.71,33+k*1.66,14,4,1.72);
  // The gate straddles the path, clear of the pavilion's raised eaves.
  for(const s of [-1,1]) {
    town.drum("stone",s*9,-9,50,2.1,13);
    town.drum("red",s*9,3,50,1.36,18);
    for (const y of [4,17,20]) town.drum("gold",s*9,y,50,1.47,.5);
    town.put("wall","timber",s*14.2,21.6,50,6,2.1,4,0,0,s*.24);
    town.put("wall","gold",s*14.2,23.64,50,6,.35,4,0,0,s*.24);
  }
  town.put("wall","timber",0,21,50,23,2,4);
  town.put("wall","gold",0,23,50,23,.35,4);
  town.put("wall","red",0,16.3,50,27,1.5,2);
  town.put("wall","red",0,17.8,50,1.4,3.2,1.5);
  town.put("wall","gold",0,17.3,51.25,2.9,3.8,.4);
  town.put("wall","plum",0,17.6,51.49,2.36,3.2,.4);
  town.put("jewel","gold",0,18,51.86,1.6,2.4,.74);
  for (const x of [-11,11]) for(const z of [65,82]) {
    town.drum("stone",x,-3,z,1.8,4.4);
    town.drum("red",x,1.4,z,.64,5.6);
    town.lantern("amber",x,7,z,1.32,2.75);
    town.put("eaves","plum",x,9.75,z,5.5,2.1,5.5);
    town.drum("gold",x,11.8,z,.36,.91);
  }
  for(let j=0;j<4;j++) {
    town.put("arch","timber",34+j*12,-23,18,12,28,8);
    town.put("wall","red",34+j*12,5,18,12,1.8,9);
  }
  for(let j=0;j<3;j++) town.put("wall","red",25+j*1.5,3+j*1.26,18,1.6,1.28,9);
  return town.finish();
}

// The top five treads form a landing level with the hillside. Both the
// trading port and the western harbour use the same local waterline.
function quayStairs(town:Atelier,x:number,front:number,landing:number,base=0) {
  const { put, drum } = town;
  const rise = (landing-8)/18;
  for(let i=0;i<23;i++){
    const z=front-3-i*2;
    const h = 8+Math.min(i,18)*rise;
    put("wall","stone",x,-base-3,z,14,h+3,2.06);
    put("wall","brick",x,-base+h,z,14.4,.62,2.12);
    if(i%4===0) for(const side of [-1,1]){
      drum("timber",x+side*7,-base+h-1,z,1.08,6.6);
      if (i===20) town.lantern("amber",x+side*7,-base+h+5.6,z,1.1,2.45);
      else drum("brass",x+side*7,-base+h+5.6,z,1.1,.62);
    }
  }
  for(const side of [-1,1]) {
    put("wall","timber",x+side*7,-base+12.7+9*rise,front-21,1.28,1.08,18*Math.hypot(2,rise),0,Math.atan(rise/2));
    put("wall","timber",x+side*7,-base+landing+4.7,front-42,1.28,1.08,7);
  }
}

// Share the lower city's instancing batches. A cluster of houses on a far
// headland costs no extra scene traversal per window or per storey.
function village(town:Atelier,t:Terrain) {
  const { put, drum, arcade, cupola, building } = town;
  for(const {region,x,z,yaw,size:r} of houses) {
    const y=groundY(t,x,z), h=r>12 ? 24 : 15;
    if(region==="piltover" || region==="demacia") {
      const clock=region==="piltover";
      building(region,x,y,z,r);
      drum(clock?"brick":"limestone",x,y-23,z,r,23+h);
      for(const a of [0,h-2]) drum(clock?"brass":"ivory",x,y+a,z,r*1.1,1.8);
      arcade(x,y+h,z,r*.92,r,clock?"brick":"ivory","amber",8);
      if(clock) cupola(x,y+h+r,z,r*1.16,r>10?"glass":"navy");
      else {
        put("spire","navy",x,y+h+r,z,r*2.35,r*2.1,r*2.35);
        drum("gold",x,y+h+r*2.82,z,.7,9);
        put("wall","navy",x+3.8,y+h+r*2.82+4,z,7.6,4,.45);
      }
      continue;
    }

    const shrine=region==="ionia", foundry=region==="noxus", alpine=region==="targon";
    const frame=shrine?"red":foundry?"iron":alpine?"limestone":"timber";
    const walls=shrine?"timber":foundry?"slate":alpine?"stone":"brick";
    const eave=shrine?"plum":foundry?"iron":alpine?"navy":"tile";
    const cos=Math.cos(yaw), sin=Math.sin(yaw);
    building(region,x,y,z,r,{halfDepth:r*.76,yaw});
    put("wall",walls,x,y-24,z,2*r,h+24,1.52*r,yaw);
    for(const level of [0,h-1]) put("wall",frame,x,y+level,z,r*2.15,1.45,r*1.65,yaw);
    for(const side of [-1,1]) {
      for(const dx of [-.9,-.47,.47,.9]) {
        const u=x+r*(dx*cos+side*.78*sin), v=z+r*(side*.78*cos-dx*sin);
        put("wall",frame,u,y,v,1.2,h,1.6,yaw);
        if(Math.abs(dx)>.5) continue;
        const offset=Math.sign(dx)*r*.21;
        put("wall",foundry?"fire":"amber",u+offset*cos,y+4,v-offset*sin,r*.28,h-7,.56,yaw);
      }
      put("wall",frame,x+side*r*.8*cos,y+h*.68,z-side*r*.8*sin,1,h*.5,r*1.56,yaw);
    }
    put(shrine?"eaves":"roof",eave,x,y+h,z,r*2.42,r,2*r,yaw);
    if(alpine) put("roof","ivory",x,y+h+1.6,z,r*2.45,r,2.1*r,yaw);
    if(shrine) {
      for(const side of [-1,1]) {
        const u=x+r*(side*cos+sin), v=z+r*(cos-side*sin);
        drum("gold",u,y+h-5,v,.2,7);
        town.lantern("fire",u,y+h-6,v,1.26,3.8);
      }
    } else {
      const u=x+.63*r*cos, v=z-.63*r*sin, chimney=foundry ? r*2.13 : r;
      put("wall",walls,u,y+h,v,3.7,chimney,3.7,yaw);
      put("wall",frame,u,y+h+chimney-1,v,4.6,2,4.6,yaw);
      if(foundry) put("wall","fire",u,y+h+chimney,v,3,1.25,3,yaw);
    }
  }
}

/** Hillside quarters link the monuments to their roads and waterfronts. */
export function districts(t: Terrain, lights: THREE.Mesh[]) {
  const town = atelier(lights);
  const { put, drum, arcade, cupola } = town;
  const height = (x:number,z:number) => groundY(t,x,z);
  village(town,t);
  // The eastern pass is watched from a battlement with an open central arch.
  const {x:gate,z:pass}=squares.remparts;
  const top=height(gate,pass);
  for(let i=-2;i<=2;i++) {
    const x=gate+i*14;
    put("arch","ivory",x,top-5,pass-17,14,24,7);
    put("wall","limestone",x,top+19,pass-17,14,2,9);
    put("wall","gold",x,top+17.6,pass-13,14,1.3,1);
    for (const dx of [-5,0,5]) put("wall","ivory",x+dx,top+21,pass-13,2.4,2.8,1.8);
  }
  // Lantern temple between the two valleys. Keep the square clear in front.
  const shrineY=height(334,330);
  shrine(town,334,shrineY,330,32,1);
  town.building("ionia",334,shrineY+3,330,11,{halfDepth:11});
  // The old port still trades with the islands of the inner sea.
  const oldPort=illustratedLands[0];
  for(let i=0;i<17;i++) {
    const x=246+i*5;
    const z=oldPort.y+harbourFront(x-oldPort.x);
    put("wall","timber",x,6,z,6,2.4,15,x>293?.54:0);
    if(i%3===0 && Math.abs(x-274)>5) {
      drum("timber",x,-42,z+5,1.5,53);
      drum("brass",x,10,z+5,1.6,1.5);
    }
  }
  const front=oldPort.y+harbourFront(274-oldPort.x);
  quayStairs(town,274,front,height(274,front-49));
  for(let i=0;i<9;i++) put("wall","timber",274,5.9,front+6+i*3,11,2.4,2.95);

  // The old aqueduct and its glasshouses at the western end of Piltover.
  for (const [x,z,r,h] of [[1127,498,12,22],[1154,481,10,26],[1161,562,13,16],[1181,589,9,25],
    [1205,603,14,13],[1231,619,10,16],[1263,621,13,12],[1332,600,9,26],[1366,577,11,26],
    [1382,536,17,27],[1404,516,8,48],[1367,501,13,31],[1343,479,9,23],[1192,462,12,18]]) {
    const y=height(x,z);
    if(y<12) continue;
    town.building("piltover",x,y,z,r*1.14);
    drum("slate",x,-3,z,r*1.14,y+5);
    for(let k=1;k<h;k+=9) {
      arcade(x,y+k,z,r*.95,8,"brick","amber",8);
      drum("brass",x,y+k+8,z,r*1.1,1.3);
    }
    const top=y+1+Math.ceil((h-1)/9)*9;
    cupola(x,top,z,r*1.19,r>10?"glass":"navy");
    if (r<11) {
      drum("brick",x+8,y-10,z-7,2.1,h+28);
      drum("brass",x+8,y+h+16,z-7,2.9,3);
    }
  }
  for(let i=0;i<5;i++) {
    put("arch","brick",1124+i*12,18,531,12,46,16);
    put("wall","brass",1124+i*12,64,531,12,1.6,17);
    put("wall","gold",1124+i*12,65,539,12,1,1);
  }
  // Tie the bridge into the raised aqueduct, with a walkable landing.
  const [ax,az,bx,bz,,deck] = bridges.piltover;
  for (let i=0; i<5; i++) {
    const x = 1104+i*3;
    const z = az + (x-ax)*(bz-az)/(bx-ax);
    const h = (65.6-deck)*(i+1)/5;
    put("wall","brick",x,deck,z,3.2,h,11.8,.169);
    put("wall","brass",x,deck+h-.38,z,3.25,.4,11.8,.169);
  }
  // The second crossing reaches the lift above Zaun.
  const [,,east,south,,landing]=bridges.industrial;
  for(let i=0;i<11;i++) {
    const top=landing+(65.6-landing)*(i+1)/11;
    put("wall","brick",east-8+i*2,15,south,2.1,top-15,12);
    put("wall","brass",east-8+i*2,top-.38,south,2.1,.38,12);
  }
  for(let i=0;i<4;i++) {
    const x=east+19+i*12;
    put("arch","brick",x,10,south,12,54,17);
    put("wall","brass",x,64,south,12,1.6,18);
    put("wall","gold",x,65,south+8,12,1.4,1);
  }
  // From the lift, climb the remaining storey to the brass promenade.
  const observatory=height(lands[4].x,lands[4].y)+23.5*1.1;
  for(let i=0;i<8;i++) {
    const top=65.6+(observatory-65.6)*(i+1)/8;
    put("wall","brick",east+50+i*2,15,south,2.1,top-15,12);
    put("wall","brass",east+50+i*2,top-.38,south,2.1,.38,12);
  }
  // White terraces climbing from the western bridge to its hilltop keep.
  drum("limestone",718,45,592,24,40);
  drum("ivory",718,84,592,25,1.7);
  town.building("demacia",718,85,592,10);
  drum("limestone",718,85,592,10,19);
  arcade(718,104,592,10,12,"ivory","amber",8);
  cupola(718,116,592,12,"navy");
  for(let i=0;i<56;i++){
    const x=588+i*2, z=604-12*Math.sin(Math.min(i*.067,Math.PI/2));
    const y=bridges.demacia[5]+i*.45;
    put("wall","limestone",x,y-32,z,2.35,32,14);
    for(const s of [-1,1]) put("wall","ivory",x,y-6,z+s*7,2.45,8,1.35);
    if(i%8===0) {
      put("wall","ivory",x,y-32,z+7,4,36,3);
      town.lantern("amber",x,y+4,z+7,1,2.7);
    }
  }
  for(const [x,z,r] of [[615,571,5],[648,622,6],[695,654,6],[720,644,8],[801,614,6],[835,604,5],[851,561,6]]) {
    const y=height(x,z);
    town.building("demacia",x,y,z,r);
    drum("limestone",x,y-21,z,r,39);
    arcade(x,y+17,z,r,11,"ivory","amber",7);
    put("spire","navy",x,y+28,z,r*2.35,14,r*2.35);
    put("spire","gold",x,y+40,z,r*.5,9,r*.5);
  }
  // Curved aqueduct crossing the lava fields below Noxus.
  for(let i=0;i<13;i++) {
    const x=683+i*13, z=300+25*Math.cos(i*.22);
    const yaw=Math.atan(.414*Math.sin(i*.22));
    put("arch","slate",x,3,z,14.2,60,11,yaw);
    put("wall","slate",x,63,z,14.3,1.6,13,yaw);
    for (const s of [-1,1]) {
      put("wall","brass",x+s*4.58*Math.sin(yaw),64.59,z+s*4.58*Math.cos(yaw),14.3,.055,.16,yaw);
    }
    put("wall","iron",x,64.59,z,2.7,.06,2.7,yaw+Math.PI/4);
    put("wall","brass",x,64.65,z,2,.04,2,yaw+Math.PI/4);
    put("wall","slate",x,64.69,z,1.65,.04,1.65,yaw+Math.PI/4);
    put("wall","iron",x,64.5,z+6,14.3,.7,1.2,yaw);
    put("wall","brass",x,65,z+6,14.3,.8,1.1,yaw);
    drum("iron",x,65.6,z+6,1.32,.56);
    town.lantern("fire",x,66,z+6,1,2.55);
    for(let j=0;j<6;j++) {
      const a=j*tau/6;
      drum("iron",x+Math.sin(a),66,z+6+Math.cos(a),.105,2.7);
    }
    drum("brass",x,68.42,z+6,1.23,.2);
    put("spire","iron",x,68.6,z+6,2.6,1.47,2.6);
    put("jewel","fire",x,69.84,z+6,.47,.94,.47);
  }
  return town.finish();
}

// The harbour follows the same elevations as the pier, lighthouse and ship.
export function harbour(t:Terrain,lights:THREE.Mesh[]) {
  const town = atelier(lights);
  const {put,drum} = town;
  const centre = lands[0];
  const base = groundY(t,centre.x,centre.y);
  const floor = (x:number,z:number) => groundY(t,centre.x+x,centre.y+z)-base;
  const rng = mulberry32(49);
  const houses = [[-77,26,34,2],[-39,23,29,1],[9,9,38,2],[54,8,27,1],[98,-6,39,2],
    [-90,-11,31,2],[-51,-14,35,3],[-10,-29,36,2],[31,-28,31,1],[67,-37,32,2],
    [-69,-49,36,2],[-13,-67,32,2],[26,-57,29,1],[110,-34,21,2]];
  for(const [x,z,w,n] of houses) {
    const y = floor(x,z);
    town.building("bilgewater",x,y,z,w*.5,{halfDepth:w*.455,principal:x===54});
    put("wall","stone",x,y-24,z,w,26,w*.7);
    for(let i=0;i<n;i++) {
      const sill = y+2+13*i;
      put("wall","timber",x,sill,z,w,13,w*.7);
      put("wall","brick",x,sill,z,w*1.1,1.4,w*.91);
      for(const s of [-1,1]){
        for(let j=-2;j<=2;j++) {
          const X=x+j*w*.19;
          put("wall","timber",X,sill,z+s*w*.39,1.33,13,1.5);
          if(j===2) continue;
          put("wall",rng()>.19?"amber":"shadow",X+w*.095,sill+3,z+s*w*.36,w*.14,7,.6);
          put("wall","timber",X+w*.095,sill+3,z+s*w*.37,.55,7,.6);
        }
        put("wall","timber",x,sill+11.5,z+s*w*.38,w*1.06,1.5,2);
        put("wall","amber",x+s*w*.505,sill+3,z,.5,6,w*.34);
      }
    }
    const eave = y+n*13+2;
    const curved=rng()>.57;
    put(curved ? "eaves" : "roof",curved ? "plum" : "tile",x,eave,z,w*1.23,w*.51,w*.94);
    if(curved) for(const side of [-1,1]) {
      put("wall","gold",x,eave-.65,z+side*w*.44,w*1.23,1,1.35);
      for(const end of [-1,1]) drum("brass",x+end*w*.6,eave,z+side*w*.46,.55,9);
    }
    put("wall","brass",x,eave+w*.49,z,w*.29,1.7,1.45);
    put("wall","brick",x+w*.31,eave,z-w*.17,3,w*.48,3);
    if(z>0) for(let j=0;j<7;j++) {
      if (x===54 && Math.abs(j-3)<2) continue;
      const X=x+(j-3)*w*.12;
      put("wall",j%2?"red":"ivory",X,y+9,z+w*.51,w*.122,.8,11,0,.24);
      put("wall",j%2?"red":"ivory",X,y+7,z+w*.51+5,w*.122,2,.75);
    }
  }
  for(const [x,z] of [[-114,-45],[110,-63]]) {
    town.building("bilgewater",x,floor(x,z),z,9,{halfDepth:9});
    shrine(town,x,floor(x,z),z,17,1);
  }
  // A stepped quay and two piers over the bay. The western spit rises
  // again beyond the inlet, so only extend the piers into open water.
  const quay = harbourFront;
  function post(x:number,z:number,lamp:boolean) {
    // At low tide the posts continue below the entire carved inlet.
    drum("timber",x,-base-48,z,1.35,lamp?63:58);
    for (const depth of [6,14,24,31]) {
      drum("iron",x,-base-depth,z,1.46,.67);
      drum("jade",x,-base-depth-.46,z,1.43,.41);
    }
    drum("brass",x,-base+9,z,1.46,1.25);
    if (!lamp) return;
    drum("brass",x,-base+15,z,1.5,1);
    town.lantern("amber",x,-base+16,z,1.13,3.8);
    for (let i=0; i<6; i++) {
      const a=i*tau/6;
      drum("brass",x+1.16*Math.sin(a),-base+16,z+1.16*Math.cos(a),.105,3.8);
    }
    for (const h of [16.4,19.35]) drum("brass",x,-base+h,z,1.24,.15);
    drum("brass",x,-base+19.75,z,1.86,.22);
    put("spire","timber",x,-base+19.8,z,4,2,4);
    drum("gold",x,-base+21.05,z,.26,1.38);
  }
  for(let i=0;i<32;i++) {
    const x=18+i*3,z=quay(x), yaw=x>66?.54:0;
    put("wall","timber",x,-base+6,z,3.62,2.4,15,yaw);
    put("wall","brick",x,-base+4,z,3.64,2,12,yaw);
    if(i%4===0) post(x,z+6,i%8===0);
  }
  for(const [x,count] of [[47,14],[92,19]]) {
    for(let i=0;i<count;i++) {
      const z=quay(x)+6+i*2.7;
      put("wall","timber",x,-base+5.9,z,10,2.4,2.62);
      if(i%5===3) for(const side of [-5,5]) post(x+side,z,i===count-1);
    }
    quayStairs(town,x,quay(x),floor(x,quay(x)-49)+base,base);
    for(const dx of [-13,-9,10]) {
      const z=quay(x+dx);
      drum("timber",x+dx,-base+8.4,z,1.99,4.35);
      for(const h of [9,11.8]) drum("iron",x+dx,-base+h,z,2.1,.56);
    }
  }
  // Sailcloth shelters and goods between the gangways.
  for(const x of [26,68,109]) {
    const z=quay(x), yaw=x>66?.54:0;
    for(const side of [-1,1]) {
      const X=x+side*6.6*Math.cos(yaw), Z=z-side*6.6*Math.sin(yaw);
      drum("timber",X,-base+8.3,Z,.65,9.3);
      put("wall","timber",X,-base+8.4,Z,4,3.8,5.6,yaw);
    }
    for(let i=-3;i<=3;i++){
      put("awning",i%2?"ivory":x===68?"navy":"red",x+i*2.5*Math.cos(yaw),-base+16.9,z-i*2.5*Math.sin(yaw),2.52,.72,12,yaw,.24);
    }
  }
  return town.finish();
}

export function alpineTown(t:Terrain, lights:THREE.Mesh[]) {
  const town = atelier(lights);
  const centre = lands[5];
  const base = groundY(t,centre.x,centre.y);
  // Snow-covered hamlets on three stepped terraces with vaulted galleries.
  const {put,drum,arcade} = town;
  for(const {dx:x,dz:z,rise,principal} of refuges) {
    const y = groundY(t,centre.x+x,centre.y+z)-base;
    // The upper shrine stands a full terrace above the pilgrim trail.
    // Meet the porch just below the gold sill, then follow the slope down.
    if (principal) for(let j=0;j<16;j++) {
      const top=y+5.5-(j+1)*1.32;
      put("wall","limestone",x-3,top-12,z+16.9+j*1.55,9.8,12,1.58);
    }
    for (let i=-3;i<=3;i++) {
      const X=x+i*10,Z=z+i*1.7;
      const level=y+4-Math.abs(i)*2.6;
      town.building("targon",X,level+1.5,Z-2,4.5,{halfDepth:5.7,yaw:-.17,principal:principal && i===0});
      put("arch","limestone",X,level-59,Z,11,59,15,-.17);
      put("wall","ivory",X,level,Z,11,1.5,17,-.17);
      // Extend the front porch past the eaves. The halves between houses
      // form a stair tread where the terrace drops by more than one step.
      put("wall","limestone",X-1.94,level-.74,Z+11.36,10.34,2.24,9.3,-.17);
      put("wall","gold",X-2.7,level+.7,Z+15.78,10.52,.43,.72,-.17);
      if (i!==0) {
        const sign=Math.sign(i);
        put("wall","ivory",X-1.94-sign*4.42,level+.6,Z+11.36-sign*.75,2.63,2.2,8.35,-.17);
      }
      put("wall","gold",X,level-2,Z+7,11,1.25,1,-.17);
      const h=i===0 ? rise : i%2 ? 8 : 13;
      put("wall","stone",X,level+1,Z-2,9,h,11,-.17);
      for (const dx of [-2,0,2]) put("wall","amber",X+dx-1,level+h-5,Z+3.65,1.33,4,.6,-.17);
      if(i===0 || i===2) {
        arcade(X,level+h,Z-2,4.7,7,"ivory","amber",7);
        put("spire","navy",X,level+h+7,Z-2,13,16,13);
        put("spire","ivory",X,level+h+10,Z-2,11,14,11);
        drum("gold",X,level+h+22,Z-2,.55,6);
      } else {
        put("roof","navy",X,level+h,Z-2,11,9,13,-.17);
        put("roof","ivory",X,level+h+1.5,Z-2,11,8,13,-.17);
      }
    }
  }
  return town.finish();
}
