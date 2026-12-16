import * as THREE from "three";
import { WORLD } from "../trail";
import { HEIGHT, type Pose } from "./movement";

export const shadowSpan=(small:boolean)=>small?104:156;

/** A translation by whole shadow texels keeps the projected sample grid
 * fixed on the masonry, even as the directional light changes origin. */
export function snapShadow(target:THREE.Vector3,focus:THREE.Vector3,light:THREE.Vector3,texel:number) {
  const x=new THREE.Vector3(light.z,0,-light.x).normalize();
  const y=new THREE.Vector3().crossVectors(light,x).normalize();
  target.copy(focus);
  for(const axis of [x,y]) {
    const d=focus.dot(axis);
    target.addScaledVector(axis,Math.round(d/texel)*texel-d);
  }
}

/** Centre the falloff on the traveller, not the spring arm or the last
 * shadow capture. Even just before a refresh (23% of the half-width), all
 * contributing samples are inside the map. Interiors have fixed lights. */
export function streetShadows(small:boolean) {
  const focus=new THREE.Vector3(), eye=new THREE.Vector4();
  const span=shadowSpan(small);
  function update(p:Pose,camera:THREE.Camera) {
    focus.set(p.x-WORLD.w/2,p.bodyY+HEIGHT*.5,p.z-WORLD.h/2);
    eye.set(focus.x,focus.y,focus.z,1).applyMatrix4(camera.matrixWorldInverse);
    eye.w=p.indoors ? 0 : 1/(span*.75)**2;
  }
  function apply(material:THREE.Material) {
    const compile=material.onBeforeCompile, key=material.customProgramCacheKey();
    material.customProgramCacheKey=()=>key+"-street";
    material.onBeforeCompile=function(shader,renderer) {
      compile.call(this,shader,renderer);
      shader.uniforms.streetFocus={value:eye};
      const lights=THREE.ShaderChunk.lights_fragment_begin
        // The first loop handles point lights. Outside a lantern's radius
        // its contribution is zero, including glossy reflections.
        .replace("RE_Direct( directLight,", "if ( directLight.visible ) RE_Direct( directLight,")
        .replace("directionalLightShadow.shadowIntensity","directionalLightShadow.shadowIntensity * coverage")
        .replace("receiveShadow ) ? getShadow( directionalShadowMap","receiveShadow && coverage > 0. ) ? getShadow( directionalShadowMap");
      shader.fragmentShader="uniform vec4 streetFocus;\n"+shader.fragmentShader
        .replace("#include <lights_fragment_begin>",`
          vec3 fromFocus=vViewPosition+streetFocus.xyz;
          float coverage=1.-smoothstep(.33,1.,dot(fromFocus,fromFocus)*streetFocus.w);
          ${lights}
        `);
    };
  }
  return {focus,update,apply};
}
