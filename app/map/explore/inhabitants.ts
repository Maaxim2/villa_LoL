import * as THREE from "three";
import { WORLD } from "../trail";
import { sorcerer } from "./chemists";
import { directionDelta, type Pose } from "./movement";
import { solarGuardian, spiritWalker } from "./mountain";
import type { Champion, Neighbour } from "./residents";
import type { Surfaces } from "./surfaces";
import { captain, wanderer } from "./wayfarers";
import { costume, type Costume } from "./costume";
import { fitCaptain } from "./captain";
import { fitWanderer } from "./wanderer";
import { fitMachinist } from "./machinist";
import { footAngles, footReach } from "./undercarriage";
import { fitSorcerer } from "./sorcerer";
import { fitGuardian } from "./guardian";
import { fitWalker } from "./walker";
import type { Textures } from "./textures";

const fallback={
  MissFortune:captain, Yone:wanderer, Urgot:undefined, Veigar:sorcerer,
  Leona:solarGuardian, Udyr:spiritWalker,
};

const outfit:Record<Champion,(rig:Costume)=>void>={
  MissFortune:fitCaptain,Yone:fitWanderer,Urgot:fitMachinist,Veigar:fitSorcerer,
  Leona:fitGuardian,Udyr:fitWalker,
};

function actor(n:Neighbour,surface:Surfaces,textures:Textures) {
  // Isolate the body from the marker and contact patch for the light camera.
  const root=new THREE.Scene(), group=new THREE.Group();
  const fit=outfit[n.id], sheet=textures.get(`npc/${n.id}`);
  let detailed=false;
  function dress() {
    // The foundry finishes already carry their own colours. Keep the
    // same rig when the texture adds fine surface detail later on.
    const placeholder=fallback[n.id];
    if(!sheet.userData.ready && placeholder) return placeholder();
    const rig=costume(n.id,textures);
    fit(rig);
    detailed=true;
    return rig.finish();
  }
  function mount(figure:ReturnType<typeof dress>) {
    figure.animate(0,0,false);
    const bounds=new THREE.Box3().setFromObject(figure.root,true);
    const scale=n.height/(bounds.max.y-bounds.min.y);
    figure.root.scale.setScalar(scale);
    figure.root.position.y=-bounds.min.y*scale;
    figure.root.traverse(o=>{ if (o instanceof THREE.Mesh) o.receiveShadow=true; });
    root.add(figure.root);
    return figure.animate;
  }
  let animate=mount(dress());
  group.name=n.name;
  group.position.set(n.x-WORLD.w/2,n.y,n.z-WORLD.h/2);
  // Project the contact patch onto the actual boards, steps or snow.
  const extent=n.radius*4.2;
  const soles=n.id==="Urgot" ? footAngles.map(()=>new THREE.Vector2()) : [];
  const reach=2*root.children[0].scale.x*footReach*.001/extent;
  const geometry=new THREE.PlaneGeometry(extent,extent,12,12).rotateX(-Math.PI/2);
  const p=geometry.attributes.position;
  for(let i=0;i<p.count;i++) {
    const y=surface(n.x+p.getX(i),n.z+p.getZ(i),n.head).floor;
    p.setY(i,Math.abs(y-n.y)<2.4 ? y-n.y+.052 : 0);
  }
  const shade=new THREE.Mesh(geometry,new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,
    uniforms:{soles:{value:soles}},
    defines:soles.length ? {FEET:soles.length} : {},
    vertexShader:`
      varying vec2 at;
      void main(){
        at=uv*2.-1.;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 at;
      #ifdef FEET
        uniform vec2 soles[FEET];
      #endif
      void main(){
        float shade=.83*exp(-5.4*dot(at,at));
        #ifdef FEET
          float nearest=4.;
          for(int i=0;i<FEET;i++){
            vec2 d=at-soles[i];
            nearest=min(nearest,dot(d,d));
          }
          shade=mix(shade,1.,.72*exp(-180.*nearest)+.26*exp(-26.*nearest));
        #endif
        gl_FragColor=vec4(.002,.003,.009,shade);
        #include <colorspace_fragment>
      }`,
  }));
  const marker=new THREE.Mesh(new THREE.OctahedronGeometry(.57),new THREE.MeshBasicMaterial({color:n.tint}));
  marker.scale.y=1.5;
  group.add(root,shade,marker);
  const phase=n.x*.34;
  root.rotation.y=n.angle;
  function update(p:Pose,d:number,time:number,dt:number,bearing?:number) {
    if(!detailed && sheet.userData.ready) {
      const release=new Set<THREE.BufferGeometry | THREE.Material>();
      root.traverse(o=>{
        if(o instanceof THREE.Mesh) {
          release.add(o.geometry);
          release.add(o.material);
        }
      });
      release.forEach(item=>item.dispose());
      root.clear();
      animate=mount(dress());
    }
    const t=time+phase;
    const talking=bearing!==undefined;
    const turn=directionDelta(n.angle,talking ? bearing-.07 : Math.atan2(p.x-n.x,p.z-n.z));
    const look=turn*(1-THREE.MathUtils.smoothstep(d,14,30));
    const torso=n.angle+look*.84;
    const snap=!group.visible || !dt || talking;
    root.rotation.y+=directionDelta(root.rotation.y,torso)*(snap?1:1-Math.exp(-7*dt));
    for(let i=0;i<soles.length;i++) {
      const a=root.rotation.y+footAngles[i];
      soles[i].set(Math.sin(a)*reach,-Math.cos(a)*reach);
    }
    animate(t,look*.16,talking);
    marker.visible=!talking && d<68 && d>n.radius+11;
    marker.position.y=n.height+1.93+.26*Math.sin(t*2.7);
    marker.rotation.y=t*1.14;
    group.visible=true;
  }
  return {group,root,update};
}

/** Construct a local character only when first approaching their district.
 * The figures belong to the animated layer, never the relief-map cache. */
export function inhabitants(textures:Textures) {
  const group=new THREE.Group(), loaded=new Map<Champion,ReturnType<typeof actor>>();
  const casters:THREE.Scene[]=[];
  const range=159;
  const distance=(n:Neighbour,p:Pose)=>Math.hypot(n.x-p.x,n.z-p.z,n.y-p.y);
  // Start at the travel command, before the next render and shader setup.
  function prefetch(people:Neighbour[],p:Pose) {
    for(const n of people) if(distance(n,p)<=range) textures.get(`npc/${n.id}`);
  }
  function update(people:Neighbour[],p:Pose,surface:Surfaces,time:number,dt:number,speaker?:Neighbour,bearing?:number) {
    casters.length=0;
    for(const [id,a] of loaded) {
      if (!people.some(n=>n.id===id)) a.group.visible=false;
    }
    for (const n of people) {
      const d=distance(n,p);
      let a=loaded.get(n.id);
      if (d>range || (speaker && speaker!==n)) {
        // A short lead on foot avoids building a temporary figure just
        // before its costume arrives. Keep the distant districts unloaded.
        if(!a && !speaker && d<range+52) textures.get(`npc/${n.id}`);
        if (a) a.group.visible=false;
        continue;
      }
      if (!a) {
        a=actor(n,surface,textures);
        group.add(a.group);
        loaded.set(n.id,a);
      }
      a.update(p,d,time,dt,speaker===n ? bearing : undefined);
      if(!speaker && d<29) casters.push(a.root);
    }
  }
  return {group,update,casters,prefetch};
}
