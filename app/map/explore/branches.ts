import * as THREE from "three";
import { mulberry32 } from "../terrain";
import type { Textures } from "./textures";

export type Canopy="leaves"|"pine"|"palm";

/** Tiers of radial, curved boughs. Each root stays attached to the same
 * instanced trunk as in the overview, including camera clearance fades. */
export function branches(kind:Canopy,distant=false) {
  const rand=mulberry32(6517);
  const position:number[]=[], uv:number[]=[], index:number[]=[], tint:number[]=[];
  const palm=kind==="palm", pine=kind==="pine";
  const count=palm?13:pine?21:48;
  const segments=distant ? (palm?3:pine?1:2) : (palm?7:pine?2:3);
  for(let i=0;i<count;i++) {
    const a=2.4*i+rand()*.32, c=Math.cos(a), s=Math.sin(a);
    const tier=(i+.5)/count;
    const rise=palm?.35+tier*.3:pine?.06+tier*.47:tier*1.81-.87;
    const length=(palm?.99:pine?1.34-.79*tier:Math.sqrt(1-rise*rise))*(.87+.28*rand());
    const width=palm?.23:pine?.58-.32*tier:.31+rand()*.18;
    const twist=(rand()-.5)*(palm?.42:pine?.89:3.74);
    const turn=(rand()-.5)*(palm?.14:pine?.34:1.55);
    const light=.64+tier*.51+.22*rand();
    // Keep a subset of the very same boughs, with the same UVs and tint.
    // Broadleaf trees also have a solid crown behind the cutouts.
    if(distant && !palm && i%(pine?2:3)!==0) continue;
    const first=position.length/3;
    for(let j=0;j<=segments;j++) for(const edge of [-1,1]) {
      const t=j/segments, w=width*edge, arch=Math.sin(t*Math.PI);
      const d=palm || pine?t*length:length*(.25+.94*t);
      const y=palm?t*(tier*.75-.72)+.37*arch:pine?rise-t*(.48+.071*tier)+.069*arch:
        rise*(.43+.61*t)+.17*arch-.094*t;
      const angle=twist+turn*t;
      position.push(d*c-w*s*Math.cos(angle),y+w*Math.sin(angle),d*s+w*c*Math.cos(angle));
      // Bake the quadrant into the UVs so the depth pass also samples
      // the pine needles and palm fronds, including their transparent gaps.
      uv.push((palm?.5:0)+(edge<0?.006:.494),(palm || pine?0:.5)+.006+.488*t);
      const shade=light*(.42+.67*t);
      tint.push(shade,shade,shade);
      if(j<segments && edge===1) {
        const k=first+j*2;
        index.push(k,k+1,k+2,k+2,k+1,k+3);
      }
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute("position",new THREE.Float32BufferAttribute(position,3));
  geo.setAttribute("color",new THREE.Float32BufferAttribute(tint,3));
  geo.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

export function leafMaterial(kind:Canopy,textures:Textures) {
  const foliage=textures.get("foliage");
  const m=new THREE.MeshStandardMaterial({
    map:foliage,alphaTest:.39,side:THREE.DoubleSide,roughness:.88,vertexColors:true,
    alphaToCoverage:true,
  });
  m.onBeforeCompile=shader=>{
    shader.uniforms.cell={value:new THREE.Vector2(kind==="palm"?.5:0,kind==="leaves"?.5:0)};
    shader.vertexShader="uniform vec2 cell; varying float frost;\n"+shader.vertexShader.replace("#include <color_vertex>",`
      #include <color_vertex>
      bool flower=cell.y>.1 && instanceColor.r>instanceColor.g*1.46;
      if(flower) vMapUv.x+=.5;
      bool alpine=cell.x+cell.y<.1 && instanceColor.b>instanceColor.g;
      frost=alpine?.36+.56*instanceColor.g:0.;
      vec3 hue=flower?vec3(1.,.82,.9):vec3(.57,.74,.57);
      vColor.rgb=color.rgb*mix(hue,instanceColor,.54)*(flower?1.45:1.82);
    `);
    shader.fragmentShader="varying float frost;\n"+shader.fragmentShader
      .replace("#include <map_fragment>",`
        #include <map_fragment>
        if(frost>0.) {
          float needles=diffuseColor.g;
          float powder=smoothstep(.15,.43,needles+frost*.34+vMapUv.y*.09);
          diffuseColor.rgb=mix(vec3(.43,.88,.93)*needles,vec3(.66,.79,.92)*(.5+needles),powder);
        }
      `)
      .replace("#include <opaque_fragment>",`
        outgoingLight+=diffuseColor.rgb*vec3(.058,.071,.074);
        #include <opaque_fragment>
      `);
  };
  return m;
}
