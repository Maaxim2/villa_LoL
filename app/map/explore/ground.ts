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
      // Take gradients before branching so the remaining pixels keep the
      // same mip level even along the boundary of a patch of sand or snow.
      vec3 layer(sampler2D sheet,vec2 uv,float weight) {
        vec2 dx=dFdx(uv), dy=dFdy(uv);
        if(weight<=0.) return vec3(0.);
        return textureGrad(sheet,uv,dx,dy).rgb*weight;
      }
    `+shader.fragmentShader
      .replace("#include <map_fragment>",`
        vec3 n=normalize(groundNormal);
        vec3 w=pow(abs(n),vec3(5.));
        w/=max(.001,w.x+w.y+w.z);
        vec3 p=groundPos/${boulder?"12.":"23."};
        // Fully covered meadow and beach need neither the rock pigment
        // nor its grain to break up the transition between materials.
        vec3 rockWeight=max(cover.x,cover.y)>=1. ? vec3(0.) : w;
        vec3 stone=layer(rockColor,p.zy,rockWeight.x)
          +layer(rockColor,p.xz,rockWeight.y)+layer(rockColor,p.xy,rockWeight.z);
        vec2 terrace=groundPos.xz;
        vec2 meadow=terrace/13., shore=terrace/9., drift=terrace/11.;
        vec3 weight=clamp(cover+(stone.g-.42)*cover*(1.-cover)*1.6,0.,1.);
        // Wind strips steep faces. Pocketed snow settles irregularly in
        // the lee of each crag, tied to the same rock grain as the scree.
        float deposit=smoothstep(.22,.74,n.y+(stone.g-.41)*.9);
        weight.z*=deposit;
        weight/=max(1.,dot(weight,vec3(1.)));
        float bare=1.-dot(weight,vec3(1.));
        vec3 pigment=stone*bare+layer(snowColor,drift,weight.z);
        ${boulder?"":"pigment+=layer(grassColor,meadow,weight.x)+layer(sandColor,shore,weight.y);"}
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
        vec3 rock=bare*w;
        vec3 side=layer(rockNR,p.zy,rock.x)-.5*rock.x;
        vec3 roof=layer(rockNR,p.xz,rock.y)-.5*rock.y;
        vec3 face=layer(rockNR,p.xy,rock.z)-.5*rock.z;
        vec3 ground=layer(snowNR,drift,weight.z)-.5*(1.-bare);
        ${boulder?"":"ground+=layer(grassNR,meadow,weight.x)+layer(sandNR,shore,weight.y);"}
        vec3 slope=vec3(0.,side.yx)+vec3(roof.x,0.,roof.y)+vec3(face.xy,0.)+vec3(ground.x,0.,ground.y);
        normal=normalize(normal+mat3(viewMatrix)*(slope-n*dot(n,slope))*2.25);
        float micro=ground.z+side.z+roof.z+face.z;
        roughnessFactor=clamp(.65+micro-.24*weight.z-.29*weight.y,.39,.98);
      `);
  };
  return material;
}
