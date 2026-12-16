import * as THREE from "three";

/** Bake the painted pieces of a rigid part into a single draw call. */
export function model(keepUV=false) {
  const pos:number[]=[],normals:number[]=[],tints:number[]=[],uv:number[]=[];
  const tint=new THREE.Color();
  function add(shape:THREE.BufferGeometry,paint:number,x:number,y:number,z:number){
    const g=shape.translate(x,y,z);
    const p=g.attributes.position, n=g.attributes.normal, c=g.attributes.color;
    tint.setHex(paint);
    for(let i=0;i<(g.index?.count??p.count);i++){
      const v=g.index?.getX(i)??i;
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
  const finish=(material: THREE.Material = new THREE.MeshStandardMaterial({vertexColors:true,roughness:.66,side:THREE.DoubleSide}))=>{
    const g=new THREE.BufferGeometry();
    g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));
    g.setAttribute("normal",new THREE.Float32BufferAttribute(normals,3));
    g.setAttribute("color",new THREE.Float32BufferAttribute(tints,3));
    if(keepUV) g.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));
    return new THREE.Mesh(g,material);
  };
  return {add,beam,finish};
}
