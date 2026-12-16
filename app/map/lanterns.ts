import * as THREE from "three";
import { HEIGHT } from "./explore/movement";

type Lantern = { position: THREE.Vector3; color: THREE.Color };
const white=new THREE.Color(0xffffff);

// Keep the centres of the actual lamps when their glass is batched together
// with other emissive details (windows, jewels, bottles, etc.).
export function addLantern(owner:THREE.Object3D, x:number, y:number, z:number, color:THREE.Color) {
  const lamps:Lantern[] = owner.userData.lanterns ??= [];
  lamps.push({position:new THREE.Vector3(x,y,z),color});
}

export function lanternsIn(world:THREE.Object3D) {
  const sources:(Lantern & {distance:number})[]=[];
  world.traverseVisible(object=>{
    const lamps:Lantern[] | undefined=object.userData.lanterns;
    if (!lamps) return;
    object.updateWorldMatrix(true,false);
    for (const {position,color} of lamps) {
      const tint=color.clone().multiplyScalar(1/Math.max(.001,color.r,color.g,color.b)).lerp(white,.065);
      sources.push({position:position.clone().applyMatrix4(object.matrixWorld),color:tint,distance:0});
    }
  });
  return sources;
}

// Only the two nearest lamps need physical lights in the animated layer.
// The ray pass shades the scenery from the same sources, including lamps
// just behind the camera. The budget stays fixed as the cities grow.
export const lampBudget=(small:boolean)=>small ? 6 : 10;
export const lampRange=28;
export function travellerLighting(body:THREE.Scene, group:THREE.Group, small:boolean, casters:THREE.Scene[]=[]) {
  const lights=[new THREE.PointLight(),new THREE.PointLight()];
  group.add(...lights);
  const center=new THREE.Vector3(), lastPosition=new THREE.Vector3();
  const lamps:Lantern[]=[];
  const pool=Array.from({length:lampBudget(small)},()=>({position:new THREE.Vector3(),color:new THREE.Color()}));
  const {smoothstep}=THREE.MathUtils;
  let previous:ReturnType<typeof lanternsIn> | undefined, previousStrength=-1;
  // Fade a light before another takes its slot. Otherwise a single step
  // between two lanterns can move an entire pool of light across the quay.
  function weight(i:number,slots:number) {
    if(!lamps[i]) return 0;
    const next=lamps[slots];
    if(!next) return 1;
    return smoothstep(next.position.distanceTo(center)-lamps[i].position.distanceTo(center),0,3.5);
  }
  function update(sources:ReturnType<typeof lanternsIn> | undefined, strength:number) {
    if (previous===sources && strength===previousStrength && lastPosition.equals(body.position)) return;
    previous=sources;
    previousStrength=strength;
    lastPosition.copy(body.position);
    lamps.length=0;
    center.copy(body.position);
    center.y+=HEIGHT*.5;
    if (sources) {
      for (const lamp of sources) lamp.distance=lamp.position.distanceTo(center);
      sources.sort((a,b)=>a.distance-b.distance);
      const edge=THREE.MathUtils.clamp(sources[pool.length]?.distance ?? Infinity,lampRange,146);
      for (let i=0;i<Math.min(sources.length,pool.length);i++) {
        const lamp=sources[i];
        if(lamp.distance>=edge) break;
        const weight=1-smoothstep(lamp.distance,edge*.72,edge);
        pool[i].position.copy(lamp.position);
        pool[i].color.copy(lamp.color).multiplyScalar(strength*weight);
        lamps.push(pool[i]);
      }
    }
    lights.forEach((light,i)=>{
      light.visible=!!sources;
      const lamp=lamps[i];
      light.intensity=112*weight(i,lights.length);
      light.distance=lampRange;
      if (lamp) {
        light.position.copy(lamp.position);
        light.color.copy(lamp.color);
      }
    });
  }
  return {body,center,lamps,update,casters,weight};
}
export type TravellerLighting=ReturnType<typeof travellerLighting>;
