import * as THREE from "three";
import { atelier, tau } from "../architecture";
import { model } from "../model";
import { CELL, GRID, PAD, SPAN, mulberry32, noise, type Terrain } from "../terrain";
import { WORLD } from "../trail";
import { buildSurfaces, terrainHeight } from "./surfaces";
import { sceneryVisibility } from "./visibility";
import type { Pose } from "./movement";

// Swim north from the sand bank through the gate, towards the harbour.
export const reef = { x: 437, z: 852, y: -38, yaw: -.12, pitch: .12 };
const gates = [[433,821,0],[1084,373,.68],[646,990,-.72],[168,339,-1.23],[1484,668,1.66]];
const {clamp,smoothstep} = THREE.MathUtils;

function sand() {
  const size=512, rand=mulberry32(512);
  const bytes=new Uint8Array(size*size*4);
  for (let i=0;i<size*size;i++) {
    const u=i%size/size, v=Math.floor(i/size)/size;
    const wave = v*19 + .56*Math.sin(tau*(u*2+v)) + .3*Math.sin(tau*(3*v-u*4)) + .13*Math.sin(tau*(u*8+v*5));
    const s = .82 + .106*Math.cos(tau*wave) + .046*Math.cos(tau*wave*2-.82) + .11*(rand()-.5);
    const speck = rand()>.994 ? .48 : 1;
    bytes.fill(clamp(s*speck*255,0,255),4*i,4*i+3);
    bytes[4*i+3]=255;
  }
  const map=new THREE.DataTexture(bytes,size,size);
  map.wrapS=map.wrapT=THREE.RepeatWrapping;
  map.generateMipmaps=true;
  map.magFilter=THREE.LinearFilter;
  map.minFilter=THREE.LinearMipmapLinearFilter;
  map.anisotropy=4;
  map.needsUpdate=true;
  return map;
}

function bottom(t:Terrain, map:THREE.Texture) {
  const g=new THREE.PlaneGeometry(SPAN.w,SPAN.h,GRID.w-1,GRID.h-1).rotateX(-Math.PI/2);
  const colors=[], faces=[];
  const rows:number[]=[];
  const light=new THREE.Color(0xecc890), blue=new THREE.Color(0x497e8a), dark=new THREE.Color(0x1e455d);
  const c=new THREE.Color(), vertex=g.attributes.position;
  for (let i=0;i<t.height.length;i++) {
    const col=i%GRID.w, row=Math.floor(i/GRID.w);
    if (!col) rows.push(faces.length);
    const h=t.height[i], x=col*CELL-PAD, z=row*CELL-PAD;
    vertex.setY(i,h);
    // Continue the sand into the haze beyond the navigable edge.
    if (!col || col===GRID.w-1) vertex.setX(i,vertex.getX(i)*1.48);
    if (!row || row===GRID.h-1) vertex.setZ(i,vertex.getZ(i)*1.48);
    g.attributes.uv.setXY(i,vertex.getX(i)/38,vertex.getZ(i)/38);
    const slope=Math.hypot((t.height[i-1]??h)-(t.height[i+1]??h),(t.height[i-GRID.w]??h)-(t.height[i+GRID.w]??h))/(2*CELL);
    const patch=noise(x/54,z/42)+.42*noise(x/17,z/14);
    c.copy(light).lerp(blue,smoothstep(patch+slope,-.1,1.24)).lerp(dark,smoothstep(slope,.65,1.4))
      .multiplyScalar(1.05+.28*noise(x/5,z/6));
    colors.push(c.r,c.g,c.b);
    if (row && col && Math.max(h,t.height[i-1],t.height[i-GRID.w],t.height[i-GRID.w-1])<=0) {
      // The coast already contains all cells that cross the waterline.
      faces.push(i-GRID.w-1,i-1,i-GRID.w,i-1,i,i-GRID.w);
    }
  }
  g.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  g.setIndex(faces);
  g.computeVertexNormals();
  const mesh=new THREE.Mesh(g,new THREE.MeshStandardMaterial({map,bumpMap:map,bumpScale:.38,vertexColors:true,roughness:.89}));
  mesh.userData.finish="seafloor";
  // Rows are contiguous even though dry cells have no triangles. Beyond
  // 210 units the water is opaque, so do not submit the whole sea floor.
  return {mesh,update(camera:THREE.Camera){
    const row=(camera.position.z+SPAN.h/2)/CELL;
    const start=rows[Math.max(0,Math.floor(row)-55)]??0;
    const end=rows[Math.ceil(row)+55]??faces.length;
    g.setDrawRange(start,end-start);
  }};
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
  for(let i=0;i<3600;i++) {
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
  for (const x of [259,286,306,330]) for (let j=0;j<6;j++) {
    colony(x+rand()*5,841+j*8,3+rand()*4.1);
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
  const map=sand(), garden=coralGarden(t,small);
  const ruins=galleries(t), group=new THREE.Group();
  const bed=bottom(t,map);
  group.add(bed.mesh,garden.group,ruins);
  return {
    group,obstacles:buildSurfaces(-Infinity,ruins),
    update(camera:THREE.Camera,p:Pose) {
      bed.update(camera);
      garden.visibility.update(camera,p);
    },
    dispose:()=>map.dispose(),
  };
}
