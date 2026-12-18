import * as THREE from "three";
import { groundY, mulberry32, peaks, type Terrain } from "./terrain";
import { capes } from "./capes";
import { lands, WORLD } from "./trail";

const halfX=WORLD.w/2, halfZ=WORLD.h/2;

/** Drifting blossom, sparks and snow in local wind fields. Each particle
 * loops between two elevations and fades at both ends of its trajectory. */
function weather(scene:THREE.Scene,t:Terrain, elapsed:{value:number}){
  const rand=mulberry32(37);
  const position:number[]=[], params:number[]=[];
  // centre X/Z, area, particle type, number
  const areas=[[325,386,125,0,190],[1315,160,147,2,360],
    [lands[1].x,lands[1].y,170,0,450],[lands[5].x,lands[5].y,189,2,750]];
  for(const [x,z,r,,crater] of peaks) if(crater) areas.push([x,z,r*.56,1,crater*11]);
  for(const {x,z,region} of capes) {
    if(region==="ionia") areas.push([x,z,165,0,420]);
    if(region==="targon") areas.push([x,z,217,2,920]);
  }
  for(const [x,z,r,kind,n] of areas){
    for(let i=0;i<n;i++){
      const a=rand()*Math.PI*2, d=Math.sqrt(rand())*r;
      const X=x+d*Math.cos(a), Z=z+d*Math.sin(a)*.78;
      const height=groundY(t,X,Z);
      if(height<=0) continue;
      position.push(X-halfX,height+(kind===1?10:1),Z-halfZ);
      params.push(rand(),rand(),rand(),kind);
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute("position",new THREE.Float32BufferAttribute(position,3));
  geo.setAttribute("seed",new THREE.Float32BufferAttribute(params,4));
  const m=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{elapsed},
    vertexShader:`
      uniform float elapsed;
      attribute vec4 seed;
      varying vec3 tint;
      varying float strength;
      varying float spin;
      void main(){
        float wind=elapsed*.82+seed.y*14.;
        bool spark=seed.w==1.;
        bool snow=seed.w>1.;
        float speed=spark?.39:(snow?.088:.155);
        float f=fract(seed.x+elapsed*speed*(.64+.65*seed.y));
        vec3 p=position;
        float fall=snow?93.:58.;
        p.y+=(spark?f:1.-f)*fall*(seed.z*.7+.53);
        p.x+=sin(wind*2.)*4.+(f-.5)*(spark?23.:39.);
        p.z+=cos(wind*2.7)*3.+f*(seed.z-.5)*18.;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        float scale = isOrthographic ? 1100. : 120. / max(1.,gl_Position.w);
        gl_PointSize=clamp(projectionMatrix[1][1]*scale*(.43+seed.z)*(snow?.76:1.04),1.,9.);
        tint=spark?vec3(1.,.28+.5*seed.x,.055):(snow?vec3(.82,.93,1.):vec3(1.,.39,.58));
        strength=smoothstep(.02,.23,f)*(1.-smoothstep(.72,1.,f))*(snow?.69:.96);
        spin=spark?0.:wind*4.;
      }`,
    fragmentShader:`
      varying vec3 tint;
      varying float strength;
      varying float spin;
      void main(){
        vec2 st=gl_PointCoord-.5;
        float axis=dot(st,vec2(cos(spin),sin(spin)));
        float d=length(vec2(length(st),axis*1.1));
        gl_FragColor=vec4(tint,strength*(1.-smoothstep(.25,.5,d)));
        #include <colorspace_fragment>
      }`
  });
  const flakes=new THREE.Points(geo,m);
  flakes.frustumCulled=false;
  scene.add(flakes);
}

export function atmosphere(scene:THREE.Scene,t:Terrain, mist:THREE.Texture){
  const elapsed={value:0};
  weather(scene,t,elapsed);
  // A chimney's puffs all use the same tint. Animate them in one draw,
  // keeping each source separate for depth sorting and frustum culling.
  const plane=new THREE.PlaneGeometry(1,1);
  const plume=(x:number,y:number,z:number,hot:boolean)=>{
    const count=hot?8:6;
    const material=new THREE.ShaderMaterial({
      uniforms:{elapsed,mist:{value:mist},hot:{value:hot},start:{value:(x%11)*.03},
        tint:{value:new THREE.Color(hot?0x69535d:0xf0f6ff)}},
      depthWrite:false,transparent:true,
      vertexShader:`
        uniform bool hot;
        uniform float elapsed,start;
        varying vec2 at;
        varying float opacity;
        void main(){
          float phase=start+float(gl_InstanceID)/(hot?8.:6.);
          float age=fract(phase+elapsed*(hot?.118:.255));
          float swirl=age*6.28+elapsed*1.44+modelMatrix[3].x;
          vec3 drift=vec3(age*32.+sin(swirl)*4.,47.,cos(swirl*.78)*5.-10.)*age*(hot?2.45:1.);
          vec4 eye=modelViewMatrix*vec4(drift,1.);
          float width=hot?43.+age*141.:9.+age*35.;
          float angle=age*1.12+phase*6.28;
          float c=cos(angle),s=sin(angle);
          eye.xy+=mat2(c,s,-s,c)*(position.xy*vec2(width,width*.86+8.));
          gl_Position=projectionMatrix*eye;
          at=uv;
          opacity=(hot?.63:.53)*smoothstep(0.,.18,age)*(1.-age*age);
        }`,
      fragmentShader:`
        uniform sampler2D mist;
        uniform vec3 tint;
        varying vec2 at;
        varying float opacity;
        void main(){
          gl_FragColor=vec4(tint,opacity*texture2D(mist,at).a);
          #include <colorspace_fragment>
        }`,
    });
    const cloud=new THREE.InstancedMesh(plane,material,count);
    cloud.position.set(x-halfX,y,z-halfZ);
    // Include the full upward drift and the far corners of the last puff.
    cloud.boundingSphere=new THREE.Sphere(new THREE.Vector3(16,24,-5).multiplyScalar(hot?2.45:1),hot?220:75);
    scene.add(cloud);
  };
  for (const [x,z,h] of [[1154,481,26],[1181,589,25],[1332,600,26],[1404,516,48]]) {
    plume(x+8,groundY(t,x,z)+h+19,z-7,false);
  }
  for(const [x,z,,,crater] of peaks) if(crater) plume(x,groundY(t,x,z)+7,z,true);

  // The brass gimbals turn about their own axes, centred on the observatory.
  const centre=lands.find(l=>l.id==="piltover")!;
  const axis=new THREE.Group();
  axis.position.set(centre.x-halfX,groundY(t,centre.x,centre.y),centre.y-halfZ);
  axis.scale.setScalar(1.1);
  axis.rotation.y=-.21;
  scene.add(axis);
  const brass=new THREE.MeshStandardMaterial({color:0xf0b961,metalness:.48,roughness:.36,emissive:0x5c3009});
  const rings=[[34,1.38,.2],[31,.42,-.45],[28,1.16,-.97]].map(([r,tilt,turn],i)=>{
    const ring=new THREE.Mesh(new THREE.TorusGeometry(r,.83,7,60),brass);
    ring.position.set(0,140,-8);
    ring.rotation.order="YXZ";
    const orb=new THREE.Mesh(new THREE.OctahedronGeometry(2.6),new THREE.MeshBasicMaterial({color:i===1?0xffdc83:0x86ffff}));
    orb.position.x=r;
    ring.add(orb);
    axis.add(ring);
    return {ring,tilt,turn};
  });
  return {
    animate(seconds:number){
      elapsed.value=seconds;
      rings.forEach(({ring,tilt,turn},i)=>{
        ring.rotation.set(tilt+.24*Math.sin(seconds*.58+i),turn+seconds*(i===1?-.42:.31),seconds*(.45+i*.17),"YXZ");
      });
    },
  };
}
