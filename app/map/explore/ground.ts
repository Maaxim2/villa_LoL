import * as THREE from "three";
import type { Textures } from "./textures";

/** Weights come from the same slopes and tidal line as the relief colours.
 * Project onto all three axes for vertical rock faces. On deposits, blend
 * albedo and surface gradients together so light follows the same seams. */
export function groundMaterial(textures:Textures,boulder=false) {
  const material=new THREE.MeshStandardMaterial({vertexColors:!boulder,roughness:.89});
  const scans=["rock","grass","snow","sand"] as const;
  const maps=scans.map(name=>[textures.get(name),textures.get(`${name}-nr`)]);
  material.customProgramCacheKey=()=>boulder?"outcrops":"islands";
  material.onBeforeCompile=shader=>{
    const params="varying vec3 groundPos, groundNormal, cover;\n";
    shader.vertexShader=params+"attribute vec3 groundCover;\n"+shader.vertexShader.replace("#include <begin_vertex>",boulder?`
      #include <begin_vertex>
      mat3 frame=mat3(instanceMatrix);
      vec3 stretch=vec3(dot(frame[0],frame[0]),dot(frame[1],frame[1]),dot(frame[2],frame[2]));
      groundNormal=normalize(frame*(normal/max(stretch,vec3(.0001))));
      groundPos=(instanceMatrix*vec4(position,1.)).xyz;
      cover=vec3(0.,0.,step(.6,instanceColor.b));
    `:`
      #include <begin_vertex>
      groundPos=position;
      groundNormal=normal;
      cover=groundCover;
    `);
    for(const [i,name] of scans.entries()) {
      shader.uniforms[name+"Color"]={value:maps[i][0]};
      shader.uniforms[name+"NR"]={value:maps[i][1]};
    }
    shader.fragmentShader=params+`
      uniform sampler2D rockColor, grassColor, snowColor, sandColor;
      uniform sampler2D rockNR, grassNR, snowNR, sandNR;
    `+shader.fragmentShader
      .replace("#include <map_fragment>",`
        vec3 n=normalize(groundNormal);
        vec3 w=pow(abs(n),vec3(5.));
        w/=max(.001,w.x+w.y+w.z);
        vec3 p=groundPos/${boulder?"12.":"23."};
        vec3 stone=texture2D(rockColor,p.zy).rgb*w.x
          +texture2D(rockColor,p.xz).rgb*w.y+texture2D(rockColor,p.xy).rgb*w.z;
        vec2 terrace=groundPos.xz;
        vec2 meadow=terrace/13., shore=terrace/9., drift=terrace/11.;
        vec3 weight=clamp(cover+(stone.g-.42)*cover*(1.-cover)*1.6,0.,1.);
        // Wind strips steep faces. Pocketed snow settles irregularly in
        // the lee of each crag, tied to the same rock grain as the scree.
        float deposit=smoothstep(.22,.74,n.y+(stone.g-.41)*.9);
        weight.z*=deposit;
        weight/=max(1.,dot(weight,vec3(1.)));
        float bare=1.-dot(weight,vec3(1.));
        vec3 pigment=stone*bare+texture2D(snowColor,drift).rgb*weight.z;
        ${boulder?"":"pigment+=texture2D(grassColor,meadow).rgb*weight.x+texture2D(sandColor,shore).rgb*weight.y;"}
        diffuseColor.rgb*=max(vec3(.13),pigment*2.08);
      `)
      .replace("#include <color_fragment>",`
        #include <color_fragment>
        ${boulder?`
          diffuseColor.rgb*=mix(vec3(.87,.86,.92),vec3(.56,.60,.68),cover.z);
          diffuseColor.rgb=mix(diffuseColor.rgb,pigment*vec3(1.33,1.51,1.73),weight.z);
        `:`
          diffuseColor.rgb*=mix(vec3(1.),mix(vec3(.19,.235,.29),vec3(.63,.69,.76),deposit),cover.z);
        `}
      `)
      .replace("#include <normal_fragment_maps>",`
        vec3 side=texture2D(rockNR,p.zy).rgb-.5;
        vec3 roof=texture2D(rockNR,p.xz).rgb-.5;
        vec3 face=texture2D(rockNR,p.xy).rgb-.5;
        vec3 ground=texture2D(snowNR,drift).rgb*weight.z-.5*(1.-bare);
        ${boulder?"":"ground+=texture2D(grassNR,meadow).rgb*weight.x+texture2D(sandNR,shore).rgb*weight.y;"}
        vec3 slope=bare*(vec3(0.,side.yx)*w.x+vec3(roof.x,0.,roof.y)*w.y+
          vec3(face.xy,0.)*w.z)+vec3(ground.x,0.,ground.y);
        normal=normalize(normal+mat3(viewMatrix)*(slope-n*dot(n,slope))*2.25);
        float micro=ground.z+bare*dot(w,vec3(side.z,roof.z,face.z));
        roughnessFactor=clamp(.65+micro-.24*weight.z-.29*weight.y,.39,.98);
      `);
  };
  return material;
}
