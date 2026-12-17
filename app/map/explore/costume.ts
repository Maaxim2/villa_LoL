import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Champion } from "./residents";
import { packedRelief, type Scan, type Textures } from "./textures";

type Surface="skin"|"cloth"|"hide"|"steel"|"hair"|"gold"|"velvet"|"light"|"chem"|"bronze"|"nickel"|"pallor";
type Point=[x:number,y:number,z:number];
export type Rect=[left:number,top:number,right:number,bottom:number];
type Lining=[u:number,v:number,weight:number,panel:"front"|"back"|"boot"];
type Sample=[x:number,y:number,z:number,u?:number,v?:number,lining?:Lining];
// The front panel uses the original model coordinates, the back measures
// 768 x 1024 and the optional leg detail measures 256 x 1024 before packing.
const frontPixels=860, backPixels=620, bootPixels=196;
// Stations of a closed volume. Dimensions are measured in the original
// texture sheet, from the top left. Z is positive towards the viewer.
export type Row=[y:number,left:number,right:number,radius:number,centreZ?:number];
type Shape={
  reverse?:Rect;
  // The last value can shear the panel along an angled sleeve or hem.
  back?:Rect | [...Rect,shift:number];
  mirror?:boolean;
  folds?:number;
  segments?:number;
  refine?:number;
  shape?:(point:THREE.Vector3,across:number,front:number)=>void;
  // Sample the original sheet at a different point than the vertex.
  patch?:Rect;
  project?:(point:THREE.Vector3,across:number,front:number)=>[number,number,Lining?];
};
type Pattern={width:number;height:number;axis:number;feet:number;eyes:number;waist:number};
const patterns:Record<Champion,Pattern>={
  MissFortune:{width:1024,height:1536,axis:515,feet:2110,eyes:305,waist:1080},
  Yone:{width:1024,height:1536,axis:515,feet:2110,eyes:315,waist:1070},
  Leona:{width:1086,height:1448,axis:544,feet:2070,eyes:259,waist:1045},
  Udyr:{width:1109,height:1419,axis:558,feet:2070,eyes:245,waist:1060},
  Urgot:{width:1254,height:1254,axis:627,feet:1825,eyes:164,waist:1080},
  Veigar:{width:1254,height:1254,axis:644,feet:1320,eyes:483,waist:866},
};
const surfaces:Record<Surface,[grain:Scan,roughness:number,metalness:number,strength:number]>={
  skin:["leather",.58,0,.065],hair:["linen",.46,.02,.23],
  hide:["leather",.58,.06,.57],cloth:["linen",.76,.01,.64],
  velvet:["damask",.64,.06,.42],steel:["rust",.42,.43,.65],
  gold:["metal",.31,.48,.77],light:["metal",.25,.23,.36],
  bronze:["metal",.36,.69,.43],nickel:["metal",.29,.73,.27],
  chem:["leather",.44,.02,.08],pallor:["leather",.61,0,.215],
};
// The bronze plates, cold steel and hoses share the existing engraved
// sheet. Preserve its wear and relief without baking orange paint or the
// old green lamps onto the new metalwork.
const foundry:Partial<Record<Surface,number>>={
  bronze:0x805d41,steel:0x3e4043,nickel:0xaaa79e,hide:0x201c1a,chem:0x38bb5b,pallor:0xa3adb0,
};
// The six legs share a chassis. Keep the recessed links in shadow and
// the edges of the hoods exposed, in the bind pose of each moving part.
const foundryShade=`
  float radius=length(position.xz);
  float exposed=smoothstep(.35,1.08,radius);
  float underneath=1.-smoothstep(.49,.92,position.y);
  cavity=1.-underneath*(.79-.54*exposed);
  cavity*=.64+.36*smoothstep(.01,.29,position.y);
`;
// A broad, cool reflection on curved metal and a narrower one on bevels.
// Both move with the normal and view direction when the player circles it.
const foundryLight=`
  vec3 ray=reflect(-eye,normal);
  float sky=smoothstep(-.26,.78,ray.y);
  float soft=pow(max(0.,dot(ray,normalize(vec3(.82,.64,.41)))),mix(31.,6.,roughnessFactor));
  float rim=pow(max(0.,dot(ray,normalize(vec3(-.84,.49,-.41)))),13.);
  float band=abs(dot(ray,normalize(vec3(.72,.63,-.24))));
  float glint=1.-smoothstep(.017,.085+.29*roughnessFactor,band);
  float metal=metalnessFactor;
  float keyLight=max(0.,dot(normal,key));
  vec3 satin=mix(vec3(.017),vec3(.23)+albedo*.87,metal);
  outgoingLight=outgoingLight*.61+albedo*(.135+.58*keyLight);
  outgoingLight*=mix(1.,.51+sky*.63,metal);
  outgoingLight+=satin*(shine+soft*.74+rim*.88);
  outgoingLight+=metal*sky*glint*(.16+.2*albedo);
  outgoingLight*=1.+(.68-detail.b)*.45*metal;
  outgoingLight+=vec3(.052,.073,.092)*metal*sky;
  outgoingLight+=fresnel*vec3(.056,.067,.081)*(.29+metal);
  outgoingLight*=cavity;
`;
function costumeMaterial(sheet:THREE.Texture,kind:Surface,textures:Textures) {
  const [grain,roughness,metalness,strength]=surfaces[kind];
  const m=new THREE.MeshStandardMaterial({
    map:sheet,normalMap:textures.get(`${grain}-nr`),normalScale:new THREE.Vector2(strength,strength),
    roughness,metalness,side:THREE.DoubleSide,
  });
  m.name=`${sheet.name}/${kind}`;
  const cast=sheet.name==="npc/Urgot" ? foundry[kind] : undefined;
  if(cast!==undefined) {
    m.color.setHex(cast);
    if(kind==="steel") m.normalScale.setScalar(.38);
  }
  if(sheet.name==="npc/Urgot" && kind==="skin") m.color.setRGB(1.04,1.51,1.87);
  m.customProgramCacheKey=()=>cast!==undefined ? "tailored-cast" : "tailored";
  m.onBeforeCompile=shader=>{
    packedRelief(shader);
    if(cast!==undefined) shader.uniforms.bare={value:kind==="pallor"};
    else shader.uniforms.spark={value:kind==="light"?1:0};
    const varying="varying vec3 panel;"+(cast!==undefined?" varying float cavity;":"")+"\n";
    shader.vertexShader="attribute vec3 lining; "+varying+shader.vertexShader.replace("#include <uv_vertex>",`
      #include <uv_vertex>
      panel=lining;
      vNormalMapUv=vec2(position.x+.43*position.z,position.y+.22*position.z)*4.7;
      ${cast!==undefined ? foundryShade : ""}
    `);
    // Add a soft fill to the local lamps and sky reflections, keeping
    // facial details readable against both snow and lanterns.
    const finish=cast!==undefined ? "uniform bool bare; " : "uniform float spark; ";
    shader.fragmentShader=finish+varying+shader.fragmentShader
      .replace("#include <map_fragment>",`
        vec3 faceColor=texture2D(map,vMapUv).rgb;
        vec3 liningColor=texture2D(map,panel.xy).rgb;
        vec3 pigment=mix(faceColor,liningColor,panel.z);
        ${cast!==undefined ? `
          float tone=sqrt(dot(pigment,vec3(.29,.6,.11)));
          // Keep the natural variation of the bare arm. Limit colour
          // excursions on the small repeated metal and rubber swatches.
          diffuseColor.rgb*=bare ? .32+1.11*tone : clamp(.74+.75*tone,.77,1.18);
        ` : "diffuseColor.rgb*=pigment;"}
      `).replace("#include <opaque_fragment>",`
      vec3 eye=normalize(vViewPosition);
      vec3 key=normalize(vec3(-.68,.64,.74));
      vec3 fill=vec3(.34,.345,.385)+vec3(.51,.43,.37)*max(0.,dot(normal,key));
      float fresnel=pow(1.-clamp(dot(eye,normal),0.,1.),3.);
      float shine=pow(max(0.,dot(normal,normalize(eye+key))),mix(110.,13.,roughnessFactor));
      vec3 albedo=diffuseColor.rgb;
      ${cast!==undefined ? foundryLight : `
      outgoingLight=outgoingLight*.63+albedo*fill;
      outgoingLight+=shine*mix(vec3(.019),albedo*.56+.23,metalnessFactor);
      outgoingLight+=fresnel*vec3(.048,.073,.098)*(.66+metalnessFactor);
      float intense=max(max(albedo.r,albedo.g),albedo.b);
      outgoingLight+=albedo*(spark*smoothstep(.15,.83,intense)*.97);
      `}
      outgoingLight=outgoingLight/(1.+.22*outgoingLight);
      #include <opaque_fragment>
    `);
  };
  return m;
}

export type Costume=ReturnType<typeof costume>;
export type Bone=THREE.Group;

/** Make a rig in model space. The profile, depth and UVs are attached to
 * each moving part separately. No camera-facing geometry or screen UVs. */
export function costume(id:Champion,textures:Textures) {
  const {axis,eyes,waist,feet,width,height}=patterns[id];
  const stride=frontPixels+backPixels+(id==="Veigar"?0:bootPixels);
  const frontShare=frontPixels/stride;
  const sheet=textures.get(`npc/${id}`);
  const root=new THREE.Group();
  const materials=new Map<Surface,THREE.Material>();
  const pieces=new Map<Bone,Map<Surface,THREE.BufferGeometry[]>>();
  const bindings:((parent:Bone,kind:Surface,g:THREE.BufferGeometry)=>void)[]=[];
  const gestures:((seconds:number,talking:boolean)=>void)[]=[];
  const point=(x:number,y:number,z:number)=>new THREE.Vector3((x-axis)*.001,(feet-y)*.001,z*.001);
  function pivot(parent:Bone,x:number,y:number,z=0) {
    const node=new THREE.Group(), offset=new THREE.Group();
    node.position.copy(point(x,y,z));
    offset.position.copy(node.position).negate();
    node.add(offset);
    parent.add(node);
    return {node,parts:offset};
  }
  const chest=pivot(root,axis,waist), neck=pivot(chest.parts,axis,eyes);
  const body=chest.parts, head=neck.parts;
  function sleeve(x:number,y:number,z=0,swing=.115) {
    const arm=pivot(body,x,y,z);
    gestures.push((t,talking)=>{
      arm.node.rotation.x=.014*Math.sin(t*1.7+x)-(talking?swing*(.63+.37*Math.sin(t*2.13)):0);
    });
    return arm.parts;
  }
  // All surfaces use indexed triangles. Combine the pieces of the same
  // finish on each bone into a single draw call once the fit is complete.
  function grid(parent:Bone,kind:Surface,cols:number,rows:number,
    sample:(s:number,t:number)=>Sample,mirror=false,closed=false) {
    const xyz:number[]=[],uv:number[]=[],lining:number[]=[],index:number[]=[];
    for(let i=0;i<=rows;i++) for(let j=0;j<=cols;j++) {
      const [x,y,z,u=x,v=y,panel]=sample(j/cols,i/rows);
      xyz.push((x-axis)*(mirror?-.001:.001),(feet-y)*.001,z*.001);
      uv.push(THREE.MathUtils.clamp(u/width,.001,.999)*frontShare,1-v/height);
      const [a,b,k,side]=panel??[u,v,0,"front"];
      const across=side==="boot" ? frontPixels+backPixels+a/256*bootPixels
        : side==="back" ? frontPixels+a/768*backPixels : a/width*frontPixels;
      lining.push(across/stride,1-b/(side==="front"?height:1024),k);
      if(i===rows || j===cols) continue;
      const start=i*(cols+1)+j, next=start+cols+1;
      if(mirror) index.push(start,start+1,next,next,start+1,next+1);
      else index.push(start,next,start+1,next,next+1,start+1);
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute("position",new THREE.Float32BufferAttribute(xyz,3));
    g.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));
    g.setAttribute("lining",new THREE.Uint16BufferAttribute(lining.map(v=>Math.round(THREE.MathUtils.clamp(v,0,1)*65535)),3,true));
    g.setIndex(index);
    g.computeVertexNormals();
    // Closed rings need two UVs at the join but a single smooth normal.
    if(closed) {
      const normals=g.getAttribute("normal");
      const a=new THREE.Vector3(), b=new THREE.Vector3();
      for(let i=0;i<=rows;i++) {
        const start=i*(cols+1), end=start+cols;
        a.fromBufferAttribute(normals,start).add(b.fromBufferAttribute(normals,end)).normalize();
        normals.setXYZ(start,a.x,a.y,a.z);
        normals.setXYZ(end,a.x,a.y,a.z);
      }
    }
    if(!pieces.has(parent)) pieces.set(parent,new Map());
    const set=pieces.get(parent)!;
    if(!set.has(kind)) set.set(kind,[]);
    set.get(kind)!.push(g);
  }

  /** Cross-fade the two UV islands over the curved sides. Sample the back
   * by arc length so patterns also keep their scale in profile. Small
   * trims can reuse a swatch from the front panel instead. */
  function loft(parent:Bone,kind:Surface,rows:Row[],options:Shape={}) {
    const {reverse,back,mirror,patch,shape,project,folds=0,segments=16,refine=1}=options;
    const top=rows[0][0],bottom=rows.at(-1)![0], p=new THREE.Vector3();
    const dimensions=(row:Row)=>[row[0],(row[1]+row[2])/2,(row[2]-row[1])/2,row[3],row[4]??0];
    const bands=rows.map(dimensions);
    function lining(u:number,front:number,y:number):Lining | undefined {
      const rect=back??reverse;
      if(!rect) return;
      const [l,h,r,b]=rect;
      const s=u===0?.5:THREE.MathUtils.clamp(.5+(back?-1:1)*Math.atan2(u,-front)/3.83,0,1);
      const t=(y-top)/(bottom-top);
      return [l+(r-l)*s+(back?.[4]??0)*t,h+(b-h)*t,
        1-THREE.MathUtils.smoothstep(front,-.055,.43),back?"back":"front"];
    }
    function sample(y:number,x:number,u:number,front:number):Sample {
      shape?.(p,u,front);
      const other=lining(u,front,y);
      if(project) {
        const [sx,sy,overlay]=project(p,u,front);
        return [p.x,p.y,p.z,sx,sy,overlay??other];
      }
      if(patch) {
        const [l,h,r,b]=patch;
        return [p.x,p.y,p.z,l+(r-l)*(.5+.5*u),h+(b-h)*(y-top)/(bottom-top),other];
      }
      return [p.x,p.y,p.z,x+(p.x-x)*.985,p.y,other];
    }
    // Close the end rings. Flat end caps have their own normals.
    for(const [y,x,w,d,z] of [bands[0],bands.at(-1)!]) {
      if(w<=1 || d<=1) continue;
      grid(parent,kind,segments*2,1,(s,t)=>{
        const a=s*Math.PI*2;
        const r=y===top?t:1-t;
        const u=r?Math.sin(a):0, front=r?Math.cos(a):0;
        p.set(x+u*w,y,z+front*d);
        return sample(y,x,u,front);
      },mirror);
    }
    grid(parent,kind,segments*2,(bands.length-1)*refine,(s,t)=>{
      const f=t*(bands.length-1), i=Math.min(Math.floor(f),bands.length-2);
      const [y,x,w,d,z]=bands[i].map((k,j)=>k+(bands[i+1][j]-k)*(f-i));
      const a=Math.PI*(2*s-1), u=Math.sin(a), front=Math.cos(a);
      const k=1+folds*Math.sin(10*a+.007*y+.41)*Math.sin(3*a-.003*y);
      p.set(x+w*u*k,y,z+d*front*k);
      return sample(y,x,u,front);
    },mirror,true);
  }

  /** Tube follows the actual 3D path, including the receding strands.
   * Each cross section tapers independently. */
  function curl(parent:Bone,kind:Surface,patch:Rect,from:number,to:number,points:Point[],mirror=false) {
    const path=new THREE.CatmullRomCurve3(points.map(([x,y,z])=>new THREE.Vector3(x,y,z)));
    const n=points.length*3, frames=path.computeFrenetFrames(n,false);
    grid(parent,kind,7,n,(s,t)=>{
      const i=Math.round(t*n),a=s*Math.PI*2,r=from+(to-from)*t**1.4;
      const p=path.getPointAt(t).addScaledVector(frames.normals[i],r*Math.cos(a)).addScaledVector(frames.binormals[i],r*Math.sin(a));
      const [l,h,right,b]=patch;
      return [p.x,p.y,p.z,l+(right-l)*s,h+(b-h)*t];
    },mirror,true);
  }
  /** Sweep a varying section along a curved feature on the sheet. Use
   * the projected tangent for the cross section, keeping the texture
   * registered to the bends even when the path doubles back on itself. */
  function sweep(parent:Bone,kind:Surface,spine:[x:number,y:number,z:number,radius:number][],
    mirror=false,depth=1) {
    const path=new THREE.CatmullRomCurve3(spine.map(([x,y,z])=>new THREE.Vector3(x,y,z)));
    const n=(spine.length-1)*3;
    const planes=Array.from({length:n+1},(_,i)=>{
      const {x,y,z}=path.getPoint(i/n), tangent=path.getTangent(i/n);
      const j=Math.min(Math.floor(i/3),spine.length-2);
      const r=THREE.MathUtils.lerp(spine[j][3],spine[j+1][3],i/3-j);
      const k=r/Math.hypot(tangent.x,tangent.y);
      return {x,y,z,dx:tangent.y*k,dy:-tangent.x*k,r};
    });
    grid(parent,kind,20,n,(s,t)=>{
      const {x,y,z,dx,dy,r}=planes[Math.round(n*t)];
      const a=s*2*Math.PI, across=Math.sin(a);
      return [x+across*dx,y+across*dy,z+depth*r*Math.cos(a),
        x+.91*across*dx,y+.91*across*dy];
    },mirror,true);
  }
  function finish() {
    for(const [parent,set] of pieces) for(const [kind,parts] of set) {
      if(!materials.has(kind)) materials.set(kind,costumeMaterial(sheet,kind,textures));
      const mesh=new THREE.Mesh(mergeGeometries(parts),materials.get(kind)!);
      for(const bind of bindings) bind(parent,kind,mesh.geometry);
      mesh.receiveShadow=true;
      parent.add(mesh);
      parts.forEach(g=>g.dispose());
    }
    pieces.clear();
    bindings.length=0;
    function animate(t:number,turn:number,talking:boolean) {
      chest.node.position.y=(feet-waist)*.001+.0045*(.5+.5*Math.sin(t*2.35));
      chest.node.rotation.y=turn*.29+.026*Math.sin(t*1.14)-.081;
      neck.node.rotation.y=turn*.71+.081+.038*Math.sin(t*1.68);
      neck.node.rotation.x=(talking?.045:.019)*Math.sin(t*(talking?3.11:1.75));
      neck.node.rotation.z=.019*Math.sin(t*1.28)+(talking?.024:0);
      for(const move of gestures) move(t,talking);
    }
    return {root,animate};
  }
  return {id,body,head,root,axis,eyes,feet,gestures,bindings,loft,curl,sweep,grid,sleeve,pivot,finish};
}
