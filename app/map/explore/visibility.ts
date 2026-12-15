import * as THREE from "three";
import { WORLD } from "../trail";
import { HEIGHT, type Pose } from "./movement";

/** The overview batches an entire forest in one draw per species. In a
 * perspective view most of those instances are behind the camera. Compact
 * the visible ones into the front of the same buffers, retaining the source
 * transforms for collisions and for returning to the atlas. */
export function sceneryVisibility(scene: THREE.Object3D, small: boolean, range?:number) {
  const frustum = new THREE.Frustum(), projection = new THREE.Matrix4();
  const bound = new THREE.Sphere(), sight = new THREE.Vector3(), relative = new THREE.Vector3();
  const batches = scene.children.flatMap(mesh=>{
    if (!(mesh instanceof THREE.InstancedMesh) || !mesh.instanceColor) return [];
    const leaf = mesh.name === "leaves" || mesh.name === "palm";
    const roots: THREE.Vector4[] | undefined = mesh.userData.roots;
    const limit = range ?? (leaf ? (small ? 245 : 400) : (small ? 735 : 1180));
    if (!mesh.boundingSphere) mesh.computeBoundingSphere();
    return [{
      mesh, roots, limit, count: mesh.count, colors: mesh.instanceColor.array.slice(),
      matrices: mesh.instanceMatrix.array.slice(),
    }];
  });
  function update(camera: THREE.Camera, p: Pose) {
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    sight.set(p.x - WORLD.w/2,p.bodyY + HEIGHT*.49,p.z - WORLD.h/2).sub(camera.position);
    const lengthSq = sight.lengthSq(), horizontalSq = sight.x*sight.x + sight.z*sight.z;
    for (const {mesh,roots,limit,count,colors,matrices} of batches) {
      const buffer = mesh.instanceMatrix, paint = mesh.instanceColor!;
      let n = 0;
      for (let i=0; i<count; i++) {
        const k = i*16;
        const center = bound.center.fromArray(matrices,k+12);
        relative.subVectors(center,camera.position);
        const d2 = relative.lengthSq();
        if (d2 > limit*limit) continue;
        bound.radius = 1.4 * Math.max(Math.hypot(matrices[k],matrices[k+2]),matrices[k+5]);
        if (p.swimming && p.y < -6 && (center.y>bound.radius || d2>230**2)) continue;
        if (!frustum.intersectsSphere(bound)) continue;
        let scale = 1 - THREE.MathUtils.smoothstep(d2,limit*limit*.69,limit*limit);
        // Part the foliage in a corridor around the sightline. The transition
        // also works when standing directly under a canopy or landing in it.
        const root = roots?.[i];
        if (root && d2 < lengthSq*4 + 3600) {
          relative.set(root.x,root.y,root.z).sub(camera.position);
          const along = horizontalSq < .1 ? 1 :
            THREE.MathUtils.clamp((relative.x*sight.x+relative.z*sight.z)/horizontalSq,0,1);
          relative.addScaledVector(sight,-along);
          relative.y = Math.max(relative.y,-root.w-relative.y,0);
          scale *= THREE.MathUtils.smoothstep(relative.length(),4.7,10+root.w*.23);
        }
        if (scale < .02) continue;
        for (let j=0; j<16; j++) buffer.array[n*16+j] = matrices[k+j]*(j<12 ? scale : 1);
        if (root && scale < 1) {
          buffer.array[n*16+12] = root.x+(center.x-root.x)*scale;
          buffer.array[n*16+13] = root.y+(center.y-root.y)*scale;
          buffer.array[n*16+14] = root.z+(center.z-root.z)*scale;
        }
        paint.setXYZ(n,colors[i*3],colors[i*3+1],colors[i*3+2]);
        n++;
      }
      mesh.count = n;
      buffer.needsUpdate = paint.needsUpdate = true;
    }
  }
  function restore() {
    for (const {mesh,matrices,colors,count} of batches) {
      mesh.count = count;
      mesh.instanceMatrix.array.set(matrices);
      mesh.instanceColor!.array.set(colors);
      mesh.instanceMatrix.needsUpdate = mesh.instanceColor!.needsUpdate = true;
    }
  }
  return { update, restore };
}
