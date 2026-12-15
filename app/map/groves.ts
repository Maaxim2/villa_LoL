import * as THREE from "three";
import { mulberry32, noise } from "./terrain";

/** The same set of leaves is instanced in many orientations and tints. */
function foliage(positions:number[], colors:number[]) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  geo.computeVertexNormals();
  return geo;
}

export function leafyCrown() {
  const rng = mulberry32(96);
  const positions:number[]=[], colors:number[]=[];
  // Branch tips catch more sun than the centre of the canopy.
  for(let i=0;i<100;i++){
    const a=2.4*i, t=rng()*1.7-.7, r=Math.sqrt(1-t*t)*(.81+.35*rng());
    const x=Math.cos(a)*r, z=Math.sin(a)*r, w=.11+rng()*.23;
    const k=.74 + t*.35 + rng()*.49;
    positions.push(x-w,t-.12,z+w*.4, x+w,t-w*.6,z+w, x+w*.4,t+w*.5,z-w);
    colors.push(k*.75,k*.82,k*.91, k,k,k, k*1.35,k*1.32,k*1.14);
  }
  return foliage(positions,colors);
}

export function palmFronds() {
  const rng = mulberry32(452);
  const positions:number[]=[], colors:number[]=[];
  for(let i=0;i<11;i++) {
    const a=i*2.4, dx=Math.sin(a),dz=Math.cos(a);
    const reach=.65+rng()*.48, sag=.18+rng()*.52;
    const point=(t:number,side:number)=>{
      const w=side*.128*Math.sin(t*Math.PI);
      const h=t*(1-t)*1.8-sag*t - Math.abs(w)*.85;
      positions.push(t*reach*dx-dz*w,h,t*reach*dz+dx*w);
      colors.push(.75+t*.65, .64+t*.7,.64+t*.39);
    };
    for(let j=0;j<9;j++) for(const s of [-1,1]) {
      const t=j/9;
      point(t,0); point(t+.135,s); point(t+.105,0);
      point(t,0); point(t+.052,s*.87); point(t+.135,s);
    }
  }
  return foliage(positions,colors);
}

export function rockSpur() {
  // Break the uniform slopes with exposed, fissured faces in different strata.
  const g = new THREE.CylinderGeometry(.42,.91,2,7,4);
  const p = g.attributes.position;
  for(let i=0;i<p.count;i++) {
    const x=p.getX(i), y=p.getY(i), z=p.getZ(i);
    const k=1+noise(x*5,z*5)*.24+noise(x+z,y*3)*.21;
    p.setXYZ(i,x*k-.21*y,y+noise(x*3,z*3)*.16,z*k);
  }
  g.computeVertexNormals();
  return g;
}
