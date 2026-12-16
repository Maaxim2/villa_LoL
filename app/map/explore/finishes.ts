import * as THREE from "three";
import { branches, leafMaterial, type Canopy } from "./branches";
import { groundMaterial } from "./ground";
import { outcrop, trunk } from "./outcrops";
import { packedRelief, type Scan, type Textures } from "./textures";

type Finish=[scan:Scan, color:number, size:number, roughness:number, metalness?:number, normal?:number];
const finishes:Record<string,Finish>={
  limestone:["limestone",0xe7d9be,16,.82],
  stone:["ashlar",0xb4a28b,13,.83],
  slate:["slabs",0x554750,14,.77],
  jade:["ashlar",0x7d998c,15,.78],
  brick:["limestone",0xd5a769,12,.89],
  cobbles:["cobbles",0x736671,13,.56,.05,1.28],
  flagstones:["plaster",0xfff9f2,5.1,.71,.03,1.57],
  timber:["planks",0x996949,15,.71,.01,1.36],
  ivory:["plaster",0xfaebd5,11,.83],
  tile:["tiles",0xa95136,17,.64],
  roof:["slate",0x415679,21,.63],
  wineRoof:["slate",0x783044,21,.68],
  brass:["metal",0xd99549,7,.39,.61,1.9],
  gold:["metal",0xffc662,6,.29,.71,1.35],
  iron:["rust",0x504554,9,.57,.47,1.6],
  pipework:["rust",0xf4ddce,9,.51,.48,1.8],
  glass:["metal",0x249c9e,8,.21,.37,.31],
  navy:["damask",0x214676,7,.56,.09],
  plum:["damask",0x772440,7,.61],
  red:["planks",0x992124,13,.59],
  crimson:["damask",0x9f252c,6,.67],
  cloth:["linen",0xf0dfbb,5,.76],
  shadow:["plaster",0x201c2b,12,.86],
  cypress:["planks",0x375142,11,.74],
  carving:["planks",0xffffff,9,.59,.19],
  chased:["metal",0xfff5e1,6,.42,.49,1.34],
  tackle:["rust",0xf4eeea,4,.54,.42,1.5],
  valance:["linen",0xfff7e1,1.8,.87,.02,1.28],
  rope:["linen",0xc39a61,1,.84,0,1.43],
  produce:["leather",0xfff7ef,1.52,.65,.0,.63],
  sailcloth:["linen",0xebe0c6,4,.79],
  rigging:["linen",0xfffaeb,7,.64,.06,1.31],
  redCanvas:["linen",0x9d2835,4,.78],
  blueCanvas:["linen",0x20426b,4,.78],
  boulder:["rock",0xfff8ec,11,.88],
  trunk:["bark",0xfff1de,6,.95],
  cherry:["bark",0x753736,7,.92],
  crown:["grass",0xe0ded2,5,.95],
  seafloor:["sand",0xffffff,13,.86],
};
const original:Record<string,string>={
  wood:"timber",whiteStone:"limestone",darkStone:"slate",sandstone:"brick",roofRed:"wineRoof",
  roofTerra:"tile",roofSlate:"roof",roofBlue:"roof",stucco:"ivory",
};

/** Round the light across exposed edges without tessellating thousands
 * of panels. Distances are in scene units, along the normal map axes. */
const wornEdges=`
    vec2 border=faceBounds.zw-abs(faceBounds.xy);
    vec2 pixel=max(fwidth(faceBounds.xy),vec2(.0001));
    float width=min(.102,.38*min(faceBounds.z,faceBounds.w));
    width*=.72+.54*detail.b;
    vec2 bevel=(1.-smoothstep(vec2(0.),width+.45*pixel,border))
      *clamp(width/pixel,0.,1.);
    normal=normalize(normal+tbn*vec3(sign(faceBounds.xy)*bevel*.91,0.));
    float polish=max(bevel.x,bevel.y);
    roughnessFactor*=1.-.24*polish;
    diffuseColor.rgb*=1.+.27*polish;
`;

// Keep the fibres visible close up, filtering out the twist when several
// strands land in the same pixel.
const braid=`
    float thread=dot(vMapUv,vec2(2.,4.));
    float strength=1.-smoothstep(.17,.61,fwidth(thread));
    float groove=cos(thread*6.283185);
    vec3 bend=vec3(.31,.43,0.)*strength*sin(thread*6.283185);
    normal=normalize(normal+tbn*bend);
    diffuseColor.rgb*=.91+strength*(.18*groove-.25*pow(.5-.5*groove,4.));
`;

function texturedFinish(name:string, courses:boolean, textures:Textures, panel=false) {
  const [scan,color,tile,roughness,metalness=0,depth=1]=finishes[name];
  const m=new THREE.MeshStandardMaterial({
    color,roughness,metalness,map:textures.get(scan),normalMap:textures.get(`${scan}-nr`),
    normalScale:new THREE.Vector2(depth,depth),side:panel || name==="trunk" || name==="crown" ? THREE.FrontSide : THREE.DoubleSide,
    vertexColors:["carving","seafloor","chased","tackle","valance","produce","rigging"].includes(name),
  });
  const plank=scan==="planks", rope=name==="rope";
  m.name=`relief/${name}`;
  const awning=["sailcloth","redCanvas","blueCanvas"].includes(name);
  m.customProgramCacheKey=()=>`relief-${courses}-${plank}-${name==="crown"}-${awning}-${name==="trunk"}-${panel}-${rope}`;
  m.onBeforeCompile=shader=>{
    shader.uniforms.metres={value:tile};
    const weather=courses || panel;
    const varyings=(weather?"varying vec3 patina;\n":"")+(panel?"varying vec4 faceBounds;\n":"");
    shader.vertexShader=`
      uniform float metres;
      ${varyings}
      ${courses?"attribute vec4 courses;":""}
    `+shader.vertexShader.replace("#include <uv_vertex>",`
      #include <uv_vertex>
      vec3 size=vec3(1.);
      vec2 offset=vec2(0.);
      #ifdef USE_INSTANCING
        size=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
        // Stable per building, even as the forest instance buffers compact.
        offset=fract(instanceMatrix[3].xz*vec2(.123,.217));
      #endif
      vec3 localPoint=position*size;
      vec3 axis=abs(normal);
      vec2 course=${courses?
        "vec2(dot(courses.xy,size.xz),dot(courses.zw,size.yz))":
        "axis.y>max(axis.x,axis.z)?localPoint.xz:(axis.x>axis.z?localPoint.zy:localPoint.xy)"};
      ${plank && courses?"if(size.x>max(size.y,size.z))course=course.yx;":""}
      ${name==="trunk"?"course=uv*vec2(5.47*size.x,size.y);":""}
      ${rope?"course=uv*vec2(.5,.75);":""}
      ${panel?`
        vec2 span=axis.y>.99?size.xz:(axis.x>axis.z?size.zy:size.xy);
        ${plank?"if(size.x>max(size.y,size.z)) span=span.yx;":""}
        faceBounds=vec4(course,.5*span);
      `:""}
      ${weather?`
        patina=vec3(localPoint.y+size.y*.5,
          (1.-axis.y)*smoothstep(1.1,5.,size.y),.91+.18*fract(dot(offset,vec2(22.7,51.3))));
      `:""}
      vMapUv=course/metres+offset;
      vNormalMapUv=vMapUv;
    `);
    if(name==="crown") {
      // Dense silhouettes beyond the distance where twigs are culled.
      shader.vertexShader=shader.vertexShader.replace("#include <begin_vertex>",`
        #include <begin_vertex>
        float farCrown=distance(cameraPosition,instanceMatrix[3].xyz);
        transformed*=mix(.32,1.,smoothstep(80.,225.,farCrown));
      `);
    }
    if(awning) {
      shader.vertexShader=shader.vertexShader.replace("#include <begin_vertex>",`
        #include <begin_vertex>
        transformed.y=position.y*.25-.82*(.25-position.x*position.x)
          -2.35*(.25-position.z*position.z)+.041*sin(position.x*25.);
      `);
    }
    shader.fragmentShader=varyings+shader.fragmentShader
      .replace("#include <map_fragment>",`
        #include <map_fragment>
        // The scans are balanced around 0.44 linear reflectance, so each
        // district retains the colour of its stonework and painted timber.
        diffuseColor.rgb*=2.18;
        ${weather?`
          // Dirt collects at the foot of upright masonry and beams.
          float stain=patina.y*exp(-patina.x*.77)*clamp(1.35-sampledDiffuseColor.g,.28,1.);
          diffuseColor.rgb*=patina.z*(1.-stain*vec3(.46,.42,.38));
        `:""}
      `);
    if(panel || rope) shader.fragmentShader=shader.fragmentShader.replace("#include <normal_fragment_maps>",
      "#include <normal_fragment_maps>\n"+(panel?wornEdges:braid));
    packedRelief(shader);
  };
  return m;
}

// The same instanced panels also form the large backlit screens and lamps.
// Modulate the emitted light itself to keep the surface readable at night.
function glazing(source:THREE.MeshStandardMaterial,textures:Textures,courses:boolean) {
  const m=source.clone();
  m.map=m.emissiveMap=textures.get("plaster");
  m.customProgramCacheKey=()=>`glazing-${courses}`;
  m.onBeforeCompile=shader=>{
    const glass="varying vec2 pane;\n";
    shader.vertexShader=glass+"attribute vec4 courses;\n"+shader.vertexShader.replace("#include <uv_vertex>",`
      #include <uv_vertex>
      vec3 size=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
      pane=vec2(${courses?"position.y":"position.y/3."},fract(dot(instanceMatrix[3].xz,vec2(.263,.579))));
      vMapUv=${courses?"vec2(dot(courses.xy,size.xz),dot(courses.zw,size.yz))/7.":"uv*vec2(1.18,.43)"};
      vEmissiveMapUv=vMapUv;
    `);
    shader.fragmentShader=glass+shader.fragmentShader.replace("#include <emissivemap_fragment>",`
      #include <emissivemap_fragment>
      vec2 diamonds=abs(fract(vec2(vMapUv.x+vMapUv.y,vMapUv.x-vMapUv.y)*2.)-.5);
      float lead=1.-smoothstep(.006,.026,min(diamonds.x,diamonds.y));
      lead*=1.-smoothstep(.003,.028,fwidth(vMapUv.x)+fwidth(vMapUv.y));
      float wick=exp(-19.*(pane.x+.08)*(pane.x+.08));
      float frame=1.-smoothstep(.33,.51,abs(pane.x));
      diffuseColor.rgb*=(1.19-1.06*lead)*(.56+.44*frame);
      totalEmissiveRadiance*=(.73+.39*pane.y)*(.48+frame*.62+wick*vec3(1.,1.4,1.62))*(1.-.9*lead);
    `);
  };
  return m;
}

// The atelier groups stationary walls and columns by finish. Their many
// overlapping faces all use the same local coordinates within a district.
// Draw depth once per shape before paying for textures and lighting.
function districtDepth(district:THREE.Object3D,material:THREE.Material) {
  const solids=new Map<THREE.BufferGeometry,THREE.InstancedMesh[]>();
  for(const o of district.children) {
    if(!(o instanceof THREE.InstancedMesh) || !o.geometry.hasAttribute("courses") ||
      (o.name!=="wall" && o.name!=="round") || !o.visible ||
      !(o.material instanceof THREE.MeshStandardMaterial) || o.material.transparent || o.material.alphaTest) continue;
    if(!solids.has(o.geometry)) solids.set(o.geometry,[]);
    solids.get(o.geometry)!.push(o);
  }
  const masks:THREE.InstancedMesh[]=[];
  for(const [shape,parts] of solids) {
    const mesh=new THREE.InstancedMesh(shape,material,parts.reduce((n,o)=>n+o.count,0));
    let offset=0;
    for(const part of parts) {
      mesh.instanceMatrix.array.set(part.instanceMatrix.array.subarray(0,part.count*16),offset);
      offset+=part.count*16;
    }
    mesh.renderOrder=-3;
    district.add(mesh);
    masks.push(mesh);
  }
  return ()=>masks.forEach(mesh=>{mesh.removeFromParent();mesh.dispose();});
}

/** Swap only the third-person materials. Keep the collision solids and
 * atlas materials intact. The small shared library also serves new rooms. */
export function sceneryFinishes(textures:Textures,applyShadows?:(material:THREE.Material)=>void) {
  const library=new Map<string,THREE.Material>();
  const depth=new THREE.MeshBasicMaterial({colorWrite:false,polygonOffset:true,polygonOffsetUnits:1});
  const shapes=new Map<Canopy|"stone"|"spur"|"trunk",THREE.BufferGeometry>();
  function cached(id:string,make:()=>THREE.Material) {
    if(!library.has(id)) {
      const material=make();
      applyShadows?.(material);
      library.set(id,material);
    }
    return library.get(id)!;
  }
  function dress(group:THREE.Object3D) {
    const restore:(()=>void)[]=[];
    const districts:THREE.Object3D[]=[];
    group.traverse(o=>{
      if(o.userData.buildings) districts.push(o);
      if(!(o instanceof THREE.Mesh) || !(o.material instanceof THREE.MeshStandardMaterial)) return;
      const previous=o.material, geometry=o.geometry;
      const courses=geometry.hasAttribute("courses");
      const kind=o.userData.scenery;
      let name:string=o.userData.finish ?? original[previous.name] ?? previous.name;
      if(o.name==="awning") name=name==="ivory"?"sailcloth":name==="navy"?"blueCanvas":"redCanvas";
      if(o.name==="eaves" || o.name==="roof" || o.name==="spire") {
        if(name==="navy") name="roof";
        if(name==="red" || name==="plum") name="wineRoof";
      }
      if(o.userData.terrain) {
        o.material=cached("ground",()=>groundMaterial(textures));
      } else if(kind==="stone" || kind==="spur" || kind==="trunk") {
        if(!shapes.has(kind)) shapes.set(kind,kind==="trunk"?trunk():outcrop(geometry,kind==="spur"));
        o.geometry=shapes.get(kind)!;
        o.material=kind==="trunk" ? cached(kind,()=>texturedFinish(kind,false,textures))
          : cached("crags",()=>groundMaterial(textures,true));
      } else if(kind==="leaves" || kind==="pine" || kind==="palm" || kind==="crown") {
        // Retain the atlas silhouettes until the alpha map has decoded.
        // A room may be closed before its leaves finish downloading.
        const castShadow=o.castShadow;
        restore.push(()=>{ o.castShadow=castShadow; });
        restore.push(textures.whenReady("foliage",()=>{
          if(kind==="crown") {
            o.material=cached(kind,()=>texturedFinish("crown",false,textures));
          } else {
            if(!shapes.has(kind)) shapes.set(kind,branches(kind));
            o.geometry=shapes.get(kind)!;
            o.material=cached(kind,()=>leafMaterial(kind,textures));
            if(kind==="palm") o.castShadow=true;
          }
        }));
      } else if(name==="bridgeLamp" || (courses && (name==="amber" || name==="ice" || name==="fire"))) {
        o.material=cached(name,()=>glazing(previous,textures,courses));
      } else if(finishes[name]) {
        const panel=(courses && o.name==="wall") || name==="flagstones";
        o.material=cached(`${name}-${courses}-${panel}`,()=>texturedFinish(name,courses,textures,panel));
      } else return;
      // Fill depth with the large solids before shading the details they
      // hide. The atlas retains its own ordering and original materials.
      const order=o.renderOrder;
      if(o.userData.terrain) o.renderOrder=-2;
      else if(courses && o.name==="wall") o.renderOrder=-1;
      else if(kind) o.renderOrder=kind==="leaves" || kind==="pine" || kind==="palm" ? 3 : 1;
      restore.push(()=>{ o.material=previous; o.geometry=geometry; o.renderOrder=order; });
    });
    for(const district of districts) restore.push(districtDepth(district,depth));
    return ()=>restore.forEach(undo=>undo());
  }
  return {
    dress,
    dispose() {
      depth.dispose();
      library.forEach(m=>m.dispose());
      shapes.forEach(g=>g.dispose());
    },
  };
}
