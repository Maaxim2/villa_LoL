import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/** A single tree batch spans the entire archipelago. At street zoom only
 * send the cells intersecting the lens. Keep the original order, tints and
 * transforms, and upload only when a cell enters or leaves the view. */
export function atlasGroves(world:THREE.Scene) {
  const frustum=new THREE.Frustum(), transform=new THREE.Matrix4(), box=new THREE.Box3();
  const batches=world.children.flatMap(mesh=>{
    if(!(mesh instanceof THREE.InstancedMesh) || !mesh.userData.scenery || !mesh.instanceColor) return [];
    const matrix=mesh.instanceMatrix, paint=mesh.instanceColor, count=mesh.count;
    const original=matrix.array.slice(), colors=paint.array.slice();
    const cells=new Map<number,{bounds:THREE.Box3; visible:boolean}>();
    if(!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    if(!mesh.boundingSphere) mesh.computeBoundingSphere();
    const owners=Array.from({length:count},(_,i)=>{
      mesh.getMatrixAt(i,transform);
      transform.premultiply(mesh.matrixWorld);
      const key=Math.floor(transform.elements[12]/128)+Math.floor(transform.elements[14]/128)*64;
      let cell=cells.get(key);
      if(!cell) cells.set(key,cell={bounds:new THREE.Box3(),visible:true});
      cell.bounds.union(box.copy(mesh.geometry.boundingBox!).applyMatrix4(transform));
      return cell;
    });
    const update=(all:boolean)=>{
      if(all && mesh.count===count) return;
      let changed=false;
      for(const cell of cells.values()) {
        const visible=all || frustum.intersectsBox(cell.bounds);
        changed ||= cell.visible!==visible;
        cell.visible=visible;
      }
      if(!changed) return;
      let n=0;
      if(all) {
        matrix.array.set(original);
        paint.array.set(colors);
        n=count;
      } else {
        for(let i=0;i<count;i++) if(owners[i].visible) {
          for(let j=0;j<16;j++) matrix.array[16*n+j]=original[16*i+j];
          paint.setXYZ(n,colors[3*i],colors[3*i+1],colors[3*i+2]);
          n++;
        }
      }
      mesh.count=n;
      for(const attr of [matrix,paint]) {
        attr.clearUpdateRanges();
        if(n) attr.addUpdateRange(0,n*attr.itemSize);
        attr.needsUpdate=true;
      }
    };
    return [update];
  });
  return (view?:THREE.Matrix4)=>{
    if(view) frustum.setFromProjectionMatrix(view);
    for(const update of batches) update(!view);
  };
}

/** When the whole map is in view, submit matching architectural pieces
 * across districts together. Keep the local batches for close-up culling,
 * collisions, doors and third-person materials. Both use the same vertices. */
export function atlasBatches(root:THREE.Scene | THREE.Group) {
  const layer=new THREE.Group();
  const sources:THREE.Mesh[]=[];
  const towns=new Map<string,THREE.InstancedMesh[]>();
  const details=new Map<string,THREE.Mesh[]>();
  root.updateMatrixWorld(true);
  // Only the fixed scenery exists at this point. The moving sun, target
  // and any layers attached later must still update their own matrices.
  root.matrixAutoUpdate=false;
  root.traverseVisible(o=>{
    if(o instanceof THREE.Group || o instanceof THREE.Mesh) o.matrixAutoUpdate=false;
    if(!(o instanceof THREE.Mesh) || o.children.length || o.userData.terrain ||
      !(o.material instanceof THREE.MeshStandardMaterial) || o.material.transparent || !o.material.visible) return;
    const flags=`${o.castShadow}:${o.receiveShadow}:${o.renderOrder}`;
    if(o instanceof THREE.InstancedMesh) {
      // The untextured palette is identical in each town. Textured walls
      // derive their brick size from the *local* transform, so keep those.
      if(!o.geometry.hasAttribute("courses") || !o.userData.finish || o.material.map || o.instanceColor) return;
      const key=`${o.name}:${o.userData.finish}:${flags}`;
      if(!towns.has(key)) towns.set(key,[]);
      towns.get(key)!.push(o);
    } else {
      const key=`${o.material.uuid}:${!!o.geometry.index}:${Object.keys(o.geometry.attributes).sort()}:${flags}`;
      if(!details.has(key)) details.set(key,[]);
      details.get(key)!.push(o);
    }
  });
  function add(mesh:THREE.Mesh,parts:THREE.Mesh[]) {
    mesh.castShadow=parts[0].castShadow;
    mesh.receiveShadow=parts[0].receiveShadow;
    mesh.renderOrder=parts[0].renderOrder;
    mesh.matrixAutoUpdate=false;
    layer.add(mesh);
    sources.push(...parts);
  }
  const matrix=new THREE.Matrix4();
  for(const parts of towns.values()) {
    if(parts.length<2) continue;
    const count=parts.reduce((sum,o)=>sum+o.count,0);
    const mesh=new THREE.InstancedMesh(parts[0].geometry,parts[0].material,count);
    let offset=0;
    for(const o of parts) for(let i=0;i<o.count;i++) {
      o.getMatrixAt(i,matrix);
      mesh.setMatrixAt(offset++,matrix.premultiply(o.matrixWorld));
    }
    add(mesh,parts);
  }
  for(const parts of details.values()) {
    if(parts.length<2) continue;
    const merged=mergeGeometries(parts.map(o=>o.geometry.clone().applyMatrix4(o.matrixWorld)));
    if(merged) add(new THREE.Mesh(merged,parts[0].material),parts);
  }
  function show(enabled:boolean) {
    if(enabled===!!layer.parent) return;
    for(const o of sources) o.visible=!enabled;
    if(enabled) root.add(layer);
    else layer.removeFromParent();
  }
  return {
    show,
    dispose() {
      show(false);
      // Materials and the instanced source geometry belong to the world.
      for(const o of layer.children) {
        if(o instanceof THREE.InstancedMesh) o.dispose();
        else if(o instanceof THREE.Mesh) o.geometry.dispose();
      }
    },
  };
}
