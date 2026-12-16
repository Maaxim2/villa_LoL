import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { backdrop } from "../app/map/backdrop";
import { pageAnimationsPaused, pausePageAnimations } from "../app/pageAnimations";
import { WORLD } from "../app/map/trail";
import { createMovement } from "../app/map/explore/movement";
import { motionStep, pixelRatio, rayScale, renderBudget } from "../app/map/explore/renderBudget";
import { lightPosition } from "../app/map/explore/sky";
import { shadowSpan, snapShadow, streetShadows } from "../app/map/explore/sunlight";
import { sceneryVisibility } from "../app/map/explore/visibility";
import { doorModels, type Door } from "../app/map/explore/doorways";
import { inhabitants } from "../app/map/explore/inhabitants";
import { residents } from "../app/map/explore/residents";
import { explorationTextures } from "../app/map/explore/textures";
import { travellerLighting } from "../app/map/lanterns";
import { followCamera } from "../app/map/explore/camera";

const traveller=()=>{
  const move=createMovement(()=>({floor:0,land:0,ceiling:Infinity}));
  move.place(WORLD.w/2,WORLD.h/2-15,0,0);
  return move.pose;
};

describe("exploration rendering budget",()=>{
  it("resumes the page only after the last full-screen layer closes",()=>{
    vi.stubGlobal("document",{hidden:false});
    try {
      expect(pageAnimationsPaused()).toBe(false);
      const restoreAtlas=pausePageAnimations(), restoreTour=pausePageAnimations();
      restoreTour();
      expect(pageAnimationsPaused()).toBe(true);
      restoreAtlas();
      expect(pageAnimationsPaused()).toBe(false);
    } finally { vi.unstubAllGlobals(); }
  });

  it("requests only approaching costumes before constructing the figures",()=>{
    const book=explorationTextures(false,vi.fn()), get=vi.spyOn(book,"get");
    const actors=inhabitants(book), p=traveller();
    const local={...residents[0],x:p.x,z:p.z-185,y:p.y};
    const distant={...residents[1],x:p.x,z:p.z-560,y:p.y};
    const people=[local,distant];
    actors.prefetch(people,p);
    expect(get).not.toHaveBeenCalled();
    actors.update(people,p,()=>({floor:0,land:0,ceiling:Infinity}),0,0);
    expect(get).toHaveBeenCalledExactlyOnceWith(`npc/${local.id}`);
    expect(actors.group.children).toHaveLength(0);
    book.dispose();
  });

  it("waits for the GPU without querying unfinished shaders and prepares the reef separately",()=>{
    const world=new THREE.Scene(), coast=new THREE.Scene(), reef=new THREE.Scene();
    const camera=new THREE.PerspectiveCamera(), getUniforms=vi.fn(), compile=vi.fn();
    const gl={
      getExtension:()=>({COMPLETION_STATUS_KHR:1}),
      getProgramParameter:vi.fn().mockReturnValueOnce(false).mockReturnValue(true),
    };
    const renderer={
      getContext:()=>gl, info:{programs:[{program:{},getUniforms}]},
      getRenderTarget:()=>null,setRenderTarget:vi.fn(),render:vi.fn(),compile,
    } as unknown as THREE.WebGLRenderer;
    const cache=backdrop(renderer,false);
    try {
      const poll=cache.prepare(world,coast,camera)!;
      expect(poll()).toBe(false);
      expect(getUniforms).not.toHaveBeenCalled();
      expect(poll()).toBe(true);
      expect(getUniforms).toHaveBeenCalledOnce();
      const frame={changed:true,night:false,sun:lightPosition(false),seconds:0,poseChanged:false};
      cache.draw(world,coast,camera,frame);
      compile.mockClear();
      cache.draw(world,coast,camera,frame);
      expect(cache.prepare(world,coast,camera)).toBeUndefined();
      expect(compile).not.toHaveBeenCalled();
      cache.draw(world,reef,camera,{...frame,undersea:true});
      expect(compile).toHaveBeenCalledWith(reef,camera);
    } finally { cache.dispose(); }
  });

  it("releases decoded bitmaps, including an upload overtaken by disposal",async()=>{
    const images:{onload:()=>Promise<void>}[]=[];
    vi.stubGlobal("Image",class {
      width=1024;
      height=768;
      onload=async()=>{};
      constructor(){ images.push(this); }
    });
    vi.stubGlobal("document",{createElement:()=>({getContext:()=>({fillRect:vi.fn()})})});
    const release=vi.fn(),refresh=vi.fn();
    const decode=vi.fn(async()=>({close:release}));
    vi.stubGlobal("createImageBitmap",decode);
    try {
      const book=explorationTextures(true,refresh);
      const rock=book.get("rock");
      await images[0].onload();
      expect(rock.userData.ready).toBe(true);
      expect(rock.flipY).toBe(false);
      expect(decode).toHaveBeenCalledWith(images[0],expect.objectContaining({
        imageOrientation:"flipY",resizeWidth:512,resizeHeight:384,
      }));
      const tree=book.get("foliage");
      const loading=images[1].onload();
      book.dispose();
      await loading;
      expect(tree.userData.ready).toBeFalsy();
      expect(refresh).toHaveBeenCalledOnce();
      expect(release).toHaveBeenCalledTimes(2);
    } finally { vi.unstubAllGlobals(); }
  });

  it("ignores idle frames, pauses and a single slow upload",()=>{
    const budget=renderBudget();
    for(let i=1;i<=200;i++) budget.frame(i*40,false);
    for(let i=1;i<=250;i++) budget.frame(9000+i*16.7+(i>10?115:0)+(i>152?5000:0),true);
    expect(budget.scale).toBe(1);
  });

  it("smooths an isolated stall without losing travel time or replaying a pause",()=>{
    const step=motionStep();
    expect(step(1/60)).toBeCloseTo(1/60);
    let time=step(.13);
    expect(time).toBeCloseTo(.05);
    for(let i=0;i<30;i++) {
      const dt=step(1/60);
      expect(dt).toBeLessThanOrEqual(.02);
      time+=dt;
    }
    expect(time).toBeCloseTo(.13+.5,6);
    step(.12);
    expect(step(0)).toBe(0);
    expect(step(1/60)).toBeCloseTo(1/60,6);
    for(let i=0;i<12;i++) step(.09);
    expect(step(.09)).toBeCloseTo(.09,6);
  });

  it("reacts to repeated missed refreshes as well as very slow hardware",()=>{
    for(const frameTime of [0,180]) {
      const budget=renderBudget();
      let t=1;
      for(let i=1;i<=55;i++) budget.frame(t+=frameTime || (i%5===0?2:1)*1000/60,true);
      expect(budget.scale).toBeLessThan(1);
    }
  });

  it("backs off on sustained slow motion, and recovers only with prolonged headroom",()=>{
    const budget=renderBudget();
    let t=1;
    const run=(n:number,ms:number)=>{
      let changes=0;
      for(let i=0;i<n;i++) if(budget.frame(t+=ms,true)) changes++;
      return changes;
    };
    expect(run(20,32)).toBe(0);
    expect(run(12,32)).toBe(1);
    const lower=budget.scale;
    expect(lower).toBeLessThan(1);
    expect(run(220,16.7)).toBe(0);
    expect(run(450,10)).toBe(0);
    expect(run(370,10)).toBe(1);
    expect(budget.scale).toBe(1);
    run(300,40);
    expect(budget.scale).toBeGreaterThan(.6);
    expect(run(250,40)).toBe(0);
  });

  it("can recover on a display capped at 60 Hz",()=>{
    const budget=renderBudget();
    for(let i=1;i<=30;i++) budget.frame(33*i,true);
    expect(budget.scale).toBeLessThan(1);
    for(let i=0;i<1300;i++) budget.frame(1000+i*1000/60,true);
    expect(budget.scale).toBe(1);
  });

  it("recovers across short walks but never counts the idle time in between",()=>{
    const budget=renderBudget();
    let t=1;
    for(let i=0;i<30;i++) budget.frame(t+=33,true);
    const low=budget.scale;
    expect(low).toBeLessThan(1);
    for(let walk=0;walk<10;walk++) {
      for(let i=0;i<260;i++) budget.frame(t+=35,false);
      if(walk<8) expect(budget.scale).toBe(low);
      for(let i=0;i<80;i++) budget.frame(t+=10,true);
    }
    expect(budget.scale).toBe(1);
  });

  it("stops redrawing the entire background after landing",()=>{
    const camera=followCamera(()=>({floor:0,land:0,ceiling:Infinity})), p=traveller();
    p.flying=true;
    for(let i=0;i<60;i++) camera.update(p,1/60,false,i===0);
    p.flying=false;
    for(let i=0;i<180;i++) camera.update(p,1/60,false,false);
    expect(camera.update(p,1/60,false,false)).toBe(false);
  });

  it("bounds the size of the ray pass without upscaling small viewports",()=>{
    for(const [w,h,dpr] of [[3840,2160,1.75],[1920,1080,1],[390,844,1.75],[640,360,.8]]) {
      const high=pixelRatio(w,h,dpr,1),low=pixelRatio(w,h,dpr,.62);
      expect(low).toBeLessThanOrEqual(high);
      expect(high).toBeLessThanOrEqual(dpr);
      expect(w*h*high**2).toBeLessThanOrEqual(3000001);
      expect(w*h*rayScale(w,h,false)**2).toBeLessThanOrEqual(320001);
      expect(w*h*rayScale(w,h,true)**2).toBeLessThanOrEqual(110001);
    }
    expect(pixelRatio(640,360,.8,.62)).toBe(.8);
  });
});

describe("street shadows",()=>{
  it("fades both sides of a lantern handoff without dimming the nearest lamp",()=>{
    const body=new THREE.Scene(), group=new THREE.Group(), lights=travellerLighting(body,group,false);
    const lamps=[0,-10,10].map(x=>({position:new THREE.Vector3(x,4,0),color:new THREE.Color(),distance:0}));
    for(const x of [-1,0,1]) {
      body.position.x=x;
      lights.update(lamps,1);
      expect(lights.weight(0,2)).toBe(1);
      const w=lights.weight(1,2);
      if(x===0) expect(w).toBe(0);
      else {
        expect(w).toBeGreaterThan(0);
        expect(w).toBeLessThan(1);
        expect(lights.lamps[1].position.x).toBe(10*x);
      }
    }
  });

  it("keeps projected world points on the same texel grid on day and night walks",()=>{
    for(const small of [true,false]) for(const night of [true,false]) {
      const span=shadowSpan(small),size=small?1024:2048;
      const light=lightPosition(night);
      const camera=new THREE.OrthographicCamera(-span,span,span,-span,915,1780);
      const sample=(focus:THREE.Vector3)=>{
        const target=new THREE.Vector3();
        snapShadow(target,focus,light,2*span/size);
        expect(target.distanceTo(focus)).toBeLessThan(2*span/size);
        camera.position.copy(target).add(light);
        camera.lookAt(target);
        camera.updateMatrixWorld();
        return new THREE.Vector3(-489,12,324).project(camera).multiplyScalar(size/2);
      };
      const a=sample(new THREE.Vector3(-494,12,350));
      const b=sample(new THREE.Vector3(-483,18,314));
      for(const delta of [a.x-b.x,a.y-b.y]) expect(delta).toBeCloseTo(Math.round(delta),8);
    }
  });

  it("anchors the fade to the player during camera orbits and disables it in rooms",()=>{
    const camera=new THREE.PerspectiveCamera(), p=traveller();
    const shadows=streetShadows(false), material=new THREE.MeshStandardMaterial();
    shadows.apply(material);
    const shader={uniforms:{},fragmentShader:"#include <lights_fragment_begin>"} as THREE.WebGLProgramParametersWithUniforms;
    material.onBeforeCompile(shader,{} as THREE.WebGLRenderer);
    const eye=shader.uniforms.streetFocus.value as THREE.Vector4;
    for(const yaw of [0,1.2,3.8]) {
      camera.position.set(25*Math.sin(yaw),10,25*Math.cos(yaw));
      camera.lookAt(0,0,-15);
      camera.updateMatrixWorld();
      shadows.update(p,camera);
      const world=eye.clone().setW(1).applyMatrix4(camera.matrixWorld);
      expect(world.x).toBeCloseTo(0);
      expect(world.z).toBeCloseTo(-15);
      expect(1/Math.sqrt(eye.w)).toBeLessThan(shadowSpan(false)*.77);
    }
    expect(shader.fragmentShader).toContain("directionalLightShadow.shadowIntensity * coverage");
    p.indoors=true;
    shadows.update(p,camera);
    expect(eye.w).toBe(0);
    material.dispose();
  });
});

describe("visible instances",()=>{
  it("keeps the original tree silhouette when the camera needs a clear line of sight",()=>{
    const scene=new THREE.Scene(), camera=new THREE.PerspectiveCamera(60,1,.1,2450);
    const trunk=new THREE.InstancedMesh(new THREE.CylinderGeometry(),new THREE.MeshStandardMaterial(),1);
    trunk.name=trunk.userData.scenery="trunk";
    trunk.userData.roots=[new THREE.Vector4(0,0,-8,14)];
    trunk.castShadow=true;
    trunk.setColorAt(0,new THREE.Color());
    trunk.setMatrixAt(0,new THREE.Matrix4().makeScale(1,12,1).setPosition(0,6,-8));
    const original=trunk.instanceMatrix.array.slice();
    scene.add(trunk);
    const visibility=sceneryVisibility(scene,false), p=traveller();
    visibility.update(camera,p,true);
    const caster=scene.children.find(o=>o.castShadow) as THREE.InstancedMesh;
    expect(trunk.count).toBe(0);
    expect(caster.count).toBe(1);
    expect(caster.instanceMatrix.array).toEqual(original);
    caster.onBeforeRender({} as THREE.WebGLRenderer,scene,camera,caster.geometry,trunk.material,new THREE.Group());
    expect(caster.count).toBe(0);
    visibility.update(camera,p);
    expect(caster.visible).toBe(false);
    visibility.update(camera,p,true);
    expect(caster.count).toBe(1);
    visibility.restore();
    expect(scene.children).toEqual([trunk]);
    expect(trunk.castShadow).toBe(true);
    expect(trunk.count).toBe(1);
    visibility.dispose();
  });

  it("culls portal panels and their glow together, leaving all addresses intact",()=>{
    const doors=[-40,40,-900].map(z=>({
      x:WORLD.w/2,z:z+WORLD.h/2,y:0,principal:false,angle:0,
      approach:{x:0,y:0,z:0},title:"House",region:"bilgewater",
    } satisfies Door));
    const group=doorModels(doors), visibility=sceneryVisibility(group,false,480);
    const camera=new THREE.PerspectiveCamera(60,1,.1,2450), p=traveller();
    const meshes=group.children as THREE.InstancedMesh[];
    visibility.update(camera,p);
    for(const mesh of meshes) {
      expect(mesh.count).toBe(1);
      expect(mesh.instanceMatrix.array[14]).toBe(-40);
      expect(mesh.instanceMatrix.updateRanges).toEqual([{start:0,count:16}]);
    }
    camera.rotation.y=Math.PI;
    camera.updateMatrixWorld();
    visibility.update(camera,p);
    for(const mesh of meshes) expect(mesh.instanceMatrix.array[14]).toBe(40);
    visibility.restore();
    for(const mesh of meshes) expect(mesh.count).toBe(doors.length);
    visibility.dispose();
  });

  it("keeps a nearby off-camera caster and reuses uploads until the visible set changes",()=>{
    const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(60,1,.1,2450);
    const mesh=new THREE.InstancedMesh(new THREE.CylinderGeometry(),new THREE.MeshStandardMaterial(),4);
    mesh.castShadow=true;
    mesh.userData.scenery="trunk";
    const p=traveller();
    [-12,26,-425,500].forEach((z,i)=>{
      mesh.setMatrixAt(i,new THREE.Matrix4().makeTranslation(0,0,z));
      mesh.setColorAt(i,new THREE.Color(i*.1,.6,.4));
    });
    const all=mesh.instanceMatrix.array.slice();
    scene.add(mesh);
    const visibility=sceneryVisibility(scene,false);
    mesh.material=new THREE.MeshStandardMaterial();
    visibility.update(camera,p,true);
    const far=scene.children[1] as THREE.InstancedMesh;
    expect(mesh.count).toBe(2);
    expect(far.count).toBe(1);
    expect(far.instanceMatrix.array[14]).toBe(-425);
    expect(far.instanceColor!.getX(0)).toBeCloseTo(.2);
    const version=mesh.instanceMatrix.version,tint=mesh.instanceColor!.version;
    camera.position.x=1;
    camera.updateMatrixWorld();
    visibility.update(camera,p,true);
    expect(mesh.instanceMatrix.version).toBe(version);
    expect(mesh.instanceColor!.version).toBe(tint);
    visibility.update(camera,p);
    expect(mesh.count).toBe(1);
    visibility.restore();
    expect(scene.children).toEqual([mesh]);
    expect(mesh.instanceMatrix.array).toEqual(all);
    visibility.update(camera,p,true);
    expect(mesh.count).toBe(2);
    expect(far.count).toBe(1);
    visibility.dispose();
    expect(scene.children).toEqual([mesh]);
  });
});
