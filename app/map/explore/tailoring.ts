import * as THREE from "three";
import { packedRelief, type Textures } from "./textures";

export function dyes() {
  return { main: new THREE.Color(), trim: new THREE.Color(), enabled: { value: false } };
}
type Dyes = ReturnType<typeof dyes>;

/** Use the existing palette to distinguish the brass bindings, leather
 * boots and woven clothing within a single draw call. */
export function travelClothes(textures:Textures, dye: Dyes) {
  const material=new THREE.MeshStandardMaterial({
    vertexColors:true,map:textures.get("linen"),normalMap:textures.get("linen-nr"),
    roughness:.74,metalness:.08,side:THREE.DoubleSide,
  });
  const hide=textures.get("leather"), hideNR=textures.get("leather-nr");
  const plate=textures.get("metal"), plateNR=textures.get("metal-nr");
  material.onBeforeCompile=shader=>{
    shader.uniforms.personalised=dye.enabled;
    shader.uniforms.mainDye={value:dye.main};
    shader.uniforms.trimDye={value:dye.trim};
    shader.uniforms.hideColor={value:hide};
    shader.uniforms.hideRelief={value:hideNR};
    shader.uniforms.plateColor={value:plate};
    shader.uniforms.plateRelief={value:plateNR};
    shader.vertexShader=shader.vertexShader.replace("#include <uv_vertex>",`
      #include <uv_vertex>
      vMapUv=vec2(position.x+.65*position.z,position.y+.35*position.z)*1.62;
      vNormalMapUv=vMapUv;
    `);
    shader.fragmentShader=`
      uniform sampler2D hideColor, hideRelief, plateColor, plateRelief;
      uniform bool personalised;
      uniform vec3 mainDye, trimDye;
    `+shader.fragmentShader
      .replace("#include <color_fragment>",`
        // Dye only the original cobalt and turquoise cloth. Keep the
        // reflectance of the leather, brass bindings and jewels intact.
        if (personalised && vColor.b > vColor.r+.021 && vColor.r < .04) {
          diffuseColor.rgb *= vColor.g > .17 ? trimDye : mainDye*(.23+vColor.b*1.9);
        } else {
          #include <color_fragment>
        }
      `)
      .replace("#include <map_fragment>",`
        float brass=step(.7,vColor.r)*step(.32,vColor.g)*(1.-step(.4,vColor.b));
        float boot=step(.042,vColor.r)*(1.-step(.3,vColor.r))*step(vColor.g,vColor.r);
        // Both maps use the same local weave coordinates. Take gradients
        // before selecting a fabric to keep filtering across fine seams.
        vec2 dx=dFdx(vMapUv), dy=dFdy(vMapUv);
        vec3 dyed, detail;
        if(brass>0.) {
          dyed=textureGrad(plateColor,vMapUv,dx,dy).rgb;
          detail=textureGrad(plateRelief,vMapUv,dx,dy).rgb;
        } else if(boot>0.) {
          dyed=textureGrad(hideColor,vMapUv,dx,dy).rgb;
          detail=textureGrad(hideRelief,vMapUv,dx,dy).rgb;
        } else {
          dyed=textureGrad(map,vMapUv,dx,dy).rgb;
          detail=textureGrad(normalMap,vMapUv,dx,dy).rgb;
        }
        diffuseColor.rgb*=clamp(dyed*3.1-.33,.17,2.);
      `)
      .replace("#include <roughnessmap_fragment>",`
        float roughnessFactor=clamp(roughness-.14*boot-.43*brass+.58*(detail.b-.7),.21,1.);
      `)
      .replace("#include <metalnessmap_fragment>",`
        float metalnessFactor=metalness+.52*brass;
      `)
      .replace("#include <opaque_fragment>",`
        vec3 eye=normalize(vViewPosition);
        vec3 key=normalize(vec3(-.72,.87,.41));
        float lit=max(0.,dot(normal,key));
        float spec=pow(max(0.,dot(normal,normalize(eye+key))),mix(86.,8.,roughnessFactor));
        float rim=pow(1.-clamp(dot(eye,normal),0.,1.),3.);
        outgoingLight+=diffuseColor.rgb*(.18+lit*.48);
        outgoingLight+=mix(vec3(.028),vec3(.8,.62,.4),brass)*spec;
        outgoingLight+=vec3(.039,.063,.087)*rim*(1.+brass);
        #include <opaque_fragment>
      `);
    packedRelief(shader);
  };
  return material;
}

/** Fixed UVs follow the moving fabric, including its jacquard weave. */
export function embroideredSilk(map:THREE.Texture,textures:Textures,dye:Dyes) {
  const material=new THREE.MeshStandardMaterial({
    map,normalMap:textures.get("damask-nr"),normalScale:new THREE.Vector2(.77,.77),
    roughness:.76,side:THREE.DoubleSide,
  });
  const jacquard=textures.get("damask");
  material.onBeforeCompile=shader=>{
    shader.uniforms.personalised=dye.enabled;
    shader.uniforms.mainDye={value:dye.main};
    shader.uniforms.jacquard={value:jacquard};
    shader.vertexShader=shader.vertexShader.replace("#include <uv_vertex>",`
      #include <uv_vertex>
      vNormalMapUv=uv*vec2(1.38,2.1);
    `);
    packedRelief(shader);
    shader.fragmentShader="uniform sampler2D jacquard; uniform bool personalised; uniform vec3 mainDye;\n"+shader.fragmentShader
      .replace("#include <map_fragment>",`
        #include <map_fragment>
        float braid=smoothstep(.15,.83,diffuseColor.r);
        if(personalised) {
          float satin=clamp(dot(diffuseColor.rgb,vec3(.3,1.9,1.45)),.08,1.45);
          diffuseColor.rgb=mix(mainDye*satin,diffuseColor.rgb,braid);
        }
        float weave=texture2D(jacquard,vNormalMapUv).g;
        diffuseColor.rgb*=clamp(weave*3.2-.41,.42,1.45);
      `)
      .replace("#include <metalnessmap_fragment>",`
        float metalnessFactor=braid*.29;
        roughnessFactor*=1.-braid*.57;
      `)
      .replace("#include <opaque_fragment>",`
        float lit=max(dot(normal,normalize(vec3(-.76,.49,.5))),0.);
        float edge=pow(1.-abs(dot(normal,normalize(vViewPosition))),3.);
        outgoingLight+=diffuseColor.rgb*(.16+.58*lit+.16*braid);
        outgoingLight+=vec3(.016,.039,.079)*edge;
        outgoingLight/=1.+.39*outgoingLight;
        #include <opaque_fragment>
      `);
  };
  return material;
}
