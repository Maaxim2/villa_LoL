import * as THREE from "three";
import { CELL, GRID, PAD, mulberry32, noise, type Terrain } from "../terrain";
import { inStream } from "../headwaters";
import { capes, clearing } from "../capes";
import { WORLD } from "../trail";
import { groundMaterial } from "./ground";
import { terrainHeight } from "./surfaces";
import type { Textures } from "./textures";

/** Crossed fans curve outwards from a buried root. The centre of the clump
 * is dark and the upper blades catch light from either side. */
function tussock(capacity:number,textures:Textures,radius:number) {
  const pos:number[]=[],uv:number[]=[],idx:number[]=[];
  for(let fan=0;fan<3;fan++) {
    const a=fan*Math.PI/3,cos=Math.cos(a),sin=Math.sin(a);
    const start=pos.length/3;
    for(let i=0;i<4;i++) for(const side of [-1,1]) {
      const t=i/3, w=side*(.43+.09*t), bend=(fan===1?-.13:.14)*t*t;
      pos.push(w*cos-bend*sin,t-.13,w*sin+bend*cos);
      uv.push(side<0?.012:.988,.019+.961*t);
      if(i<3 && side===1) {
        const v=start+i*2;
        idx.push(v,v+1,v+2,v+2,v+1,v+3);
      }
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const tile=new THREE.InstancedBufferAttribute(new Float32Array(capacity*2),2);
  geo.setAttribute("tile",tile);
  const material=new THREE.MeshStandardMaterial({
    roughness:1,map:textures.get("meadow"),alphaTest:.47,alphaToCoverage:true,side:THREE.DoubleSide,
  });
  material.onBeforeCompile=shader=>{
    shader.uniforms.rangeEnd={value:radius};
    shader.vertexShader="attribute vec2 tile; uniform float rangeEnd;\n"+shader.vertexShader
      .replace("#include <color_vertex>",`
        #include <color_vertex>
        vMapUv=vMapUv*.5+tile;
        vColor.rgb*=.31+.84*uv.y;
      `).replace("#include <begin_vertex>",`
        #include <begin_vertex>
        float d=distance(instanceMatrix[3].xyz,cameraPosition);
        transformed*=1.-smoothstep(.72*rangeEnd,rangeEnd,d);
      `);
    shader.fragmentShader=shader.fragmentShader.replace("#include <opaque_fragment>",`
      outgoingLight+=diffuseColor.rgb*vec3(.09,.11,.08);
      #include <opaque_fragment>
    `);
  };
  const mesh=new THREE.InstancedMesh(geo,material,capacity);
  mesh.visible=false;
  textures.whenReady("meadow",()=>{mesh.visible=true;});
  return {mesh,tile};
}

/** Walk a small window of the height field, never the full archipelago.
 * Seed each cell by its map index so plants stay put across travel and
 * camera rotations. Both batches are decorations, outside the solid index. */
export function undergrowth(terrain:Terrain,textures:Textures,small:boolean) {
  const radius=small?12:19,side=2*radius+1,range=CELL*(radius-2);
  const plants=tussock(side*side*3,textures,range);
  const grass=plants.mesh;
  const stones=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,1),groundMaterial(textures,true),side*side*2);
  const group=new THREE.Group(), matrix=new THREE.Matrix4(), tint=new THREE.Color(), size=new THREE.Vector3();
  const normal=new THREE.Vector3(), up=new THREE.Vector3(0,1,0), slopeRotation=new THREE.Quaternion();
  const basis=new THREE.Matrix4();
  function incline(x:number,z:number,vertical=1) {
    normal.set(terrainHeight(terrain,x-.5,z)-terrainHeight(terrain,x+.5,z),vertical,
      terrainHeight(terrain,x,z-.5)-terrainHeight(terrain,x,z+.5)).normalize();
    return basis.makeRotationFromQuaternion(slopeRotation.setFromUnitVectors(up,normal));
  }
  for(const mesh of [grass,stones]) {
    mesh.count=0;
    mesh.renderOrder=mesh===grass?3:2;
    mesh.frustumCulled=false;
    mesh.receiveShadow=true;
    mesh.userData.decorative=true;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.setColorAt(0,tint);
    mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
    group.add(mesh);
  }
  let col=-Infinity,row=-Infinity;
  function update(camera:THREE.Camera) {
    const x=(camera.position.x+WORLD.w/2+PAD)/CELL,z=(camera.position.z+WORLD.h/2+PAD)/CELL;
    if(Math.abs(x-col)<2 && Math.abs(z-row)<2) return;
    col=Math.round(x);
    row=Math.round(z);
    grass.count=stones.count=0;
    const site=capes.find(c=>Math.hypot(c.x-col*CELL+PAD,c.z-row*CELL+PAD)<range+100);
    for(let j=Math.max(1,row-radius);j<=Math.min(GRID.h-2,row+radius);j++) {
      for(let i=Math.max(1,col-radius);i<=Math.min(GRID.w-2,col+radius);i++) {
        const cell=j*GRID.w+i,h=terrain.height,zone=terrain.zone[cell];
        if(h[cell]<.7 || terrain.streets?.[cell] || (i-col)**2+(j-row)**2>=radius*radius) continue;
        if(site && clearing(site,i*CELL-PAD+CELL/2,j*CELL-PAD+CELL/2)<-4) continue;
        const rand=mulberry32(cell*607+7862);
        const slope=Math.hypot(h[cell-1]-h[cell+1],h[cell-GRID.w]-h[cell+GRID.w])/(2*CELL);
        const density=noise(i*.3,j*.3)+noise(i*.094,j*.094)*.51+(zone===0?.28:0);
        const barren=zone===3 || zone===5 || slope>1.17;
        const gravel=barren || slope>.61 || h[cell]<12;
        if(gravel && slope<1.6 && density+rand()>.46) {
          const anchorX=i*CELL-PAD+rand()*CELL,anchorZ=j*CELL-PAD+rand()*CELL;
          for(let k=0;k<2;k++) {
            const X=anchorX+k*rand()*1.34,Z=anchorZ+k*(rand()-.5)*2;
            const y=terrainHeight(terrain,X,Z);
            if(y<.3) continue;
            const r=(.15+rand()**2*(barren?.88:.63))*(1-.41*k)
              *(1-THREE.MathUtils.smoothstep(Math.hypot(i-col,j-row),radius-5,radius));
            size.set(r*(.82+rand()),r*(.39+rand()*.47),r);
            matrix.makeRotationY(rand()*6.28).premultiply(incline(X,Z)).scale(size).setPosition(X-WORLD.w/2,y-.21*r,Z-WORLD.h/2);
            tint.set(zone===5?0x9bb7d5:zone===3?0x744644:0xaa9276).multiplyScalar(.67+.48*rand());
            stones.setMatrixAt(stones.count,matrix);
            stones.setColorAt(stones.count++,tint);
          }
        }
        if(barren || density<-.33 || inStream(i*CELL-PAD+2,j*CELL-PAD+2,2)) continue;
        for(let k=0;k<3;k++) {
          if(rand()>.46+density*.51) continue;
          const X=i*CELL-PAD+rand()*CELL,Z=j*CELL-PAD+rand()*CELL;
          const y=terrainHeight(terrain,X,Z);
          if(y<1.53) continue;
          const dune=y<12 || (zone===0 && density<.2);
          const fern=!dune && density>.19 && rand()<(zone===1?.43:.23);
          const blossom=!fern && !dune && rand()<(zone===1?.35:.105);
          const r=(.51+rand()**2*1.14)*(fern?1.63:blossom?.91:1)*(zone===0?1.44:1);
          size.set(r*(fern?1.45:1.75),r,r*1.51);
          // Recess the roots in the slope, with the blades still growing upwards.
          matrix.makeRotationY(rand()*6.28).premultiply(incline(X,Z,1.56)).scale(size).setPosition(X-WORLD.w/2,y-.035*r,Z-WORLD.h/2);
          tint.set(dune?0xe9ca99:zone===1?0x98c6aa:0xc2cb98).multiplyScalar(.7+rand()*.43);
          plants.tile.setXY(grass.count,fern||dune?.5:0,dune||blossom?0:.5);
          grass.setMatrixAt(grass.count,matrix);
          grass.setColorAt(grass.count++,tint);
        }
      }
    }
    for(const mesh of [grass,stones]) {
      if(!mesh.count) continue;
      const buffers=[mesh.instanceMatrix,mesh.instanceColor!];
      if(mesh===grass) buffers.push(plants.tile);
      for(const buffer of buffers) {
        buffer.clearUpdateRanges();
        buffer.addUpdateRange(0,mesh.count*buffer.itemSize);
        buffer.needsUpdate=true;
      }
    }
  }
  return {group,update};
}
