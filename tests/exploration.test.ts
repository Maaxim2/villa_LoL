import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { buildIslands, toScene } from "../app/map/render";
import { lanternsIn, lampBudget, travellerLighting } from "../app/map/lanterns";
import { travellerShadow } from "../app/map/travellerShadow";
import { lightPosition } from "../app/map/explore/sky";
import { addLandmarks } from "../app/map/landmarks";
import { bridges, buildTerrain, CELL, GRID, PAD } from "../app/map/terrain";
import { lands, summit, WORLD } from "../app/map/trail";
import { roads } from "../app/map/districts";
import { capitals } from "../lib/geography";
import { doorSpace } from "../app/map/explore/companions";
import { approachCape, capes } from "../app/map/capes";
import { chartPosition } from "../app/map/explore/chart";
import { immersionAt } from "../app/map/swell";
import { buildSurfaces, skyline, terrainHeight } from "../app/map/explore/surfaces";
import { airship, patrol } from "../app/map/explore/airship";
import { createMovement, HEIGHT, limits, type Movement } from "../app/map/explore/movement";
import { followCamera } from "../app/map/explore/camera";
import { sceneryVisibility } from "../app/map/explore/visibility";
import { doorModels, findDoors, nearestDoor } from "../app/map/explore/doorways";
import { interior } from "../app/map/explore/rooms";
import { reef, seabed } from "../app/map/explore/seabed";
import { createExploration } from "../app/map/explore/experience";
import { clearWater } from "../app/map/explore/sailing";
import { lift, liftStation } from "../app/map/explore/lift";
import { locateResidents, nearby, occupied, residentPin, residents } from "../app/map/explore/residents";
import { treasureSolids } from "../app/map/explore/treasureModels";
import { undercity } from "../app/map/explore/zaun";
import { TREASURE_IDS, inReach, type TreasureId } from "../lib/treasures";
import { parseVisit, separation, type Gesture } from "../lib/voyage";

// Keep the real meshes, buildings and bridges. Only the painted textures
// require a browser.
vi.mock("../app/map/materials", () => ({ mat: () => new THREE.MeshStandardMaterial() }));
vi.mock("../app/map/explore/mantle", async original => ({
  ...await original<typeof import("../app/map/explore/mantle")>(),
  mantle: () => ({ flutter: vi.fn(), dispose: vi.fn() }),
}));

const terrain = buildTerrain();
const scene = new THREE.Scene();
const bridgeLights=buildIslands(scene, terrain, new THREE.Texture());
const {galleon} = addLandmarks(scene, (o, x, y, angle = 0) => {
  o.position.copy(toScene(terrain, x, y));
  o.rotation.y = angle;
  scene.add(o);
  return o;
}, terrain);
scene.remove(galleon);
galleon.updateMatrixWorld(true);
const surface = buildSurfaces(terrain, scene, galleon);
const flat = () => ({ floor: 12, land: 12, ceiling: Infinity });
function advance(m: Movement, seconds: number, fps = 60) {
  for (let i = 0; i < seconds*fps; i++) m.advance(1/fps);
}

describe("third-person exploration", () => {
  it("uses the same two triangles as the rendered ground and clips at sea level", () => {
    const height = new Float32Array(GRID.w*GRID.h);
    height[0] = 4;
    height[1] = 8;
    height[GRID.w] = 12;
    height[GRID.w+1] = 28;
    const at = (u:number,v:number) => terrainHeight({...terrain,height},u*CELL-PAD,v*CELL-PAD);
    expect(at(.25,.25)).toBeCloseTo(7);
    expect(at(.5,.5)).toBeCloseTo(10);
    expect(at(.75,.75)).toBeCloseTo(19);
    height[0] = -12;
    expect(at(.125,.125)).toBe(0);
  });

  it.each(lands)("arrives in $id with an open view and room to walk", ({ id }) => {
    const m = createMovement(surface), p = m.pose;
    m.summon(id);
    const { x, z, y } = p;
    const rig = followCamera(surface);
    rig.resize(1280, 720);
    rig.update(p, 0, false, true);
    const feet = new THREE.Vector3(x-WORLD.w/2, y, z-WORLD.h/2);
    expect(y).toBeGreaterThan(1);
    expect(rig.camera.position.distanceTo(feet)).toBeGreaterThan(18);
    expect(Math.abs(feet.project(rig.camera).y)).toBeLessThan(.95);
    m.input.forward = 1;
    advance(m, 1);
    expect(Math.hypot(p.x-x, p.z-z)).toBeGreaterThan(10);
    expect(p.y).toBeGreaterThanOrEqual(terrainHeight(terrain, p.x, p.z));
  });

  it("maps the complete sailing area and shares the relief across visible tiles",()=>{
    expect(chartPosition(limits.west,limits.north)).toEqual({x:0,z:0});
    expect(chartPosition(limits.east,limits.south)).toEqual({x:1,z:1});
    expect(chartPosition(WORLD.w/2,WORLD.h/2)).toEqual({x:.5,z:.5});
    const tiles=scene.children.filter((m):m is THREE.Mesh=>m instanceof THREE.Mesh && m.userData.terrain);
    expect(tiles.length).toBeGreaterThan(1);
    const {attributes,index}=tiles[0].geometry;
    let offset=0;
    for(const {geometry:g} of tiles) {
      expect(g.index).toBe(index);
      expect(g.attributes.normal).toBe(attributes.normal);
      expect(g.drawRange.start).toBe(offset);
      offset+=g.drawRange.count;
      const sample=new THREE.Vector3();
      for(let j=g.drawRange.start;j<offset;j+=137) {
        sample.fromBufferAttribute(attributes.position,index!.getX(j));
        if(!g.boundingBox!.containsPoint(sample)) throw Error("incomplete tile bounds");
      }
    }
    expect(offset).toBe(index!.count);
    expect(attributes.position.count).toBeLessThan(terrain.height.length*.6);
  });

  it.each(capes)("connects the capital of $region to the walking approach at $name",site=>{
    const city=lands.find(l=>l.id===site.region)!;
    const {x,z}=approachCape(site);
    const cell=(x:number,z:number)=>Math.round((z+PAD)/CELL)*GRID.w+Math.round((x+PAD)/CELL);
    // Measure the connected island, so distant decorative islets alone
    // cannot satisfy the land-area check.
    const reached=new Set([cell(city.x,city.y)]);
    for(const i of reached) for(const offset of [-1,1,-GRID.w,GRID.w]) {
      if(terrain.height[i+offset]>0) reached.add(i+offset);
    }
    expect(reached.size*CELL**2).toBeGreaterThan(350000);
    expect(reached.has(cell(x,z))).toBe(true);
    expect(lands[terrain.zone[cell(x,z)]]).toBe(city);
    const m=createMovement(surface);
    m.summon(site.id);
    expect(m.pose).toMatchObject({x,z,grounded:true,water:false});
    const rig=followCamera(surface);
    rig.resize(1280,720);
    rig.update(m.pose,0,false,true);
    const feet=new THREE.Vector3(x-WORLD.w/2,m.pose.y,z-WORLD.h/2);
    expect(rig.camera.position.distanceTo(feet)).toBeGreaterThan(18);
    m.input.forward=1;
    advance(m,2);
    expect(Math.hypot(m.pose.x-site.x,m.pose.z-site.z)).toBeLessThan(30);
    expect(m.pose.grounded).toBe(true);
  });

  it("supports the harbour stairs, piers, bridge decks and open arches", () => {
    const m = createMovement(surface);
    m.summon("bilgewater");
    expect(m.pose.y).toBeCloseTo(8.3, 1);
    m.input.forward = 1;
    advance(m, 4);
    expect(m.pose.y).toBeGreaterThan(26);
    advance(m, 1.3);
    m.input.forward = -1;
    advance(m, 5);
    expect(m.pose.z).toBeGreaterThan(capitals.bilgewater.z+106);
    expect(m.pose.y).toBeCloseTo(8.3,1);
    expect(m.pose.grounded).toBe(true);
    const x = 363 + 225*.5, z = 692 - 88*.5;
    const above = surface(x, z, Infinity);
    const below = surface(x, z, HEIGHT + 3);
    expect(above.floor).toBeGreaterThan(40);
    expect(below.floor).toBe(0);
    expect(below.ceiling).toBeGreaterThan(HEIGHT + 3);
    expect(below.ceiling).toBeLessThan(above.floor);
  });

  it.each(Object.values(bridges))("walks onto and across the bridge at x=%s from either bank", (ax,az,bx,bz) => {
    const length=Math.hypot(bx-ax,bz-az);
    for (const sign of [1,-1]) {
      const m=createMovement(surface), p=m.pose;
      const dx=sign*(bx-ax)/length, dz=sign*(bz-az)/length;
      const x=(sign===1 ? ax : bx)-dx*24, z=(sign===1 ? az : bz)-dz*24;
      m.place(x,z,Math.atan2(dx,-dz),0);
      m.input.forward=1;
      advance(m,(length+48)/18);
      expect((p.x-x)*dx+(p.z-z)*dz).toBeGreaterThan(length+42);
      expect(p.grounded).toBe(true);
    }
  });

  it("reaches the raised aqueduct and can return down its stairs", () => {
    const m = createMovement(surface);
    m.summon("piltover");
    const start = m.pose.x;
    m.input.forward = 1;
    advance(m, 8);
    expect(m.pose.x).toBeGreaterThan(lift.x);
    expect(m.pose.y).toBeCloseTo(65.6,1);
    m.input.forward = -1;
    advance(m, 8.15);
    expect(m.pose.x).toBeCloseTo(start, -1);
    expect(m.pose.grounded).toBe(true);
  });

  it("can glide under a viaduct and ascend only as far as the arch", () => {
    const m = createMovement(surface), p = m.pose;
    m.summon("bilgewater");
    const [ax,az,bx,bz] = bridges.demacia;
    const x=(ax+bx)/2, z=(az+bz)/2;
    Object.assign(p,{x,z,y:2.7,bodyY:2.7});
    advance(m,.1);
    expect(p.flying).toBe(true);
    m.input.held = true;
    advance(m,2);
    const below = surface(x,z,HEIGHT+3,1.15);
    expect(p.y+HEIGHT).toBeCloseTo(below.ceiling);
    m.input.held = false;
    m.input.descend = true;
    advance(m,1.5);
    expect(p.y).toBeCloseTo(2.7);
    m.input.forward = 1;
    advance(m,.7);
    expect(p.z).toBeLessThan(z-23);
  });

  it("lands on the actual deck and follows the ship as it rises", () => {
    const m = createMovement(surface), p = m.pose;
    m.summon("bilgewater");
    const shipY = galleon.position.y;
    try {
      galleon.position.y = .3;
      galleon.updateMatrixWorld(true);
      Object.assign(p,{x:galleon.position.x+WORLD.w/2,z:galleon.position.z+WORLD.h/2,
        y:36,bodyY:36,grounded:false,flying:true});
      advance(m,2);
      expect(p.grounded).toBe(true);
      expect(p.y).toBeCloseTo(.3+5.1*galleon.scale.y,1);
      galleon.position.y += .8;
      galleon.updateMatrixWorld(true);
      advance(m,.15);
      expect(p.y).toBeCloseTo(1.1+5.1*galleon.scale.y,1);
    } finally {
      galleon.position.y = shipY;
      galleon.updateMatrixWorld(true);
    }
  });

  it("keeps diagonal and straight motion at the same speed, relative to the camera", () => {
    function walk(right: number, fps: number) {
      const m = createMovement(flat);
      m.summon("bilgewater");
      const {x, z} = m.pose;
      m.look(Math.PI/2, 0);
      m.input.forward = 1;
      m.input.right = right;
      advance(m, 2, fps);
      return new THREE.Vector2(m.pose.x-x, m.pose.z-z);
    }
    const straight = walk(0, 30);
    expect(straight.x).toBeGreaterThan(32);
    expect(straight.y).toBeCloseTo(0);
    expect(walk(1, 120).length()).toBeCloseTo(straight.length(), 2);
  });

  it("jumps, lands and can fly past the highest peak without leaving the map", () => {
    const m = createMovement(surface);
    m.summon("bilgewater");
    const start = m.pose.y;
    m.input.jump = true;
    advance(m, .4);
    expect(m.pose.y).toBeGreaterThan(start + 5);
    advance(m, 1);
    expect(m.pose.grounded).toBe(true);
    expect(m.pose.y).toBeCloseTo(start);
    m.input.held = m.input.jump = true;
    advance(m, 8);
    expect(m.pose.y).toBeGreaterThan(surface(summit.x,summit.z,Infinity).floor);
    m.input.forward = 1;
    m.input.sprint = true;
    advance(m, (m.pose.z-limits.north)/94+1);
    expect(m.pose.z).toBe(limits.north);
    m.input.forward = 0;
    m.input.right = 1;
    advance(m, (limits.east-m.pose.x)/94+1);
    expect(m.pose.x).toBe(limits.east);
    m.stop();
    advance(m, 16);
    expect(m.pose.water).toBe(true);
    expect(m.pose.flying).toBe(true);
    expect(m.pose.y).toBeGreaterThan(0);
  });

  it("includes the entire terrain, even the north face beyond the illustration", () => {
    const allInside = terrain.height.every((h,i) => {
      const x = (i%GRID.w)*CELL-PAD, z = Math.floor(i/GRID.w)*CELL-PAD;
      return h<=0 || x>=limits.west && x<=limits.east && z>=limits.north && z<=limits.south;
    });
    expect(allInside).toBe(true);
    const m = createMovement(surface);
    m.summon("targon");
    m.input.held = true;
    advance(m,7);
    m.input.sprint = true;
    m.input.forward = 1;
    const dx=summit.x-m.pose.x, dz=summit.z-m.pose.z;
    m.pose.yaw=Math.atan2(dx,-dz);
    advance(m,Math.hypot(dx,dz)/94);
    m.stop();
    advance(m,10);
    expect(Math.hypot(m.pose.x-summit.x,m.pose.z-summit.z)).toBeLessThan(30);
    expect(m.pose.grounded).toBe(true);
    expect(m.pose.y).toBeGreaterThan(10);
  });

  it("slides along a façade and keeps the camera in front of it", () => {
    const wall = (_x:number,z:number) => ({floor:z>=871 ? 64 : 12, land:12, ceiling:Infinity});
    const m = createMovement(wall);
    m.place(274,862,0,-.045);
    m.input.forward = -1;
    m.input.right = 1;
    advance(m,1.4);
    expect(m.pose.z).toBeLessThan(871);
    expect(m.pose.x).toBeGreaterThan(287);
    const rig = followCamera(wall);
    rig.resize(390,844);
    rig.update(m.pose,1/60,false,true);
    expect(rig.camera.position.z + WORLD.h/2).toBeLessThan(871);
    m.input.forward = 1;
    m.input.right = 0;
    for(let i=0;i<180;i++) {
      m.advance(1/60);
      rig.update(m.pose,1/60,false,false);
    }
    expect(rig.camera.position.z + WORLD.h/2 - m.pose.z).toBeGreaterThan(24);
  });

  it("keeps the camera below a low roof and refuses a step with insufficient headroom", () => {
    const roof = 20.45;
    const passage = (_x:number,z:number,head:number) => {
      const land = z<856 ? 13 : 12;
      return head>roof ? {floor:45,land,ceiling:Infinity} : {floor:land,land,ceiling:roof};
    };
    const m = createMovement(passage);
    m.place(274,862,0,-.045);
    Object.assign(m.pose,{floor:12,y:12,bodyY:12}); // start inside the gallery
    m.look(0,1.1);
    const rig = followCamera(passage);
    rig.resize(1280,720);
    m.input.forward = 1;
    for (let i=0;i<60;i++) {
      m.advance(1/60);
      rig.update(m.pose,1/60,true,i===0);
      expect(rig.camera.position.y).toBeLessThan(roof);
      expect(rig.camera.position.y).toBeGreaterThan(12);
      expect(m.pose.y).toBe(12);
    }
    expect(m.pose.z).toBeCloseTo(856,0);
    expect(rig.camera.position.z+WORLD.h/2-m.pose.z).toBeGreaterThan(16);
  });

  it("keeps gliding while climbing past a steep ridge with lift held", () => {
    const hill = (_x:number,z:number) => {
      const land = 12 + THREE.MathUtils.clamp((825-z)*2,0,98);
      return {land,floor:land,ceiling:Infinity};
    };
    const m = createMovement(hill);
    m.place(274,862,0,-.045);
    m.input.forward = 1;
    m.input.held = m.input.jump = m.input.sprint = true;
    advance(m,.45);
    for(let i=0;i<120;i++) {
      m.advance(1/60);
      expect(m.pose.flying).toBe(true);
      expect(m.pose.y).toBeGreaterThanOrEqual(m.pose.floor);
    }
    m.stop();
    advance(m,6);
    expect(m.pose.grounded).toBe(true);
    expect(m.pose.y).toBeCloseTo(110);
    expect(m.pose.vy).toBe(0);
  });

  it("restores every tree, rock and tint when returning to the atlas", () => {
    const m = createMovement(surface);
    m.summon("ionia");
    const rig = followCamera(surface);
    rig.resize(1280,720);
    rig.update(m.pose,0,false,true);
    const originals = scene.children.flatMap(o=>o instanceof THREE.InstancedMesh && o.instanceColor ?
      [{mesh:o, count:o.count, matrices:o.instanceMatrix.array.slice(), colors:o.instanceColor.array.slice()}] : []);
    const visibility = sceneryVisibility(scene,false);
    visibility.update(rig.camera,m.pose);
    expect(originals.some(o=>o.mesh.count<o.count)).toBe(true);
    visibility.restore();
    for(const {mesh,count,matrices,colors} of originals) {
      expect(mesh.count).toBe(count);
      expect(mesh.instanceMatrix.array.every((v,i)=>v===matrices[i])).toBe(true);
      expect(mesh.instanceColor!.array.every((v,i)=>v===colors[i])).toBe(true);
    }
  });
});

describe("exploration lighting", () => {
  it("places each source inside its glass on the rotated viaducts", () => {
    const sources=lanternsIn(scene);
    const matrix=new THREE.Matrix4();
    for (const mesh of bridgeLights) {
      for (let i=0;i<mesh.count;i++) {
        mesh.getMatrixAt(i,matrix);
        const center=new THREE.Vector3().setFromMatrixPosition(matrix).applyMatrix4(mesh.matrixWorld);
        expect(sources.some(l=>l.position.distanceTo(center)<.001)).toBe(true);
      }
    }
  });

  it.each([false,true])("lights the traveller from the two pier lamps, with a bounded light list (small=%s)",small=>{
    const m=createMovement(surface);
    m.summon("bilgewater");
    const {x,y,z}=m.pose;
    const group=new THREE.Group(),body=new THREE.Scene();
    body.position.set(x-WORLD.w/2,y,z-WORLD.h/2);
    const hero=travellerLighting(body,group,small), sources=lanternsIn(scene);
    hero.update(sources,1);
    expect(hero.lamps.length).toBeLessThanOrEqual(lampBudget(small));
    const lights=group.children.filter(o=>o instanceof THREE.PointLight);
    expect(lights).toHaveLength(2);
    expect(lights.map(l=>l.position.x-body.position.x).sort((a,b)=>a-b)).toEqual([-5,5]);
    lights.forEach((lamp,i)=>{
      expect(lamp.position.y).toBeCloseTo(17.9);
      expect(lamp.position).toEqual(hero.lamps[i].position);
      expect(lamp.color.r).toBeGreaterThan(lamp.color.b);
    });
    const red=lights[0].color.r;
    hero.update(sources,.065);
    expect(lights[0].color.r).toBeLessThan(red*.1);
    hero.update(undefined,1);
    expect(hero.lamps).toHaveLength(0);
    expect(lights.every(l=>!l.visible && !l.intensity)).toBe(true);
  });

  it("projects the animated body from each nearby light and resets the passes outside exploration",()=>{
    const body=new THREE.Scene(),hero=travellerLighting(body,new THREE.Group(),false);
    body.position.set(capitals.bilgewater.x+47-WORLD.w/2,8.3,capitals.bilgewater.z+120-WORLD.h/2);
    hero.update(lanternsIn(scene),1);
    const camera=new THREE.PerspectiveCamera();
    camera.position.set(7,15,2);
    camera.lookAt(hero.center);
    camera.updateMatrixWorld();
    const renderer={
      setRenderTarget:vi.fn(),
      render(caster:THREE.Scene,light:THREE.Camera) {
        expect(caster).toBe(body);
        expect(caster.overrideMaterial).toBeInstanceOf(THREE.MeshDepthMaterial);
        light.updateMatrixWorld();
      },
    } as unknown as THREE.WebGLRenderer;
    const pass=travellerShadow(false);
    const {shadowViews,shadowCount,lampCount}=pass.uniforms;
    try {
      pass.draw(renderer,camera,lightPosition(true),hero);
      expect(shadowCount.value).toBe(3);
      expect(body.overrideMaterial).toBeNull();
      for (const view of shadowViews.value) {
        const p=hero.center.clone().applyMatrix4(camera.matrixWorldInverse).applyMatrix4(view);
        expect(Math.hypot(p.x,p.y)).toBeCloseTo(0);
        expect(Math.abs(p.z)).toBeLessThan(1);
      }
      const moon=shadowViews.value[0].clone();
      pass.draw(renderer,camera,lightPosition(false),hero);
      expect(shadowViews.value[0].equals(moon)).toBe(false);
      pass.draw(renderer,camera,lightPosition(false));
      expect(shadowCount.value).toBe(0);
      expect(lampCount.value).toBe(0);
    } finally { pass.dispose(); }
  });
});

describe("diving and swimming", () => {
  it.each([[-.46,60],[-.045,60],[.32,30],[1.22,60]])("crosses the surface in both directions at pitch %s and %s fps",(pitch,fps)=>{
    const m=createMovement(surface), rig=followCamera(surface);
    const dt=1/fps;
    m.summon("bilgewater");
    m.input.forward=-1;
    advance(m,.83);
    m.stop();
    advance(m,1);
    m.pose.pitch=pitch;
    rig.resize(1280,720);
    rig.update(m.pose,0,true,true);
    const eye=rig.camera.position.clone(), rotation=rig.camera.quaternion.clone();
    let time=0;
    function cross(down:boolean) {
      let wet=Number(!down),frames=0;
      m.input.dive=down;
      m.input.held=!down;
      for(let i=0;i<fps*1.6 && wet!==Number(down);i++) {
        time+=dt;
        m.advance(dt);
        rig.update(m.pose,dt,true,false);
        const next=immersionAt(rig.camera.position,time);
        expect(Math.abs(next-wet)).toBeLessThan(dt*12);
        expect(rotation.angleTo(rig.camera.quaternion)).toBeLessThan(dt*3.1);
        expect(eye.distanceTo(rig.camera.position)).toBeLessThan(dt*100);
        if(next>0 && next<1) frames++;
        rotation.copy(rig.camera.quaternion);
        eye.copy(rig.camera.position);
        wet=next;
      }
      expect(wet).toBe(Number(down));
      expect(frames).toBeGreaterThanOrEqual(fps*.1);
    }
    cross(true);
    cross(false);
  });

  it("dives from the real quay, holds depth, reaches the bottom and takes off again", () => {
    const m=createMovement(surface),p=m.pose;
    m.summon("bilgewater");
    m.input.forward=-1;
    advance(m,.83);
    m.stop();
    advance(m,1);
    expect(p.canDive).toBe(true);
    expect(p.flying).toBe(true);
    m.input.dive=true;
    advance(m,2);
    expect(p.swimming).toBe(true);
    expect(p.flying).toBe(false);
    const y=p.y;
    expect(y+HEIGHT).toBeLessThan(0);
    advance(m,2);
    expect(p.y).toBeCloseTo(y);
    m.input.descend=true;
    advance(m,3);
    expect(p.y).toBeCloseTo(terrainHeight(terrain,p.x,p.z,true));
    expect(p.y).toBeLessThan(y);
    m.input.descend=false;
    m.input.held=true;
    advance(m,2);
    expect(p.swimming).toBe(false);
    expect(p.flying).toBe(true);
    expect(p.y).toBeGreaterThan(4);
  });

  it("distinguishes the underside of a pier from its deck and keeps the camera under the water", () => {
    const m=createMovement(surface),p=m.pose,rig=followCamera(surface);
    const x=capitals.bilgewater.x+47, z=capitals.bilgewater.z+109;
    const under=surface(x,z,-12,1,true);
    expect(under.floor).toBeLessThan(-20);
    expect(under.ceiling).toBeCloseTo(5.9,1);
    m.place(x,z,0,1.15,"sea",-21);
    rig.resize(390,844);
    rig.update(p,0,false,true);
    expect(rig.camera.position.y).toBeLessThan(0);
    m.input.held=true;
    advance(m,2);
    expect(p.y+HEIGHT).toBeLessThan(0);
    expect(p.blockedAbove).toBe(true);
    expect(p.swimming).toBe(true);
    expect(p.grounded).toBe(false);
  });

  it("prevents a dive on shallow water and allows a swimmer to reach a shelving shore", () => {
    const m=createMovement(surface),p=m.pose;
    m.place(274,880,Math.PI,0,"sea",-17);
    m.input.forward=1;
    advance(m,2);
    expect(p.swimming).toBe(false);
    expect(p.y).toBeGreaterThanOrEqual(0);
    expect(p.z).toBeGreaterThan(909);
    expect(p.grounded).toBe(true);
    m.place(228,890,0,0,"shore",2.7);
    m.input.dive=true;
    advance(m,.8);
    expect(p.swimming).toBe(false);
    expect(p.canDive).toBe(false);
    expect(p.flying).toBe(true);
  });

  it("keeps the path through the submerged arch open and stops ascent at the vault", () => {
    const sea=seabed(terrain,true);
    try {
      const sample:typeof surface=(x,z,h,r,wet)=>{
        const s=surface(x,z,h,r,wet), obstacle=sea.obstacles(x,z,h,r);
        return {...s, floor:Math.max(s.floor,obstacle.floor),ceiling:Math.min(s.ceiling,obstacle.ceiling)};
      };
      const m=createMovement(occupied(sample,treasureSolids("reef"))),p=m.pose;
      m.place(reef.x,reef.z,reef.yaw,reef.pitch,"sea",reef.y);
      m.input.forward=1;
      advance(m,1.58);
      m.stop();
      expect(p.z).toBeCloseTo(821,0);
      expect(p.y).toBeCloseTo(reef.y);
      m.input.held=true;
      advance(m,.7);
      expect(p.y+HEIGHT).toBeCloseTo(sample(p.x,p.z,reef.y+HEIGHT,1.15,true).ceiling);
      expect(p.blockedAbove).toBe(true);
      m.input.held=false;
      m.input.descend=true;
      advance(m,.37);
      m.input.descend=false;
      m.input.forward=1;
      advance(m,.76);
      expect(p.z).toBeLessThan(815);
      m.summon("ionia");
      expect(p.water||p.swimming||p.flying).toBe(false);
      expect(m.input.forward).toBe(0);
    } finally { sea.dispose(); }
  });
});

describe("accessible buildings", () => {
  const doors=findDoors(scene,surface);
  it("keeps the marked streets passable both ways, including the last stretch to the old pier",()=>{
    const models=doorModels(doors);
    models.add(liftStation());
    scene.add(models);
    const street=buildSurfaces(terrain,scene,galleon);
    scene.remove(models);
    const m=createMovement(occupied(street,[...locateResidents(false,surface),...treasureSolids("coast")]));
    for (const road of roads) for (const path of [road,[...road].reverse()]) {
      const [[x,z],...turns]=path;
      m.place(x,z,0,0,"shore",terrainHeight(terrain,x,z));
      m.input.forward=1;
      for (const [tx,tz] of turns) {
        const distance=()=>Math.hypot(tx-m.pose.x,tz-m.pose.z);
        for(let i=0;i<780 && distance()>1.3;i++) {
          m.pose.yaw=Math.atan2(tx-m.pose.x,m.pose.z-tz);
          m.advance(1/40);
        }
        expect(distance(),`street to ${tx}, ${tz}`).toBeLessThan(1.5);
        expect(m.pose.water).toBe(false);
      }
    }
  });
  it("can walk from each arrival to the main entrance and back via the streets and stairs",()=>{
    const turns:Partial<Record<keyof typeof capitals,[number,number][]>>={
      demacia:[[596,1333],[603,1301],[613,1307],[610,1324]],
      piltover:[[1779,681],[1783,701],[1793,712],[1834,712]],
      targon:[[1821,-297],[1854,-304]],
    };
    const tour=createExploration(terrain,scene,new THREE.Scene(),true,galleon);
    try {
      const p=tour.show("bilgewater");
      tour.resize(1280,720);
      let time=0;
      const frame=()=>tour.update(time+=25,false,false,false);
      for (const {id} of lands) {
        p.arrive(id);
        frame();
        const {x,z}=p.pose;
        const door=p.landmarks.find(d=>d.region===id)!;
        const walk=([tx,tz]:[number,number])=>{
          const distance=()=>Math.hypot(tx-p.pose.x,tz-p.pose.z);
          p.pose.yaw=Math.atan2(tx-p.pose.x,p.pose.z-tz);
          p.input.forward=1;
          for(let i=0;i<500 && distance()>1.3;i++) frame();
          p.stop();
          for(let i=0;i<14;i++) frame();
          expect(distance(),`${id} heading to ${tx}, ${tz}`).toBeLessThan(1.5);
        };
        const path=turns[id]??[];
        path.forEach(walk);
        walk([door.approach.x,door.approach.z]);
        expect(p.door).toBe(door);
        expect(p.neighbour).toBeUndefined();
        [...path].reverse().forEach(walk);
        walk([x,z]);
      }
    } finally { tour.hide(); tour.dispose(); }
  });
  it.each(lands)("keeps inhabited districts beyond the centre of $id with joinable door addresses",({id,x,y})=>{
    const entrances=doors.filter(d=>d.region===id);
    const distance=(d:typeof doors[number])=>Math.hypot(d.x-x,d.z-y);
    expect(distance(entrances.find(d=>d.principal)!)).toBeLessThan(120);
    expect(entrances.filter(d=>distance(d)>250).length).toBeGreaterThanOrEqual(4);
    for(const door of entrances) {
      const {x,z}=door.approach;
      const k=Math.round((z+PAD)/CELL)*GRID.w+Math.round((x+PAD)/CELL);
      expect(lands[terrain.zone[k]].id).toBe(id);
      const pose={x:WORLD.w/2,z:WORLD.h/2,y:6,facing:0,space:doorSpace(door),region:id,stance:"ground"};
      expect(parseVisit({me:"A",session:"inside-a-house",seq:1,pose})?.pose).toEqual(pose);
    }
  });
  it("uses the hanging lights of the current hall, including the floor offset, when travelling",()=>{
    const body=new THREE.Scene(), hero=travellerLighting(body,new THREE.Group(),false);
    for (const door of doors.filter(d=>d.principal)) {
      const room=interior(door);
      try {
        const glass:THREE.Vector3[]=[];
        const matrix=new THREE.Matrix4();
        room.world.updateMatrixWorld();
        room.world.traverse(o=>{
          if (!(o instanceof THREE.InstancedMesh) || o.name!=="round" || !o.material.emissive.getHex()) return;
          for(let i=0;i<o.count;i++) {
            o.getMatrixAt(i,matrix);
            glass.push(new THREE.Vector3().setFromMatrixPosition(matrix).applyMatrix4(o.matrixWorld));
          }
        });
        expect(room.lamps.length).toBeGreaterThanOrEqual(8);
        for(const lamp of room.lamps) expect(glass.some(p=>p.distanceTo(lamp.position)<.001)).toBe(true);
        const {x,y,z}=room.spawn;
        body.position.set(x-WORLD.w/2,y,z-WORLD.h/2);
        hero.update(room.lamps,.55);
        expect(hero.lamps.length).toBeGreaterThan(0);
        for (const lamp of hero.lamps) {
          expect(glass.some(p=>p.distanceTo(lamp.position)<.001)).toBe(true);
          const cool=door.region==="piltover" || door.region==="targon";
          expect(lamp.color.b>lamp.color.r).toBe(cool);
        }
      } finally { room.dispose(); }
    }
  });

  it("places one principal entrance per district and checks every threshold against the other doors", () => {
    expect(doors.filter(d=>d.principal).map(d=>d.region).sort()).toEqual(lands.map(l=>l.id).sort());
    const models=doorModels(doors);
    scene.add(models);
    const withDoors=buildSurfaces(terrain,scene,galleon);
    scene.remove(models);
    const m=createMovement(withDoors);
    const rig=followCamera(withDoors);
    rig.resize(390,844);
    for (const d of doors) {
      const {x,z,y}=d.approach;
      m.place(x,z,-d.angle,.04,"shore",y);
      m.pose.distance=19;
      advance(m,.5);
      expect(m.pose.y).toBeCloseTo(y);
      expect(nearestDoor(doors,m.pose)).toBe(d);
      rig.update(m.pose,0,false,true);
      expect(rig.camera.position.distanceTo(new THREE.Vector3(x-WORLD.w/2,y+4,z-WORLD.h/2))).toBeGreaterThan(9);
    }
  });

  it.each(lands)("can walk in both sizes of $id interior, with space for a portrait camera", ({id})=>{
    for(const principal of [true,false]){
      const door=doors.find(d=>d.region===id && d.principal===principal)!;
      const room=interior(door);
      try {
        const m=createMovement(room.surface),rig=followCamera(room.surface);
        const {x,y,z}=room.spawn;
        m.place(x,z,0,.063,"room",y);
        rig.resize(390,844);
        rig.update(m.pose,0,false,true);
        const eye=rig.camera.position;
        expect(eye.z+WORLD.h/2-z).toBeGreaterThan(18);
        expect(room.surface(eye.x+WORLD.w/2,eye.z+WORLD.h/2,eye.y+.3,.5).floor).toBeLessThan(eye.y);
        expect(nearestDoor(doors,m.pose)).toBeUndefined();
        m.input.forward=1;
        advance(m,.9);
        expect(m.pose.z).toBeLessThan(z-10);
        m.input.forward=-1;
        m.input.jump=m.input.held=m.input.sprint=true;
        advance(m,4);
        expect(m.pose.z).toBeLessThan(z+31);
        expect(m.pose.flying).toBe(false);
        expect(m.pose.water).toBe(false);
      } finally { room.dispose(); }
    }
  });
});

describe("Piltover airship",()=>{
  it("announces coastal islands from the air but leaves the open ocean unnamed",()=>{
    const tour=createExploration(terrain,scene,new THREE.Scene(),true,galleon);
    try {
      const p=tour.show("airship");
      for(const {id,x,y} of lands) {
        Object.assign(p.pose,{x,z:y,y:220,water:false});
        expect(p.district()).toBe(id);
      }
      // The inlet immediately south of the sanctuary is open water
      // at glider height, but still part of Targon from the gondola.
      Object.assign(p.pose,{x:1837,z:-131,y:240,water:true});
      expect(p.district()).toBe("targon");
      for(const heading of [.095,.103,.112]) {
        const changes:(ReturnType<typeof p.district>)[]=[];
        for(let z=550;z>=-160;z-=2) {
          const x=1738+(761-z)*Math.tan(heading);
          Object.assign(p.pose,{x,z,water:terrainHeight(terrain,x,z)===0});
          const region=p.district();
          if(region && changes.at(-1)!==region) changes.push(region);
        }
        expect(changes).toEqual(["piltover","targon"]);
      }
      Object.assign(p.pose,{x:1837,z:-131,water:true});
      p.pose.y=3;
      expect(p.district()).toBeUndefined();
      Object.assign(p.pose,{x:-640,z:-640,y:300});
      expect(p.district()).toBeUndefined();
      p.arrive("reef");
      expect(p.district()).toBeUndefined();
      tour.hide();
    } finally {tour.dispose();}
  });

  it("takes over the patrol, banks in a turn, hovers, changes view and leaves in a glider",()=>{
    const tour=createExploration(terrain,scene,new THREE.Scene(),true,galleon);
    try {
      const p=tour.show("reef"), a=p.airship, f=a.flight;
      tour.resize(1280,720);
      let time=0;
      const tick=(frames=1)=>{for(let i=0;i<frames;i++) tour.update(time+=50,false,false,false);};
      tick();
      expect(f).toEqual(patrol(0));
      const onArrival=vi.fn(()=>[p.district(),a.action()]);
      p.onFrame=onArrival;
      p.arrive("airship");
      expect(onArrival).toHaveReturnedWith(["piltover","chase"]);
      p.onFrame=undefined;
      tick();
      const start={...f};
      expect(a.action()).toBe("chase");
      expect(tour.submerged).toBe(false);
      expect(p.location()).toMatchObject({space:"land",stance:"flight",region:"piltover"});
      expect(p.pose.grounded).toBe(false);
      expect(p.door ?? p.neighbour ?? p.treasure).toBeUndefined();
      const exterior=tour.camera.position.clone();
      p.portrait();
      tick();
      expect(a.cabin).toBe(true);
      expect(exterior.distanceTo(tour.camera.position)).toBeGreaterThan(90);
      expect(tour.camera.getWorldDirection(new THREE.Vector3()).dot(new THREE.Vector3(Math.sin(f.heading),0,-Math.cos(f.heading)))).toBeGreaterThan(.95);
      p.portrait();
      p.input.forward=1;
      p.input.sprint=p.input.held=true;
      tick(36);
      expect(p.pose.speed).toBeGreaterThan(110);
      expect(f.x).toBeLessThan(start.x-80);
      expect(f.y).toBeGreaterThan(start.y+60);
      p.input.held=false;
      p.input.right=1;
      tick(16);
      expect(Math.abs(f.roll)).toBeGreaterThan(.1);
      expect(f.rotor).toBe(start.rotor); // Static scenery still permits steering.
      p.stop();
      tick(76);
      const fixed={...p.location()};
      tick(10);
      expect(p.location()).toEqual(fixed);
      expect(tour.idle(time,false)).toBe(true);
      expect(parseVisit({me:"A",session:"piloting-airship",seq:1,pose:fixed})?.pose).toEqual(fixed);
      p.interact();
      tick();
      expect(a.piloting).toBe(false);
      expect(p.pose.flying).toBe(true);
      expect(p.pose.y).toBeLessThan(fixed.y-15);
      expect(a.near()).toBe(true);
      p.interact();
      expect(a.piloting).toBe(true);
      expect(p.pose.x).toBe(fixed.x);
      p.arrive("galleon");
      tick();
      expect(a.piloting).toBe(false);
      p.interact();
      expect(p.ship.piloting).toBe(true);
      p.arrive("airship");
      tick();
      expect(p.ship.piloting).toBe(false);
      expect(a.piloting).toBe(true);
      p.arrive("zaun");
      tick();
      expect(a.piloting).toBe(false);
      expect(p.inside?.lift).toBe(true);
      tour.hide();
      expect(f).toEqual(patrol(0));
    } finally {tour.dispose();}
  });

  it("clears the six skylines and the mountain ridges on a full-speed descent, even on a slow frame",()=>{
    const heights=skyline(terrain);
    buildSurfaces(terrain,scene,galleon,heights);
    const pilot=createMovement(surface), a=airship(pilot,heights.bake()), f=a.flight;
    for(const {x,z} of [...Object.values(capitals),{x:1559,z:-183},{x:1916,z:-427},{x:625,z:-306}]) {
      Object.assign(f,{x:x-350,z,heading:Math.PI/2,y:96});
      a.board();
      pilot.input.descend=pilot.input.sprint=true;
      pilot.input.forward=1;
      for(let j=0;j<39;j++) {
        a.update(.15,0);
        for(const dx of [-34,-18,0,18,34]) {
          expect(f.y-26).toBeGreaterThan(surface(f.x+dx,f.z,Infinity,1).floor);
        }
        expect(f.y).toBeLessThanOrEqual(400);
        expect(f.x).toBeLessThan(limits.east);
      }
      expect(f.x).toBeGreaterThan(x+200);
      a.release();
    }
    a.board();
    pilot.input.held=true;
    pilot.input.forward=1;
    for(let i=0;i<200;i++) a.update(.15,0);
    expect(a.edge).toBe(true);
    expect(pilot.pose.speed).toBeCloseTo(0);
    expect(f.rotor).toBeGreaterThan(0);
    expect(f.y).toBe(400);
    pilot.input.forward=-1;
    for(let i=0;i<20;i++) a.update(.15,0);
    expect(a.edge).toBe(false);
    expect(f.x).toBeLessThan(limits.east-90);
  });
});

describe("exploring together", () => {
  const me = { puuid: "a", name: "Ambre" }, friend = { puuid: "b", name: "Jade" };

  it("boards from another world, navigates the bay and releases the helm on foot or on fast travel",()=>{
    const tour=createExploration(terrain,scene,new THREE.Scene(),true,galleon);
    try {
      const p=tour.show("reef");
      tour.resize(1280,720);
      let time=0;
      const tick=(frames=1)=>{for(let i=0;i<frames;i++) tour.update(time+=50,false,false,false);};
      const ship=p.ship, boat=ship.boat;
      const deep=()=>clearWater(surface,boat.x,boat.z,boat.heading);
      expect(deep()).toBe(true);
      p.arrive("galleon");
      tick();
      expect(p.location()).toMatchObject({space:"land",stance:"ground",deck:{z:expect.any(Number)}});
      expect(ship.action()).toBe("steer");
      expect(tour.submerged).toBe(false);
      p.interact();
      tick();
      expect(ship.action()).toBe("release");
      const start={...boat};
      const chase=tour.camera.position.clone();
      p.portrait();
      tick();
      expect(ship.bowView).toBe(true);
      expect(chase.distanceTo(tour.camera.position)).toBeGreaterThan(100);
      const forward=new THREE.Vector3(Math.sin(boat.heading),0,-Math.cos(boat.heading));
      expect(tour.camera.getWorldDirection(new THREE.Vector3()).dot(forward)).toBeGreaterThan(.97);
      expect(p.location().ship?.knots).toBe(0);
      p.portrait();
      tick();
      expect(ship.bowView).toBe(false);
      p.input.forward=1;
      p.input.sprint=true;
      tick(35);
      expect(boat.knots).toBeGreaterThan(12);
      expect(boat.x).toBeGreaterThan(start.x+9);
      expect(boat.z).toBeGreaterThan(start.z+14);
      const saved=p.location();
      expect(parseVisit({me:"A",session:"sailing-the-bay",seq:1,pose:saved})?.pose).toEqual(saved);
      const feet=new THREE.Vector3(saved.x-WORLD.w/2,saved.y,saved.z-WORLD.h/2).project(tour.camera);
      expect(Math.abs(feet.y)).toBeLessThan(.8);
      tick(110);
      expect(boat.z).toBeGreaterThan(1000);
      expect(boat.blocked).toBe(false);
      tick(65);
      expect(boat.blocked).toBe(true);
      expect(boat.knots).toBe(0);
      expect(deep()).toBe(true);
      p.input.forward=-1;
      tick(23);
      expect(boat.knots).toBeLessThan(0);
      expect(boat.blocked).toBe(false);
      p.interact();
      tick();
      expect(ship.action()).toBe("steer");
      expect(p.location().ship?.knots).toBeUndefined();
      p.input.forward=1;
      const stern=p.location().deck!.x;
      tick(12);
      expect(p.location().deck!.x).toBeGreaterThan(stern+2);
      p.stop();
      p.interact();
      expect(ship.piloting).toBe(true);
      p.arrive("zaun");
      tick();
      expect(ship.piloting).toBe(false);
      expect(ship.action()).toBeUndefined();
      p.arrive("galleon");
      tick();
      expect(p.inside).toBeUndefined();
      expect(ship.action()).toBe("steer");
      p.disembark();
      tick(20);
      expect(p.location().deck).toBeUndefined();
      expect(p.pose.indoors).toBe(false);
      tour.hide();
      expect(boat).toEqual(start);
      // The overview has its own mooring and animates the same hull.
      // Re-enter directly from its discovery card after leaving once.
      galleon.position.set(445-WORLD.w/2,.46,777-WORLD.h/2);
      galleon.rotation.set(0,.43,0);
      galleon.updateMatrixWorld(true);
      tour.show("galleon");
      expect(p.location().deck).toBeDefined();
      tick(20);
      expect(ship.action()).toBe("steer");
      tour.hide();
    } finally {tour.dispose();}
  });

  it("keeps the two characters separate, restores the view and resets every joint after a gesture", () => {
    const tour = createExploration(terrain, scene, new THREE.Scene(), true, galleon);
    try {
      const p = tour.show("bilgewater");
      tour.resize(390, 844);
      let time = 0;
      const tick = () => tour.update(time += 50, false, false, false);
      tick();
      const pose = p.location();
      const peer = { puuid: friend.puuid, profile: friend, pose };
      const react = (kind?: Gesture) => {
        const signal = kind && { id: "1", kind, remaining: 3200 };
        p.setParty(me, [{ ...peer, signal }], "15.6.1", kind);
        tick();
      };
      react();
      const actor = tour.effects.getObjectByName("companion-b")!;
      expect(actor.visible).toBe(true);
      expect(actor.getObjectByName("summoner-helm")).toBeTruthy();
      const feet = actor.children[0].position;
      expect(Math.hypot(feet.x + WORLD.w/2 - pose.x, feet.z + WORLD.h/2 - pose.z)).toBeGreaterThan(3.6);
      expect(p.marker("b")).toMatchObject({ duo: false });
      const rotations = () => {
        const result: number[] = [];
        actor.traverse(o => result.push(o.rotation.x, o.rotation.y, o.rotation.z));
        return result;
      };
      const neutral = rotations();
      for (const gesture of ["dance", "wave", "cheer","clap"] as const) {
        react(gesture);
        const held = rotations();
        expect(held).not.toEqual(neutral);
        for (let i = 0; i < 30; i++) tick();
        expect(rotations()).toEqual(held);
        expect(p.marker("b")?.duo).toBe(gesture === "dance");
        react();
        expect(rotations()).toEqual(neutral);
      }
      const sparks=tour.effects.getObjectByName("tope-la") as THREE.InstancedMesh;
      expect(p.canTap(pose)).toBe(true);
      expect(sparks.visible).toBe(false);
      p.setParty(me,[peer],"15.6.1","clap",friend.puuid);
      tick();
      expect(sparks.visible).toBe(true);
      expect(sparks.instanceMatrix.array.every(Number.isFinite)).toBe(true);
      expect(p.location()).toEqual(pose);
      react();
      expect(sparks.visible).toBe(false);
      const { yaw, pitch, distance } = p.pose;
      p.portrait();
      tick();
      expect(p.posing).toBe(true);
      expect(Math.cos(p.pose.yaw - p.pose.facing)).toBeCloseTo(-1);
      expect(p.location()).toEqual(pose);
      p.portrait();
      tick();
      expect(p.pose).toMatchObject({ yaw, pitch, distance });
      p.portrait();
      p.input.forward = 1;
      tick();
      expect(p.posing).toBe(false);
      p.stop();
      p.setParty(me, [{ ...peer, pose: { ...pose, z: pose.z - 14 } }], "15.6.1");
      const z = feet.z;
      tick();
      const step = feet.z - z;
      expect(step).toBeLessThan(-.5);
      for (let i = 2; i <= 6; i++) {
        tick();
        expect(feet.z - z).toBeCloseTo(step * i);
      }
      tick();
      expect(feet.z).toBeCloseTo(pose.z - 14 - WORLD.h/2);
      p.setParty(me, [], "15.6.1");
      tick();
      expect(actor.parent).toBeNull();
      expect(p.marker("b")).toBeUndefined();
    } finally { tour.hide(); tour.dispose(); }
  });

  it("separates three friends on the same arrival tile even when the viewer walks away", () => {
    const tour = createExploration(terrain, scene, new THREE.Scene(), true, galleon);
    try {
      const p = tour.show("ionia");
      tour.resize(1280, 720);
      p.visit(p.landmarks.find(d => d.region === "ionia")!);
      p.interact();
      tour.update(100, false, false, false);
      const pose = p.location();
      const guests = ["b", "c", "d"].map(puuid => ({ puuid, pose, profile: { puuid, name: puuid } }));
      p.setParty(me, guests, "");
      const check = () => {
        const points = [new THREE.Vector3(p.pose.x - WORLD.w/2, p.pose.y, p.pose.z - WORLD.h/2)];
        for (const { puuid } of guests) {
          const feet = tour.effects.getObjectByName("companion-" + puuid)!.children[0].position;
          for (const point of points) expect(feet.distanceTo(point)).toBeGreaterThanOrEqual(3.6);
          points.push(feet);
        }
      };
      tour.update(150, false, false, false);
      check();
      p.input.forward = 1;
      for (let i = 0; i < 16; i++) tour.update(200 + i * 50, false, false, false);
      p.stop();
      for (let i = 0; i < 10; i++) tour.update(1000 + i * 50, false, false, false);
      expect(separation(p.location(), pose)).toBeGreaterThan(10);
      check();
    } finally { tour.hide(); tour.dispose(); }
  });

  it("joins the right building, lift or reef, even when several interiors share coordinates", () => {
    const tour = createExploration(terrain, scene, new THREE.Scene(), true, galleon);
    try {
      const p = tour.show("piltover");
      tour.resize(1280, 720);
      let time = 0;
      const tick = () => tour.update(time += 50, false, true, false);
      const spaces = new Set<string>();
      for (const place of [...p.landmarks, "zaun", "reef"]) {
        if (typeof place === "string") p.arrive(place);
        else { p.visit(place); p.interact(); }
        tick();
        const target = p.location();
        expect(parseVisit({ me: me.puuid, session: "test-session", seq: 1, pose: target })?.pose).toEqual(target);
        expect(spaces.has(target.space)).toBe(false);
        spaces.add(target.space);
        p.arrive("bilgewater");
        p.setParty(me, [{ puuid: friend.puuid, profile: friend, pose: target }], "");
        tick();
        expect(p.marker("b")).toBeUndefined();
        expect(p.join(target)).toBe(true);
        tick();
        expect(p.location().space).toBe(target.space);
        expect(separation(p.location(), target)).toBeLessThan(10);
        expect(tour.effects.getObjectByName("companion-b")?.visible).toBe(true);
        if (typeof place !== "string") expect(p.inside).toBe(place);
      }
      expect(spaces.size).toBe(8);
      const before = p.location();
      expect(p.join({ ...before, space: "door-0-0", stance: "ground" })).toBe(false);
      expect(p.location()).toEqual(before);
    } finally { tour.hide(); tour.dispose(); }
  });
});

describe("hidden treasures", () => {
  it("keeps the swimmer clear of the cargo and leaves a passage underneath", () => {
    const [chest] = treasureSolids("reef");
    const water = occupied(surface, [chest]);
    const m = createMovement(water);
    for (const y of [chest.y, chest.y - HEIGHT - 1]) {
      m.place(chest.x, chest.z + 10, 0, 0, "sea", y);
      m.input.forward = 1;
      advance(m, .66);
      if (y === chest.y) expect(m.pose.z).toBeGreaterThan(chest.z + chest.radius);
      else expect(m.pose.z).toBeLessThan(chest.z);
      expect(m.pose.y).toBeCloseTo(y);
    }
  });

  it("can reach all eight props from the real arrivals using only walking or swimming", () => {
    const tour = createExploration(terrain, scene, new THREE.Scene(), true, galleon);
    try {
      const p = tour.show("bilgewater");
      tour.resize(390, 844);
      let time = 0;
      const frame = () => tour.update(time += 50, false, false, false);
      const move = (frames: number, forward = 1, right = 0) => {
        p.input.forward = forward;
        p.input.right = right;
        for (let i = 0; i < frames; i++) frame();
        p.stop();
      };
      const found: TreasureId[] = [];
      const inspect = (id: TreasureId) => {
        const pos = p.visitPosition(true);
        expect(p.neighbour).toBeUndefined();
        expect(p.treasure, JSON.stringify({ id, pos })).toBe(id);
        expect(inReach(id, pos)).toBe(true);
        const prop = tour.effects.getObjectByName("treasure-" + id);
        expect(prop?.visible).toBe(true);
        expect(prop?.children.every(child => child.visible)).toBe(true);
        found.push(id);
        p.setTreasures([...found]);
        frame();
        expect(p.treasure).toBeUndefined();
        expect(prop?.children.some(child => !child.visible)).toBe(true);
      };
      frame();
      inspect("bottle");
      p.arrive("reef");
      frame();
      expect(p.treasure).toBeUndefined();
      expect(tour.effects.getObjectByName("treasure-bottle")).toBeUndefined();
      move(20);
      inspect("wreck");
      for (const [region, id, frames] of [["ionia", "bell", 24], ["piltover", "clock", 24], ["noxus", "ember", 51], ["demacia", "duck", 51]] as const) {
        const entrance = p.landmarks.find(d => d.region === region)!;
        p.visit(entrance);
        p.interact();
        frame();
        expect(p.inside).toBe(entrance);
        expect(p.treasure).toBeUndefined();
        move(frames);
        if (id === "duck") {
          move(10, 0, -1);
          move(23);
        }
        inspect(id);
        p.interact();
        expect(p.door).toBe(entrance);
      }
      p.arrive("zaun");
      frame();
      move(47); // descend the market steps
      move(36, 0, 1); // turn east towards the wooden stair
      move(82);
      move(18, 0, -1);
      inspect("vial");
      p.arrive("targon");
      frame();
      move(33);
      inspect("star");
      expect(found.sort()).toEqual([...TREASURE_IDS].sort());
      p.arrive("bilgewater");
      expect(p.treasure).toBeUndefined();
      p.setTreasures([]);
      expect(p.treasure).toBe("bottle");
    } finally { tour.hide(); tour.dispose(); }
  });
});

describe("Zaun and the six residents", () => {
  it("reaches the cage on foot, steps out at the same landing and leaves all the main doors usable", () => {
    const tour=createExploration(terrain,scene,new THREE.Scene(),false,galleon);
    try {
      const p=tour.show("piltover");
      tour.resize(1280,720);
      p.input.forward=1;
      for (let i=0;i<75;i++) tour.update(100+i*100,false,true,false);
      expect(p.door).toBe(lift);
      p.interact();
      tour.update(7600,false,true,true);
      expect(p.inside).toBe(lift);
      expect(p.pose.indoors).toBe(true);
      expect(tour.world).not.toBe(scene);
      expect(p.neighbour).toBeUndefined();
      p.interact();
      tour.update(7700,false,true,false);
      expect(p.pose).toMatchObject({x:lift.approach.x,z:lift.approach.z,indoors:false});
      expect(p.pose.y).toBeCloseTo(lift.approach.y);
      expect(tour.world).toBe(scene);
      expect(p.door).toBe(lift);
      for (const door of p.landmarks) {
        p.visit(door);
        expect(p.door).toBe(door);
        expect(p.neighbour,door.title).toBeUndefined();
      }
      p.arrive("bilgewater");
      p.input.forward=1;
      for (let i=0;i<35;i++) tour.update(8000+i*100,false,true,false);
      expect(p.pose.z).toBeLessThan(capitals.bilgewater.z+73);
    } finally { tour.hide(); tour.dispose(); }
  });

  it("starts directly at each resident from the relief, including the underground foundry",()=>{
    const tour=createExploration(terrain,scene,new THREE.Scene(),true,galleon);
    try {
      for(const resident of residents) {
        expect(residentPin(resident)).toBe(resident.underground ? lift : resident);
        const p=tour.show(resident.id);
        expect(p.neighbour?.id).toBe(resident.id);
        expect(p.region()).toBe(resident.region);
        tour.hide();
      }
    } finally { tour.dispose(); }
  });
  it("meets all six in their own region, frames them in both orientations and restores the traveller", () => {
    const tour=createExploration(terrain,scene,new THREE.Scene(),true,galleon);
    try {
      const p=tour.show("reef");
      expect(residents.map(n=>n.name)).toEqual(["Miss Fortune","Yone","Urgot","Veigar","Leona","Udyr"]);
      expect(residents.map(n=>n.region).sort()).toEqual(lands.map(l=>l.id).sort());
      for (const resident of residents) {
        p.meet(resident);
        const n=p.neighbour!;
        expect(n?.id).toBe(resident.id);
        expect(p.region()).toBe(resident.region);
        expect(p.pose.indoors).toBe(!!n.underground);
        expect(p.pose.swimming).toBe(false);
        expect(Math.abs(p.pose.y-n.y)).toBeLessThan(2.5);
        p.speaker=n;
        const {x,y,z}=p.pose;
        for (const [w,h] of [[1320,808],[390,844],[844,390]]) {
          tour.resize(w,h);
          tour.update(1500,false,false,true);
          const actor=tour.effects.getObjectByName(n.name)!;
          expect(actor.visible).toBe(true);
          actor.updateWorldMatrix(true,true);
          const bounds=new THREE.Box3().setFromObject(actor.children[0],true);
          expect(bounds.min.y).toBeCloseTo(n.y,0);
          expect(bounds.max.y-n.y).toBeCloseTo(n.height,0);
          const crown=new THREE.Vector3(n.x-WORLD.w/2,bounds.max.y,n.z-WORLD.h/2).project(tour.camera);
          expect(crown.y,n.name).toBeGreaterThan(.31);
          expect(crown.y,n.name).toBeLessThan(1);
          expect(crown.x,n.name).toBeCloseTo(h===390 ? -.47 : w===1320 && n.id==="Urgot" ? -.334 : 0);
          expect(tour.lighting).toBeUndefined();
          expect(p.pose).toMatchObject({x,y,z});
        }
        p.speaker=undefined;
        tour.update(1600,true,true,true);
        expect(tour.camera.view?.enabled).toBeFalsy();
        expect(tour.lighting).toBeDefined();
      }
      p.arrive("zaun");
      p.arrive("reef");
      expect(p.inside).toBeUndefined();
      expect(p.pose.swimming).toBe(true);
      expect(p.neighbour).toBeUndefined();
    } finally { tour.hide(); tour.dispose(); }
  });

  it("walks both levels of the market, down the west stair, and through the shallow canal", () => {
    const city=undercity(false);
    try {
      const people=locateResidents(true,city.surface);
      const m=createMovement(occupied(city.surface,[...people,...treasureSolids("zaun")])), p=m.pose;
      const march=(x:number,z:number,y:number,yaw:number,seconds:number)=>{
        m.place(WORLD.w/2+x,WORLD.h/2+z,yaw,.12,"room",y);
        m.input.forward=1;
        advance(m,seconds);
        expect(p.flying||p.swimming).toBe(false);
        return {x:p.x-WORLD.w/2,z:p.z-WORLD.h/2,y:p.y};
      };
      expect(march(0,68,20,0,7.65).z).toBeLessThan(-66);
      expect(nearby(people,p,city.surface)?.id).toBe("Urgot");
      expect(march(-22,19,6,0,1.3).z).toBeLessThan(0);
      expect(nearby(people,p,city.surface)).toBeUndefined();
      expect(march(31,27,6,0,4.07).y).toBe(24);
      expect(march(31,-45.5,24,-Math.PI/2,3.5).x).toBeLessThan(-30);
      const [vial]=treasureSolids("zaun");
      expect(march(24,vial.z-WORLD.h/2,24,-Math.PI/2,1).x).toBeGreaterThan(vial.x-WORLD.w/2+vial.radius);
      expect(march(-31,-45.5,24,0,2.13).y).toBe(6);
      expect(march(-31,-45.5,6,Math.PI,2).z).toBeGreaterThan(-12);
      expect(march(0,-45.5,24,0,1).y).toBe(24);
      expect(march(0,-21,6,Math.PI/2,1).x).toBeLessThan(9);
      for (const x of [-20,20]) {
        expect(march(x,-3,6,0,1.07).y).toBe(2);
        advance(m,1);
        expect(p.y).toBe(6);
        expect(p.water).toBe(false);
      }
    } finally { city.dispose(); }
  });

  it("carries the traveller to the market and retracts the gates, with an instant arrival for reduced motion", () => {
    for (const motion of [true,false]) {
      const city=undercity(true);
      try {
        const {x,y,z}=city.spawn;
        const m=createMovement(city.surface), p=m.pose;
        m.place(x,z,0,.12,"room",y);
        m.input.forward=1;
        city.descend(p,motion);
        expect(p.y).toBeCloseTo(y+(motion?27:0));
        for(let i=0;i<90;i++) {
          city.descend(p,motion);
          m.advance(1/30);
          if (motion && i===19) {
            expect(p.z).toBeGreaterThan(WORLD.h/2+62);
            expect(p.y).toBeGreaterThan(y+10);
            expect(p.y).toBeLessThan(y+26);
            expect(p.grounded).toBe(true);
          }
        }
        expect(p.z).toBeLessThan(WORLD.h/2+38);
        expect(p.y).toBeLessThan(y);
        expect(city.surface(x,z,y+HEIGHT).floor).toBe(y);
      } finally { city.dispose(); }
    }
  });

  it("only offers a conversation on the same level with an unobstructed line of sight", () => {
    const people=locateResidents(true,flat),n=people[0];
    const m=createMovement(flat);
    m.place(n.x,n.z+9,0,0,"room");
    expect(nearby(people,m.pose,flat)).toBe(n);
    expect(nearby(people,{...m.pose,grounded:false},flat)).toBeUndefined();
    expect(nearby(people,{...m.pose,y:n.y+18},flat)).toBeUndefined();
    expect(nearby(people,m.pose,(_,z)=>({...flat(),floor:Math.abs(z-n.z-4)<1 ? 36 : 12}))).toBeUndefined();
  });
});
