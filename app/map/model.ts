import * as THREE from "three";

type Point=[number,number,number];
const up=new THREE.Vector3(0,1,0);

export function spar(m:ReturnType<typeof model>,color:number,a:Point,b:Point,r:number,tip=r,sides=7) {
  const p=new THREE.Vector3(...a),d=new THREE.Vector3(...b).sub(p);
  const g=new THREE.CylinderGeometry(tip,r,d.length(),sides);
  p.addScaledVector(d,.5);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up,d.normalize()));
  m.add(g,color,p.x,p.y,p.z);
}

/** Bake the painted pieces of a rigid part into a single draw call. */
export function model(keepUV=false) {
  const pos:number[]=[],normals:number[]=[],tints:number[]=[],uv:number[]=[],indices:number[]=[];
  const tint=new THREE.Color();
  function add(shape:THREE.BufferGeometry,paint:number,x:number,y:number,z:number){
    const g=shape.translate(x,y,z);
    const p=g.attributes.position, n=g.attributes.normal, c=g.attributes.color;
    tint.setHex(paint);
    // Keep shared vertices shared, including across shadow passes. Never
    // weld separate parts: their seams, colours and normals can differ.
    const used=g.index && new Int32Array(p.count).fill(-1);
    for(let i=0;i<(g.index?.count??p.count);i++){
      const v=g.index?.getX(i)??i;
      if(used && used[v]!==-1) {
        indices.push(used[v]);
        continue;
      }
      if(used) used[v]=pos.length/3;
      indices.push(pos.length/3);
      pos.push(p.getX(v),p.getY(v),p.getZ(v));
      normals.push(n.getX(v),n.getY(v),n.getZ(v));
      if(keepUV) uv.push(g.attributes.uv.getX(v),g.attributes.uv.getY(v));
      if (c) tints.push(tint.r*c.getX(v),tint.g*c.getY(v),tint.b*c.getZ(v));
      else tints.push(tint.r,tint.g,tint.b);
    }
    g.dispose();
  }
  const beam=(paint:number,x:number,y:number,z:number,w:number,h:number,d:number,angle=0)=>
    add(new THREE.BoxGeometry(w,h,d).rotateZ(angle),paint,x,y,z);
  const geometry=()=>{
    const g=new THREE.BufferGeometry();
    g.setIndex(indices);
    g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));
    g.setAttribute("normal",new THREE.Float32BufferAttribute(normals,3));
    g.setAttribute("color",new THREE.Float32BufferAttribute(tints,3));
    if(keepUV) g.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));
    return g;
  };
  const finish=(material: THREE.Material = new THREE.MeshStandardMaterial({vertexColors:true,roughness:.66,side:THREE.DoubleSide}))=>
    new THREE.Mesh(geometry(),material);
  return {add,beam,geometry,finish,get count(){return indices.length;}};
}
