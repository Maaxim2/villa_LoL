import * as THREE from "three";
import { model } from "./model";
import { trimSails } from "./galleon";
import { secrets } from "./secrets";
import { capitals } from "../../lib/geography";
import { WORLD } from "./trail";
import { surfaceWaves, waveHeight } from "./swell";
import type { seabirds } from "./explore/wildlife";

const tau=2*Math.PI;
const X=WORLD.w/2,Z=WORLD.h/2;

export const channels = [
  [[347,847],[390,824],[443,840],[483,870],[438,878],[388,857]],
  [[1087,385],[1198,339],[1353,348],[1338,378],[1184,391]],
  [[1037,783],[1100,765],[1092,833],[984,876],[883,864],[966,854],[1025,828]],
  [[-195,995],[-154,939],[-70,915],[18,926],[60,987],[14,1080],[-114,1092],[-190,1063]],
].map(path=>new THREE.CatmullRomCurve3(path.map(([x,z])=>new THREE.Vector3(x-X,0,z-Z)),true));

function rig(colour:number){
  const m=model();
  const hull=new THREE.SphereGeometry(1,16,6).scale(13,3.8,4.2);
  m.add(hull,0x6a3922,0,.2,0);
  m.add(new THREE.CylinderGeometry(1,.95,.62,16).scale(12,1,3.9),0xd6a767,0,2.1,0);
  m.beam(0x362827,-2,11,0,.64,20,.64);
  m.beam(0xf8c465,-4,20.2,0,4,1.8,.24);
  for(const s of [-1,1]){
    const sail=new THREE.PlaneGeometry(1,1,7,9);
    const p=sail.attributes.position;
    for(let j=0;j<p.count;j++){
      const u=p.getX(j)+.5,v=p.getY(j)+.5;
      const x=-2+s*(.5+u*(1-v)*(s>0?12:9));
      const y=4+v*(s>0?13:15)+u*(1-v);
      const z=1.95*Math.sin(Math.PI*u)*(1-v)+.72*Math.sin(Math.PI*v);
      p.setXYZ(j,x,y,z);
    }
    sail.computeVertexNormals();
    m.add(sail,s>0 ? 0xffe6bc:colour,0,0,0);
  }
  const ship=m.finish();
  ship.userData.finish="rigging";
  return ship;
}

function zeppelin(){
  const m=model();
  const gold=0xeaa850, navy=0x165461;
  m.add(new THREE.SphereGeometry(1,30,18).scale(34,12,12),0xf0cd91,0,0,0);
  for(const x of [-26,-15,-5,5,15,26]){
    const r=12*Math.sqrt(1-x*x/1156);
    m.add(new THREE.TorusGeometry(r,.55,5,30).rotateY(Math.PI/2),gold,x,0,0);
  }
  for(const s of [-1,1]){
    m.beam(navy,-25,7*s,0,11,8,1.5,-s*.44);
    m.beam(navy,-25,0,8*s,11,1.5,8);
    m.beam(gold,12*s,-12,0,.9,12,.9,-s*.4);
    for(let i=0;i<14;i++){
      const x=i*4-26;
      m.beam(navy,x,0,s*12*Math.sqrt(1-x*x/1156),4.3,2.6,.9);
    }
  }
  m.add(new THREE.SphereGeometry(1,18,8).scale(12,4,4),navy,0,-18,0);
  m.beam(gold,0,-16,0,23,1.1,7);
  for(const s of [-1,1]) for(let i=-3;i<=3;i++) m.beam(0xffcd6b,i*2.7,-18,s*3.47,1.46,1.93,1);
  m.add(new THREE.SphereGeometry(3,10,8),gold,32,0,0);
  m.beam(gold,-14,-18,0,9,1,1);
  const ship=m.finish();
  ship.userData.finish="rigging";
  const rotor=new THREE.Mesh(new THREE.BoxGeometry(.8,11,1.2),new THREE.MeshStandardMaterial({color:0xaf6b30}));
  rotor.position.set(-18,-18,0);
  ship.add(rotor);
  return {ship,rotor};
}

function wake(){
  // The foam disperses as it travels aft. The skiff's hull masks the root.
  const g=new THREE.PlaneGeometry(1,1,16,20);
  const p=g.attributes.position;
  for(let i=0;i<p.count;i++) p.setXYZ(i,-9-(p.getY(i)+.5)*39,.18,34*p.getX(i));
  const m=new THREE.ShaderMaterial({
    uniforms:{elapsed:{value:0}},transparent:true,depthWrite:false,side:THREE.DoubleSide,
    vertexShader:`
      varying vec2 at;
      uniform float elapsed;
      ${surfaceWaves}
      void main(){
        at=uv;
        vec3 p=(modelMatrix*vec4(position,1.)).xyz;
        if(!isOrthographic) p.y+=seaState(p.xz,elapsed).x*(1.-smoothstep(100.,390.,distance(p.xz,cameraPosition.xz)));
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying vec2 at;
      uniform float elapsed;
      void main(){
        float s=at.y;
        float ripples=sin((s-elapsed*.29)*43.+at.x*9.);
        float d=abs(abs(at.x-.5)-(.082+s*.338+.013*ripples));
        float a=(1.-smoothstep(.0,.034+.061*s,d))*(1.-s)*(.75+.23*ripples);
        gl_FragColor=vec4(.59,.9,1.,a);
        #include <colorspace_fragment>
      }`
  });
  return new THREE.Mesh(g,m);
}

/** One flock mesh, with separate shoulder and wrist angles. Birds glide
 * and bank through turns on slightly different beats. */
const zones=[
  [348,782,101,77,92],[capitals.bilgewater.x+49,capitals.bilgewater.z+115,129,69,85],
  [capitals.demacia.x+77,capitals.demacia.z+88,93,45,120],
  [capitals.piltover.x-157,capitals.piltover.z+56,128,63,138],
  [capitals.ionia.x,capitals.ionia.z+100,104,53,112],
];
export const gullCount=zones.length*5;
function gulls(effects:THREE.Scene){
  const g=new THREE.BufferGeometry();
  const count=gullCount;
  const p=new THREE.BufferAttribute(new Float32Array(count*9*3),3).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute("position",p);
  const indices:number[]=[], paint:number[]=[];
  for(let i=0;i<count;i++){
    const k=i*9;
    const c=new THREE.Color();
    for(let j=0;j<9;j++){
      c.setHex(j===4||j===8?0x273b4e:0xf6f2de);
      paint.push(c.r,c.g,c.b);
    }
    for(const a of [k+1,k+5]) indices.push(k,a,a+1,a,a+1,a+2,a+1,a+2,a+3);
  }
  g.setAttribute("color",new THREE.Float32BufferAttribute(paint,3));
  g.setIndex(indices);
  const birds=new THREE.Mesh(g,new THREE.MeshBasicMaterial({side:THREE.DoubleSide, vertexColors:true}));
  birds.frustumCulled=false;
  effects.add(birds);
  return (time:number,flock?:ReturnType<typeof seabirds>)=>{
    birds.visible=!flock;
    zones.forEach(([cx,cz,rx,rz,alt],j)=>{
      for(let i=0;i<5;i++){
        const s=(j*5+i)*9;
        const phase=time*(.217+j*.019)+j*1.7-i*.106;
        const dx=Math.cos(phase),dz=Math.sin(phase), width=rx+(i%2?7:-6);
        const x=cx-X+dx*width,z=cz-Z+dz*(rz+i*3);
        const y=alt+Math.sin(phase*2+i)*6+i*2.1;
        const beat=time*10.4+i*3.9;
        const glide=THREE.MathUtils.smoothstep(Math.sin(time*1.37+i*.72),-.38,.46);
        const lift=.16+.63*Math.sin(beat)*glide;
        const flex=-.19+.32*Math.sin(beat-1.6)*glide;
        if(flock) {
          flock.place(j*5+i,x,y,z,-Math.atan2(dx*(rz+i*3),-dz*width),lift,lift+flex);
          continue;
        }
        p.setXYZ(s,x-dz*1.9,y,z+dx*1.9);
        for(const side of [-1,1]){
          const a=s+(side===1?1:5);
          const shoulder=side*.19+lift;
          const wrist=shoulder+flex;
          const reach=2.65*Math.cos(shoulder), rise=2.65*Math.sin(shoulder);
          const tip=reach+3.4*Math.cos(wrist);
          p.setXYZ(a,x+dz*1.3,y-.27,z-dx*1.3);
          p.setXYZ(a+1,x+side*dx*reach+dz*.95,y+rise,z+side*dz*reach-dx*.95);
          p.setXYZ(a+2,x+side*dx*reach-dz*.88,y+rise-.23,z+side*dz*reach+dx*.88);
          p.setXYZ(a+3,x+side*dx*tip+dz*1.45,y+rise+3.4*Math.sin(wrist),z+side*dz*tip-dx*1.45);
        }
      }
    });
    if(flock) flock.flush();
    else p.needsUpdate=true;
  };
}

export function harbourTraffic(effects:THREE.Scene, galleon:THREE.Group){
  const vessels=new THREE.Group();
  const fleet=channels.map((path,i)=>{
    const ship=rig([0xb94f35,0x3c847a,0xe5993b,0x9b314e][i]);
    const foam=wake();
    vessels.add(ship,foam);
    return {path,ship,foam};
  });
  const a=zeppelin();
  const birds=gulls(effects);
  vessels.add(a.ship,galleon);
  effects.add(vessels);
  const at=new THREE.Vector3(), tangent=new THREE.Vector3();
  function animate(time:number,flock?:ReturnType<typeof seabirds>) {
    // Exploration owns the ship transform. Restore the atlas's fixed
    // secret and its picking volume as soon as the traveller leaves.
    if(!flock) {
      galleon.position.set(secrets.ship.x-X,.46+Math.sin(time*1.8)*.89,secrets.ship.y-Z);
      galleon.rotation.set(.053*Math.sin(time*1.87),.43+.036*Math.sin(time*.54),.032*Math.sin(time*1.27),"YXZ");
      trimSails(galleon,time,0);
    }
    for(let i=0;i<fleet.length;i++){
      const {ship,path,foam}=fleet[i];
      const u=(time*(10+2*i)/path.getLength()+.15+i*.26)%1;
      path.getPointAt(u,at); path.getTangentAt(u,tangent);
      ship.position.copy(at);
      const bearing=-Math.atan2(tangent.z,tangent.x);
      if(flock) {
        const bow=waveHeight(at.x+8*tangent.x,at.z+8*tangent.z,time);
        const stern=waveHeight(at.x-8*tangent.x,at.z-8*tangent.z,time);
        ship.position.y=(bow+stern)*.5;
        ship.rotation.set(.05*Math.sin(time*2.9+i),bearing,(bow-stern)/16,"YXZ");
      } else {
        ship.position.y=.44*Math.sin(time*2.7+i);
        ship.rotation.set(.07*Math.sin(time*2.9+i),bearing,.06*Math.sin(time*2.3+i),"YXZ");
      }
      foam.position.copy(at);
      foam.rotation.y=bearing;
      foam.material.uniforms.elapsed.value=time;
    }
    const turn=.093*time+2.32;
    a.ship.position.set(capitals.piltover.x-X+149*Math.cos(turn),215+5.4*Math.sin(.53*time),capitals.piltover.z-Z+116*Math.sin(turn));
    a.ship.rotation.set(.075*Math.sin(turn*2),-Math.atan2(116*Math.cos(turn),-149*Math.sin(turn)),.034*Math.cos(time*.49),"YXZ");
    a.rotor.rotation.x=time*11;
    birds(time,flock);
  }
  return {animate,vessels};
}
