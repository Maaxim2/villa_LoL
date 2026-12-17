import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { atlasBatches, atlasGroves } from "../app/map/atlasBatches";
import { CELL, GRID, SPAN } from "../app/map/terrain";
import { WORLD } from "../app/map/trail";
import { companions, type PartyMember } from "../app/map/explore/companions";
import { terrainOcclusion } from "../app/map/explore/occlusion";
import { idleMantle, mantle } from "../app/map/explore/mantle";
import { dyes } from "../app/map/explore/tailoring";
import { explorationTextures } from "../app/map/explore/textures";
import { traveller, travellerModels } from "../app/map/explore/traveller";
import { createMovement } from "../app/map/explore/movement";

describe("map rendering",()=>{
  it("submits only in-frame groves at high zoom and restores every tint for shadow capture",()=>{
    const world=new THREE.Scene();
    const trees=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial(),3);
    trees.userData.scenery="trunk";
    for(let i=0;i<3;i++) {
      trees.setMatrixAt(i,new THREE.Matrix4().makeTranslation((i-1)*300,0,-12));
      trees.setColorAt(i,new THREE.Color().setRGB(i===0?1:0,i===1?1:0,i===2?1:0));
    }
    world.add(trees);
    const matrices=trees.instanceMatrix.array.slice(), colors=trees.instanceColor!.array.slice();
    const cull=atlasGroves(world), camera=new THREE.OrthographicCamera(-50,50,50,-50,.1,90);
    function look(x:number) {
      camera.position.x=x;
      camera.updateMatrixWorld();
      cull(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    }
    look(0);
    expect(trees.count).toBe(1);
    expect(Array.from(trees.instanceColor!.array.slice(0,3))).toEqual([0,1,0]);
    const version=trees.instanceMatrix.version;
    look(2);
    expect(trees.instanceMatrix.version).toBe(version);
    look(300);
    expect(Array.from(trees.instanceColor!.array.slice(0,3))).toEqual([0,0,1]);
    look(120);
    expect(trees.count).toBe(0);
    cull();
    expect(trees.count).toBe(3);
    expect(trees.instanceMatrix.array).toEqual(matrices);
    expect(trees.instanceColor!.array).toEqual(colors);
  });

  it("batches districts in world space and restores the original meshes for the walk",()=>{
    const scene=new THREE.Scene(), paint=new THREE.MeshStandardMaterial();
    const tile=new THREE.BoxGeometry();
    tile.setAttribute("courses",new THREE.Float32BufferAttribute(new Float32Array(tile.attributes.position.count*4),4));
    const towers=[-1,1].map(side=>{
      const district=new THREE.Group();
      district.rotation.y=side*.3;
      district.position.set(45*side,7,17);
      district.scale.setScalar(1.1);
      const tower=new THREE.InstancedMesh(tile,paint,1);
      tower.name="wall";
      tower.userData.finish="gold";
      tower.setMatrixAt(0,new THREE.Matrix4().makeScale(5,12,8).setPosition(5,6,9));
      tower.castShadow=true;
      district.add(tower,new THREE.Mesh(new THREE.SphereGeometry(3),paint));
      scene.add(district);
      return tower;
    });
    const batches=atlasBatches(scene);
    const disposed=vi.spyOn(tile,"dispose");
    const visible=()=>{
      const out:THREE.Mesh[]=[];
      scene.traverseVisible(o=>{if(o instanceof THREE.Mesh) out.push(o);});
      return out;
    };
    for(let i=0;i<2;i++) {
      batches.show(true);
      expect(visible()).toHaveLength(2);
      const joined=visible().find(m=>m instanceof THREE.InstancedMesh)!;
      expect(joined.count).toBe(2);
      expect(joined.castShadow).toBe(true);
      towers.forEach((source,j)=>{
        const actual=new THREE.Matrix4(), local=new THREE.Matrix4();
        joined.getMatrixAt(j,actual);
        source.getMatrixAt(0,local);
        const expected=local.premultiply(source.matrixWorld);
        expect(actual.elements).toEqual(expected.elements.map(Math.fround));
      });
      batches.show(false);
      expect(visible()).toHaveLength(4);
      expect(towers.every(o=>o.visible)).toBe(true);
    }
    batches.show(true);
    batches.dispose();
    expect(visible()).toHaveLength(4);
    expect(disposed).not.toHaveBeenCalled();
  });

  it("only hides a fully screened building and keeps the sun's view intact",()=>{
    const terrain={height:new Float32Array(GRID.w*GRID.h),zone:new Uint8Array(GRID.w*GRID.h)};
    const scene=new THREE.Scene(), tower=new THREE.Mesh(new THREE.BoxGeometry(8,12,8));
    tower.position.set(0,10,-256);
    tower.castShadow=true;
    scene.add(tower);
    const camera=new THREE.PerspectiveCamera(60,1,.32,2450);
    camera.position.y=10;
    camera.updateMatrixWorld();
    const visibility=terrainOcclusion(terrain,scene);
    const view=()=>{
      visibility.update(camera,false);
      return tower.visible;
    };
    expect(view()).toBe(true);
    const ridge=(SPAN.h/2-64)/CELL*GRID.w + SPAN.w/2/CELL;
    for(let j=-2;j<=2;j++) for(let i=-5;i<=5;i++) terrain.height[ridge+i+j*GRID.w]=35;
    expect(view()).toBe(false);
    visibility.update(camera,true);
    expect(tower.visible).toBe(true);
    terrain.height[ridge]=0;
    expect(view()).toBe(true);
    terrain.height[ridge]=35;
    camera.position.y=85;
    camera.lookAt(tower.position);
    camera.updateMatrixWorld();
    expect(view()).toBe(true);
    camera.lookAt(0,85,200);
    camera.updateMatrixWorld();
    expect(view()).toBe(false);
    visibility.restore();
    expect(tower.visible).toBe(true);
  });

  it("keeps all cloak folds and area-weighted normals in the light and colour passes",()=>{
    const textures=explorationTextures(false,()=>{});
    const group=new THREE.Group();
    textures.get("mantle").userData.ready=true;
    const cloth=mantle(group,textures,dyes());
    const mesh=group.children[0] as THREE.Mesh;
    for(const [t,pace,flight,turn,swim] of [[0,0,0,0,0],[.73,1,.9,.13,0],[10,.6,0,-.8,1]]) {
      cloth.flutter(t,pace,flight,turn,swim);
      const g=mesh.geometry, reference=g.clone();
      expect(g.attributes.position.count).toBe(37*25);
      reference.computeVertexNormals();
      expect(g.attributes.normal.array).toEqual(reference.attributes.normal.array);
      reference.dispose();
    }
    cloth.dispose();
    textures.dispose();
  });

  it("updates idle capes once per frame without sharing dye or overwriting another player's folds",()=>{
    const textures=explorationTextures(false,()=>{});
    textures.get("mantle").userData.ready=true;
    const idle=idleMantle(), group=new THREE.Group();
    const a=mantle(group,textures,dyes(),idle), b=mantle(group,textures,dyes(),idle);
    const [first,second]=group.children as THREE.Mesh[];
    const dispose=vi.spyOn(idle.geometry,"dispose");
    const position=idle.geometry.attributes.position as THREE.BufferAttribute;
    a.flutter(1,0,0,0,0);
    const version=position.version;
    b.flutter(1,0,0,0,0);
    expect(position.version).toBe(version);
    expect(first.geometry).toBe(second.geometry);
    expect(first.material).not.toBe(second.material);
    a.flutter(2,1,0,.2,0);
    expect(first.geometry).not.toBe(second.geometry);
    const running=first.geometry.attributes.position.array.slice();
    b.flutter(2,0,0,0,0);
    expect(position.version).toBe(version+1);
    expect(first.geometry.attributes.position.array).toEqual(running);
    a.dispose();
    b.dispose();
    expect(dispose).not.toHaveBeenCalled();
    idle.geometry.dispose();
    textures.dispose();
  });

  it("spreads a group arrival across frames and resumes hidden walkers at their current pose",()=>{
    const textures=explorationTextures(false,()=>{});
    textures.get("mantle").userData.ready=true;
    const models=travellerModels(textures);
    const surface=vi.fn(()=>({land:3,floor:3,ceiling:Infinity}));
    const crew=companions(surface,textures,models,()=>{});
    const movement=createMovement(surface);
    movement.place(WORLD.w/2,WORLD.h/2,0,0);
    const p=movement.pose;
    const camera=new THREE.PerspectiveCamera(60,1,.32,250);
    camera.position.set(0,7,30);
    const guests:PartyMember[]=["a","b","c"].map(puuid=>({
      puuid,profile:{puuid,name:puuid},
      pose:{x:p.x,y:p.y,z:p.z,region:"ionia",space:"land",facing:0,stance:"ground"},
    }));
    const tick=()=>{
      camera.updateMatrixWorld();
      return crew.update(p,"land",camera,.02,1,true,false);
    };
    const actor=(id:string)=>crew.layer.getObjectByName("companion-"+id)!;
    try {
      crew.sync(guests,"");
      for(let i=1;i<=guests.length;i++) {
        expect(tick()).toBe(true);
        expect(guests.filter(g=>actor(g.puuid))).toHaveLength(i);
      }
      const positions=guests.map(g=>actor(g.puuid).children[0].position);
      for(const [i,point] of positions.entries()) {
        expect(point.distanceTo(new THREE.Vector3(0,3,0))).toBeGreaterThanOrEqual(3.6);
        for(const other of positions.slice(0,i)) expect(point.distanceTo(other)).toBeGreaterThanOrEqual(3.6);
      }
      const a=actor("a");
      const wings:THREE.Mesh[]=[];
      a.traverse(o=>{ if(o instanceof THREE.Mesh && o.geometry===models.wing.geometry) wings.push(o); });
      crew.sync([{...guests[0],pose:{...guests[0].pose,stance:"flight"}}],"");
      tick();
      expect(wings.filter(o=>o.visible)).toHaveLength(2);
      camera.rotation.y=Math.PI;
      crew.sync([{...guests[0],pose:{...guests[0].pose,z:p.z-20}}],"");
      surface.mockClear();
      for(let i=0;i<20;i++) tick();
      expect(a.visible).toBe(false);
      expect(surface).not.toHaveBeenCalled();
      camera.rotation.y=0;
      tick();
      expect(a.visible).toBe(true);
      expect(a.children[0].position.z).toBeCloseTo(-20);
      expect(wings.some(o=>o.visible)).toBe(false);
    } finally {
      crew.dispose();
      models.dispose();
      textures.dispose();
    }
  });

  it("shares the suit across the party while animating and disposing each skeleton separately",()=>{
    const textures=explorationTextures(false,()=>{});
    textures.get("mantle").userData.ready=true;
    const models=travellerModels(textures);
    const surface=()=>({land:0,floor:0,ceiling:Infinity});
    const make=()=>traveller(surface,textures,models,()=>{});
    const a=make(), b=make(), camera=new THREE.PerspectiveCamera();
    const pose=createMovement(surface).pose;
    a.animate(pose,.016,.3,camera,true,"cheer");
    b.animate(pose,.016,.3,camera,true);
    a.group.updateMatrixWorld();
    b.group.updateMatrixWorld();
    const skin=(rig:typeof a)=>rig.body.children.find(o=>o instanceof THREE.SkinnedMesh)!;
    expect(skin(a).geometry).toBe(skin(b).geometry);
    expect(skin(a).geometry.index!.count).toBeGreaterThan(skin(a).geometry.attributes.position.count);
    expect(skin(a).skeleton.bones[1].matrixWorld.equals(skin(b).skeleton.bones[1].matrixWorld)).toBe(false);
    const disposed=vi.spyOn(models.suit,"dispose");
    a.dispose();
    b.dispose();
    expect(disposed).not.toHaveBeenCalled();
    models.dispose();
    expect(disposed).toHaveBeenCalledTimes(1);
    textures.dispose();
  });
});
