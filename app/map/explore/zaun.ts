import * as THREE from "three";
import { lanternsIn } from "../lanterns";
import { WORLD } from "../trail";
import { acid, mint, violet, warm } from "./ironwork";
import { freightLift } from "./lift";
import { disposeInterior } from "./rooms";
import { buildSurfaces } from "./surfaces";
import { zaunEffects } from "./zaunEffects";
import { canal, landing, streets } from "./zaunStreets";

/** Below Piltover. The lift connects two independent sets of surfaces,
 * so the sea and the aqueduct above can never catch the camera down here. */
export function undercity(small:boolean) {
  const world=new THREE.Scene(), effects=new THREE.Scene();
  const district=streets();
  world.add(district.shell,district.decorations);
  const lift=freightLift(buildSurfaces(canal.level,district.shell),landing);
  effects.add(lift.group);
  const spawn={x:WORLD.w/2,z:WORLD.h/2+68,y:lift.group.position.y};
  const fog=new THREE.FogExp2(0x235444,.0069);
  world.fog=effects.fog=fog;
  const sun=new THREE.DirectionalLight(0xffdfac);
  sun.position.set(-38,115,31);
  // Light through the railway arches. The fixed shadow frustum starts
  // below the city foundations and covers the entire length of the street.
  sun.castShadow=true;
  sun.shadow.mapSize.setScalar(small ? 1024 : 2048);
  Object.assign(sun.shadow.camera,{left:-126,right:126,top:126,bottom:-126,near:57,far:218});
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias=.116;
  sun.shadow.bias=-.00032;
  sun.shadow.radius=2;
  const ambient=new THREE.HemisphereLight(0x9bf7e9,0xc08658);
  const light=(color:number,intensity:number,x:number,y:number,z:number,range:number)=>{
    const source=new THREE.PointLight(color,intensity,range,2);
    source.position.set(x,y,z);
    world.add(source);
  };
  light(warm,690,8,34,65,58);
  light(violet,510,-25,16,6,42);
  light(mint,680,3,18,-20,61);
  light(warm,620,26,23,-60,57);
  light(acid,1120,-4,30,-84,75);
  world.add(sun,ambient);
  const key=sun.clone(),sky=ambient.clone();
  key.castShadow=false;
  effects.add(key,sky);
  const animate=zaunEffects(effects,small);
  return {
    world,effects,surface:lift.surface,descend:lift.descend,spawn,sun:sun.position,lamps:lanternsIn(world),
    update(clock:number,night:boolean,env:THREE.Texture|null,dialogue=false) {
      world.environment=env;
      world.environmentIntensity=.17;
      effects.environment=env;
      effects.environmentIntensity=.21;
      fog.color.set(night?0x124537:0x306256);
      ambient.intensity=night?.52:.83;
      sun.intensity=night?.56:1.04;
      key.intensity=sun.intensity+1.09;
      sky.intensity=ambient.intensity+.65;
      animate(clock,dialogue?world:effects);
    },
    dispose() {
      sun.shadow.dispose();
      district.dispose();
      disposeInterior(world,effects);
    },
  };
}
