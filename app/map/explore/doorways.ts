import * as THREE from "three";
import type { Building, BuildingRegion } from "../architecture";
import { model } from "../model";
import { WORLD } from "../trail";
import { HEIGHT, type Pose } from "./movement";
import type { Surfaces } from "./surfaces";

const names:Record<BuildingRegion,[string,string]> = {
  bilgewater:["Taverne des marées","Maison du port"],
  ionia:["Temple des pétales","Pavillon de thé"],
  demacia:["Salle du trône","Tour de garde"],
  noxus:["Grande forge","Fonderie"],
  piltover:["Observatoire","Atelier d’horlogerie"],
  targon:["Sanctuaire des étoiles","Refuge des cimes"],
};

export type Door = {
  x:number; z:number; y:number; angle:number; region:BuildingRegion; title:string;
  principal:boolean; lift?:true; approach:{x:number;z:number;y:number};
};

/** Probe potential sills in front of actual façades. Houses sunk in a
 * mountainside or hidden by another tower do not get a floating portal. */
export function findDoors(world:THREE.Object3D, surface:Surfaces) {
  world.updateMatrixWorld(true);
  const doors:Door[]=[];
  const point=new THREE.Vector3();
  function locate(b:Building,matrix:THREE.Matrix4) {
    const {region,radius,halfDepth,principal=false}=b;
    const scale=matrix.getMaxScaleOnAxis(), yaw=Math.atan2(matrix.elements[8],matrix.elements[10]);
    point.set(b.x,b.y,b.z).applyMatrix4(matrix);
    const cx=point.x+WORLD.w/2,cz=point.z+WORLD.h/2,base=point.y;
    let best:Door | undefined, score=-Infinity;
    const sides=halfDepth ? 4 : 16;
    for(let i=0;i<sides;i++) {
      const turn=i*Math.PI*2/sides;
      const angle=yaw+(b.yaw??0)+turn;
      const cos=Math.cos(angle),sin=Math.sin(angle);
      const depth=halfDepth && i%2===0 ? halfDepth : radius;
      const width=halfDepth && i%2 ? halfDepth : radius;
      if (width<3.6) continue;
      for(const offset of halfDepth && width>10 ? [0,-width*.46,width*.46] : [0]) {
        const x=cx+sin*(depth*scale+.54)+cos*offset*scale;
        const z=cz+cos*(depth*scale+.54)-sin*offset*scale;
        const sample=(d:number,head:number,r=1.15)=>surface(x+sin*d,z+cos*d,head,r);
        const sill=sample(2.6,base+6.4);
        const y=sill.floor;
        if (y<.5 || Math.abs(y-base)>12 || sample(-Math.max(2.2,depth*.31),y+HEIGHT,0).floor<y+6) continue;
        if (sample(2.6,y+HEIGHT).floor>y+.3 || sill.ceiling<y+HEIGHT) continue;
        const reach=7.6;
        const path=sample(reach,y+HEIGHT);
        if (path.floor<1 || Math.abs(path.floor-y)>4.4 || path.ceiling<path.floor+HEIGHT) continue;
        if (sample(reach,path.floor+HEIGHT).floor>path.floor+.1) continue;
        const approach={x:x+sin*reach,z:z+cos*reach,y:path.floor};
        // A later door on an adjoining house must not cover an earlier
        // arrival point or steal its interaction prompt in a narrow lane.
        const adjacent=doors.some(d=>Math.abs(y-d.y)<10 && (
          (d.x-x)**2+(d.z-z)**2<7.8**2 ||
          (d.approach.x-x)**2+(d.approach.z-z)**2<=reach**2+.01 ||
          (d.x-approach.x)**2+(d.z-approach.z)**2<=reach**2+.01
        ));
        if (adjacent) continue;
        let space=0;
        for(let d=3;d<=29;d+=2) {
          const s=sample(d,path.floor+HEIGHT+.5,.7);
          if (s.floor>path.floor+3.4 || s.ceiling<path.floor+HEIGHT) break;
          space++;
        }
        const rank=space+3*Math.cos(turn)-.27*Math.abs(y-base)-.7*Math.abs(path.floor-y)-.1*Math.abs(offset);
        if (space<(Number.isFinite(path.ceiling)?7:4) || rank<=score) continue;
        score=rank;
        best={x,z,y,angle,region,principal,title:names[region][principal?0:1],approach};
      }
    }
    if (best) doors.push(best);
  }
  world.traverse(o=>{
    const houses:Building[] | undefined=o.userData.buildings;
    if (houses) for (const b of houses) locate(b,o.matrixWorld);
  });
  return doors;
}

export function nearestDoor(doors:Door[],p:Pose) {
  if (p.swimming || p.indoors) return;
  let found:Door | undefined, best=14**2;
  for (const d of doors) {
    const x=p.x-d.x,z=p.z-d.z,range=x*x+z*z;
    if (range>=best || Math.abs(p.y-d.y)>5.2) continue;
    const outward=x*Math.sin(d.angle)+z*Math.cos(d.angle);
    if (outward<-.15 || range-outward*outward>8**2) continue;
    best=range;
    found=d;
  }
  return found;
}

/** One carved double door, in local space facing +Z. Both the outside
 * and the return side use the same illuminated diamond and bronze arch. */
export function portal() {
  const panel=model(), light=model();
  const bronze=0xb17332, gold=0xffcf72, wood=0x663827;
  const hoop=(r:number,w:number,arc=Math.PI)=>new THREE.TorusGeometry(r,w,6,24,arc);
  panel.beam(0x191522,0,3.8,-.4,8.2,8.2,2);
  panel.add(new THREE.CylinderGeometry(4.1,4.1,2,24,1,false,-Math.PI/2,Math.PI).rotateX(-Math.PI/2),0x241925,0,7.8,-.4);
  for (let j=-4;j<=4;j++) {
    const h=7.4+Math.sqrt(12.96-(j*.76)**2);
    panel.beam(j%2?wood:0x442939,j*.76,h/2,.61,.702,h,.24);
    panel.beam(0x975734,j*.76-.32,h/2,.74,.05,h,.04);
  }
  for(const s of [-1,1]) {
    panel.beam(bronze,3.85*s,3.83,.58,.82,8.06,.87);
    panel.beam(gold,3.55*s,3.82,1,.12,7.9,.17);
    for(const y of [.44,7.71]) {
      panel.beam(bronze,s*3.88,y,.63,1.31,.86,1.28);
      panel.beam(gold,s*3.88,y+.26,.74,1.41,.13,1.32);
    }
    for(const y of [1.32,7.1]) {
      panel.beam(bronze,s*1.95,y,.79,2.77,.36,.15);
      for(const d of [1.01,2.84]) panel.add(new THREE.IcosahedronGeometry(.142),gold,s*d,y,.9);
    }
    panel.beam(bronze,s*.167,4.34,.83,.16,8.68,.17);
    panel.add(hoop(.37,.083,2*Math.PI),gold,s*.71,3.87,1.09);
  }
  panel.add(hoop(3.88,.42),bronze,0,7.79,.65);
  panel.add(hoop(3.52,.092),gold,0,7.79,.97);
  const gem=(w:number,h:number)=>new THREE.OctahedronGeometry(1).scale(w,h,.5);
  panel.add(gem(1.7,2.76),bronze,0,8.05,1);
  panel.add(gem(1.3,2.29),0x052a40,0,8.05,1.23);
  light.add(gem(.87,1.65),0x65ffff,0,8.05,1.54);
  light.add(hoop(3.35,.075),0x71fff9,0,7.8,.98);
  for (const s of [-1,1]) light.beam(0x7afff4,3.35*s,3.92,.93,.1,7.81,.16);
  panel.beam(0xbd8c58,0,.06,.65,9,.29,2.68);
  const door=panel.finish();
  door.material.name="carving";
  return [door,light.finish(new THREE.MeshBasicMaterial({vertexColors:true}))];
}

export function doorModels(doors:Door[]) {
  const group=new THREE.Group(),pose=new THREE.Object3D();
  for (const {geometry,material} of portal()) {
    const mesh=new THREE.InstancedMesh(geometry,material,doors.length);
    mesh.userData.portal=true;
    for(const [i,d] of doors.entries()) {
      pose.position.set(d.x-WORLD.w/2,d.y,d.z-WORLD.h/2);
      pose.rotation.y=d.angle;
      pose.scale.setScalar(d.principal?1.12:.9);
      pose.updateMatrix();
      mesh.setMatrixAt(i,pose.matrix);
    }
    group.add(mesh);
  }
  return group;
}
