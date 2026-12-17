import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { explorationTextures } from "../app/map/explore/textures";
import { sceneryFinishes } from "../app/map/explore/finishes";
import { branches } from "../app/map/explore/branches";
import { reefFish, seabirds } from "../app/map/explore/wildlife";
import { gullCount, harbourTraffic } from "../app/map/traffic";
import { undergrowth } from "../app/map/explore/undergrowth";
import { GRID } from "../app/map/terrain";
import { createMovement } from "../app/map/explore/movement";
import { inhabitants } from "../app/map/explore/inhabitants";
import { approach, residents } from "../app/map/explore/residents";
import { followCamera } from "../app/map/explore/camera";
import { WORLD } from "../app/map/trail";
import { travellerLighting } from "../app/map/lanterns";
import { travellerShadow } from "../app/map/travellerShadow";
import { lightPosition } from "../app/map/explore/sky";

const flat=()=>({floor:12,land:12,ceiling:Infinity});

describe("third-person texture library",()=>{
  it("ships every albedo, packed normal, and character sheet locally",()=>{
    const surfaces="ashlar limestone slabs cobbles planks slate tiles grass snow rock sand linen damask leather rust metal bark plaster";
    const assets=[...surfaces.split(" ").flatMap(id=>[id,id+"-nr"]),"foliage","meadow","mantle","sky","wildlife",
      ...residents.map(r=>"npc/"+r.id)];
    for(const id of assets) {
      const file=readFileSync("public/relief/"+id+".webp");
      expect(file.toString("ascii",8,12),id).toBe("WEBP");
      expect(file.readUInt32LE(4)+8,id).toBe(file.length);
    }
  });

  it("keeps colour and normal data separate and restores the exact atlas references",()=>{
    const book=explorationTextures(false,vi.fn()), wardrobe=sceneryFinishes(book);
    const group=new THREE.Group(),paint=new THREE.MeshStandardMaterial(), geometry=new THREE.BoxGeometry();
    const stone=new THREE.Mesh(geometry,paint), other=stone.clone();
    stone.userData.finish=other.userData.finish="stone";
    const tree=new THREE.InstancedMesh(geometry,paint,1);
    tree.userData.scenery="leaves";
    group.add(stone,other,tree);
    const albedo=book.get("ashlar"), detail=book.get("ashlar-nr");
    const release=vi.fn();
    albedo.addEventListener("dispose",release);
    expect(albedo.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(detail.colorSpace).toBe(THREE.NoColorSpace);
    expect(detail.wrapT).toBe(THREE.RepeatWrapping);
    expect(book.get("npc/Yone").wrapT).toBe(THREE.ClampToEdgeWrapping);
    const restore=wardrobe.dress(group);
    expect(stone.material.map).toBe(albedo);
    expect(stone.material.normalMap).toBe(detail);
    expect(stone.material).toBe(other.material);
    expect(stone.geometry).toBe(geometry);
    expect(tree.geometry).toBe(geometry);
    restore();
    expect(stone.material).toBe(paint);
    book.get("foliage").userData.ready=true;
    const reset=wardrobe.dress(group);
    expect(tree.geometry).not.toBe(geometry);
    expect(tree.material.map).toBe(book.get("foliage"));
    expect(tree.material.alphaTest).toBeGreaterThan(0);
    reset();
    expect(tree.geometry).toBe(geometry);
    expect(tree.material).toBe(paint);
    wardrobe.dispose();
    book.dispose();
    expect(release).toHaveBeenCalledOnce();
  });

  it("redraws on decode, reduces large images on small screens and cancels late callbacks",()=>{
    const images:{src:string;onload:(()=>void)|null;onerror:(()=>void)|null}[]=[];
    const refresh=vi.fn(),use=vi.fn(),drawImage=vi.fn();
    vi.stubGlobal("Image",class {
      src="";
      width=1024;
      height=768;
      onload=null;
      onerror=null;
      constructor(){ images.push(this); }
    });
    vi.stubGlobal("document",{createElement:()=>({getContext:()=>({fillRect:vi.fn(),drawImage})})});
    try {
      const book=explorationTextures(true,refresh);
      expect(images).toHaveLength(0);
      book.whenReady("foliage",use)();
      const tree=book.get("foliage");
      expect(images).toHaveLength(1);
      expect(images[0].src).toBe("/relief/foliage.webp");
      images[0].onload!();
      expect(use).not.toHaveBeenCalled();
      expect(refresh).toHaveBeenCalledOnce();
      expect(refresh).toHaveBeenCalledWith(true);
      expect(tree.userData.ready).toBe(true);
      expect(drawImage).toHaveBeenCalledWith(images[0],0,0,512,384);
      const sheet=book.get("npc/Leona");
      images[1].onerror!();
      expect(sheet.userData.ready).toBeFalsy();
      book.get("snow");
      images[2].onload!();
      expect(refresh).toHaveBeenLastCalledWith(false);
      book.get("sand");
      book.dispose();
      expect(images[3].onload).toBeNull();
      expect(refresh).toHaveBeenCalledTimes(2);
    } finally { vi.unstubAllGlobals(); }
  });

  it("uses the same cutouts in the visible and shadow passes of the trees",()=>{
    for (const [kind,u,v] of [["palm",.5,0],["pine",0,0],["leaves",0,.5]] as const) {
      const geo=branches(kind);
      expect(geo.attributes.uv.array.every((n,i)=>{
        const start=i%2?v:u;
        return n>start && n<start+.5;
      })).toBe(true);
      geo.dispose();
    }
  });

  it("preserves the wildlife UVs and restores the original flock at the same time",()=>{
    const scene=new THREE.Scene(),ship=new THREE.Group(),book=explorationTextures(false,vi.fn());
    const traffic=harbourTraffic(scene,ship), flock=seabirds(book,gullCount);
    const atlas=scene.children.find(o=>o instanceof THREE.Mesh)! as THREE.Mesh;
    const fish=reefFish();
    for (const mesh of [fish,flock.mesh.geometry]) {
      const {uv,position}=mesh.attributes;
      expect(uv.count).toBe(position.count);
      expect(position.array.every(Number.isFinite)).toBe(true);
      expect(uv.array.every(v=>v>0 && v<1 && Math.abs(v-.5)>.01)).toBe(true);
    }
    traffic.animate(.3);
    const original=atlas.geometry.attributes.position.array.slice();
    traffic.animate(.3,flock);
    expect(atlas.visible).toBe(false);
    expect(flock.mesh.material.map).toBe(book.get("wildlife"));
    const pose=new THREE.Matrix4(),where=new THREE.Vector3();
    for(let i=0;i<gullCount;i++) {
      flock.mesh.getMatrixAt(i,pose);
      where.setFromMatrixPosition(pose);
      expect(where.y).toBeCloseTo(original[i*27+1],3);
      expect(Math.hypot(where.x-original[i*27],where.z-original[i*27+2])).toBeCloseTo(1.9,3);
    }
    traffic.animate(.3);
    expect(atlas.visible).toBe(true);
    expect(atlas.geometry.attributes.position.array).toEqual(original);
    fish.dispose();
    book.dispose();
  });

  it("keeps the original bounds of the rocks and restores the overview on each visit",()=>{
    const book=explorationTextures(false,vi.fn()), library=sceneryFinishes(book);
    const scene=new THREE.Scene();
    const rocks=new THREE.InstancedMesh(new THREE.DodecahedronGeometry(),new THREE.MeshStandardMaterial(),1);
    const original=rocks.geometry;
    rocks.userData.scenery="stone";
    scene.add(rocks);
    const restore=library.dress(scene);
    const sculpt=rocks.geometry;
    expect(sculpt).not.toBe(original);
    for(const limit of ["min","max"] as const) {
      expect(sculpt.boundingBox![limit].distanceTo(original.boundingBox![limit])).toBeLessThan(.0001);
    }
    restore();
    expect(rocks.geometry).toBe(original);
    const again=library.dress(scene);
    expect(rocks.geometry).toBe(sculpt);
    again();
    library.dispose();
    book.dispose();
  });

  it("regrows identical patches after fast travel and skips plants on snow or offshore",()=>{
    const terrain={height:new Float32Array(GRID.w*GRID.h).fill(30),zone:new Uint8Array(GRID.w*GRID.h).fill(1)};
    const book=explorationTextures(true,vi.fn());
    book.get("meadow").userData.ready=true;
    const verge=undergrowth(terrain,book,true),camera=new THREE.Camera();
    const [grass,stones]=verge.group.children as THREE.InstancedMesh[];
    verge.update(camera);
    const first=grass.instanceMatrix.array.slice(0,grass.count*16);
    expect(grass.visible).toBe(true);
    expect(grass.count).toBeGreaterThan(50);
    expect(stones.count).toBe(0);
    terrain.zone.fill(5);
    camera.position.x=400;
    verge.update(camera);
    expect(grass.count).toBe(0);
    expect(stones.count).toBeGreaterThan(0);
    terrain.zone.fill(1);
    camera.position.x=0;
    verge.update(camera);
    expect(grass.instanceMatrix.array.slice(0,grass.count*16)).toEqual(first);
    terrain.height.fill(-2);
    camera.position.x=400;
    verge.update(camera);
    expect(grass.count+stones.count).toBe(0);
    book.dispose();
  });
});

describe("tailored residents",()=>{
  it("keeps all six contact shadows tied to Urgot's shoes as he turns before and after the image loads",()=>{
    const book=explorationTextures(false,vi.fn()), actors=inhabitants(book);
    const n={...residents.find(r=>r.id==="Urgot")!,y:12}, p=createMovement(flat).pose;
    for(const angle of [0,1.1,-2.3]) {
      Object.assign(p,{x:n.x+11*Math.sin(angle),z:n.z+11*Math.cos(angle),y:n.y});
      actors.update([n],p,flat,angle,0);
      const actor=actors.group.getObjectByName(n.name)!;
      actor.updateWorldMatrix(true,true);
      const shade=actor.children[1] as THREE.Mesh<THREE.PlaneGeometry,THREE.ShaderMaterial>;
      const soles:THREE.Vector2[]=shade.material.uniforms.soles.value;
      const extent=shade.geometry.parameters.width*.5;
      const feet=soles.map(s=>new THREE.Vector3(s.x*extent,0,-s.y*extent).add(actor.position));
      expect(feet).toHaveLength(6);
      const v=new THREE.Vector3();
      actor.children[0].traverse(mesh=>{
        if(!(mesh instanceof THREE.Mesh)) return;
        const points=mesh.geometry.attributes.position;
        for(let i=0;i<points.count;i++) {
          v.fromBufferAttribute(points,i).applyMatrix4(mesh.matrixWorld);
          if(v.y>n.y+.001) continue;
          const index=feet.findIndex(centre=>v.distanceTo(centre)<.01);
          if(index>=0) feet.splice(index,1);
        }
      });
      expect(feet).toHaveLength(0);
      book.get("npc/Urgot").userData.ready=true;
    }
    book.dispose();
  });

  it.each(residents)("loads $name while keeping feet, depth, UVs and dialogue framing",r=>{
    const book=explorationTextures(false,vi.fn()), actors=inhabitants(book);
    const n={...r,y:12}, p=createMovement(flat).pose;
    Object.assign(p,approach(n),{y:12,bodyY:12});
    actors.update([n],p,flat,0,0);
    const actor=actors.group.getObjectByName(n.name)!;
    const body=actor.children[0], placeholder=body.children[0];
    const sheet=book.get(`npc/${r.id}`);
    expect(actors.casters[0]).toBe(body);
    sheet.userData.ready=true;
    actors.update([n],p,flat,.5,.1);
    if(r.id==="Urgot") expect(body.children[0]).toBe(placeholder);
    else expect(body.children[0]).not.toBe(placeholder);
    const meshes:THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>[]=[];
    body.traverse(o=>{ if(o instanceof THREE.Mesh) meshes.push(o); });
    expect(meshes.length).toBeLessThan(35);
    expect(meshes.length).toBeGreaterThan(4);
    // Opaque VP8 frame width follows the three-byte frame signature.
    const file=readFileSync("public/relief/npc/"+r.id+".webp");
    expect(file.toString("ascii",12,16)).toBe("VP8 ");
    const width=file.readUInt16LE(26)&0x3fff;
    expect(width).toBe(r.id==="Veigar"?1480:1676);
    let rear=false,feet=false,transition=false;
    for(const {geometry,material} of meshes) {
      expect(material.map).toBe(sheet);
      expect(material.normalMap?.name).toMatch(/-nr$/);
      expect(geometry.attributes.position.array.every(Number.isFinite)).toBe(true);
      expect(geometry.attributes.normal.array.every(Number.isFinite)).toBe(true);
      const {uv,lining,position}=geometry.attributes;
      expect(uv.array.every((v,i)=>v>=0 && v<=(i%2?1:860/width)),material.name).toBe(true);
      expect(lining.normalized).toBe(true);
      expect(lining.count).toBe(position.count);
      for(let i=0;i<lining.count;i++) {
        const x=lining.getX(i)*width, weight=lining.getZ(i);
        if(x>860 && x<1480 && weight>.99) rear=true;
        if(x>1480 && weight>.99) feet=true;
        if(x>860 && x<1480 && weight>.05 && weight<.95) transition=true;
      }
    }
    expect(rear && transition).toBe(true);
    expect(feet).toBe(r.id!=="Veigar");
    if(r.id==="Urgot") {
      const rotor=body.getObjectByName("rotor")!, grinder=body.getObjectByName("grinder")!;
      const mask=body.getObjectByName("respirator")!;
      const pipes=meshes.find(m=>m.parent===mask.parent && m.material.name.endsWith("/chem"))!;
      const points=pipes.geometry.getAttribute("position");
      const before=points.clone(),inverse=mask.matrix.clone().invert();
      const muzzle=rotor.rotation.z,teeth=grinder.rotation.z;
      actors.update([n],p,flat,2.1,.1,n,n.angle);
      expect(rotor.rotation.z).not.toBeCloseTo(muzzle,4);
      expect(grinder.rotation.z-teeth).toBeGreaterThan(.09);
      // The inlet stays inside the mask as it nods. The sockets at the
      // hip and the return pipes behind the torso must not follow it.
      const pose=mask.matrix.clone().multiply(inverse);
      let moving=0,anchored=0,drift=0;
      const v=new THREE.Vector3(),expected=new THREE.Vector3();
      for(let i=0;i<points.count;i++) {
        expected.fromBufferAttribute(before,i);
        v.fromBufferAttribute(points,i);
        if(expected.z>0 && expected.y>1.6) {
          moving=Math.max(moving,expected.distanceTo(v));
          expected.applyMatrix4(pose);
        } else if(expected.z<0 || expected.y<1.22) anchored++;
        else continue;
        drift=Math.max(drift,v.distanceTo(expected));
      }
      expect(moving).toBeGreaterThan(.001);
      expect(anchored).toBeGreaterThan(0);
      expect(drift).toBeLessThan(1e-6);
    }
    const rig=followCamera(flat);
    const screens=[[1320,808],[390,844],[844,390]];
    if(r.id==="Urgot") screens.push([1024,768],[900,600],[720,540],[320,640]);
    for(const [w,h] of screens) {
      rig.resize(w,h);
      rig.update(p,0,false,true,n);
      actors.update([n],p,flat,1,.1,n,rig.bearing);
      expect(actors.casters).toHaveLength(0);
      body.updateWorldMatrix(true,true);
      const bounds=new THREE.Box3().setFromObject(body,true);
      expect(bounds.min.y).toBeCloseTo(n.y,1);
      expect(bounds.max.y-n.y).toBeCloseTo(n.height,0);
      expect(bounds.max.z-bounds.min.z).toBeGreaterThan(n.height*.16);
      const top=new THREE.Vector3(n.x-WORLD.w/2,bounds.max.y,n.z-WORLD.h/2).project(rig.camera);
      expect(top.y).toBeGreaterThan(.31);
      expect(top.y).toBeLessThan(1);
      const short=h<=540 && w/h>=4/3, wide=w/h>=1.5 && r.id==="Urgot";
      expect(top.x).toBeCloseTo(short ? -.47 : wide ? -.334 : 0);
      if(r.id==="Urgot" || w===390 && (r.id==="Veigar" || r.id==="Leona")) {
        const view=new THREE.Matrix4().multiplyMatrices(rig.camera.projectionMatrix,rig.camera.matrixWorldInverse);
        const point=new THREE.Vector3(), frame=new THREE.Box3();
        for(const mesh of meshes) {
          const matrix=new THREE.Matrix4().multiplyMatrices(view,mesh.matrixWorld);
          const p=mesh.geometry.attributes.position;
          for(let i=0;i<p.count;i++) {
            point.fromBufferAttribute(p,i).applyMatrix4(matrix);
            frame.expandByPoint(point);
          }
        }
        expect(frame.min.x).toBeGreaterThan(-1);
        expect(frame.max.x).toBeLessThan(1);
        if(r.id==="Urgot") {
          // Project every vertex: the gun, the outstretched knees and the
          // nearest pair of shoes all have different depths in this view.
          expect(frame.max.y).toBeLessThan(1);
          expect(frame.max.x).toBeLessThan(short ? .01 : wide ? .33 : 1);
          expect(frame.min.y).toBeGreaterThan(short || wide ? -1 : -1+460/h);
        }
      }
    }
    actors.update([],p,flat,2,.1);
    expect(actor.visible).toBe(false);
    book.dispose();
  });

  it("places nearby figures on the player's depth tile without clearing it or leaking render state",()=>{
    const body=new THREE.Scene(),npc=new THREE.Scene(),group=new THREE.Group();
    group.position.y=12;
    group.add(npc);
    const hero=travellerLighting(body,new THREE.Group(),false,[npc]);
    const pass=travellerShadow(true);
    const log:unknown[]=[];
    const renderer={autoClear:true,setRenderTarget:vi.fn(),render(scene:THREE.Scene,camera:THREE.Camera){
      log.push([scene===body,this.autoClear,scene.overrideMaterial instanceof THREE.MeshDepthMaterial]);
      camera.updateMatrixWorld();
    }};
    try {
      pass.draw(renderer as unknown as THREE.WebGLRenderer,new THREE.PerspectiveCamera(),lightPosition(false),hero,false);
      expect(log).toEqual([[true,true,true],[false,false,true]]);
      expect(npc.matrixWorld.elements[13]).toBe(12);
      expect(renderer.autoClear).toBe(true);
      expect(npc.overrideMaterial).toBeNull();
      expect(body.overrideMaterial).toBeNull();
      expect(pass.uniforms.shadowCount.value).toBe(1);
    } finally { pass.dispose(); }
  });
});
