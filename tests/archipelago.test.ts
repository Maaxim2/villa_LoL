import { describe, expect, it } from "vitest";
import { DepthTexture, LessEqualCompare, Matrix4, Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, Texture, Vector3 } from "three";
import { runningWater, streams } from "../app/map/water";
import { waveHeight, immersionAt } from "../app/map/swell";
import { soundscape } from "../app/map/explore/ambience";
import { course, discharge, spring } from "../app/map/headwaters";
import { buildSurfaces, terrainHeight } from "../app/map/explore/surfaces";
import { pagodaRoof, roofHeight, soffitHeight } from "../app/map/pagoda";
import { travellerShadow } from "../app/map/travellerShadow";
import { lightPosition } from "../app/map/explore/sky";
import { anchors, illustrated, lands, position, summit, trail, WORLD } from "../app/map/trail";
import { buildTerrain, CELL, GRID, PAD, groundY, routeElevation } from "../app/map/terrain";
import { illustratedSecrets, secrets } from "../app/map/secrets";
import { limits } from "../lib/geography";
import { ROAD } from "../lib/regions";
import { encounterSize, frameAtlas, ORBIT_RADIUS, stabiliseOrbit, trailProjection } from "../app/map/framing";
import { channels } from "../app/map/traffic";
import { MAP_SPOTS } from "../lib/collection";
import { ELO_BASE, ELO_SUMMIT } from "../lib/elo";

describe("relief of the atlas", () => {
  const terrain = buildTerrain();
  const elevation = routeElevation(terrain);
  it("measures immersion against the moving crests even at the edge of the chart",()=>{
    const eye=new Vector3();
    for (const [x,z] of [[-1440,-1160],[-494,392],[0,0],[1430,1164]]) {
      for (let i=0;i<60;i++) {
        const time=i*.15, y=waveHeight(x,z,time);
        expect(Math.abs(y)).toBeLessThan(1.6);
        expect(Math.abs(y-waveHeight(x,z,time+1/60))).toBeLessThan(.11);
        expect(immersionAt(eye.set(x,y+3,z),time)).toBeCloseTo(0);
        expect(immersionAt(eye.set(x,y,z),time)).toBeCloseTo(.5);
        expect(immersionAt(eye.set(x,y-3,z),time)).toBeCloseTo(1);
      }
    }
  });

  it("follows the coast, wind, rigging, listener orientation and dive when mixing the ambience",()=>{
    const s=streams[0],distance=s.lip+s.reach;
    const listener={x:course(s,distance).x-16,z:s.z+distance,bodyY:1,speed:0,vy:0,yaw:0,flying:false};
    const ship={x:274,z:862,heading:1,knots:22,rudder:0,blocked:false};
    const air=soundscape(terrain,listener,0,"coast",ship);
    expect(air.waterfall).toBeGreaterThan(.9);
    expect(air.fallPan).toBeGreaterThan(.7);
    expect(soundscape(terrain,{...listener,yaw:Math.PI},0,"coast",ship).fallPan).toBeCloseTo(-air.fallPan);
    const high=soundscape(terrain,{...listener,bodyY:300,flying:true,speed:93},0,"coast",ship);
    const hover=soundscape(terrain,listener,0,"coast",ship,true);
    const cruise=soundscape(terrain,{...listener,speed:148},0,"coast",ship,true);
    expect(high.motor).toBe(0);
    expect(hover.motor).toBeGreaterThan(0);
    expect(cruise.motor).toBeGreaterThan(hover.motor);
    expect(high.wind).toBeGreaterThan(air.wind*3);
    expect(high.shore+high.waterfall+high.woods).toBe(0);
    const aboard={...listener,x:ship.x,z:ship.z,bodyY:12};
    const surf=soundscape(terrain,aboard,0,"coast",ship);
    expect(surf.shore).toBeGreaterThan(.9);
    expect(surf.wake).toBeGreaterThan(.7);
    const offshore=soundscape(terrain,{...aboard,x:-690,z:-690},0,"coast",ship);
    expect(offshore).toMatchObject({sea:1,shore:0,woods:0,hull:0,wake:0});
    expect(soundscape(terrain,aboard,.5,"coast",ship).shore).toBeCloseTo(surf.shore*.5);
    const sea=soundscape(terrain,{...aboard,bodyY:-20,vy:-15},1,"coast",ship);
    expect(sea.wind+sea.shore+sea.sea+sea.waterfall+sea.wake+sea.woods).toBe(0);
    expect(sea.stroke).toBeGreaterThan(0);
    expect(soundscape(terrain,aboard,0,"zaun",ship)).toMatchObject({room:1,machinery:1,shore:0,wind:0,hull:0});
  });
  it("supports landing on a pagoda and walking beneath the raised corners",()=>{
    const world=new Scene(), roof=new Mesh(pagodaRoof(),new ShaderMaterial());
    roof.name="eaves";
    roof.scale.set(60,16,60);
    roof.position.y=30;
    world.add(roof);
    const surfaces=buildSurfaces(0,world);
    for(const [a,b] of [[0,0],[.5,.75],[.875,.875],[1,1]]) {
      const x=WORLD.w/2+a*30,z=WORLD.h/2+b*30;
      const h=roofHeight(a,b), low=soffitHeight(a,b);
      expect(surfaces(x,z,Infinity).floor).toBeCloseTo(22+h*16,1);
      expect(surfaces(x,z,10).ceiling).toBeCloseTo(22+low*16,1);
      expect(h-low).toBeGreaterThan(.08);
    }
    expect(roofHeight(1,1)).toBeGreaterThan(roofHeight(1,0));
    roof.geometry.dispose();
    roof.material.dispose();
  });

  it.each(streams)("keeps the spring at $x enclosed, with a clear channel over the cliff",s=>{
    const centre=course(s,0),vent=spring(s);
    expect(centre.level-terrainHeight(terrain,s.x,s.z)).toBeGreaterThan(2);
    expect(vent.level-terrainHeight(terrain,vent.x,vent.z)).toBeGreaterThan(2);
    for(let i=0;i<=180;i++) {
      const a=1.1+4.1*i/180;
      expect(terrainHeight(terrain,s.x+(s.radius+4)*Math.sin(a),s.z+(s.radius+4)*Math.cos(a)))
        .toBeGreaterThan(s.level);
    }
    let gap=Infinity;
    for(let d=-s.radius*.68;d<s.lip+s.reach;d+=.5) {
      const {x,level,half}=course(s,d);
      for(const f of [-.7,0,.7]) gap=Math.min(gap,level-terrainHeight(terrain,x+f*half,s.z+d,true));
    }
    expect(gap).toBeGreaterThan(0);
    const first=course(s,s.lip+s.reach*.5);
    expect(first.level).toBeGreaterThan(centre.level*.6);
    const lip=course(s,s.lip).level;
    expect(lip-course(s,s.lip+.01).level).toBeCloseTo(course(s,s.lip-.01).level-lip,4);
    const {descent,seconds}=discharge(s);
    expect(lip-descent-19.62*seconds**2).toBeCloseTo(0);
  });
  it("projects the cached SVG route and progress through the same lens as the map pins",()=>{
    const project=trailProjection(elevation);
    const camera=new OrthographicCamera(-800,800,450,-450,1,8000);
    for (const [zoom,elo] of [[1,ELO_BASE],[3.6,1427],[.78,ELO_SUMMIT]]) {
      camera.position.set(zoom*431,950,-670);
      camera.lookAt(67,50,24);
      camera.zoom=zoom;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      const {path,progress}=project(new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse),1600,900,elo);
      function point([level,x,z]:number[]) {
        const v=new Vector3(x-WORLD.w/2,elevation(level),z-WORLD.h/2).project(camera);
        return ((1+v.x)*800).toFixed(1)+","+((1-v.y)*450).toFixed(1);
      }
      const end=position(elo);
      expect(path).toBe(trail.map(point).join(" "));
      expect(progress).toBe([...trail.filter(([l])=>l<elo),[elo,end.x,end.y]].map(point).join(" "));
    }
  });
  it.each([[390,844],[844,390],[1320,720]])(
    "magnifies the portrait and limits its screen coverage at %i × %i", (w,h) => {
      for (const regions of [false,true]) {
        const sizes=[1,1.35,2,3.25,4,6,8].map(z=>encounterSize(z,w,h,regions));
        expect(sizes[0]).toBe(encounterSize(.7,w,h,regions));
        expect(sizes[3]).toBeGreaterThan(sizes[0]*2);
        for(let i=1;i<sizes.length;i++) expect(sizes[i]).toBeGreaterThan(sizes[i-1]);
        expect(sizes.at(-1)).toBeLessThanOrEqual(Math.min(216,w*.38,h*.38));
      }
    }
  );

  it("keeps the hulls clear of the shore through every turn", () => {
    for (const path of channels) {
      let highest=0;
      for(const point of path.getSpacedPoints(140)){
        for(let j=0;j<20;j++){
          const angle=Math.PI*j/10;
          const x=point.x+WORLD.w/2+15*Math.cos(angle);
          const z=point.z+WORLD.h/2+15*Math.sin(angle);
          highest=Math.max(highest,groundY(terrain,x,z));
        }
      }
      expect(highest).toBe(0);
    }
  });
  it.each([[320,390],[390,844],[844,390],[1352,750],[1920,1080],[2560,1080]])(
    "keeps the summit and the full trail in frame at %i × %i", (width,height) => {
      const top = groundY(terrain,summit.x,summit.z)+82;
      const {unitsPerPixel,centreZ,centreHeight,sin,cos} = frameAtlas(width,height,top);
      const vertical = (y:number,h:number) =>
        ((y-WORLD.h/2-centreZ)*sin - (h-centreHeight)*cos)/unitsPerPixel;
      expect(vertical(summit.z,top)).toBeGreaterThan(-height/2);
      expect(vertical(limits.south,0)).toBeLessThan(height/2);
      expect((limits.east-limits.west) / unitsPerPixel).toBeLessThanOrEqual(width+.01);
      for (const [elo,,y] of trail) expect(Math.abs(vertical(y,elevation(elo)))).toBeLessThan(height/2);
    }
  );

  it("preserves depth and bearing after repeated off-centre pinches", () => {
    const frame=frameAtlas(1280,840,290);
    const bearing=new Vector3(.3,.54,.8).normalize();
    const target=new Vector3();
    const eye=new Vector3();
    for(let i=0;i<24;i++) {
      const zoom=i%2 ? .9 : 6;
      target.set(343,75,710);
      eye.copy(target).addScaledVector(bearing,4500+i*172);
      stabiliseOrbit(eye,target,zoom,frame);
      expect(eye.distanceTo(target)).toBeCloseTo(ORBIT_RADIUS);
      expect(eye.sub(target).normalize().dot(bearing)).toBeCloseTo(1);
      if(zoom<1) {
        expect(target.x).toBe(0);
        expect(target.z).toBeCloseTo(frame.centreZ);
      }
    }
  });

  it("keeps the original and outer waterfall sheets downhill from ridge to open water", () => {
    const scene = new Scene();
    const shadows = travellerShadow(false);
    const water = runningWater(scene,terrain,new Texture(),new DepthTexture(1,1),shadows.uniforms);
    const falls = scene.children.filter((o): o is Mesh<PlaneGeometry,ShaderMaterial> =>
      o.name==="waterfall" && o instanceof Mesh && o.material.transparent && o.geometry instanceof PlaneGeometry);
    expect(falls).toHaveLength(12);
    expect(falls).toHaveLength(streams.length);
    for(const {geometry} of falls) {
      const stride = geometry.parameters.widthSegments+1;
      const p = geometry.attributes.position;
      let minDrop = Infinity;
      for(let i=0;i<stride;i++) {
        const last = p.count-stride+i;
        expect(p.getY(i)).toBeGreaterThan(15);
        for(let j=i;j<last;j+=stride) minDrop = Math.min(minDrop,p.getY(j)-p.getY(j+stride));
        expect(p.getY(last)).toBe(0);
        expect(groundY(terrain,p.getX(last)+WORLD.w/2,p.getZ(last)+WORLD.h/2)).toBe(0);
      }
      expect(minDrop).toBeGreaterThan(0);
    }
    water.dispose();
    shadows.dispose();
  });

  it("advances the ocean, waterfalls and spray on the same clock", () => {
    const scene = new Scene();
    const depth = new DepthTexture(1,1);
    const shadows = travellerShadow(true);
    const water = runningWater(scene,terrain,new Texture(),depth,shadows.uniforms);
    const ocean=scene.children[0] as Mesh<PlaneGeometry,ShaderMaterial>;
    const sea=ocean.material.uniforms;
    const overview=ocean.geometry;
    water.setSky(new Texture(),{caustics:new Texture(),slopes:new Texture()});
    expect(ocean.geometry.index!.count).toBeGreaterThan(10000);
    water.splash(274,884,3,1);
    water.animate(3.2);
    const spray=scene.getObjectByName("embruns")!;
    expect(spray.visible).toBe(true);
    expect(sea.impact.value.y).toBeCloseTo(waveHeight(274-WORLD.w/2,884-WORLD.h/2,3));
    water.animate(4.5);
    expect(spray.visible).toBe(false);
    water.setSky();
    expect(ocean.geometry).toBe(overview);
    expect(sea.tracing.value).toBe(false);
    expect(sea.shadowAtlas).toBe(shadows.uniforms.shadowAtlas);
    expect(sea.shadowAtlas.value.compareFunction).toBe(LessEqualCompare);
    expect(sea.lampPositions).toBe(shadows.uniforms.lampPositions);
    expect(sea.source.value).toEqual(lightPosition(false));
    water.setTracing(true);
    expect(sea.tracing.value).toBe(true);
    expect(sea.distances.value).toBe(depth);
    water.animate(3.25);
    water.setNight(true);
    expect(sea.source.value).toEqual(lightPosition(true));
    const wake=scene.getObjectByName("sillage")!;
    const boat={x:445,z:777,heading:.6,knots:20,rudder:0,blocked:false};
    expect(wake.visible).toBe(false);
    water.wake(boat);
    expect(wake.visible).toBe(true);
    expect(wake.position.x).toBeCloseTo(boat.x-WORLD.w/2);
    const course=wake.rotation.y;
    water.wake({...boat,knots:-6});
    expect(wake.rotation.y-course).toBeCloseTo(Math.PI);
    water.wake({...boat,knots:0});
    expect(wake.visible).toBe(false);
    for(const object of scene.children) {
      const {uniforms} = (object as Mesh<PlaneGeometry,ShaderMaterial>).material;
      expect(uniforms.elapsed.value).toBe(3.25);
      expect(uniforms.night.value).toBe(1);
    }
    water.dispose();
    shadows.dispose();
  });

  it("places the six capital terraces on separate islands", () => {
    for (const {x,y} of lands) expect(groundY(terrain,x,y)).toBeGreaterThan(15);
    for (const [x,y] of [[266,565],[450,500],[748,403],[1000,482],[1300,377]]) {
      expect(groundY(terrain,x,y)).toBe(0);
    }
  });
  it("anchors both routes to the right cities and keeps each stop on its own island", () => {
    const region=(x:number,z:number)=>lands[terrain.zone[Math.round((z+PAD)/CELL)*GRID.w+Math.round((x+PAD)/CELL)]].id;
    for (const {from,region:id} of ROAD) {
      const {x,y}=position(from);
      expect(lands.find(l=>l.id===id)).toMatchObject({x,y});
      expect(region(x,y)).toBe(id);
      const old=illustrated.position(from);
      expect(illustrated.lands.find(l=>l.id===id)).toMatchObject(old);
      expect(Math.hypot(x-old.x,y-old.y)).toBeGreaterThan(350);
    }
    for(const spot of MAP_SPOTS) {
      const {x,y}=position(spot.elo);
      expect(region(x,y),spot.name).toBe(spot.region);
    }
    for(const [,x,y] of illustrated.trail) expect(x>=0 && x<=WORLD.w && y>=0 && y<=WORLD.h).toBe(true);
    for(const {x,y} of Object.values(illustratedSecrets)) expect(x>=0 && x<=WORLD.w && y>=0 && y<=WORLD.h).toBe(true);
  });
  it("keeps all stops and endpoints exactly on the projected trail", () => {
    for (const elo of [ELO_BASE, ...MAP_SPOTS.map(s=>s.elo), ELO_SUMMIT]) {
      const {x,y} = position(elo);
      expect(anchors).toContainEqual([elo,x,y]);
      const h = groundY(terrain,x,y);
      expect(h, String(elo)).toBeGreaterThan(0);
      expect(elevation(elo)).toBeCloseTo(h);
    }
    for (const [elo,x,y] of trail) {
      expect(x>=limits.west && x<=limits.east && y>=limits.north && y<=limits.south).toBe(true);
      expect(Number.isFinite(elevation(elo))).toBe(true);
    }
    expect(elevation(ELO_SUMMIT + 1)).toBe(elevation(ELO_SUMMIT));
    expect(elevation(ELO_BASE - 1)).toBe(elevation(ELO_BASE));
  });
  it("puts the galleon in the bay and the hidden objects on their islands", () => {
    for (const [id,{x,y}] of Object.entries(secrets)) {
      if (id === "ship") expect(groundY(terrain,x,y)).toBe(0);
      else expect(groundY(terrain,x,y),id).toBeGreaterThan(0);
    }
  });
});
