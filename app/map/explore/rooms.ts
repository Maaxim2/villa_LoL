import * as THREE from "three";
import { atelier, type BuildingRegion, type Finish } from "../architecture";
import { mulberry32 } from "../terrain";
import { WORLD } from "../trail";
import { lanternsIn } from "../lanterns";
import { portal, type Door } from "./doorways";
import { furnish } from "./halls";
import { hangingLantern, roseWindow } from "./roomDecor";
import { buildSurfaces } from "./surfaces";

type Style = {floor:Finish;wall:Finish;trim:Finish;rug:Finish;glass:number;light:number};
const styles:Record<BuildingRegion,Style> = {
  bilgewater:{floor:"timber",wall:"stone",trim:"timber",rug:"red",glass:0x29b0d1,light:0xff9b45},
  ionia:{floor:"timber",wall:"jade",trim:"red",rug:"plum",glass:0xff95ae,light:0xffad81},
  demacia:{floor:"limestone",wall:"limestone",trim:"ivory",rug:"navy",glass:0x347cff,light:0xffdf8f},
  noxus:{floor:"slate",wall:"slate",trim:"iron",rug:"red",glass:0xff4218,light:0xff621c},
  piltover:{floor:"brick",wall:"stone",trim:"brass",rug:"navy",glass:0x1afed8,light:0x62fcff},
  targon:{floor:"stone",wall:"slate",trim:"limestone",rug:"plum",glass:0x885dff,light:0x8bc1ff},
};
const floorY=2;

// Interior scenes borrow the textured district finishes and environment.
// The traveller is reparented outside before this is called.
export function disposeInterior(...layers:THREE.Scene[]) {
  const objects=new Set<THREE.BufferGeometry | THREE.Material | THREE.InstancedMesh>();
  for (const layer of layers) layer.traverse(o=>{
    if (!(o instanceof THREE.Mesh || o instanceof THREE.Points)) return;
    objects.add(o.geometry);
    if (!o.material.map) objects.add(o.material);
    if (o instanceof THREE.InstancedMesh) objects.add(o);
  });
  objects.forEach(o=>o.dispose());
}

function motes(region:BuildingRegion,accent:number) {
  const rand=mulberry32(7359);
  const buffer=new THREE.BufferGeometry();
  buffer.setAttribute("position",new THREE.Float32BufferAttribute(Array.from({length:3*277},()=>rand()),3));
  const falling=region==="ionia";
  const particles=new THREE.Points(buffer,new THREE.ShaderMaterial({
    transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,
    uniforms:{seconds:{value:0},tint:{value:new THREE.Color(accent)},falling:{value:falling}},
    vertexShader:`
      uniform float seconds;
      uniform bool falling;
      varying float strength;
      void main(){
        float phase=fract(position.y+seconds*(falling?-.065:.042));
        float a=seconds+position.x*16.;
        vec3 p=vec3((position.x-.5)*53.+2.6*sin(a),phase*24.+3.,(position.z-.5)*67.+cos(a));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        gl_PointSize=clamp((falling?207.:106.)/gl_Position.w,1.,11.);
        strength=sin(phase*3.14159)*(.53+.33*cos(seconds*2.+position.z*471.));
      }`,
    fragmentShader:`
      uniform vec3 tint;
      varying float strength;
      void main(){
        gl_FragColor=vec4(tint,strength*(1.-smoothstep(.025,.49,length(gl_PointCoord-.5))));
        #include <colorspace_fragment>
      }`,
  }));
  particles.frustumCulled=false;
  return particles;
}

/** One room is resident at a time. It uses a local coordinate system and
 * the same collision index, camera and hero as the surrounding district. */
export function interior(door:Door) {
  const world=new THREE.Scene(), effects=new THREE.Scene();
  const town=atelier([]),{put,drum}=town,decor=new THREE.Group(),motion=new THREE.Group();
  const style=styles[door.region];
  const w=door.principal?37:25,d=door.principal?54:38,h=door.principal?39:28;
  const cool=door.region==="piltover" || door.region==="targon";
  const vaulted=door.region==="demacia" || door.region==="targon" || door.region==="noxus";
  const fire=door.region==="noxus";

  // Solid shell. All interior heights are measured above the floor.
  put("wall",style.floor,0,-2,0,w*2+4,2,d*2+4);
  put("wall",style.trim,0,h,0,w*2+4,1.3,d*2+4);
  for(const s of [-1,1]) {
    put("wall",style.wall,s*(w+1),0,0,2,h,d*2);
    put("wall",style.wall,0,0,s*(d+1),2*w+4,h,2);
    for(const level of [0,h*.78,h-2.6]) {
      put("wall",style.trim,s*(w-.61),level,0,1.29,1.74,2*d);
      put("wall",style.trim,0,level,s*(d-.61),2*w,1.74,1.29);
      put("wall","gold",0,level+1.6,s*(d-.71),2*w,.22,1.53);
    }
    // Framed lights, pillars and rails on both sides.
    for(let i=0;i<5;i++) {
      const z=(i-2)*d*.41,x=s*(w-1.42);
      put("arch",style.trim,x,3,z,14,h*.65,1.92,Math.PI/2);
      put("wall",cool?"ice":fire?"fire":"amber",x+s*.76,4,z,.47,h*.51,10.8);
      for(const u of [-3,0,3]) put("wall","brass",x,4,z+u,.47,h*.58,.44);
      for(const t of [.18,.36]) put("wall","brass",x,h*t+4,z,.48,.46,11.3);
      if (i===4) continue;
      const X=s*(w-8),Z=z+d*.205;
      drum(style.trim,X,0,Z,1.81,h);
      put("wall",style.trim,X,0,Z,5.2,2.1,5.2);
      for(const y of [2.1,3.21,h-7,h-4]) drum("brass",X,y,Z,2.37,.68);
      hangingLantern(town,s*(w-11.3),h*.39,Z,h,cool?"ice":fire?"fire":"amber");
      if (vaulted) {
        put("wall",style.rug,X,h*.4,Z+2.35,5.2,h*.33,.18);
        put("jewel","gold",X,h*.43,Z+2.58,2.97,h*.21,.48);
        put("jewel",style.rug,X,h*.46,Z+2.76,1.68,h*.15,.35);
      }
    }
  }
  for(const t of [-1.5,-.5,.5,1.5]) {
    const z=t*d*.41;
    put("wall",style.trim,0,h-2.25,z,w*2,2.25,2.9);
    if(vaulted) {
      put("arch",style.trim,0,0,z,2*w-12,h-1,2.4);
      put("rib","brass",0,h*.48,z+1.43,(w-6)*1.58,h*.396,45);
    }
  }
  // An inlaid carpet running from the entrance between the side aisles.
  if (door.region!=="bilgewater" && !fire && door.region!=="piltover") {
    const length=d*1.17, center=d*.35;
    put("wall",style.rug,0,0,center,12,.082,length);
    for(const s of [-1,1]) for(const u of [4.93,5.61]) put("wall","gold",u*s,.08,center,.14,.026,length);
    for(let j=0;j<7;j++) {
      const z=center+(j-3)*length/7;
      put("wall","brass",0,.083,z,3.75,.026,3.75,Math.PI/4);
      put("wall",style.rug,0,.112,z,3.3,.026,3.3,Math.PI/4);
      put("wall","gold",0,.14,z,1.36,.026,1.36,Math.PI/4);
      for(const s of [-1,1]) put("wall","gold",s*3.69,.105,z,.72,.035,.72,Math.PI/4);
    }
  }
  const exit=new THREE.Group();
  exit.add(...portal());
  exit.position.set(0,0,d-.62);
  exit.rotation.y=Math.PI;
  exit.scale.setScalar(1.22);
  if (!fire && door.region!=="targon" && door.region!=="bilgewater") {
    const rose=roseWindow(style.glass);
    rose.position.set(0,h*.62,-d+1.32);
    rose.scale.setScalar(h/37);
    decor.add(rose);
  }
  furnish({town,decor,motion,w,d,h,door});
  const shell=town.finish();
  shell.add(exit);
  shell.position.y=decor.position.y=motion.position.y=floorY;
  const spark=motes(door.region,style.light);
  world.add(shell,decor);
  effects.add(motion,spark);

  const sun=new THREE.DirectionalLight(0xffecc9,1.16);
  sun.position.set(-w,h*.87,d*.4);
  const ambient=new THREE.HemisphereLight(0xc0e2ff,0xd18c66);
  const fillLights=[
    new THREE.PointLight(style.light,485,72,2),
    new THREE.PointLight(style.light,425,65,2),
    new THREE.PointLight(fire?0xff5421:0xffc779,310,64,2),
  ];
  fillLights[0].position.set(0,16,-d*.61);
  fillLights[1].position.set(9,17,5);
  fillLights[2].position.set(-12,13,d*.53);
  world.add(sun,ambient,...fillLights);
  const heroKey=sun.clone(),heroSky=ambient.clone();
  effects.add(heroKey,heroSky);
  const surface=buildSurfaces(floorY,shell);
  const spawn={x:WORLD.w/2,z:WORLD.h/2+d-31,y:floorY};
  return {
    world,effects,surface,spawn,sun:sun.position,lamps:lanternsIn(world),
    update(clock:number,night:boolean,env:THREE.Texture|null) {
      world.environment=env;
      world.environmentIntensity=.17;
      effects.environment=env;
      effects.environmentIntensity=.19;
      ambient.intensity=night ? .49 : .72;
      sun.intensity=night ? .43 : 1;
      sun.color.set(night?0xa9d9ff:0xffecd4);
      heroKey.color.copy(sun.color);
      heroKey.intensity=sun.intensity+1;
      heroSky.intensity=night ? .97 : 1.28;
      for (const piece of motion.children) {
        if (piece.userData.rate) piece.rotation.z=clock*piece.userData.rate;
        else piece.rotation.y=clock*.53;
      }
      spark.material.uniforms.seconds.value=clock;
    },
    dispose() { disposeInterior(world,effects); },
  };
}
