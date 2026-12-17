import { DynamicDrawUsage, Matrix4, type Object3D, Vector3 } from "three";
import type { Bone, Costume, Rect, Row } from "./costume";

// The sculpt uses the costume's vertical measurements, with X relative to
// the spine and positive Z facing the player. All pieces join the existing
// batches on their respective bones, including the small screws and seams.
export type Point=[x:number,y:number,z:number];
type Finish="steel"|"bronze"|"hide"|"nickel"|"chem"|"pallor";
const swatch:Record<Finish,Rect>={
  steel:[211,257,326,318],bronze:[196,308,362,376],
  nickel:[510,542,587,575],hide:[211,413,272,458],
  chem:[211,257,326,318],pallor:[556,416,698,495],
};
export const front:Point=[0,0,1];
export const down:Point=[0,1,0];
export const shift=([x,y,z]:Point,[a,b,c]:Point,t=1):Point=>[x+a*t,y+b*t,z+c*t];
const between=(a:Point,b:Point,t:number)=>shift(a,shift(b,a,-1),t);

export function metalwork(c:Costume) {
  function surface(part:Bone,finish:Finish,n:number,m:number,at:(u:number,v:number)=>Point,wrap=false) {
    const [l,h,r,b]=swatch[finish];
    c.grid(part,finish,n,m,(u,v)=>{
      const [x,y,z]=at(u,v);
      return [c.axis+x,y,z,l+(r-l)*u,h+(b-h)*v];
    },false,wrap);
  }
  function loft(part:Bone,finish:Finish,rows:Row[],segments=14) {
    c.loft(part,finish,rows.map(([y,l,r,d,z])=>[y,c.axis+l,c.axis+r,d,z]),
      {patch:swatch[finish],segments});
  }
  function tube(part:Bone,finish:Finish,r:number,tip:number,...points:Point[]) {
    c.curl(part,finish,swatch[finish],r,tip,points.map(([x,y,z])=>[c.axis+x,y,z]));
  }
  // Blend a subset of a batch between its support and a moving joint.
  // Always start in the rest pose so repeated gestures cannot cause drift.
  function flex(part:Bone,finish:Finish,joint:Object3D,weight:(p:Vector3)=>number) {
    joint.updateMatrix();
    const inverse=joint.matrix.clone().invert(),delta=new Matrix4();
    c.bindings.push((bone,kind,g)=>{
      if(bone!==part || kind!==finish) return;
      const {position,normal}=g.attributes;
      const moving:{i:number;k:number;p:Vector3;n:Vector3}[]=[];
      const v=new Vector3();
      for(let i=0;i<position.count;i++) {
        const k=weight(v.fromBufferAttribute(position,i));
        if(k>0) moving.push({i,k,p:v.clone(),n:new Vector3().fromBufferAttribute(normal,i)});
      }
      if(!moving.length) return;
      if("setUsage" in position) position.setUsage(DynamicDrawUsage);
      if("setUsage" in normal) normal.setUsage(DynamicDrawUsage);
      c.gestures.push(()=>{
        joint.updateMatrix();
        delta.multiplyMatrices(joint.matrix,inverse);
        for(const {i,k,p,n} of moving) {
          v.copy(p).applyMatrix4(delta).lerp(p,1-k);
          position.setXYZ(i,v.x,v.y,v.z);
          v.copy(n).transformDirection(delta).lerp(n,1-k).normalize();
          normal.setXYZ(i,v.x,v.y,v.z);
        }
        position.needsUpdate=normal.needsUpdate=true;
      });
    });
  }
  /** Turn a stepped profile around an axle. Returning along the inside
   * edge of the profile creates the cavity of the recessed muzzle. */
  function lathe(part:Bone,finish:Finish,start:Point,direction:Point,
    profile:[distance:number,radius:number][],sides=14) {
    const axis=new Vector3(...direction).normalize();
    const right=(Math.abs(axis.y)>.96 ? new Vector3(0,0,1) : new Vector3(0,1,0)).cross(axis).normalize();
    const up=axis.clone().cross(right);
    const [x,y,z]=start;
    surface(part,finish,sides,profile.length-1,(u,v)=>{
      const [d,r]=profile[Math.round(v*(profile.length-1))];
      const a=2*Math.PI*u,h=r*Math.cos(a),k=r*Math.sin(a);
      return [x+axis.x*d+right.x*h+up.x*k,y+axis.y*d+right.y*h+up.y*k,z+axis.z*d+right.z*h+up.z*k];
    },true);
  }
  function strut(part:Bone,finish:Finish,a:Point,b:Point,r:number,tip=r,sides=10) {
    const dir=shift(b,a,-1);
    lathe(part,finish,a,dir,[[0,0],[0,r],[Math.hypot(...dir),tip],[Math.hypot(...dir),0]],sides);
  }
  function stud(part:Bone,p:Point,axis:Point,r=12) {
    lathe(part,"nickel",p,axis,[[-r*.49,r*.86],[r*.24,r],[r*.58,r*.63],[r*.58,0]],7);
  }
  // Loft through polygonal outlines. The two sides of each crease have
  // separate normals so even narrow bevels catch a strip of light.
  function join(part:Bone,finish:Finish,rings:Point[][],close=true) {
    const n=rings[0].length;
    for(let i=0;i<(close?n:n-1);i++) {
      surface(part,finish,1,rings.length-1,(u,v)=>rings[Math.round(v*(rings.length-1))][(i+u)%n]);
    }
  }
  function plate(part:Bone,finish:Finish,border:Point[],rise:Point,bevel=.13) {
    const centre=border.reduce<Point>((a,b)=>shift(a,b,1/border.length),[0,0,0]);
    const edge=border.map(p=>shift(p,rise,.61));
    const top=border.map(p=>shift(between(p,centre,bevel),rise));
    join(part,finish,[border,edge,top]);
    const peak=shift(centre,rise);
    surface(part,finish,top.length,1,(u,v)=>v ? peak : top[Math.round(u*top.length)%top.length],true);
  }
  return {loft,tube,flex,lathe,strut,stud,join,plate};
}
export type Metalwork=ReturnType<typeof metalwork>;
