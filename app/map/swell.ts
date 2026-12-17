import * as THREE from "three";
import { mulberry32 } from "./terrain";

// Four scene units to a metre. Deep-water dispersion gives the long
// swells a faster phase velocity than the short, crossing wind waves.
const waves = [
  // wavelength, direction, amplitude, phase
  [88,.46,.54,1.3], [53,1.17,.37,4.7], [32,-.56,.23,.5],
  [21,.22,.134,3.8], [12,1.82,.076,2.1], [7.6,-.17,.043,5.9],
].map(([length,angle,amplitude,phase])=>{
  const k=2*Math.PI/length;
  return {x:k*Math.sin(angle),z:k*Math.cos(angle),omega:Math.sqrt(39.24*k),amplitude,phase};
});

/** Centre-relative scene coordinates. The camera, spray and the hull
 * sample the same crests as the vertex shader, including their harmonics. */
export function waveHeight(x:number,z:number,seconds:number) {
  let height=0;
  for(const w of waves) {
    const s=Math.sin(x*w.x+z*w.z-w.omega*seconds+w.phase);
    height+=w.amplitude*(s+.18*(s*s-.5));
  }
  return height;
}

export const surfaceWaves = `
  // Return displacement and its analytic X/Z derivatives together.
  vec3 waveBand(vec2 p,float t,vec2 k,float omega,float a,float phase) {
    float angle=dot(p,k)-omega*t+phase;
    float s=sin(angle);
    return a*vec3(s+.18*(s*s-.5), k*cos(angle)*(1.+.36*s));
  }
  vec3 seaState(vec2 p,float t) {
    return ${waves.map(w=>`waveBand(p,t,vec2(${w.x},${w.z}),${w.omega},${w.amplitude},${w.phase})`).join("+\n")};
  }
`;

/** Concentrate vertices around the lens. With a continuous grid the
 * shoreline can't split at the boundary between two levels of detail. */
export function oceanGrid() {
  const count=176;
  const mesh=new THREE.PlaneGeometry(2,2,count,count);
  const p=mesh.attributes.position;
  const stretch=(v:number)=>v*(62+v*v*(175+3200*v**10));
  for(let i=0;i<p.count;i++) p.setXY(i,stretch(p.getX(i)),stretch(p.getY(i)));
  return mesh;
}

// A finite lens crosses the surface over several frames. Saturate at a
// shallow swimming depth even when a trough passes overhead.
export function immersionAt(eye:THREE.Vector3, seconds:number) {
  const signed=waveHeight(eye.x,eye.z,seconds)-eye.y;
  return THREE.MathUtils.clamp(.5+signed/6,0,1);
}

/** Two overlapping wave spectra, stored as XY slopes. Integer wave
 * numbers make every edge periodic. Build once when walking onto the
 * map, then the GPU can advect the two bands at different speeds. */
export function waveSlopes() {
  const n=256,rand=mulberry32(318),data=new Float32Array(n*n*4);
  const wave=Float32Array.from({length:n},(_,i)=>Math.sin(i*2*Math.PI/n));
  for(let i=0;i<96;i++) {
    const band=i%2, frequency=(band?9:2)*6**rand();
    const angle=(rand()-.5)*2.34+band*.77;
    const x=Math.round(Math.sin(angle)*frequency), z=Math.round(Math.cos(angle)*frequency);
    const phase=Math.floor(rand()*n), amplitude=(.015+.043*rand())/frequency;
    for(let b=0;b<n;b++) for(let a=0;a<n;a++) {
      const slope=wave[(phase+x*a+z*b)&255]*amplitude;
      const j=4*(b*n+a)+2*band;
      data[j]+=slope*x;
      data[j+1]+=slope*z;
    }
  }
  const texture=new THREE.DataTexture(Uint8Array.from(data,v=>THREE.MathUtils.clamp(128+v*127,0,255)),n,n);
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
  texture.generateMipmaps=true;
  texture.magFilter=THREE.LinearFilter;
  texture.minFilter=THREE.LinearMipmapLinearFilter;
  texture.needsUpdate=true;
  return texture;
}

// Sample both sides of the same moving surface. Long, oblique undulations
// bend the shorter fronts out of alignment on broad stretches of water.
export const capillaryWaves = `
  uniform sampler2D waveField;
  vec2 seaRipples(vec2 p,float t) {
    vec2 wind=vec2(-.049,-.078)*t;
    mat2 bearing=mat2(.868,.496,-.496,.868);
    vec2 roll=(texture2D(waveField,bearing*p/237.+wind*.39,1.6).rg-.5)*bearing;
    vec2 primary=texture2D(waveField,(p+roll*18.)/46.+wind).rg-.5;
    vec2 crossing=(texture2D(waveField,bearing*(p-roll.yx*12.)/32.7+wind*vec2(.88,-.57)).rg-.5)*bearing;
    vec2 chop=texture2D(waveField,p/26.+wind*.72+primary*.043).ba-.5;
    vec2 fine=texture2D(waveField,p/10.-wind.yx*.97+crossing*.034).ab-.5;
    return roll*.38+primary*.74+crossing*.47+chop*.39+fine*.21;
  }
`;
