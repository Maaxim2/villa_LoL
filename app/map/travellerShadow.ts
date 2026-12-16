import * as THREE from "three";
import { lampBudget, lampRange, type TravellerLighting } from "./lanterns";

// Both the opaque ray pass and the animated ocean use these view-space
// lights. Moving water can reuse the most recent depth tiles.
function localLightUniforms(small:boolean) {
  // WebGL validates shadow samplers even when the RT branch is disabled.
  // Keep the full atlas off the GPU until the first traveller shadow.
  const empty=new THREE.DepthTexture(1,1);
  empty.compareFunction=THREE.LessEqualCompare;
  empty.needsUpdate=true;
  return {
    lampCount:{value:0},
    lampPositions:{value:Array.from({length:lampBudget(small)},()=>new THREE.Vector3())},
    lampColors:{value:Array.from({length:lampBudget(small)},()=>new THREE.Color())},
    shadowAtlas:{value:empty},
    shadowViews:{value:[new THREE.Matrix4(),new THREE.Matrix4(),new THREE.Matrix4()]},
    shadowCount:{value:0},
    shadowWeight:{value:new THREE.Vector3(1,0,0)},
  };
}
export type LocalLightUniforms=ReturnType<typeof localLightUniforms>;

/** The first tile projects the player and nearby characters onto the
 * cached scenery. The optional ray pass adds two close lantern views. */
export function travellerShadow(small:boolean) {
  const size=small ? 160 : 320;
  const depth=new THREE.DepthTexture(size*3,size);
  depth.compareFunction=THREE.LessEqualCompare;
  depth.magFilter=depth.minFilter=THREE.LinearFilter;
  const atlas=new THREE.WebGLRenderTarget(size*3,size,{depthTexture:depth});
  atlas.scissorTest=true;
  const material=new THREE.MeshDepthMaterial({side:THREE.DoubleSide,colorWrite:false});
  const distant=new THREE.OrthographicCamera(-19,19,19,-19,.1,76);
  const local=new THREE.PerspectiveCamera(90,1,.18,lampRange);
  const uniforms=localLightUniforms(small);
  const empty=uniforms.shadowAtlas.value;
  function draw(renderer:THREE.WebGLRenderer,camera:THREE.Camera,sun:THREE.Vector3,hero?:TravellerLighting,localShadows=true) {
    uniforms.shadowCount.value=uniforms.lampCount.value=0;
    if(!hero) return;
    const {body,center,lamps,casters}=hero;
    uniforms.lampCount.value=lamps.length;
    lamps.forEach((lamp,i)=>{
      uniforms.lampPositions.value[i].copy(lamp.position).applyMatrix4(camera.matrixWorldInverse);
      uniforms.lampColors.value[i].copy(lamp.color);
    });
    const previous=body.overrideMaterial,clear=renderer.autoClear;
    body.overrideMaterial=material;
    function tile(light:THREE.Camera) {
      const i=uniforms.shadowCount.value++;
      light.lookAt(center);
      atlas.viewport.set(i*size,0,size,size);
      atlas.scissor.copy(atlas.viewport);
      renderer.setRenderTarget(atlas);
      renderer.render(body,light);
      if(i===0) {
        renderer.autoClear=false;
        for(const actor of casters) {
          const before=actor.overrideMaterial;
          actor.overrideMaterial=material;
          try {
            actor.updateWorldMatrix(true,false);
            renderer.render(actor,light);
          } finally {
            actor.overrideMaterial=before;
          }
        }
        renderer.autoClear=clear;
      }
      uniforms.shadowViews.value[i].multiplyMatrices(light.projectionMatrix,light.matrixWorldInverse)
        .multiply(camera.matrixWorld);
    }
    try {
      distant.position.copy(sun).setLength(31).add(center);
      tile(distant);
      for (let i=0;localShadows && i<Math.min(2,lamps.length);i++) {
        const {position}=lamps[i];
        const distance=position.distanceTo(center);
        if (distance>=lampRange) break;
        const weight=hero.weight(i,2)*(1-THREE.MathUtils.smoothstep(distance,lampRange-5,lampRange));
        if(weight<.001) break;
        uniforms.shadowWeight.value.setComponent(i+1,weight);
        local.position.copy(position);
        local.fov=2*THREE.MathUtils.radToDeg(Math.atan2(7,Math.max(1.5,distance-2)));
        local.updateProjectionMatrix();
        tile(local);
      }
      uniforms.shadowAtlas.value=depth;
    } finally {
      body.overrideMaterial=previous;
      renderer.autoClear=clear;
    }
  }
  return {uniforms,draw,dispose(){empty.dispose();atlas.dispose();material.dispose();}};
}

export const travellerOcclusion = `
  uniform highp sampler2DShadow shadowAtlas;
  uniform mat4 shadowViews[3];
  uniform int shadowCount;
  uniform vec3 shadowWeight;
  float travellerShade(vec3 p,int i) {
    if(i>=shadowCount) return 0.;
    vec4 clip=shadowViews[i]*vec4(p,1.);
    if(clip.w<=0. || any(greaterThan(abs(clip.xyz),vec3(clip.w)))) return 0.;
    vec3 uvz=.5+.5*clip.xyz/clip.w;
    float edge=max(abs(uvz.x-.5),abs(uvz.y-.5));
    uvz.x=(uvz.x+float(i))/3.;
    float shade=1.-texture(shadowAtlas,uvz);
    if(i==0) shade*=1.-smoothstep(.48,.97,uvz.z);
    return shadowWeight[i]*shade*(1.-smoothstep(.45,.495,edge));
  }
`;
