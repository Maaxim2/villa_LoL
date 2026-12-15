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
  // Overlapping leaf clusters follow the curve of the crown. Each folds
  // along its own midrib, catching the light on one side.
  for(let i=0;i<62;i++){
    const a=i*2.4, cos=Math.cos(a), sin=Math.sin(a);
    const t=rng()*1.67-.72, r=Math.sqrt(1-t*t)*(.81+.19*rng());
    const width=.12+rng()*.14, tilt=rng()*.13-.065;
    const k=.82 + t*.36 + rng()*.46;
    const point=(d:number, y:number, w:number, tint:number)=>{
      positions.push((r+d)*cos-w*sin, t+y, (r+d)*sin+w*cos);
      colors.push(tint*k,tint*k,tint*k);
    };
    const drop=.05+.27*rng()-.18*t;
    for (const side of [-1,1]) {
      point(-.28,.13,0,.68);
      point(.05,tilt*side,side*width,side===1 ? 1.15 : .93);
      point(.18,-drop,0,1.22);
    }
  }
  return foliage(positions,colors);
}

export function pineBoughs() {
  const rng = mulberry32(71);
  const positions:number[]=[], colors:number[]=[];
  const tips=20, skirt=[];
  for(let i=0;i<tips;i++) {
    const a=i*2*Math.PI/tips;
    const r=(i%2 ? .72 : .96)+rng()*.1;
    skirt.push([Math.cos(a)*r, (i%2 ? -.32 : -.46)-rng()*.11, Math.sin(a)*r]);
  }
  for(let i=0;i<tips;i++) {
    const a=skirt[i], b=skirt[(i+1)%tips];
    positions.push(...a,0,.54,0,...b,...b,0,-.34,0,...a);
    colors.push(.86,.95,.89, 1.62,1.47,1.36, .86,.95,.89, .63,.7,.73, .3,.39,.45, .63,.7,.73);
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
