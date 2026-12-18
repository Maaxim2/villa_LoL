import * as THREE from "three";
import { atelier, tau } from "../architecture";
import { model } from "../model";
import { CELL, GRID, PAD, SPAN, mulberry32, noise, type Terrain } from "../terrain";
import { lands, WORLD } from "../trail";
import { buildSurfaces, terrainHeight } from "./surfaces";
import { sceneryVisibility } from "./visibility";
import type { Pose } from "./movement";

// Swim north from the sand bank through the gate, towards the harbour.
export const reef = { x: 437, z: 852, y: -38, yaw: -.12, pitch: .12 };
const gates = [[433,821,0],[1084,373,.68],[646,990,-.72],[168,339,-1.23],[1484,668,1.66],
  [-140,1030,.45],[-54,-32,-.46],[450,-385,.61],[1346,-418,.2],[1807,439,1.5],[714,1424,-.14]];
const {clamp,smoothstep} = THREE.MathUtils;

// The last 210 units of a ray already fade into deep water. Keep one
// reusable patch centred on the camera, snapped by 16 cells so its
// interior vertices, normals and UVs stay fixed in world coordinates.
function bottom(t:Terrain) {
  const size=128, stride=size+1;
  const g=new THREE.PlaneGeometry(1,1,size,size);
  const {position,normal}=g.attributes;
  const colors=new THREE.BufferAttribute(new Float32Array(position.count*3),3);
  const faces=g.index!;
  g.setAttribute("color",colors);
  const light=new THREE.Color(0xecc890), blue=new THREE.Color(0x497e8a), dark=new THREE.Color(0x1e455d);
  const c=new THREE.Color(), n=new THREE.Vector3();
  const mesh=new THREE.Mesh(g,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.89}));
  mesh.frustumCulled=false;
  mesh.userData.finish="seafloor";
  let left=Infinity,top=Infinity;
  function update(camera:THREE.Camera) {
    const x0=16*Math.round((camera.position.x+SPAN.w/2)/(CELL*16))-size/2;
    const z0=16*Math.round((camera.position.z+SPAN.h/2)/(CELL*16))-size/2;
    if(left===x0 && top===z0) return;
    left=x0;
    top=z0;
    let count=0;
    const heights=t.height;
    for(let j=0;j<=size;j++) for(let i=0;i<=size;i++) {
      const col=clamp(i+left,1,GRID.w-2), row=clamp(j+top,1,GRID.h-2);
      const k=row*GRID.w+col, v=j*stride+i;
      const x=(i+left)*CELL-PAD, z=(j+top)*CELL-PAD, h=heights[k];
      position.setXYZ(v,x-WORLD.w/2,h,z-WORLD.h/2);
      if(h>0) continue;
      const dx=heights[k-1]-heights[k+1], dz=heights[k-GRID.w]-heights[k+GRID.w];
      n.set(dx,2*CELL,dz).normalize();
      normal.setXYZ(v,n.x,n.y,n.z);
      const slope=Math.hypot(dx,dz)/(2*CELL);
      const patch=noise(x/54,z/42)+.42*noise(x/17,z/14);
      c.copy(light).lerp(blue,smoothstep(patch+slope,-.1,1.24)).lerp(dark,smoothstep(slope,.65,1.4))
        .multiplyScalar(1.05+.28*noise(x/5,z/6));
      colors.setXYZ(v,c.r,c.g,c.b);
      // The coast owns all triangles straddling sea level.
      if(j && i && Math.max(heights[k-1],heights[k-GRID.w],heights[k-GRID.w-1])<=0) {
        faces.setXYZ(count,v-stride-1,v-1,v-stride);
        faces.setXYZ(count+3,v-1,v,v-stride);
        count+=6;
      }
    }
    g.setDrawRange(0,count);
    for(const a of [position,normal,colors,faces]) a.needsUpdate=true;
  }
  return {mesh,update};
}

/** Broken galleries sit on the actual seabed. The same instanced arches
 * are sampled for swimming and camera clearance, including the open spans. */
function galleries(t:Terrain) {
  const town=atelier([]), {put,drum}=town;
  const rand=mulberry32(455);
  for (const [cx,cz,a] of gates) {
    const x=(u:number,v=0)=>cx+u*Math.cos(a)+v*Math.sin(a);
    const z=(u:number,v=0)=>cz-u*Math.sin(a)+v*Math.cos(a);
    const y=terrainHeight(t,cx,cz,true);
    if(y>-25) continue;
    const h=Math.min(-y-7,43);
    put("arch","jade",cx,y,cz,36,h,6,a);
    for(const s of [-1,1]) {
      const px=x(16*s), pz=z(16*s);
      const base=Math.min(y,terrainHeight(t,px,pz,true))-2;
      drum("stone",px,base,pz,4.6,y+h-base);
      for (const dh of [1,h*.52,h-3]) {
        drum("brass",px,y+dh,pz,4.88,.8);
        drum("jade",px,y+dh+.8,pz,5.3,1.4);
      }
      put("jewel","ice",px,y+h,pz,3.8,5.1,3.8);
      for (let j=0;j<4;j++) {
        const u=(12+rand()*3)*s, v=12+j*15;
        const X=x(u,v), Z=z(u,v);
        const b=terrainHeight(t,X,Z,true)-2;
        const rise=Math.min(8+rand()*23,-b-6);
        if (rise<5) continue;
        put("wall","stone",X,b,Z,7,4,7,a);
        drum("jade",X,b+3,Z,2.4,rise-3);
        drum("brass",X,b+4,Z,2.68,.7);
        drum("jade",X,b+rise-2,Z,3.1,1.6);
        drum("ice",X,b+rise-1,Z,3.2,.25);
        if (j%2) put("jewel","ice",X,b+rise,Z,2.1,4,2.1);
      }
    }
    for (let i=0;i<15;i++) {
      const theta=(i+.5)*Math.PI/15;
      const u=15.5*Math.cos(theta);
      put("wall",i%2?"stone":"jade",x(u,3.3),y+h*(.51+.39*Math.sin(theta))-1, z(u,3.3),3.7,2.4,1.1,a,0,theta);
    }
    put("wall","jade",cx,y+h-1,cz,39,2,8,a);
    put("wall","brass",cx,y+h+.95,cz,37,.7,7,a);
    put("jewel","brass",x(0,4),y+h-6,z(0,4),6,10,3,a);
    put("jewel","ice",x(0,5),y+h-4,z(0,5),3.5,6,2,a);
  }
  const group=town.finish();
  group.position.set(-WORLD.w/2,0,-WORLD.h/2);
  return group;
}

// Branches grow in a fan, with thinner, brighter tips on each fork.
function coralFan() {
  const m=model(), rand=mulberry32(142);
  function branch(x:number,y:number,z:number,a:number,len:number,r:number,n:number) {
    const dx=Math.sin(a)*len,dy=Math.cos(a)*len,dz=(rand()-.5)*len*.6;
    const limb=new THREE.CylinderGeometry(r*.7,r,Math.hypot(dx,dy,dz),5);
    limb.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),new THREE.Vector3(dx,dy,dz).normalize()));
    m.add(limb,n>1?0xcad3ec:0xfff6d4,x+dx/2,y+dy/2,z+dz/2);
    if (!n) {
      m.add(new THREE.IcosahedronGeometry(r*.96),0xfffddd,x+dx,y+dy,z+dz);
      return;
    }
    for (const side of [-1,1]) {
      branch(x+dx,y+dy,z+dz,.66*a+side*(.29+rand()*.65),len*(.6+rand()*.35),r*.69,n-1);
    }
  }
  branch(0,0,0,0,.34,.075,4);
  return m.finish();
}

function sponges() {
  const m=model();
  for (const [x,z,r,h] of [[-.31,.14,.16,.63],[.11,-.22,.19,1],[.29,.21,.17,.56],[-.046,.23,.139,.81]]) {
    const tube = new THREE.LatheGeometry([[0,0],[.74,0],[.9,h*.16],[.73,h*.72],[1,h],[.81,h],[.6,.68*h]]
      .map(([u,v])=>new THREE.Vector2(u*r,v)),9);
    m.add(tube,0xeca19f,x,0,z);
    m.add(new THREE.TorusGeometry(.92*r,.025,4,9).rotateX(Math.PI/2),0xfff9cd,x,h,z);
    m.add(new THREE.CircleGeometry(.79*r,9).rotateX(-Math.PI/2),0x6a1534,x,h-.056,z);
  }
  return m.finish();
}

function weed() {
  const m=model(),rand=mulberry32(189);
  for(let i=0;i<10;i++) {
    const angle=i*tau/10, h=.45+rand()*.55, w=.026+.055*rand(), spread=rand()*.51;
    const blade=new THREE.PlaneGeometry(1,1,2,9);
    const p=blade.attributes.position, uv=blade.attributes.uv;
    for(let j=0;j<p.count;j++) {
      const t=uv.getY(j),u=uv.getX(j)-.5;
      const bend=spread*t + Math.sin(6*t+angle)*.067 + .04*Math.abs(u);
      p.setXYZ(j,u*w*(.34+Math.sin(Math.PI*t)),h*t,bend);
    }
    blade.rotateY(angle);
    blade.computeVertexNormals();
    m.add(blade,i%2?0xa9dca8:0xe9ffbd,0,0,0);
  }
  return m.finish();
}

function coralGarden(t:Terrain,small:boolean) {
  const group=new THREE.Group(),rand=mulberry32(1568);
  const rock=new THREE.Mesh(new THREE.DodecahedronGeometry(1,0),new THREE.MeshStandardMaterial({roughness:.92}));
  const species=[rock,coralFan(),sponges(),weed()];
  const tints=[[0x466476,0x25445c,0x388088,0x536e87],[0xff4863,0xff7834,0xff4c94,0xec99ff],
    [0xffc143,0x8556ff,0xff789f],[0x22bf85,0x74c246,0x26ddce]];
  const rows: {matrix:THREE.Matrix4;color:number}[][]=species.map(()=>[]);
  const o=new THREE.Object3D();
  function grow(k:number,x:number,z:number,size:number) {
    const h=terrainHeight(t,x,z,true);
    if (h>-9) return;
    const scale=Math.min(size,-h-4);
    o.position.set(x-WORLD.w/2,h-(k ? .5 : 0),z-WORLD.h/2);
    o.rotation.set(0,rand()*tau,k?(rand()-.5)*.51:rand());
    o.scale.setScalar(scale);
    if (!k) o.scale.y*=.32+rand()*.62;
    o.updateMatrix();
    rows[k].push({matrix:o.matrix.clone(),color:tints[k][Math.floor(rand()*tints[k].length)]});
  }
  function colony(x:number,z:number,size:number) {
    grow(0,x,z,size*.91);
    const k=rand()<.52 ? 1 : 2;
    for(let i=0;i<8;i++){
      const a=i*2.39,r=size*(.35+rand()*.9);
      grow(i<2?0:i<5?k:3,x+r*Math.cos(a),z+r*Math.sin(a),(.3+rand()*.86)*size);
    }
  }
  for(let i=0;i<(small ? 6600 : 9300);i++) {
    const x=rand()*SPAN.w-PAD,z=rand()*SPAN.h-PAD;
    if (terrainHeight(t,x,z,true)>-10) continue;
    if (noise(x/68,z/62)<-.14) grow(3,x,z,2+rand()*12);
    else colony(x,z,1.9+rand()*5.4);
  }
  for(const [cx,cz,a] of gates) for(let j=0;j<45;j++) {
    const u=(j%2 ? 1 : -1)*(10+rand()*38),v=rand()*80-19;
    colony(cx+u*Math.cos(a)+v*Math.sin(a),cz-u*Math.sin(a)+v*Math.cos(a),3+rand()*7);
  }
  // Dense pockets on either side of the two navigable landing channels.
  for (const dx of [32,59,79,103]) for (let j=0;j<6;j++) {
    colony(lands[0].x+dx+rand()*5,lands[0].y+99+j*8,3+rand()*4.1);
  }
  for (let k=0;k<species.length;k++) {
    const {geometry,material}=species[k];
    const mesh=new THREE.InstancedMesh(geometry,material,rows[k].length);
    mesh.name=k?"leaves":"stone";
    if(!k) mesh.userData.finish="boulder";
    const color=new THREE.Color();
    const roots:THREE.Vector4[]=[];
    for(const [i,row] of rows[k].entries()) {
      mesh.setMatrixAt(i,row.matrix);
      mesh.setColorAt(i,color.setHex(row.color));
      o.position.setFromMatrixPosition(row.matrix);
      o.scale.setFromMatrixScale(row.matrix);
      roots.push(new THREE.Vector4(o.position.x,o.position.y,o.position.z,o.scale.y));
    }
    mesh.userData.roots=roots;
    group.add(mesh);
  }
  return {group,visibility:sceneryVisibility(group,small,small?91:134)};
}

export function seabed(t:Terrain, small:boolean) {
  const garden=coralGarden(t,small);
  const ruins=galleries(t), group=new THREE.Group();
  const bed=bottom(t);
  group.add(bed.mesh,garden.group,ruins);
  return {
    group,obstacles:buildSurfaces(-Infinity,ruins),
    update(camera:THREE.Camera,p:Pose) {
      bed.update(camera);
      garden.visibility.update(camera,p);
    },
    dispose:()=>garden.visibility.dispose(),
  };
}
