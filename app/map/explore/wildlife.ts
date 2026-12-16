import * as THREE from "three";
import { model } from "../model";
import type { Textures } from "./textures";

type Patch="scales"|"fin"|"down"|"flight";
const tiles:Record<Patch,[number,number]>={scales:[0,.5],fin:[.5,.5],down:[0,0],flight:[.5,0]};

/** Four material swatches, shared across every school and every flock.
 * Inset the coordinates so mipmaps never put the dark bars on a wing. */
function coat(geometry:THREE.BufferGeometry,part:Patch) {
  const [u,v]=tiles[part], uv=geometry.attributes.uv;
  for(let i=0;i<uv.count;i++) {
    uv.setXY(i,u+.021+.458*uv.getX(i),v+.021+.458*uv.getY(i));
  }
  return geometry;
}

function sphere(w:number,h:number,d:number,part:Patch="down") {
  const tiny=w<.18;
  return coat(new THREE.SphereGeometry(1,tiny?6:10,tiny?4:7).scale(w,h,d),part);
}

/** Fin rays spread from a narrow joint. The tail has two longer lobes
 * and the flanks narrow progressively towards the caudal peduncle. */
export function reefFish() {
  const m=model(true);
  const body=new THREE.SphereGeometry(1,18,12).rotateZ(Math.PI/2);
  const {position:p,uv}=body.attributes;
  for(let i=0;i<p.count;i++) {
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    const depth=.56+.45*x+.13*Math.cos(x*3.2);
    p.setXYZ(i,x,y*depth-.054*x,z*depth*.41);
    uv.setXY(i,.5+.48*x,.5+.47*y);
  }
  body.computeVertexNormals();
  m.add(coat(body,"scales"),0xffffff,0,0,0);
  const tail=new THREE.PlaneGeometry(1,1,5,12), t=tail.attributes.position;
  for(let i=0;i<t.count;i++) {
    const s=t.getX(i)+.5, v=2*t.getY(i);
    t.setXYZ(i,-.78-s*(.47+.28*v*v),.036+v*(.061+.37*s),.051*Math.sin(v*5)*s);
  }
  tail.computeVertexNormals();
  m.add(coat(tail,"fin"),0xfff0cc,0,0,0);
  for(const s of [-1,1]) {
    const ridge=new THREE.PlaneGeometry(1,1,10,3),v=ridge.attributes.position;
    for(let i=0;i<v.count;i++) {
      const f=v.getX(i)+.5,k=v.getY(i)+.5;
      const x=-.77+f*1.16-k*.12;
      const h=.113+.49*f+.16*Math.sin(f*Math.PI);
      v.setXYZ(i,x,s*(h+.17*k*Math.sin(Math.PI*f)**.52-.101*(1-k))-.043*x,.03*k*Math.sin(6*f));
    }
    ridge.computeVertexNormals();
    m.add(coat(ridge,"fin"),0xfff0b5,0,0,0);
    m.add(sphere(.32,.107,.035,"fin").rotateY(s*.37).rotateZ(.33),0xffe6ce,.06,-.1,.312*s);
    m.add(sphere(.107,.112,.066),0xf9cd82,.722,.096,s*.229);
    m.add(sphere(.077,.086,.05),0x071325,.743,.098,s*.256);
    m.add(sphere(.021,.024,.021),0xffffff,.765,.127,s*.298);
  }
  m.add(sphere(.09,.026,.057),0x64413b,.969,-.083,0);
  return m.finish().geometry;
}

/** The atlas and perspective views use the same positions and beats.
 * Bend each wing around its shoulder, then around the wrist. The outer
 * feathers trail the inner wing in both height and rotation. */
export function seabirds(textures:Textures,count:number) {
  const m=model(true),white=0xfffdf3;
  m.add(sphere(1.46,.46,.39),white,0,0,0);
  m.add(sphere(.51,.399,.351),white,1.08,.245,0);
  m.add(coat(new THREE.ConeGeometry(.161,.68,8).rotateZ(-Math.PI/2),"fin"),0xffd079,1.81,.192,0);
  for(const s of [-1,1]) {
    m.add(sphere(.071,.077,.041),0x101928,1.286,.313,.315*s);
    m.add(sphere(.127,.081,.05,"fin").rotateY(.18*s),0xed8a4c,-1.34,-.207,s*.14);
    for(const primary of [false,true]) {
      const wing=new THREE.PlaneGeometry(1,1,12,8),p=wing.attributes.position;
      for(let i=0;i<p.count;i++) {
        const u=.5+p.getX(i),v=.5+p.getY(i);
        const z=primary?2.65+3.4*u:.21+2.44*u;
        const chord=primary?1.57*(1-u**1.36)+.047:1.75-.133*u;
        const leading=primary?.95-.85*u-1.42*u*u:.75+.2*u-.215*Math.sin(Math.PI*u);
        const barb=.048*Math.cos(u*44)*v;
        p.setXYZ(i,leading-chord*(v+barb),.153*Math.sin(v*Math.PI)-.123*v,s*z);
        if(primary) wing.attributes.uv.setXY(i,v,1-u);
      }
      wing.computeVertexNormals();
      m.add(coat(wing,primary?"flight":"down"),primary?0xf9faff:0xe9efff,0,0,0);
    }
  }
  const tail=new THREE.PlaneGeometry(1,1,5,9),p=tail.attributes.position;
  for(let i=0;i<p.count;i++) {
    const f=.5+p.getX(i),v=p.getY(i);
    p.setXYZ(i,-.83-f*(1.38-.63*v*v),-.074*f,(.39+.95*f)*v);
  }
  tail.computeVertexNormals();
  m.add(coat(tail,"down"),white,0,0,0);
  const geometry=m.finish().geometry;
  const beats=new THREE.InstancedBufferAttribute(new Float32Array(count*2),2);
  geometry.setAttribute("beat",beats.setUsage(THREE.DynamicDrawUsage));
  const material=new THREE.MeshStandardMaterial({map:textures.get("wildlife"),vertexColors:true,
    side:THREE.DoubleSide,roughness:.83});
  material.onBeforeCompile=shader=>{
    shader.vertexShader="attribute vec2 beat;\n"+shader.vertexShader
      .replace("#include <beginnormal_vertex>",`
        #include <beginnormal_vertex>
        float spread=abs(position.z), side=sign(position.z);
        vec2 arm=vec2(cos(beat.x),sin(beat.x));
        vec2 hand=vec2(cos(beat.y),sin(beat.y));
        vec2 turn=mix(arm,hand,step(2.65,spread));
        bool wing=spread>.46 && (spread>1. || position.x> -1.5);
        if(wing) {
          objectNormal.yz=mat2(turn.x,-side*turn.y,side*turn.y,turn.x)*objectNormal.yz;
        }
      `)
      .replace("#include <begin_vertex>",`
        #include <begin_vertex>
        if(wing) {
          vec2 bend=vec2(.21,0.)+min(2.44,spread-.21)*arm+max(0.,spread-2.65)*hand;
          transformed.zy=vec2(side*(bend.x-position.y*turn.y),bend.y+position.y*turn.x);
        }
      `);
  };
  const mesh=new THREE.InstancedMesh(geometry,material,count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled=false;
  const clip=new THREE.Matrix4(), frustum=new THREE.Frustum(), bounds=new THREE.Sphere(new THREE.Vector3(),7);
  let cull=false,visible=0;
  function focus(camera:THREE.Camera) {
    frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    cull=true;
  }
  const pose=new THREE.Object3D();
  function place(i:number,x:number,y:number,z:number,heading:number,shoulder:number,wrist:number) {
    if(cull) {
      bounds.center.set(x,y,z);
      if(!frustum.intersectsSphere(bounds)) return;
      i=visible++;
    }
    pose.position.set(x,y,z);
    pose.rotation.set(-.19,heading,0,"YXZ");
    pose.updateMatrix();
    mesh.setMatrixAt(i,pose.matrix);
    beats.setXY(i,shoulder,wrist);
  }
  function flush() {
    mesh.count=cull?visible:count;
    visible=0;
    if(mesh.count) mesh.instanceMatrix.needsUpdate=beats.needsUpdate=true;
  }
  return {mesh,place,flush,focus};
}
