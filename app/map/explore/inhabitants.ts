import * as THREE from "three";
import { WORLD } from "../trail";
import { machinist, sorcerer } from "./chemists";
import { directionDelta, type Pose } from "./movement";
import { solarGuardian, spiritWalker } from "./mountain";
import type { Champion, Neighbour } from "./residents";
import type { Surfaces } from "./surfaces";
import { captain, wanderer } from "./wayfarers";

const build={
  MissFortune:captain, Yone:wanderer, Urgot:machinist, Veigar:sorcerer,
  Leona:solarGuardian, Udyr:spiritWalker,
};

function actor(n:Neighbour,surface:Surfaces) {
  const {root,animate}=build[n.id](), group=new THREE.Group();
  animate(0,0,false);
  const bounds=new THREE.Box3().setFromObject(root,true);
  root.scale.setScalar(n.height/(bounds.max.y-bounds.min.y));
  root.position.y=-bounds.min.y*root.scale.y;
  root.traverse(o=>{ if (o instanceof THREE.Mesh) o.receiveShadow=true; });
  group.name=n.name;
  group.position.set(n.x-WORLD.w/2,n.y,n.z-WORLD.h/2);
  // Project the contact patch onto the actual boards, steps or snow.
  const extent=n.radius*4.2;
  const geometry=new THREE.PlaneGeometry(extent,extent,12,12).rotateX(-Math.PI/2);
  const p=geometry.attributes.position;
  for(let i=0;i<p.count;i++) {
    const y=surface(n.x+p.getX(i),n.z+p.getZ(i),n.head).floor;
    p.setY(i,Math.abs(y-n.y)<2.4 ? y-n.y+.052 : 0);
  }
  const shade=new THREE.Mesh(geometry,new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,
    vertexShader:`
      varying vec2 at;
      void main(){
        at=uv*2.-1.;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 at;
      void main(){
        gl_FragColor=vec4(.002,.003,.009,.83*exp(-5.4*dot(at,at)));
        #include <colorspace_fragment>
      }`,
  }));
  const marker=new THREE.Mesh(new THREE.OctahedronGeometry(.57),new THREE.MeshBasicMaterial({color:n.tint}));
  marker.scale.y=1.5;
  group.add(root,shade,marker);
  const phase=n.x*.34;
  root.rotation.y=n.angle;
  function update(p:Pose,d:number,time:number,dt:number,bearing?:number) {
    const t=time+phase;
    const talking=bearing!==undefined;
    const turn=directionDelta(n.angle,talking ? bearing-.17 : Math.atan2(p.x-n.x,p.z-n.z));
    const look=turn*(1-THREE.MathUtils.smoothstep(d,14,30));
    const torso=n.angle+look*.84;
    const snap=!group.visible || !dt || talking;
    root.rotation.y+=directionDelta(root.rotation.y,torso)*(snap?1:1-Math.exp(-7*dt));
    animate(t,look*.16,talking);
    marker.visible=!talking && d<68 && d>n.radius+11;
    marker.position.y=n.height+1.93+.26*Math.sin(t*2.7);
    marker.rotation.y=t*1.14;
    group.visible=true;
  }
  return {group,update};
}

/** Construct a local character only when first approaching their district.
 * The figures belong to the animated layer, never the relief-map cache. */
export function inhabitants() {
  const group=new THREE.Group(), loaded=new Map<Champion,ReturnType<typeof actor>>();
  function update(people:Neighbour[],p:Pose,surface:Surfaces,time:number,dt:number,speaker?:Neighbour,bearing?:number) {
    for(const [id,a] of loaded) {
      if (!people.some(n=>n.id===id)) a.group.visible=false;
    }
    for (const n of people) {
      const d=Math.hypot(n.x-p.x,n.z-p.z,n.y-p.y);
      let a=loaded.get(n.id);
      if (d>159 || (speaker && speaker!==n)) {
        if (a) a.group.visible=false;
        continue;
      }
      if (!a) {
        a=actor(n,surface);
        group.add(a.group);
        loaded.set(n.id,a);
      }
      a.update(p,d,time,dt,speaker===n ? bearing : undefined);
    }
  }
  return {group,update};
}
