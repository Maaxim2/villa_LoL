import * as THREE from "three";
import { mat } from "./materials";
import { addLantern } from "./lanterns";

/** A library of unit meshes. Each type of masonry, roof or metalwork is
 * instanced across a district, including its recessed windows and cornices. */
function arch() {
  const shape = new THREE.Shape();
  shape.moveTo(-.5, 0);
  shape.lineTo(-.5, 1);
  shape.lineTo(.5, 1);
  shape.lineTo(.5, 0);
  shape.lineTo(.39, 0);
  shape.lineTo(.39, .51);
  shape.absellipse(0, .51, .39, .39, 0, Math.PI, false);
  shape.lineTo(-.39, 0);
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, { depth:1, bevelEnabled:false, curveSegments:7 }).translate(0,-.5,-.5);
}

function eaves() {
  // A square, concave roof with lifted corners, following four hip rafters.
  const g = new THREE.PlaneGeometry(1,1,16,16);
  const p = g.attributes.position;
  for (let i=0; i<p.count; i++) {
    const x = p.getX(i), z = -p.getY(i);
    const r = Math.max(Math.abs(x),Math.abs(z))*2;
    p.setXYZ(i,x,(1-r)**2 + .34*(4*x*z)**4 - .5,z);
  }
  g.computeVertexNormals();
  return g;
}

function vault() {
  const g = new THREE.SphereGeometry(1,24,9,0,Math.PI*2,0,Math.PI/2);
  return g.scale(.5,1,.5).translate(0,-.5,0);
}

function buildingParts() {
  return {
    wall: new THREE.BoxGeometry(),
    awning: new THREE.BoxGeometry(1,1,1,6,1,7),
    round: new THREE.CylinderGeometry(.5,.5,1,16),
    flare: new THREE.CylinderGeometry(.5,.39,1,16),
    taper: new THREE.CylinderGeometry(.37,.5,1,12),
    spire: new THREE.ConeGeometry(.5,1,10),
    dome: vault(),
    rib: new THREE.TorusGeometry(.493,.007,4,24,Math.PI).translate(0,-.25,0).scale(1,2,1),
    hoop: new THREE.TorusGeometry(.485,.015,6,40),
    wheel: new THREE.TorusGeometry(.45,.05,6,32),
    jewel: new THREE.OctahedronGeometry(.5),
    arch: arch(),
    eaves: eaves(),
    roof: new THREE.CylinderGeometry(.12,.707,1,4).rotateY(Math.PI/4),
  };
}
type Part = keyof ReturnType<typeof buildingParts>;

// Wall panels are reused on thousands of differently sized buildings.
// Encode the UV basis once per vertex. The shader multiplies it by the
// actual dimensions of the instance, keeping the draw calls batched.
function courses(part:Part,g:THREE.BufferGeometry) {
  if (g.hasAttribute("courses")) return;
  const { position:p, normal:n, uv } = g.attributes;
  const basis = new THREE.BufferAttribute(new Float32Array(p.count*4),4);
  const rounded=["round","flare","taper","spire","dome"].includes(part);
  for(let i=0;i<p.count;i++) {
    const x=p.getX(i), y=p.getY(i), z=p.getZ(i);
    const ax=Math.abs(n.getX(i)), ay=Math.abs(n.getY(i)), az=Math.abs(n.getZ(i));
    if (ay>.99 || part==="eaves" || part==="dome") basis.setXYZW(i,x,0,0,z);
    else if(rounded || part==="roof") {
      const arc=uv.getX(i)*(part==="roof"?2:Math.PI*.5);
      basis.setXYZW(i,arc,arc,y,0);
    } else if (ax>az) basis.setXYZW(i,0,z,y,0);
    else basis.setXYZW(i,x,0,y,0);
  }
  g.setAttribute("courses",basis);
}

function finishes() {
  const enamel = (color:number, metalness = .18, roughness = .58) =>
    new THREE.MeshStandardMaterial({ color, metalness, roughness, side:THREE.DoubleSide });
  const lamp = (color:number, emissive:number, strength:number) =>
    new THREE.MeshStandardMaterial({color,emissive,emissiveIntensity:strength});
  return {
    limestone: mat("whiteStone"), stone: mat("stone"), slate: mat("darkStone"), jade: mat("jade"),
    timber: mat("wood"), tile: mat("roofTerra"), brick: mat("sandstone"),
    ivory: enamel(0xffecc9), brass: enamel(0xe8a04a,.56,.27), gold: enamel(0xffcf67,.62,.22),
    glass: enamel(0x24bfb4,.32,.19), navy: enamel(0x1b4779,.38,.32),
    plum: enamel(0x752442), red: enamel(0x9e2522),
    iron: enamel(0x362b3b,.3), shadow: enamel(0x141526), cypress:enamel(0x244634),
    fire: lamp(0xffbc53,0xff4607,.95), amber: lamp(0xffe6a8,0xff9e36,.48),
    ice: lamp(0x68e4ff,0x087d9a,.48),
  };
}
export type Finish = keyof ReturnType<typeof finishes>;
export const tau = Math.PI*2;
export type BuildingRegion="bilgewater"|"ionia"|"demacia"|"noxus"|"piltover"|"targon";
export type Building = {
  region:BuildingRegion; x:number; y:number; z:number; radius:number;
  halfDepth?:number; yaw?:number; principal?:boolean;
};
export const atelier = (nightLights: THREE.Mesh[]) => {
  const parts = buildingParts(), palette = finishes();
  const group = new THREE.Group();
  // Keep the address of the building, even after its pieces have been
  // grouped by material. Door positions follow the town's final transform.
  const buildings:Building[]=[];
  function building(region:BuildingRegion,x:number,y:number,z:number,radius:number,options:Partial<Pick<Building,"halfDepth"|"yaw"|"principal">>={}) {
    buildings.push({region,x,y,z,radius,...options});
  }
  const batches = new Map<Part,Map<Finish,THREE.Matrix4[]>>();
  const tmp = new THREE.Object3D();
  // Coordinates use the bottom of the component so adjacent floors share a sill.
  function put(shape:Part, finish:Finish, x:number,y:number,z:number, w:number,h:number,d:number, yaw=0, pitch=0, roll=0) {
    tmp.position.set(x,y+h/2,z);
    tmp.scale.set(w,h,d);
    tmp.rotation.set(pitch,yaw,roll,"YXZ");
    tmp.updateMatrix();
    if (!batches.has(shape)) batches.set(shape,new Map());
    const batch = batches.get(shape)!;
    if (!batch.has(finish)) batch.set(finish,[]);
    batch.get(finish)!.push(tmp.matrix.clone());
  }
  const drum = (m:Finish,x:number,y:number,z:number,r:number,h:number) =>
    put("round",m,x,y,z,2*r,h,2*r);
  function lantern(m:Finish,x:number,y:number,z:number,r:number,h:number) {
    drum(m,x,y,z,r,h);
    addLantern(group,x,y+h/2,z,palette[m].emissive);
  }
  function arcade(x:number,y:number,z:number,r:number,h:number,wall:Finish,light:Finish,n=10) {
    drum("shadow",x,y,z,r*.89,h);
    const w = 2*r*Math.tan(Math.PI/n);
    for(let i=0; i<n; i++) {
      const a = i*tau/n, dx=Math.sin(a), dz=Math.cos(a);
      put("arch",wall,x+dx*r,y,z+dz*r,w*1.04,h,r*.22,a);
      put("wall",light,x+dx*r*.94,y+h*.09,z+dz*r*.94,w*.54,h*.64,.6,a);
      put("wall",wall,x+dx*r*.98,y+h*.55,z+dz*r*.98,w*.59,.54,.52,a);
      put("wall",wall,x+dx*r*.98,y,z+dz*r*.98,w*.057,h*.82,.62,a);
    }
    drum(wall,x,y-.3,z,r*1.16,1.3);
    drum(wall,x,y+h-.75,z,r*1.17,1.65);
  }
  function cupola(x:number,y:number,z:number,r:number,roof:Finish) {
    drum("brass",x,y-1,z,r*1.06,2);
    put("dome",roof,x,y,z,2*r,r*.85,2*r);
    for(const f of [.33,.68]) {
      const w = 2*r*Math.sqrt(1-f*f);
      put("hoop","brass",x,y+f*r*.85-w*.52,z,w*1.04,w*1.04,r,0,Math.PI/2);
    }
    for(let j=0;j<8;j++) put("rib","gold",x,y,z,r*2.08,r*.89,Math.max(28,r*2.6),j*Math.PI/8);
    drum("gold",x,y+r*.79,z,r*.26,1.8);
    put("spire","gold",x,y+r*.79,z,r*.27,r*.59,r*.27);
  }
  function finish() {
    if (buildings.length) group.userData.buildings=buildings;
    for(const [part,set] of batches) for (const [material,transforms] of set) {
      const m = palette[material];
      courses(part,parts[part]);
      const mesh = new THREE.InstancedMesh(parts[part],m,transforms.length);
      mesh.name = part;
      mesh.userData.finish = material;
      transforms.forEach((tr,i)=>mesh.setMatrixAt(i,tr));
      mesh.castShadow = mesh.receiveShadow = !m.emissiveIntensity || m.emissive.getHex()===0;
      if (!mesh.castShadow) nightLights.push(mesh);
      group.add(mesh);
    }
    return group;
  }
  return { put, drum, lantern, arcade, cupola, building, finish };
};
export type Atelier = ReturnType<typeof atelier>;
