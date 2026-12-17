import * as THREE from "three";
import { CELL, GRID, SPAN, type Terrain } from "../terrain";

/** At a fixed fraction of the way from the eye to a box, all rays to it
 * fit inside a smaller box. If the lowest terrain vertex under that entire
 * footprint is above its top, both triangles of every cell block the view.
 * A gap, the waterline or an uncertain result keeps the object drawn. */
export function terrainOcclusion({height}:Terrain, world:THREE.Object3D) {
  const fixed:{mesh:THREE.Mesh; bounds:THREE.Box3}[]=[];
  world.updateMatrixWorld(true);
  world.traverseVisible(mesh=>{
    if(!(mesh instanceof THREE.Mesh) || mesh.children.length ||
      mesh.userData.scenery || mesh.name==="awning" || !mesh.material.visible) return;
    const shape=mesh instanceof THREE.InstancedMesh ? mesh : mesh.geometry;
    if(!shape.boundingBox) shape.computeBoundingBox();
    const bounds=shape.boundingBox!.clone().applyMatrix4(mesh.matrixWorld).expandByScalar(.5);
    if(!bounds.isEmpty()) fixed.push({mesh,bounds});
  });
  const frustum=new THREE.Frustum(), matrix=new THREE.Matrix4();
  const corner=new THREE.Vector3();
  let x=0,y=0,z=0;
  const col=(v:number)=>Math.floor((v+SPAN.w/2)/CELL);
  const row=(v:number)=>Math.floor((v+SPAN.h/2)/CELL);

  // Start every tested ray in open air, beyond any near-plane clipping.
  function clearLens(camera:THREE.PerspectiveCamera) {
    let radius=0;
    for(let i=-1;i<=1;i+=2) for(let j=-1;j<=1;j+=2) {
      radius=Math.max(radius,corner.set(i,j,-1).applyMatrix4(camera.projectionMatrixInverse).length());
    }
    if(y<=radius || radius>2) return false;
    const left=col(x-radius), right=col(x+radius)+1, top=row(z-radius), bottom=row(z+radius)+1;
    if(left<0 || right>=GRID.w || top<0 || bottom>=GRID.h) return false;
    for(let j=top;j<=bottom;j++) for(let i=left;i<=right;i++) {
      if(height[j*GRID.w+i]>=y-radius) return false;
    }
    return true;
  }
  function blocked({min,max}:THREE.Box3) {
    const distance=Math.max(min.x-x,x-max.x,min.z-z,z-max.z);
    if(distance<64) return false;
    sample: for(let t=1/16;t<=.5;t*=2) {
      if(y+(min.y-y)*t<=0) break;
      const left=col(x+(min.x-x)*t), right=col(x+(max.x-x)*t)+1;
      const top=row(z+(min.z-z)*t), bottom=row(z+(max.z-z)*t)+1;
      if(left<0 || right>=GRID.w || top<0 || bottom>=GRID.h ||
        (right-left)*(bottom-top)>144) break;
      const ceiling=y+(max.y-y)*t+.5;
      for(let j=top;j<=bottom;j++) for(let i=left;i<=right;i++) {
        if(height[j*GRID.w+i]<=ceiling) continue sample;
      }
      return true;
    }
    return false;
  }
  function restore() {
    for(const {mesh} of fixed) mesh.visible=true;
  }
  function update(camera:THREE.PerspectiveCamera,shadowPass:boolean,submerged=false) {
    // The light and the player see different sides of a ridge.
    if(shadowPass) return restore();
    ({x,y,z}=camera.position);
    const above=clearLens(camera);
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    for(const {mesh,bounds} of fixed) {
      // Beyond 210 units the submerged pass transmits no daylight.
      // Keep every tile involved in the two-sided surface view.
      mesh.visible=frustum.intersectsBox(bounds) &&
        (!submerged || bounds.distanceToPoint(camera.position)<220) &&
        !(above && !mesh.userData.terrain && blocked(bounds));
    }
  }
  return {update,restore};
}
