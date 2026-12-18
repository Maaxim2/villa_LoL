import type { Matrix4, Vector3 } from "three";
import { position, trail, WORLD } from "./trail";
import { OFFSHORE } from "../../lib/geography";

export const ORBIT_RADIUS = 2210;

/** Project the fixed route with the atlas' orthographic view-projection
 * matrix. Heights and the world-space path do not change during a drag. */
export function trailProjection(elevation:(elo:number)=>number) {
  const route=trail.map(([elo,x,z])=>({elo,x:x-WORLD.w/2,y:elevation(elo),z:z-WORLD.h/2}));
  const points=new Array<string>(route.length);
  return (view:Matrix4,width:number,height:number,elo:number)=>{
    const m=view.elements;
    function point(x:number,y:number,z:number) {
      const u=(m[0]*x+m[4]*y+m[8]*z+m[12]+1)*width/2;
      const v=(1-(m[1]*x+m[5]*y+m[9]*z+m[13]))*height/2;
      return u.toFixed(1)+","+v.toFixed(1);
    }
    let passed=0;
    for(let i=0;i<route.length;i++) {
      const p=route[i];
      points[i]=point(p.x,p.y,p.z);
      if(p.elo<elo) passed++;
    }
    const end=position(elo);
    const progress=points.slice(0,passed);
    progress.push(point(end.x-WORLD.w/2,elevation(elo),end.y-WORLD.h/2));
    return {path:points.join(" "),progress:progress.join(" ")};
  };
}

/** Accessible hit area at overview scale, then a soft zoom limit so the
 * entire portrait stays usable on small screens and short landscape views. */
export function encounterSize(zoom:number,width:number,height:number,regions=false) {
  const small=width<=580;
  const start=regions ? (small?36:48) : (small?44:62);
  const limit=Math.max(start,Math.min(216,width*.38,height*.38));
  // Reach a readable size sooner on shallow landscape screens.
  const rate=limit<170 ? .62 : .46;
  return Math.round(start+(limit-start)*(1-Math.exp(-rate*Math.max(0,zoom-1))));
}

/** Cursor zoom can move the camera along the viewing ray. In an orthographic
 * projection only zoom controls scale. Restore the depth without changing
 * the bearing, and progressively recentre the islands when zooming out. */
export function stabiliseOrbit(eye:Vector3,target:Vector3,zoom:number,frame:ReturnType<typeof frameAtlas>) {
  eye.sub(target);
  if (!eye.lengthSq()) eye.set(0,frame.sin,frame.cos);
  eye.setLength(ORBIT_RADIUS);
  const reach = Math.min(1,Math.max(0,(zoom-1)/.55));
  const bound = (value:number, centre:number, extent:number) =>
    Math.min(centre+(extent-centre)*reach,Math.max(centre-(extent+centre)*reach,value));
  target.x=bound(target.x,0,WORLD.w/2+OFFSHORE);
  target.z=bound(target.z,frame.centreZ,WORLD.h/2+OFFSHORE);
  target.y=Math.min(325,Math.max(0,target.y));
  eye.add(target);
}

/** Fit an orthographic atlas looking north. The northernmost landmark is the
 * summit, the southernmost is at sea level. Lower the horizon on wide screens. */
export function frameAtlas(width: number, height: number, summit: number) {
  const ratio = width / height;
  const pitch = Math.atan(Math.min(1.95, Math.max(.59, 2.45 / (ratio * ratio))));
  const sin = Math.sin(pitch), cos = Math.cos(pitch);
  const projectedHeight = (WORLD.h+2*OFFSHORE)*sin + summit*cos;
  const unitsPerPixel = Math.max((WORLD.w+2*OFFSHORE+36)/width, (projectedHeight+48)/height);
  const centreHeight = 75;
  // Raising the camera target shifts the coast. Compensate on the ground plane.
  const centreZ = (centreHeight - summit/2) * cos/sin;
  return { unitsPerPixel, centreZ, centreHeight, sin, cos };
}
