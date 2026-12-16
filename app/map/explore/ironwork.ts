import * as THREE from "three";
import { addLantern } from "../lanterns";
import { mulberry32, noise } from "../terrain";

export const iron=0x465958, rust=0xaa542e, brass=0xda994f, black=0x1d292f;
export const warm=0xffbd63, acid=0x9dfa49, mint=0x45ffbf, violet=0xd983ff;
type Point=[number,number,number];

/** Tileable pits, runs of grime and exposed metal on the pipework. */
function patina() {
  const size=128, bytes=new Uint8Array(size*size), rng=mulberry32(890);
  for(let i=0;i<bytes.length;i++) {
    const x=(i%size)/size, y=Math.floor(i/size)/size;
    const field=(u:number,v:number)=>{
      const row=(t:number)=>noise(x*u,t)*(1-x)+noise((x-1)*u,t)*x;
      return row(y*v)*(1-y)+row((y-1)*v)*y;
    };
    bytes[i]=THREE.MathUtils.clamp(159+field(7,7)*74+field(35,3)*57+rng()*37,0,255);
  }
  const map=new THREE.DataTexture(bytes,size,size,THREE.RedFormat);
  map.wrapS=map.wrapT=THREE.RepeatWrapping;
  map.generateMipmaps=true;
  map.minFilter=THREE.LinearMipmapLinearFilter;
  map.magFilter=THREE.LinearFilter;
  map.needsUpdate=true;
  return map;
}

/** All the small fittings in the district share a handful of draw calls.
 * They never enter the collision index, which only needs the masonry,
 * solid tanks, furniture and the walkable parts of the bridges. */
export function ironwork() {
  const group=new THREE.Group(), roughness=patina();
  const metal=new THREE.MeshStandardMaterial({roughness:.48,metalness:.43});
  metal.onBeforeCompile=shader=>{
    shader.uniforms.patina={value:roughness};
    shader.vertexShader="varying vec2 metalUv;\n"+shader.vertexShader.replace("#include <project_vertex>",`
      vec3 p=(instanceMatrix*vec4(transformed,1.)).xyz;
      metalUv=vec2(p.x+p.z*.83,p.y+p.z*.31)/8.;
      #include <project_vertex>
    `);
    shader.fragmentShader="varying vec2 metalUv; uniform sampler2D patina;\n"+shader.fragmentShader
      .replace("#include <color_fragment>",`
        #include <color_fragment>
        float wear=texture2D(patina,metalUv).r;
        diffuseColor.rgb=mix(vec3(.115,.046,.017),diffuseColor.rgb,smoothstep(.22,.51,wear))*(.45+.73*wear);
      `).replace("#include <roughnessmap_fragment>",`
        #include <roughnessmap_fragment>
        roughnessFactor=clamp(.85-wear*.66,.24,.87);
      `);
  };
  const bulb=new THREE.MeshBasicMaterial();
  // Clouded glass, with tarnished edges, condensation running down the
  // panes and a narrow highlight along the curved sides of the cisterns.
  bulb.onBeforeCompile=shader=>{
    shader.uniforms.patina={value:roughness};
    shader.vertexShader="varying vec3 local, point; varying float scaleY;\n"+shader.vertexShader
      .replace("#include <project_vertex>",`
        local=position;
        point=(instanceMatrix*vec4(position,1.)).xyz;
        scaleY=length(instanceMatrix[1].xyz);
        #include <project_vertex>
      `);
    shader.fragmentShader="varying vec3 local, point; varying float scaleY; uniform sampler2D patina;\n"+shader.fragmentShader
      .replace("#include <color_fragment>",`
        #include <color_fragment>
        float stain=texture2D(patina,vec2(point.x+point.z*.77,point.y*.64)/8.).r;
        float soot=texture2D(patina,vec2(point.x+point.z,point.y)*.035).r;
        float edge=smoothstep(.22,.51,abs(local.y))*.65;
        float flicker=.76+.24*sin(point.x*.043+point.z*.093+point.y*.17);
        float glass=clamp(stain*.61+soot*.87,.26,1.3)*(1.-edge)*flicker;
        float glint=pow(.5+.5*local.x,10.);
        diffuseColor.rgb*=mix(vec3(1.13),vec3(glass),smoothstep(.3,4.,scaleY));
        diffuseColor.rgb+=vec3(.11,.21,.17)*glint+.082*diffuseColor.g*(1.-edge);
      `);
  };
  const shapes={
    plate:new THREE.BoxGeometry(), pipe:new THREE.CylinderGeometry(1,1,1,12),
    orb:new THREE.SphereGeometry(1,14,9), band:new THREE.TorusGeometry(1,.055,5,36),
    flask:new THREE.LatheGeometry([
      [.01,0],[.57,0],[.72,.07],[.72,.17],[.91,.4],[1,.77],[.99,1.14],
      [.86,1.48],[.64,1.72],[.41,1.88],[.38,2.1],[.38,2.35],[.48,2.39],[.48,2.56],[.32,2.61],
    ].map(([r,h])=>new THREE.Vector2(r,h)),20),
  };
  type Shape=keyof typeof shapes;
  const paints=[metal,bulb];
  const batches=paints.map(()=>new Map<Shape,{pose:THREE.Matrix4;color:number}[]>());
  const tmp=new THREE.Object3D(), axis=new THREE.Vector3(0,1,0), diff=new THREE.Vector3();
  function store(kind:Shape,color:number,lit:boolean) {
    tmp.updateMatrix();
    const batch=batches[+lit];
    if (!batch.has(kind)) batch.set(kind,[]);
    batch.get(kind)!.push({pose:tmp.matrix.clone(),color});
  }
  function box(color:number,x:number,y:number,z:number,w:number,h:number,d:number,lit=false,yaw=0,roll=0,pitch=0) {
    tmp.position.set(x,y,z);
    tmp.rotation.set(pitch,yaw,roll,"YXZ");
    tmp.scale.set(w,h,d);
    store("plate",color,lit);
  }
  function pipe(color:number,r:number,a:Point,b:Point,lit=false) {
    diff.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]);
    tmp.position.set(...a).addScaledVector(diff,.5);
    tmp.scale.set(r,diff.length(),r);
    tmp.quaternion.setFromUnitVectors(axis,diff.normalize());
    store("pipe",color,lit);
  }
  function drum(color:number,x:number,y:number,z:number,r:number,h:number,lit=false) {
    pipe(color,r,[x,y,z],[x,y+h,z],lit);
  }
  function orb(color:number,x:number,y:number,z:number,r:number,lit=false,h=r) {
    tmp.position.set(x,y,z);
    tmp.rotation.set(0,0,0);
    tmp.scale.set(r,h,r);
    store("orb",color,lit);
  }
  function vial(color:number,x:number,y:number,z:number,r:number) {
    tmp.position.set(x,y,z);
    tmp.rotation.set(0,0,0);
    tmp.scale.setScalar(r);
    store("flask",color,true);
    drum(brass,x,y+r*2.15,z,r*.42,r*.19);
    drum(0x743420,x,y+r*2.53,z,r*.32,r*.44);
    drum(black,x,y+r*2.84,z,r*.36,r*.12);
  }
  function ring(color:number,x:number,y:number,z:number,r:number,lit=false,yaw=0) {
    tmp.position.set(x,y,z);
    tmp.rotation.set(0,yaw,0);
    tmp.scale.setScalar(r);
    store("band",color,lit);
  }
  function conduit(color:number,r:number,...points:Point[]) {
    for(let i=1;i<points.length;i++) {
      const a=points[i-1], b=points[i];
      pipe(color,r,a,b);
      if (i>1) orb(color,...a,r);
      const n=Math.max(2,Math.ceil(Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])/14));
      const at=(t:number):Point=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];
      for(let j=0;j<n;j++) {
        const t=(j+.5)/n;
        pipe(j%2?iron:brass,r*1.22,at(t-.034/n),at(t+.034/n));
      }
    }
  }
  function lamp(x:number,y:number,z:number,color=warm) {
    drum(color,x,y-1.42,z,.99,2.84,true);
    for(const dy of [-1.57,1.42]) drum(brass,x,y+dy,z,1.28,.21);
    for(const side of [-1,1]) drum(black,x+side*.88,y-1.46,z,.13,2.92);
    orb(iron,x,y+1.6,z,1.21,false,.64);
    addLantern(group,x,y,z,new THREE.Color(color));
  }
  function railing(x:number,y:number,z:number,dx:number,dz:number) {
    const count=Math.ceil(Math.hypot(dx,dz)/5);
    for(let i=0;i<=count;i++) drum(iron,x+dx*i/count,y,z+dz*i/count,.19,4.52);
    for(const h of [1.71,4.24]) pipe(h>2?brass:black,.19,[x,y+h,z],[x+dx,y+h,z+dz]);
  }
  function finish() {
    const c=new THREE.Color();
    batches.forEach((batch,i)=>{
      for(const [kind,instances] of batch) {
        const mesh=new THREE.InstancedMesh(shapes[kind],kind==="flask"?bottles():paints[i],instances.length);
        instances.forEach(({pose,color},j)=>{
          mesh.setMatrixAt(j,pose);
          mesh.setColorAt(j,c.setHex(color));
        });
        mesh.userData.decorative=true;
        if (i===0) mesh.userData.finish="pipework";
        mesh.receiveShadow=i===0;
        group.add(mesh);
      }
    });
    return group;
  }
  return {box,pipe,drum,orb,vial,ring,conduit,railing,lamp,finish,dispose:()=>roughness.dispose()};
}
export type Ironwork=ReturnType<typeof ironwork>;

/** Refract a bright interior through a dark glass rim. The fill line and
 * air bubbles are fixed to each vessel, the reflections to the camera. */
function bottles() {
  const m=new THREE.MeshBasicMaterial();
  m.onBeforeCompile=shader=>{
    const varying="varying vec3 vial, toEye, glassNormal; varying float batch;\n";
    shader.vertexShader=varying+shader.vertexShader.replace("#include <project_vertex>",`
      #include <project_vertex>
      vial=position;
      toEye=-mvPosition.xyz;
      glassNormal=normalMatrix*mat3(instanceMatrix)*normal;
      batch=fract(dot(instanceMatrix[3].xz,vec2(.132,.319)));
    `);
    shader.fragmentShader=varying+shader.fragmentShader.replace("#include <color_fragment>",`
      #include <color_fragment>
      vec3 n=normalize(glassNormal), v=normalize(toEye);
      float cosTheta=clamp(dot(n,v),0.,1.);
      float rim=pow(1.-cosTheta,2.7);
      float h=vial.y-(.88+batch*.87)+.095*cosTheta;
      float aa=max(.012,fwidth(h)*.7);
      float liquid=1.-smoothstep(-aa,aa,h);
      float line=1.-smoothstep(.0,.051+aa,abs(h));
      vec2 uv=vec2(atan(vial.z,vial.x),vial.y)*vec2(5.,3.)+batch*31.;
      vec2 p=fract(uv)-.5;
      float gas=fract(sin(dot(floor(uv),vec2(13.45,7.88)))*118.37);
      float bubbles=(1.-smoothstep(.02,.13+aa,abs(length(p)-.13)))*step(.81,gas)*liquid;
      vec3 r=reflect(-v,n);
      float glint=pow(max(0.,dot(r,normalize(vec3(-.69,.75,.93)))),39.);
      float rail=exp(-92.*abs(r.x-.54))*max(0.,1.-abs(r.y));
      float glow=(.29+.79*cosTheta)*liquid+line*.39+.16*(1.-rim);
      glow*=smoothstep(.0,.44,vial.y);
      diffuseColor.rgb=diffuseColor.rgb*glow+vec3(.014,.019,.016);
      diffuseColor.rgb+=vec3(.66,.93,1.)*(.22*rim+.8*glint+.35*rail+.23*bubbles+.19*line);
    `);
  };
  return m;
}
