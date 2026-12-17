import * as THREE from "three";
import { WORLD } from "../trail";
import { branches } from "./branches";
import { HEIGHT, type Pose } from "./movement";
import { outcrop } from "./outcrops";
import { shadowSpan } from "./sunlight";

function distantShape(mesh:THREE.InstancedMesh) {
  const kind=mesh.userData.scenery;
  switch(kind) {
    case "trunk": return new THREE.CylinderGeometry(.54,1,1,6);
    case "stone": case "spur": return outcrop(mesh.geometry,kind==="spur",true);
    case "crown": return new THREE.IcosahedronGeometry(1);
    case "leaves": case "pine": case "palm": return branches(kind,true);
  }
}

// A hidden batch can miss a GPU upload. Keep its outstanding interval
// until Three actually consumes it, even across a second camera update.
function upload(attribute:THREE.InstancedBufferAttribute,first:number,end:number) {
  if(end<=first) return;
  const start=first*attribute.itemSize, stop=end*attribute.itemSize;
  const pending=attribute.updateRanges[0];
  if(pending) {
    const until=Math.max(stop,pending.start+pending.count);
    pending.start=Math.min(start,pending.start);
    pending.count=until-pending.start;
  } else attribute.addUpdateRange(start,stop-start);
  attribute.needsUpdate=true;
}

function output(mesh:THREE.InstancedMesh) {
  const sources=new Int32Array(mesh.count).fill(-1), scales=new Float32Array(mesh.count);
  const buffer=mesh.instanceMatrix, paint=mesh.instanceColor;
  let count=0, first=Infinity, last=0, firstTint=Infinity, lastTint=0;
  function put(i:number,scale:number,root:THREE.Vector4|undefined,matrices:Float32Array,colors?:Float32Array) {
    const n=count++, size=Math.fround(scale);
    if(sources[n]!==i) {
      sources[n]=i;
      if(paint && colors) {
        paint.setXYZ(n,colors[i*3],colors[i*3+1],colors[i*3+2]);
        firstTint=Math.min(firstTint,n);
        lastTint=n+1;
      }
    } else if(scales[n]===size) return;
    scales[n]=size;
    first=Math.min(first,n);
    last=n+1;
    const k=i*16, dst=n*16, a=buffer.array;
    for(let j=0;j<12;j++) a[dst+j]=matrices[k+j]*size;
    for(let j=12;j<16;j++) a[dst+j]=matrices[k+j];
    if(root && size<1) {
      a[dst+12]=root.x+(matrices[k+12]-root.x)*size;
      a[dst+13]=root.y+(matrices[k+13]-root.y)*size;
      a[dst+14]=root.z+(matrices[k+14]-root.z)*size;
    }
  }
  function flush() {
    mesh.count=count;
    upload(buffer,first,last);
    if(paint) upload(paint,firstTint,lastTint);
    count=last=lastTint=0;
    first=firstTint=Infinity;
  }
  return {mesh,put,flush,reset(){sources.fill(-1);}};
}

// Trees part around the camera. The sun must still see the full tree at
// its original position, even if a capture happens inside the canopy.
function treeShadows(source:THREE.InstancedMesh) {
  const mesh=new THREE.InstancedMesh(source.geometry,source.material,source.count);
  const original=source.castShadow;
  mesh.frustumCulled=false;
  mesh.castShadow=true;
  if(source.instanceColor) mesh.setColorAt(0,new THREE.Color());
  const depth=output(mesh);
  let enabled=false;
  // Three renders the shadow map first. Keep this batch out of the
  // colour pass, where the normal camera-clearance transforms take over.
  mesh.onBeforeRender=()=>{ mesh.count=0; };
  function begin() {
    // Palm fronds only start casting after the cutout has decoded.
    enabled ||= source.castShadow;
    source.castShadow=false;
    mesh.visible=false;
    return enabled;
  }
  function finish(scene:THREE.Object3D) {
    depth.flush();
    if(!mesh.count) return;
    mesh.geometry=source.geometry;
    mesh.material=source.material;
    mesh.visible=true;
    if(!mesh.parent) scene.add(mesh);
  }
  function restore() {
    mesh.removeFromParent();
    source.castShadow=original;
    enabled=false;
  }
  return {begin,put:depth.put,finish,restore,dispose(){restore();mesh.dispose();}};
}

/** Keep immutable source transforms for collision, shadows and the atlas.
 * A coarse grid rejects entire groves before testing individual bounds. */
export function sceneryVisibility(scene:THREE.Object3D,small:boolean,range?:number) {
  const frustum=new THREE.Frustum(), projection=new THREE.Matrix4();
  const bound=new THREE.Sphere(), sight=new THREE.Vector3(), relative=new THREE.Vector3();
  const focus=new THREE.Vector3(), casterRange=shadowSpan(small)*.75+68;
  const batches=scene.children.flatMap(mesh=>{
    if(!(mesh instanceof THREE.InstancedMesh) || (!mesh.instanceColor && !mesh.userData.portal)) return [];
    // Broadleaf trees have opaque crowns at long range. Palm fronds
    // must keep the same range as their trunks on the distant capes.
    const leaf=mesh.name==="leaves";
    const roots:THREE.Vector4[]|undefined=mesh.userData.roots;
    const limit=range ?? (leaf ? (small?245:400) : (small?735:1180));
    const count=mesh.count, matrices=mesh.instanceMatrix.array.slice() as Float32Array;
    const colors=mesh.instanceColor?.array.slice() as Float32Array | undefined;
    if(!mesh.boundingSphere) mesh.computeBoundingSphere();
    const cells=new Map<number,{bounds:THREE.Sphere; indices:number[]}>();
    const radii=new Float32Array(count);
    for(let i=0;i<count;i++) {
      const k=i*16, center=bound.center.fromArray(matrices,k+12);
      bound.radius=radii[i]=mesh.userData.portal ? 16 :
        1.4*Math.max(Math.hypot(matrices[k],matrices[k+2]),matrices[k+5]);
      const key=Math.floor(center.x/96)+Math.floor(center.z/96)*64;
      let cell=cells.get(key);
      if(!cell) cells.set(key,cell={bounds:new THREE.Sphere(),indices:[]});
      cell.bounds.union(bound);
      cell.indices.push(i);
    }
    const coarse=distantShape(mesh);
    let far:ReturnType<typeof output>|undefined;
    if(coarse) {
      const distant=new THREE.InstancedMesh(coarse,mesh.material,count);
      distant.frustumCulled=false;
      distant.receiveShadow=mesh.receiveShadow;
      if(colors) distant.setColorAt(0,new THREE.Color());
      far=output(distant);
    }
    const trees=roots && mesh.name!=="leaves" ? treeShadows(mesh) : undefined;
    return [{near:output(mesh),far,trees,original:mesh.material,roots,limit,count,colors,matrices,radii,cells:[...cells.values()]}];
  });
  function update(camera:THREE.Camera,p:Pose,shadowPass=false) {
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    focus.set(p.x-WORLD.w/2,p.bodyY+HEIGHT*.49,p.z-WORLD.h/2);
    sight.subVectors(focus,camera.position);
    const lengthSq=sight.lengthSq(), horizontalSq=sight.x*sight.x+sight.z*sight.z;
    const diving=p.swimming && camera.position.y< -4.5;
    for(const {near,far,trees,original,roots,limit,colors,matrices,radii,cells} of batches) {
      const mesh=near.mesh;
      // Before the foliage atlas has decoded we still use its opaque fallback.
      const detailed=mesh.material!==original;
      const casts=(trees?.begin() ?? mesh.castShadow) && shadowPass && !diving;
      const max=diving?Math.min(limit,230):limit;
      for(const {bounds,indices} of cells) {
        const d=bounds.center.distanceToSquared(camera.position);
        if(d>(max+bounds.radius)**2) continue;
        // Only a new sunlight capture needs the off-camera casters. Allow
        // for the length of a tall tree's shadow beyond the fade radius.
        const casting=casts && bounds.center.distanceToSquared(focus)<(casterRange+bounds.radius)**2;
        if(!casting && !frustum.intersectsSphere(bounds)) continue;
        for(const i of indices) {
          const center=bound.center.fromArray(matrices,i*16+12);
          const d2=center.distanceToSquared(camera.position);
          if(d2>max*max) continue;
          bound.radius=radii[i];
          if(diving && center.y>bound.radius) continue;
          const caster=casting && center.distanceToSquared(focus)<casterRange**2;
          if(caster && trees) trees.put(i,1,undefined,matrices);
          if(!frustum.intersectsSphere(bound) && (!caster || trees)) continue;
          let scale=1-THREE.MathUtils.smoothstep(d2,limit*limit*.69,limit*limit);
          // Keep the entire tree attached to its root as it parts around the camera.
          const root=roots?.[i];
          if(root && d2<lengthSq*4+3600) {
            relative.set(root.x,root.y,root.z).sub(camera.position);
            const along=horizontalSq<.1 ? 1 :
              THREE.MathUtils.clamp((relative.x*sight.x+relative.z*sight.z)/horizontalSq,0,1);
            relative.addScaledVector(sight,-along);
            relative.y=Math.max(relative.y,-root.w-relative.y,0);
            scale*=THREE.MathUtils.smoothstep(relative.length(),4.7,10+root.w*.23);
          }
          if(scale<.02) continue;
          const cutoff=(small?122:180)+Math.min(96,bound.radius*4);
          const batch=far && detailed && center.distanceToSquared(focus)>cutoff*cutoff ? far : near;
          batch.put(i,scale,root,matrices,colors);
        }
      }
      near.flush();
      if(casts) trees?.finish(scene);
      if(far) {
        far.flush();
        far.mesh.material=mesh.material;
        far.mesh.renderOrder=mesh.renderOrder;
        far.mesh.visible=far.mesh.count>0;
        if(!far.mesh.parent) scene.add(far.mesh);
      }
    }
  }
  function restore() {
    for(const {near,far,trees,matrices,colors,count} of batches) {
      const mesh=near.mesh;
      mesh.count=count;
      mesh.instanceMatrix.array.set(matrices);
      upload(mesh.instanceMatrix,0,count);
      if(colors && mesh.instanceColor) {
        mesh.instanceColor.array.set(colors);
        upload(mesh.instanceColor,0,count);
      }
      near.reset();
      trees?.restore();
      far?.mesh.removeFromParent();
    }
  }
  function dispose() {
    for(const {far,trees} of batches) {
      trees?.dispose();
      if(!far) continue;
      far.mesh.removeFromParent();
      far.mesh.geometry.dispose();
      far.mesh.dispose();
    }
  }
  return {update,restore,dispose};
}
