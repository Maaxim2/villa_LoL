import * as THREE from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { noise } from "../terrain";

/** Sculpt the close-up mesh inside the atlas solid. The original upper
 * surface and footprint are also the walking and camera collision limits. */
export function outcrop(template:THREE.BufferGeometry,spire:boolean,distant=false) {
  const source=new THREE.IcosahedronGeometry(1,distant?0:2);
  source.deleteAttribute("uv");
  source.deleteAttribute("normal");
  const mesh=mergeVertices(source);
  source.dispose();
  const p=mesh.getAttribute("position");
  for(let i=0;i<p.count;i++) {
    const x=p.getX(i), y=p.getY(i), z=p.getZ(i);
    const seam=noise(x*2.7+.51*y,z*2.7-y*.61);
    const shelf=noise(x*.73+y*3.1,z*.73+y*.8);
    const k=1+.18*seam+.115*shelf-.23*Math.exp(-32*(y+.17*x-.37)**2);
    const radius=k*(spire?1-y*.43:1-y*.12);
    const rise=Math.sign(y)*Math.abs(y)**.76;
    p.setXYZ(i,x*radius-.21*y,rise+.079*shelf+.043*seam,z*radius+.11*y);
  }
  template.computeBoundingBox();
  mesh.computeBoundingBox();
  const original=template.boundingBox!, box=mesh.boundingBox!;
  const scale=original.getSize(new THREE.Vector3()).divide(box.getSize(new THREE.Vector3()));
  const offset=original.min.clone().sub(box.min.clone().multiply(scale));
  mesh.scale(scale.x,scale.y,scale.z).translate(offset.x,offset.y,offset.z);
  mesh.computeVertexNormals();
  return mesh;
}

/** Flared roots keep the base buried on slopes. Split cylinder UVs wrap
 * the bark in one continuous grain, even on the windward side. */
export function trunk() {
  const mesh=new THREE.CylinderGeometry(.54,1,1,12,8);
  const p=mesh.getAttribute("position");
  for(let i=0;i<p.count;i++) {
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    const a=Math.atan2(z,x);
    const root=1-THREE.MathUtils.smoothstep(y,-.57,.0);
    const r=1+root*(.38+.23*Math.cos(5*a))+.081*Math.sin(a*7+y*2);
    p.setXYZ(i,x*r+.127*Math.sin(y*7),y-.28*root,z*r);
  }
  mesh.computeVertexNormals();
  return mesh;
}
